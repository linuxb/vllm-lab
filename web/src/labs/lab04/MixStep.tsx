// Step 3: a decode step has idle tensor cores, so a small prompt chunk can ride along cheaply.
// Measured: 32 decodes + P prompt tokens in one step, against the same work as two separate steps.
import { useState } from 'react';
import { LineChart } from '../../components/LineChart.tsx';
import { Card, Counter, Section, Takeaway, Why } from '../../components/ui.tsx';
import { fmtInt, fmtMs } from '../../lib/format.ts';
import { measuredS } from './model.ts';
import { short, SWEEPS, type Lab04Data, type ModelShape } from './types.ts';

export function MixStep({ data, model }: { data: Lab04Data; model: ModelShape }) {
    const [sel, setSel] = useState(256);
    const t = (id: 'mix' | 'prefill', x: number) => {
        const r = model.sweeps[id].find((row) => row.x === x);
        return r ? measuredS(data, model.name, r) : undefined;
    };
    const decodeOnly = t('mix', 0);
    const ps = model.sweeps.mix.map((r) => r.x).filter((p) => p > 0 && t('mix', p) !== undefined && t('prefill', p) !== undefined);
    if (decodeOnly === undefined || !ps.length)
        return (
            <Section id="mix" step="3 Riding along" title="A prompt chunk can ride along with the decodes" source="measured">
                <p className="note">No GPU measurements yet: measure this lab on a GPU (./lab 04 --source NAME, runner ecs).</p>
            </Section>
        );
    const together = (p: number) => t('mix', p)! * 1000;
    const apart = (p: number) => (decodeOnly + t('prefill', p)!) * 1000;
    const series = [
        { key: 'apart', label: 'apart: two steps', color: SWEEPS.prefill.color, dots: true, points: ps.map((p) => ({ x: p, y: apart(p) })) },
        { key: 'together', label: 'together: one step', color: SWEEPS.mix.color, dots: true, points: ps.map((p) => ({ x: p, y: together(p) })) },
    ];
    const p = ps.includes(sel) ? sel : ps[0];
    const saved = apart(p) - together(p);
    const worse = ps.filter((x) => together(x) > apart(x)); // chunks for which one mixed step costs more than two
    return (
        <Section
            id="mix"
            step="3 Riding along"
            title="A small prompt chunk rides along with the decodes cheaply; a big one does not"
            source="measured"
            lead={
                <>
                    Step 1 showed that 32 decodes leave most of the tensor cores idle. So what if the same step also computes part of a new prompt? We
                    timed <b>32 decodes (512 tokens of history each) plus a fresh prompt chunk of P tokens</b> in one step, and the same work as two
                    steps: the 32 decodes alone, then the prompt alone. This is what vLLM does every step with chunked prefill: running decodes go
                    first, and the rest of the token budget is filled with prompt tokens (Lab 03, the chunked scenario).
                </>
            }
        >
            <Card
                title={`${short(model.name)}: the same work as one step or as two`}
                table={{
                    headers: ['prompt tokens P', 'together (one step)', 'apart (two steps)', 'saved', 'decodes wait longer by'],
                    rows: ps.map((x) => [
                        x,
                        fmtMs(together(x)),
                        fmtMs(apart(x)),
                        fmtMs(apart(x) - together(x)),
                        fmtMs(together(x) - decodeOnly * 1000),
                    ]),
                }}
            >
                <LineChart
                    series={series}
                    ariaLabel="One mixed step against two separate steps"
                    xLabel="prompt tokens added to a step of 32 decodes"
                    xLog
                    yLog
                    xTicks={ps}
                    xFormat={(v) => fmtInt(v)}
                    yFormat={(v) => fmtMs(v)}
                    selectedX={p}
                    onSelectX={setSel}
                    refLines={[{ y: decodeOnly * 1000, label: `32 decodes alone: ${fmtMs(decodeOnly * 1000)}` }]}
                    tip={(x) => ({
                        title: `32 decodes + ${fmtInt(x)} prompt tokens`,
                        rows: [
                            { value: fmtMs(together(x)), label: 'together, one step', color: SWEEPS.mix.color },
                            { value: fmtMs(apart(x)), label: 'apart, two steps', color: SWEEPS.prefill.color },
                            {
                                value: fmtMs(Math.abs(apart(x) - together(x))),
                                label: apart(x) >= together(x) ? 'GPU time saved' : 'extra GPU time from mixing',
                            },
                        ],
                    })}
                />
                <div className="readout">
                    <Counter label={`P = ${fmtInt(p)}: together`} value={fmtMs(together(p))} />
                    <Counter label="apart" value={fmtMs(apart(p))} />
                    <Counter
                        label={saved >= 0 ? 'GPU time saved' : 'extra GPU time from mixing'}
                        value={fmtMs(Math.abs(saved))}
                        note={<span className="note">{Math.round((Math.abs(saved) / apart(p)) * 100)}% of the two steps</span>}
                    />
                    <Counter
                        label="the 32 decodes wait longer by"
                        value={fmtMs(together(p) - decodeOnly * 1000)}
                        note={<span className="note">their next token comes this much later</span>}
                    />
                </div>
            </Card>
            <Why>
                <strong>Why a small chunk saves time:</strong> two steps read all the weights twice, one mixed step reads them once, and a small
                chunk's math hides inside the wait for memory. <strong>Why the saving goes away:</strong> once the step is past the ridge, every
                prompt token costs its own math time whether it rides along or not, so there is nothing left to share.
                {worse.length > 0 && (
                    <>
                        {' '}
                        On this card a mixed step with a {worse.map((x) => fmtInt(x)).join('- or ')}-token chunk is even slower than the two separate
                        steps (rerun the bench with <code>--profile-dir</code> to see which kernel causes that).
                    </>
                )}{' '}
                <strong>And it is never free for the decodes:</strong> all 32 requests wait for the whole mixed step before they get their next token.
            </Why>
            <Takeaway>
                So chunked prefill is not mainly a trick to save GPU time. Its real job is latency: running requests keep getting a token every step
                while a long prompt is read in pieces. <code>max_num_batched_tokens</code> sets the size of the pieces. Small: short steps and smooth
                decodes, but the new request waits longer for its first token (TTFT). Large: the prompt finishes in fewer steps, but each of those
                steps delays the next token of every running request (TPOT). Lab 05 turns this knob and measures both.
            </Takeaway>
        </Section>
    );
}
