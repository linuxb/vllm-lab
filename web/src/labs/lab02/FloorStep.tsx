// Step 2: from memory to speed. Every decode step reads all weights plus every request's KV from
// HBM, so bandwidth sets a floor on step time; batching shares the weight read across requests.
import { useState } from 'react';
import { LineChart } from '../../components/LineChart.tsx';
import { Card, Counter, Section, Takeaway, Why, Zh } from '../../components/ui.tsx';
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
        { key: 'sys', label: 'throughput ceiling', color: '--sA', points: xs.map((x) => ({ x, y: x / step(x).t })), dots: true },
        { key: 'mem', label: 'bandwidth only', color: '--sC', dashed: true, points: xs.map((x) => ({ x, y: x / step(x).tMem })) },
    ];
    const bb = Math.min(b, xs[xs.length - 1] ?? 1);
    const cur = step(bb);
    const ridge = flops ? flops / bw / (2 / L.wb) : null;
    return (
        <Section
            id="floor"
            step="2 Memory to speed"
            title="Every decode step reads all the weights from HBM"
            zh="每一步 decode 都要从 HBM 读一遍全部权重"
            lead={
                <>
                    In decode, each request computes just 1 token per step, but the GPU still has to read <b>all the weights</b> and the{' '}
                    <b>whole KV history</b> of the request from GPU memory (HBM) into its compute units. The read speed is the memory bandwidth, so a
                    step takes at least <code>(weights + Σ KV) ÷ bandwidth</code>. Put more requests into the same step and the weights are read once
                    and shared, so throughput goes up. These are estimated ceilings, not measurements.
                    <Zh>
                        decode 时，每个请求每步只算 1 个 token，但 GPU 还是要把<b>全部权重</b>和这个请求的<b>整段 KV 历史</b>
                        从显存（HBM）读进计算单元。读取速度就是显存带宽，所以一步至少要 <code>(权重 + 所有请求的 KV) ÷ 带宽</code>
                        。同一步放进更多请求，权重只读一次、大家分摊，吞吐量就上去了。这里是估算的上限，不是实测值。
                    </Zh>
                </>
            }
        >
            <Card title={`${L.m.name.split('/').pop()} on ${L.g.name}: bigger batches give more throughput, until they hit compute or memory`}>
                {L.fits ? (
                    <>
                        <LineChart
                            series={series}
                            ariaLabel="Decode throughput ceiling by batch size"
                            xLabel="requests decoding in the same step (batch size)"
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
                                    { value: fmtMs(step(x).t * 1000), label: 'per step, at least' },
                                    { value: fmtTokS(x / step(x).t), label: 'system throughput', color: '--sA' },
                                    { value: fmtTokS(1 / step(x).t), label: 'speed of one request' },
                                ],
                            })}
                        />
                        <div className="readout">
                            <Counter label={`batch = ${bb}: read per step`} value={`${(cur.bytes / 1e9).toFixed(1)} GB`} />
                            <Counter
                                label="time per step, at least"
                                value={fmtMs(cur.t * 1000)}
                                note={<span className="note">{cur.tComp > cur.tMem ? 'compute-bound' : 'bandwidth-bound'}</span>}
                            />
                            <Counter label="speed of one request, at most" value={fmtTokS(1 / cur.t)} />
                            <Counter label="system throughput, at most" value={fmtTokS(bb / cur.t)} />
                        </div>
                        <p className="note">
                            The curve stops at {fmtInt(cap)}: the KV pool only holds that many {fmtInt(s.ctx)}-token requests at once (see the ledger
                            above). A bigger batch needs a bigger KV pool.
                            <Zh>
                                曲线到 {fmtInt(cap)} 为止：KV 池最多同时放下这么多个 {fmtInt(s.ctx)} token 的请求（见上面的账本）。想要更大的
                                batch，就要更大的 KV 池。
                            </Zh>
                        </p>
                    </>
                ) : (
                    <p className="bad-note">
                        This setup cannot even hold the weights. Pick another GPU or quantize the weights.
                        <Zh>这个配置连权重都放不下。换一张 GPU，或者量化权重。</Zh>
                    </p>
                )}
            </Card>
            <Why>
                <strong>Prefill and decode are two different jobs.</strong> Prefill computes hundreds or thousands of tokens per step, so each byte of
                weights it reads is used for many multiply-adds: it is limited by compute. Decode has 1 token per request per step: it is limited by
                bandwidth.
                {ridge && (
                    <>
                        {' '}
                        The turning point is roughly <b>compute ÷ bandwidth</b>: on {L.g.name}, a step needs about <b>{fmtInt(ridge)}</b> tokens
                        before the GPU stops waiting for memory and starts waiting for compute.
                    </>
                )}{' '}
                Many vLLM designs keep both sides busy: continuous batching builds big decode batches, chunked prefill mixes prefill into decode
                steps, and CUDA graphs cut the launch cost of small batches.
                <Zh>
                    <strong>prefill 和 decode 是两种活。</strong>prefill 每步算几百上千个
                    token，读进来的每个字节都会用在很多次乘加上，所以受算力限制；decode 每个请求每步只有 1 个 token，所以受带宽限制。
                    {ridge && (
                        <>
                            转折点大约是<b>算力 ÷ 带宽</b>：在 {L.g.name} 上，一步要有大约 <b>{fmtInt(ridge)}</b> 个 token，GPU
                            才会从“等显存”变成“等计算”。
                        </>
                    )}
                    vLLM 的很多设计都是为了让两边都不闲着：continuous batching 攒出大的 decode batch，分块 prefill 把 prefill 混进 decode 步骤，CUDA
                    graph 减少小 batch 的启动开销。
                </Zh>
            </Why>
            <Takeaway>
                {L.g.tflops === null
                    ? 'This M2 Max runs the vLLM CPU backend. It has no tensor cores, so its compute ceiling is far below a GPU, and only the bandwidth ceiling is drawn here. To see real GPU curves you need a GPU machine (see the compute plan on the home page).'
                    : 'This curve answers “how do I keep the GPU busy?”: as long as TPOT stays acceptable, put as many requests as you can into each step. The scheduler (Lab 03) and the size of the KV pool (this page) together decide how big the batch can get.'}
                <Zh>
                    {L.g.tflops === null
                        ? '这台 M2 Max 跑的是 vLLM 的 CPU 后端，没有 tensor core，算力上限远低于 GPU，所以这里只画了带宽上限。想看真实的 GPU 曲线，需要一台 GPU 机器（见首页的算力计划）。'
                        : '这条曲线回答的是“怎样让 GPU 不闲着”：只要 TPOT 还能接受，就往每一步里尽量多塞请求。batch 能有多大，由调度器（Lab 03）和 KV 池的大小（本页）共同决定。'}
                </Zh>
            </Takeaway>
        </Section>
    );
}
