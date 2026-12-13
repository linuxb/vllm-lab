// The idea: a step runs two clocks at once, moving bytes from HBM and doing the math, and takes as
// long as the slower one. The number of tokens sharing the step decides which one is slower.
import { useState } from 'react';
import { Card, Counter, Section, Segmented, Takeaway, Why } from '../../components/ui.tsx';
import { fmtInt, fmtMs, fmtTokS } from '../../lib/format.ts';
import { barPath } from '../../lib/svg.ts';
import { cost, floor, ridge, type Roofs } from './model.ts';
import { short, type ModelShape, type Req } from './types.ts';

type Mode = 'decode' | 'prefill';
const SIZES = Array.from({ length: 14 }, (_, i) => 2 ** i); // 1 .. 8192

export function IdeaStep({ model, roofs }: { model: ModelShape; roofs: Roofs }) {
    const [mode, setMode] = useState<Mode>('decode');
    const [i, setI] = useState(0);
    const n = SIZES[i];
    const reqs: Req[] = mode === 'decode' ? [[n, 1, 128]] : [[1, n, n]];
    const c = cost(model, reqs);
    const f = floor(c.flops, c.total, roofs);
    const weightsGB = (model.linearParams * 2) / 1e9;
    const W = 600,
        L = 120,
        R = 200,
        H = 112;
    const max = Math.max(f.tMem, f.tComp) * 1.05;
    const X = (t: number) => (t / max) * (W - L - R);
    const bars = [
        { key: 'mem', label: 'move the bytes', t: f.tMem, color: '--q2', what: `${(c.total / 1e9).toFixed(1)} GB at ${roofs.bwGBs} GB/s` },
        { key: 'comp', label: 'do the math', t: f.tComp, color: '--sD', what: `${(c.flops / 1e12).toFixed(2)} TFLOP at ${roofs.tflops} TFLOP/s` },
    ];
    return (
        <Section
            id="idea"
            step="Mental model"
            title="Every step races two clocks: moving bytes and doing math"
            lead={
                <>
                    One forward step has two jobs. The GPU must <b>move</b> the weights (and the KV cache) from its memory (HBM) into its compute
                    units, and it must <b>do the math</b> (multiply and add) on them. Both jobs run at the same time, so the step takes as long as the
                    slower one. Which one is slower depends mostly on one number: how many tokens share the step.
                </>
            }
        >
            <div className="grid2">
                <Card title="The GPU is a kitchen">
                    <ol className="rules">
                        <li>
                            The <b>recipe book</b> is the weights: {weightsGB.toFixed(1)} GB for {short(model.name)}. It lives in the <b>pantry</b>{' '}
                            (HBM). Every step, the whole book is carried past the cooks once, on a belt that moves <b>{roofs.bwGBs} GB per second</b>.
                        </li>
                        <li>
                            The <b>cooks</b> are the tensor cores: <b>{roofs.tflops} trillion operations per second</b>. For every token in the step,
                            each weight is used for 2 operations (one multiply, one add).
                        </li>
                        <li>
                            Cook <b>1 dish</b> (1 token) per step: the book takes {fmtMs((weightsGB * 1e9 * 1000) / (roofs.bwGBs * 1e9))} to pass, the
                            math takes {fmtMs(((2 * model.linearParams) / (roofs.tflops * 1e12)) * 1000)}. The cooks wait almost all the time.
                        </li>
                        <li>
                            Cook <b>about {fmtInt(ridge(roofs))} dishes</b> per step: the math now takes as long as the book. Nobody waits. Past that
                            point every extra dish adds time: now the cooks are the bottleneck.
                        </li>
                    </ol>
                    <Why>
                        <strong>Arithmetic intensity</strong> = math done ÷ bytes moved (FLOPs per byte). With bf16 weights, each weight is 2 bytes
                        and gives 2 FLOPs per token, so the intensity of the weights is about <b>1 FLOP per byte per token</b> in the step. The{' '}
                        <strong>ridge point</strong> is where both clocks tie: {roofs.tflops} TFLOP/s ÷ {roofs.bwGBs} GB/s ≈{' '}
                        <b>{fmtInt(ridge(roofs))} FLOPs per byte</b>, so about {fmtInt(ridge(roofs))} tokens per step.
                    </Why>
                </Card>
                <Card
                    title={`Try it: ${short(model.name)} on ${roofs.name} ${roofs.sheet ? '(datasheet numbers)' : '(measured on this card)'}`}
                    tools={
                        <Segmented
                            label="What shares the step"
                            value={mode}
                            onChange={setMode}
                            options={[
                                { id: 'decode', label: 'B decodes' },
                                { id: 'prefill', label: 'one prompt' },
                            ]}
                        />
                    }
                >
                    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Time to move the bytes against time to do the math">
                        {bars.map((b, k) => {
                            const y = 14 + k * 46;
                            const wins = b.t >= Math.max(f.tMem, f.tComp);
                            return (
                                <g key={b.key}>
                                    <text x={L - 10} y={y + 15} textAnchor="end" className="rowlabel">
                                        {b.label}
                                    </text>
                                    <path
                                        d={barPath(L, y, X(b.t), 22)}
                                        style={{ fill: `var(${b.color})`, transition: 'd 0.25s' }}
                                        opacity={wins ? 1 : 0.35}
                                    />
                                    <text x={L + X(b.t) + 8} y={y + 11} className="value">
                                        {fmtMs(b.t * 1000)}
                                        {wins ? ' ← sets the step time' : ''}
                                    </text>
                                    <text x={L + X(b.t) + 8} y={y + 25} className="tiny muted">
                                        {b.what}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                    <div className="range-row">
                        <span className="sub">
                            {mode === 'decode' ? 'requests in the step (1 token each, 128 tokens of KV each)' : 'prompt tokens'}
                        </span>
                        <input
                            type="range"
                            min={0}
                            max={SIZES.length - 1}
                            value={i}
                            onChange={(e) => setI(+e.target.value)}
                            aria-label="Tokens in the step"
                        />
                        <span className="mono">{fmtInt(n)}</span>
                    </div>
                    <div className="readout">
                        <Counter label="tokens in the step" value={fmtInt(c.tokens)} />
                        <Counter label="FLOPs per byte" value={c.intensity.toFixed(c.intensity < 10 ? 1 : 0)} />
                        <Counter
                            label="step time, at least"
                            value={fmtMs(f.t * 1000)}
                            note={<span className="note">{f.bound === 'compute' ? 'compute-bound' : 'bandwidth-bound'}</span>}
                        />
                        <Counter label="tokens per second, at most" value={fmtTokS(c.tokens / f.t)} />
                    </div>
                    {mode === 'decode' && n >= 64 && (
                        <p className="note">
                            The bytes now include {(c.bytes.kv / 1e9).toFixed(1)} GB of KV cache: every request reads its own history. Batching shares
                            the weights, not the KV, so decode reaches the ridge later than a prompt of the same size.
                        </p>
                    )}
                </Card>
            </div>
            <Takeaway>
                Decode gives each request just 1 token per step, so a lonely request leaves the cooks idle. That is why vLLM puts many requests into
                one step (continuous batching, Lab 03): they all share the same pass of the recipe book. A prompt brings hundreds of tokens at once,
                so prefill is already past the ridge on its own.
            </Takeaway>
        </Section>
    );
}
