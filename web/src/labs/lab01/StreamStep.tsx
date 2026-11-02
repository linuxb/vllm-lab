// Step 3: token ids -> streamed text, and what TTFT / TPOT / throughput mean on a timeline.
// The step durations come from a toy cost model (sliders); the schedule itself is the real trace.
import { useMemo, useState } from 'react';
import { Card, Counter, Legend, Section, Why } from '../../components/ui.tsx';
import { useTipTarget } from '../../components/Tooltip.tsx';
import { fmtMs } from '../../lib/format.ts';
import type { Lab01Data } from './types.ts';

export function StreamStep({ data }: { data: Lab01Data }) {
    const target = useTipTarget();
    const trace = data.trace;
    const q = trace.summary.find((s) => s.id === 'Q')!;
    const [k, setK] = useState(4);
    const [fixed, setFixed] = useState(8); // ms per step regardless of size (read weights, launch)
    const [perTok, setPerTok] = useState(0.06); // ms per scheduled token (compute)
    const shown = data.stream.slice(0, k + 1);

    const timing = useMemo(() => {
        const dur = trace.steps.map((st) => (st.used ? fixed + perTok * st.used : 0));
        const t0: number[] = [];
        dur.reduce((acc, d, i) => ((t0[i] = acc), acc + d), 0);
        const end = (i: number) => t0[i] + dur[i];
        const first = q.firstToken!;
        const ttft = end(first) - t0[q.arrive];
        const decodeSteps = trace.steps.filter((st, i) => i > first && st.sched.some((r) => r.id === 'Q')).map((st) => dur[st.step]);
        const tpot = decodeSteps.reduce((a, b) => a + b, 0) / Math.max(decodeSteps.length, 1);
        const total = end(trace.steps.length - 1);
        const outTokens = trace.steps.reduce((a, st) => a + st.sched.filter((r) => r.done).length, 0);
        return { dur, t0, ttft, tpot, total, tput: (outTokens / total) * 1000 };
    }, [trace, q, fixed, perTok]);

    const W = 800,
        H = 70;
    const sc = (W - 2) / timing.total;
    return (
        <Section
            id="stream"
            step="3 流式输出"
            title="token id → 文字：一块一块流回去"
            source="stream"
            lead={
                <>
                    每一步 forward 给 Q 采样出 1 个 token id，OutputProcessor 用同一个 tokenizer 把它增量地变回文字，推给客户端。下面的文字是用真实
                    tokenizer 解码出来的（模型输出是写好的剧本：我们没有加载权重）。
                </>
            }
        >
            <Card title="客户端看到的输出">
                <div className="streamed">
                    <span className="prompt-text">{data.tokenize.prompt}</span>
                    {shown.map((s, i) => (
                        <span key={i} className={i === k ? 'delta' : undefined}>
                            {s.delta}
                        </span>
                    ))}
                    <span className="caret" />
                </div>
                <div className="range-row">
                    <span className="sub">第几个输出 token</span>
                    <input
                        type="range"
                        min={0}
                        max={data.stream.length - 1}
                        value={k}
                        onChange={(e) => setK(+e.target.value)}
                        aria-label="输出 token 序号"
                    />
                    <span className="mono">
                        #{k + 1}：id {data.stream[k].id} → “{data.stream[k].delta}”（step {data.stream[k].step}）
                    </span>
                </div>
            </Card>
            <Card title="把“步”换成“毫秒”：TTFT、TPOT 和吞吐">
                <p className="sub">
                    一步要多久？粗略地说 = 固定开销（每步都要把全部权重从显存读一遍、启动 kernel）+ 每个 token
                    的计算量。拖动两个滑块，看同一份调度在时间轴上变成什么样。
                </p>
                <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每一步的时长">
                    {trace.steps.map((st, i) => {
                        const hasQ = st.sched.some((r) => r.id === 'Q');
                        const w = timing.dur[i] * sc;
                        if (!w) return null;
                        return (
                            <rect
                                key={i}
                                x={1 + timing.t0[i] * sc}
                                y={14}
                                width={Math.max(w - 1.5, 1)}
                                height={26}
                                rx={3}
                                fill={hasQ ? (i === q.firstToken ? 'var(--sA)' : 'var(--sC)') : 'var(--axis)'}
                                {...target(() => ({
                                    title: `step ${st.step}`,
                                    rows: [
                                        { value: fmtMs(timing.dur[i]), label: `${st.used} 个 token` },
                                        { value: hasQ ? 'Q 在这一步里' : 'Q 不在（排队中或未到）', label: '' },
                                    ],
                                }))}
                            />
                        );
                    })}
                    <line x1={1 + timing.t0[q.arrive] * sc} x2={1 + timing.t0[q.arrive] * sc} y1={6} y2={48} stroke="var(--bad)" strokeWidth={2} />
                    <text x={3 + timing.t0[q.arrive] * sc} y={60} className="tiny" style={{ fill: 'var(--bad)' }}>
                        Q 到达
                    </text>
                    <text x={W - 2} y={60} textAnchor="end" className="tick">
                        {fmtMs(timing.total)}
                    </text>
                </svg>
                <Legend
                    items={[
                        { label: '没有 Q 的步', color: '--axis' },
                        { label: 'Q 的 prefill（出第一个 token）', color: '--sA' },
                        { label: 'Q 的 decode', color: '--sC' },
                    ]}
                />
                <div className="range-row">
                    <span className="sub">固定开销/步</span>
                    <input
                        type="range"
                        min={1}
                        max={30}
                        step={0.5}
                        value={fixed}
                        onChange={(e) => setFixed(+e.target.value)}
                        aria-label="每步固定开销 ms"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{fmtMs(fixed)}</span>
                    <span className="sub">计算/token</span>
                    <input
                        type="range"
                        min={0.005}
                        max={0.3}
                        step={0.005}
                        value={perTok}
                        onChange={(e) => setPerTok(+e.target.value)}
                        aria-label="每个 token 的计算 ms"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{perTok.toFixed(3)} ms</span>
                </div>
                <div className="readout">
                    <Counter label="Q 的 TTFT（到达 → 第一个 token）" value={fmtMs(timing.ttft)} />
                    <Counter label="Q 的 TPOT（之后每个 token）" value={fmtMs(timing.tpot)} />
                    <Counter label="系统输出吞吐（全部请求）" value={`${timing.tput.toFixed(0)} tok/s`} />
                </div>
                <Why>
                    <strong>为什么 decode 要攒 batch？</strong> 只有 decode 的步里 token
                    很少，时长几乎全是“固定开销”：一个请求跑是这么久，十个请求一起跑也差不多这么久，但产出了十倍的 token。这就是 vLLM
                    把能并的请求都塞进同一步的原因（吞吐），也是一个长 prefill 混进来会让所有人那一步变慢的原因（TPOT 抖动）。真实的系数要在 GPU
                    上量：Lab 02 用显存带宽估算固定开销，GPU 机器上可以直接用 <code>vllm bench serve</code> 测。
                </Why>
            </Card>
        </Section>
    );
}
