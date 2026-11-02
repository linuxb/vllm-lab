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
            step="3 Streaming"
            title="Token ids → text: streamed back piece by piece"
            source="stream"
            lead={
                <>
                    Each forward pass samples 1 token id for Q. OutputProcessor uses the same tokenizer to turn it back into text bit by bit and
                    pushes it to the client. The text below is decoded by the real tokenizer (the model output itself is a script, because no weights
                    are loaded).
                </>
            }
        >
            <Card title="What the client sees">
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
                    <span className="sub">output token</span>
                    <input
                        type="range"
                        min={0}
                        max={data.stream.length - 1}
                        value={k}
                        onChange={(e) => setK(+e.target.value)}
                        aria-label="Output token number"
                    />
                    <span className="mono">
                        #{k + 1}: id {data.stream[k].id} → “{data.stream[k].delta}” (step {data.stream[k].step})
                    </span>
                </div>
            </Card>
            <Card title="From steps to milliseconds: TTFT, TPOT and throughput">
                <p className="sub">
                    How long is one step? Roughly: a fixed cost (every step reads all the weights from GPU memory and launches its kernels) plus some
                    work per token. Drag the two sliders to see the same schedule on a time axis.
                </p>
                <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="How long each step takes">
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
                                        { value: fmtMs(timing.dur[i]), label: `${st.used} tokens` },
                                        { value: hasQ ? 'Q is in this step' : 'Q is not in this step (queued, or not here yet)', label: '' },
                                    ],
                                }))}
                            />
                        );
                    })}
                    <line x1={1 + timing.t0[q.arrive] * sc} x2={1 + timing.t0[q.arrive] * sc} y1={6} y2={48} stroke="var(--bad)" strokeWidth={2} />
                    <text x={3 + timing.t0[q.arrive] * sc} y={60} className="tiny" style={{ fill: 'var(--bad)' }}>
                        Q arrives
                    </text>
                    <text x={W - 2} y={60} textAnchor="end" className="tick">
                        {fmtMs(timing.total)}
                    </text>
                </svg>
                <Legend
                    items={[
                        { label: 'steps without Q', color: '--axis' },
                        { label: 'prefill of Q (gives the first token)', color: '--sA' },
                        { label: 'decode of Q', color: '--sC' },
                    ]}
                />
                <div className="range-row">
                    <span className="sub">fixed cost per step</span>
                    <input
                        type="range"
                        min={1}
                        max={30}
                        step={0.5}
                        value={fixed}
                        onChange={(e) => setFixed(+e.target.value)}
                        aria-label="Fixed cost per step in ms"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{fmtMs(fixed)}</span>
                    <span className="sub">compute per token</span>
                    <input
                        type="range"
                        min={0.005}
                        max={0.3}
                        step={0.005}
                        value={perTok}
                        onChange={(e) => setPerTok(+e.target.value)}
                        aria-label="Compute per token in ms"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{perTok.toFixed(3)} ms</span>
                </div>
                <div className="readout">
                    <Counter label="TTFT of Q (arrival → first token)" value={fmtMs(timing.ttft)} />
                    <Counter label="TPOT of Q (each later token)" value={fmtMs(timing.tpot)} />
                    <Counter label="system output throughput (all requests)" value={`${timing.tput.toFixed(0)} tok/s`} />
                </div>
                <Why>
                    <strong>Why batch the decodes?</strong> A step that only decodes has very few tokens, so its time is almost all “fixed cost”: one
                    request takes about as long as ten requests together, but ten requests produce ten times the tokens. That is why vLLM packs every
                    request it can into the same step (throughput), and also why a long prefill mixed in makes that step slower for everyone (TPOT
                    jitter). The real numbers must be measured on a GPU: Lab 02 estimates the fixed cost from memory bandwidth, and on a GPU machine
                    you can measure it with <code>vllm bench serve</code>.
                </Why>
            </Card>
        </Section>
    );
}
