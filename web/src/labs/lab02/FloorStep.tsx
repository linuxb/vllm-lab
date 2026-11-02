// Step 2: from memory to speed. Every decode step reads all weights plus every request's KV from
// HBM, so bandwidth sets a floor on step time; batching shares the weight read across requests.
import { useState } from 'react';
import { LineChart } from '../../components/LineChart.tsx';
import { Card, Counter, Section, Takeaway, Why } from '../../components/ui.tsx';
import { fmtInt, fmtMs, fmtTokS } from '../../lib/format.ts';
import { ledger, type LedgerState } from './LedgerStep.tsx';
import type { Lab02Data } from './types.ts';

const BATCHES = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];

export function FloorStep({ data, s }: { data: Lab02Data; s: LedgerState }) {
    const L = ledger(data, s);
    const [b, setB] = useState(32);
    const bw = L.g.bwGBs * 1e9;
    const flops = L.g.tflops ? L.g.tflops * 1e12 : null;
    const step = (batch: number) => {
        const bytes = L.weights + batch * s.ctx * L.perToken;
        const tMem = bytes / bw;
        const tComp = flops ? (batch * 2 * L.m.params) / flops : 0;
        return { tMem, tComp, t: Math.max(tMem, tComp), bytes };
    };
    const cap = Math.max(1, L.conc);
    const xs = BATCHES.filter((x) => x <= Math.max(cap, 1));
    const series = [
        { key: 'sys', label: '系统吞吐上限', color: '--sA', points: xs.map((x) => ({ x, y: x / step(x).t })), dots: true },
        { key: 'mem', label: '只看带宽', color: '--sC', dashed: true, points: xs.map((x) => ({ x, y: x / step(x).tMem })) },
    ];
    const bb = Math.min(b, xs[xs.length - 1] ?? 1);
    const cur = step(bb);
    const ridge = flops ? flops / bw / (2 / L.wb) : null;
    return (
        <Section
            id="floor"
            step="2 从显存到速度"
            title="decode 每一步都要把权重从 HBM 读一遍"
            lead={
                <>
                    decode 时每个请求这一步只算 1 个 token，但 GPU 得把<b>全部权重</b>和这个请求<b>全部历史 KV</b>{' '}
                    从显存（HBM）读进计算单元。读的速度就是显存带宽。所以一步至少要 <code>(权重 + Σ KV) ÷ 带宽</code>{' '}
                    这么久。把更多请求塞进同一步，权重只读一遍、大家分摊，吞吐就上去了。这是估算的上限，不是实测。
                </>
            }
        >
            <Card title={`${L.g.name} 上的 ${L.m.name.split('/').pop()}：batch 越大，吞吐越高，直到撞上算力或显存`}>
                {L.fits ? (
                    <>
                        <LineChart
                            series={series}
                            ariaLabel="系统 decode 吞吐上限随 batch 大小变化"
                            xLabel="同一步里 decode 的请求数（batch）"
                            xLog
                            yLog
                            xTicks={xs}
                            xFormat={(v) => String(v)}
                            yFormat={(v) => fmtTokS(v)}
                            selectedX={bb}
                            onSelectX={setB}
                            tip={(x) => ({
                                title: `batch = ${x}`,
                                rows: [
                                    { value: fmtMs(step(x).t * 1000), label: '每步至少' },
                                    { value: fmtTokS(x / step(x).t), label: '系统吞吐', color: '--sA' },
                                    { value: fmtTokS(1 / step(x).t), label: '单请求速度' },
                                ],
                            })}
                        />
                        <div className="readout">
                            <Counter label={`batch = ${bb}：每步读`} value={`${(cur.bytes / 1e9).toFixed(1)} GB`} />
                            <Counter
                                label="每步至少"
                                value={fmtMs(cur.t * 1000)}
                                note={<span className="note">{cur.tComp > cur.tMem ? '卡在算力' : '卡在带宽'}</span>}
                            />
                            <Counter label="单请求速度上限" value={fmtTokS(1 / cur.t)} />
                            <Counter label="系统吞吐上限" value={fmtTokS(bb / cur.t)} />
                        </div>
                        <p className="note">
                            曲线画到 {fmtInt(cap)} 为止：KV 池只够同时放这么多个 {fmtInt(s.ctx)} token 的请求（上一节的账本）。想要更大的
                            batch，就得更大的 KV 池。
                        </p>
                    </>
                ) : (
                    <p className="bad-note">这个组合连权重都放不下，换一张卡或量化权重再看。</p>
                )}
            </Card>
            <Why>
                <strong>prefill 和 decode 是两种活。</strong> prefill 一步算成百上千个 token，每读一个权重字节能做很多次乘加，瓶颈在算力；decode
                一步每请求 1 个 token，瓶颈在带宽。
                {ridge && (
                    <>
                        {' '}
                        拐点大约是 <b>算力 ÷ 带宽</b>：{L.g.name} 上一步里凑够约 <b>{fmtInt(ridge)}</b> 个 token，GPU 才从“等显存”变成“等算力”。
                    </>
                )}{' '}
                vLLM 的很多设计都是为了让 GPU 两头都不闲着：continuous batching 攒大 decode batch，chunked prefill 把 prefill 掺进 decode 步里，CUDA
                Graph 砍掉小 batch 的启动开销。
            </Why>
            <Takeaway>
                {L.g.tflops === null
                    ? '本机 M2 Max 走的是 vLLM 的 CPU 后端，没有 tensor core，算力上限远低于 GPU，这里只画了带宽上限。想看真实的 GPU 曲线，需要一台 GPU 机器（见首页的算力建议）。'
                    : '这条曲线就是“怎么把 GPU 用满”的答案：在 TPOT 可接受的前提下，让每一步里有尽量多的请求。调度器（Lab 03）和 KV 池大小（本页）一起决定了你能把 batch 推到多大。'}
            </Takeaway>
        </Section>
    );
}
