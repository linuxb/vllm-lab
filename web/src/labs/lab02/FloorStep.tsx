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
            lead={
                <>
                    In decode, each request computes just 1 token per step, but the GPU still has to read <b>all the weights</b> and the{' '}
                    <b>whole KV history</b> of the request from GPU memory (HBM) into its compute units. The read speed is the memory bandwidth, so a
                    step takes at least <code>(weights + Σ KV) ÷ bandwidth</code>. Put more requests into the same step and the weights are read once
                    and shared, so throughput goes up. These are estimated ceilings, not measurements.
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
                        </p>
                    </>
                ) : (
                    <p className="bad-note">This setup cannot even hold the weights. Pick another GPU or quantize the weights.</p>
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
            </Why>
            <Takeaway>
                {L.g.tflops === null
                    ? 'This M2 Max runs the vLLM CPU backend. It has no tensor cores, so its compute ceiling is far below a GPU, and only the bandwidth ceiling is drawn here. To see real GPU curves you need a GPU machine (see the compute plan on the home page).'
                    : 'This curve answers “how do I keep the GPU busy?”: as long as TPOT stays acceptable, put as many requests as you can into each step. The scheduler (Lab 03) and the size of the KV pool (this page) together decide how big the batch can get.'}
            </Takeaway>
        </Section>
    );
}
