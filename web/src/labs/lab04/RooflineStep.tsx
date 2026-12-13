// Step 2: every measured step on the roofline chart: x = FLOPs per byte, y = achieved TFLOP/s,
// under the datasheet roof and the roof this GPU really reaches (a big matmul and a big copy).
import { Card, Counter, Legend, Section, Takeaway, Why } from '../../components/ui.tsx';
import { fmtInt, fmtMs } from '../../lib/format.ts';
import { measuredS, ridge, type Roofs } from './model.ts';
import { RooflineChart, type Roof, type RoofSeries } from './RooflineChart.tsx';
import { short, SWEEPS, type Lab04Data, type ModelShape, type SweepId } from './types.ts';

const ORDER: SweepId[] = ['decode128', 'decode2048', 'mix', 'prefill'];
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function RooflineStep({ data, model, roofs }: { data: Lab04Data; model: ModelShape; roofs: Roofs }) {
    const real = roofs.measured;
    const roofList: Roof[] = [
        ...(real ? [{ key: 'real', label: `this ${roofs.name.replace('NVIDIA ', '')}`, tflops: real.tflops, bwGBs: real.bwGBs }] : []),
        ...(roofs.sheet ? [{ key: 'sheet', label: 'datasheet', tflops: roofs.tflops, bwGBs: roofs.bwGBs, dashed: true }] : []),
    ];
    const top = real ?? roofs;
    const roofAt = (x: number) => Math.min(top.tflops, (top.bwGBs * x) / 1000);
    const points = ORDER.map((id) => ({
        id,
        rows: model.sweeps[id].flatMap((r) => {
            const s = measuredS(data, model.name, r);
            return s === undefined ? [] : [{ r, s, tflops: r.flops / s / 1e12, gbs: r.flops / r.intensity / s / 1e9 }];
        }),
    }));
    const series: RoofSeries[] = points.map(({ id, rows }) => ({
        key: id,
        label: SWEEPS[id].label,
        color: SWEEPS[id].color,
        points: rows.map(({ r, s, tflops, gbs }) => ({
            x: r.intensity,
            y: tflops,
            tip: {
                title: `${SWEEPS[id].short}: ${r.case}`,
                rows: [
                    { value: `${tflops.toFixed(tflops < 10 ? 2 : 1)} TFLOP/s`, label: 'math done', color: SWEEPS[id].color },
                    { value: `${fmtInt(gbs)} GB/s`, label: 'bytes moved' },
                    { value: r.intensity.toFixed(r.intensity < 10 ? 1 : 0), label: 'FLOPs per byte' },
                    { value: fmtMs(s * 1000), label: `measured, ${fmtInt(r.tokens)} tokens` },
                    { value: pct(tflops / roofAt(r.intensity)), label: 'of the roof above it' },
                ],
            },
        })),
    }));
    const has = series.some((s) => s.points.length);
    const best = (id: SweepId, f: (p: { tflops: number; gbs: number; r: { intensity: number } }) => number) =>
        Math.max(0, ...points.find((p) => p.id === id)!.rows.map(f));
    return (
        <Section
            id="roofline"
            step="2 The roofline"
            title="One picture for every step: how much math per byte, how fast"
            source="measured"
            lead={
                <>
                    The roofline chart puts each step at its <b>arithmetic intensity</b> (x: FLOPs per byte moved) and the speed it reached (y:
                    TFLOP/s). No step can go above the roof: on the left the roof slants up, because there the speed is “bytes per second × FLOPs per
                    byte”; on the right it is flat, because the tensor cores cannot go faster. The two parts meet at the ridge point.
                </>
            }
        >
            <Card
                title={`${short(model.name)}: every measured step on the roofline`}
                table={{
                    headers: ['shape', 'FLOPs/byte', 'TFLOP/s', 'GB/s', 'of roof'],
                    rows: points.flatMap(({ id, rows }) =>
                        rows.map(({ r, tflops, gbs }) => [
                            `${SWEEPS[id].short}: ${r.case}`,
                            r.intensity.toFixed(1),
                            tflops.toFixed(1),
                            fmtInt(gbs),
                            pct(tflops / roofAt(r.intensity)),
                        ]),
                    ),
                }}
            >
                {has ? (
                    <>
                        <RooflineChart roofs={roofList} series={series} />
                        <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
                        <div className="readout">
                            {real && roofs.sheet && (
                                <Counter
                                    label="this GPU vs its datasheet"
                                    value={`${pct(real.tflops / roofs.tflops)} · ${pct(real.bwGBs / roofs.bwGBs)}`}
                                    note={<span className="note">math roof · memory roof</span>}
                                />
                            )}
                            {real && <Counter label="real ridge point" value={`${fmtInt(ridge(real))} FLOPs/byte`} />}
                            <Counter
                                label="best decode, of memory roof"
                                value={pct(best('decode128', (p) => p.gbs) / top.bwGBs)}
                                note={<span className="note">bytes moved ÷ the copy speed</span>}
                            />
                            <Counter
                                label="best prefill, of math roof"
                                value={pct(best('prefill', (p) => p.tflops) / top.tflops)}
                                note={<span className="note">FLOPs done ÷ the matmul speed</span>}
                            />
                        </div>
                    </>
                ) : (
                    <p className="note">
                        No GPU measurements yet: measure this lab on a GPU (./lab 04 --source NAME, runner ecs) to place the steps on the chart.
                    </p>
                )}
            </Card>
            <Why>
                <strong>Follow each color from left to right.</strong> Blue (short-history decode) climbs the slanted roof as the batch grows: every
                extra request adds math but almost no bytes, so the dots move right and up together. Violet (long-history decode) hardly moves right:
                each extra request brings its own KV, so bytes grow as fast as math. Orange (prefill) starts where a small decode batch is and runs
                into the flat roof after a few hundred tokens. <strong>Why do the dots stay below the roof?</strong> A forward is not one big matmul:
                it has attention, norms, rotary embeddings and many small kernels, and this benchmark runs without torch.compile, which would fuse
                some of them. The solid roof is what a plain bf16 matmul and a plain copy reach on this card;{' '}
                {roofs.sheet
                    ? ' the datasheet roof assumes full clocks, which a card at its power limit cannot hold under heavy math (see “The GPU” above).'
                    : ' this card has no public datasheet, so no datasheet roof is drawn.'}
            </Why>
            <Takeaway>
                The roofline tells you what kind of fix can help. A step on the slanted part gets faster only with fewer bytes: smaller weights (fp8,
                int4), a smaller KV cache (fp8 KV, fewer KV heads), or more tokens sharing the bytes (bigger batches). A step on the flat part gets
                faster only with less math or a faster GPU. Making a decode kernel compute faster does nothing while the step waits for memory.
            </Takeaway>
        </Section>
    );
}
