// Step 2: every measured step on the roofline chart: x = FLOPs per byte, y = achieved TFLOP/s,
// under the datasheet roof and the roof this GPU really reaches (a big matmul and a big copy).
import { Card, Counter, Legend, Section, Takeaway, Why, Zh } from '../../components/ui.tsx';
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
            zh="一张图看所有步骤：每个字节做多少数学，做得多快"
            source="measured"
            lead={
                <>
                    The roofline chart puts each step at its <b>arithmetic intensity</b> (x: FLOPs per byte moved) and the speed it reached (y:
                    TFLOP/s). No step can go above the roof: on the left the roof slants up, because there the speed is “bytes per second × FLOPs per
                    byte”; on the right it is flat, because the tensor cores cannot go faster. The two parts meet at the ridge point.
                    <Zh>
                        屋顶线图把每一步放在它的<b>算术强度</b>
                        （横轴：每搬一个字节做多少次运算）和达到的速度（纵轴：TFLOP/s）上。没有哪一步能越过屋顶：左边的屋顶是斜的，因为那里的速度等于“每秒字节数
                        × 每字节运算数”；右边是平的，因为 tensor core 不可能更快。两段相交的地方就是拐点。
                    </Zh>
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
                        No GPU measurements yet: measure this lab on a GPU (./lab 04 --source NAME, runner aws) to place the steps on the chart.
                        <Zh>还没有 GPU 实测数据：请在 GPU 上运行这个 Lab（./lab 04 --source NAME，runner 为 aws）。有了数据，步骤才能画到图上。</Zh>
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
                <Zh>
                    <strong>从左到右跟着每种颜色看。</strong>蓝色（短历史 decode）随着 batch
                    变大，沿着斜屋顶往上爬：每多一个请求，数学增加而字节几乎不变，所以点同时往右、往上走。紫色（长历史
                    decode）几乎不往右走：每个新请求都带来自己的 KV，字节和数学一起涨。橙色（prefill）从小 batch decode 的位置起步，几百个 token
                    后就撞上平屋顶。<strong>为什么点都在屋顶下面？</strong>一次前向计算不只是一个大矩阵乘法，还有注意力、归一化、旋转位置编码和很多小
                    kernel；而且这个 bench 没用 torch.compile，否则其中一些会被合并。实线屋顶是这张卡做普通 bf16 矩阵乘法和普通复制能达到的速度；
                    {roofs.sheet
                        ? '规格书的屋顶假设频率全开，而功耗到顶的卡在大量数学下维持不住（见上面的 “The GPU” 一节）。'
                        : '这张卡没有公开的规格书，所以没画规格书屋顶。'}
                </Zh>
            </Why>
            <Takeaway>
                The roofline tells you what kind of fix can help. A step on the slanted part gets faster only with fewer bytes: smaller weights (fp8,
                int4), a smaller KV cache (fp8 KV, fewer KV heads), or more tokens sharing the bytes (bigger batches). A step on the flat part gets
                faster only with less math or a faster GPU. Making a decode kernel compute faster does nothing while the step waits for memory.
                <Zh>
                    屋顶线告诉你哪类优化有用。落在斜坡上的步骤，只有减少字节才会变快：更小的权重（fp8、int4）、更小的 KV cache（fp8 KV、更少的 KV
                    头），或者让更多 token 分摊这些字节（更大的 batch）。落在平顶上的步骤，只有减少数学或者换更快的 GPU
                    才会变快。一步还在等显存的时候，把 decode 的 kernel 算得更快毫无用处。
                </Zh>
            </Takeaway>
        </Section>
    );
}
