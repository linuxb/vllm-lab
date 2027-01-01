// Step 1: measured forward time against the number of tokens in the step, for decode batches
// (short and long histories) and single prompts, next to the roofline floor of each shape.
import { useState } from 'react';
import { LineChart, type LineSeries } from '../../components/LineChart.tsx';
import type { TipRow } from '../../components/Tooltip.tsx';
import { Card, Counter, Section, Segmented, Takeaway, Why, Zh } from '../../components/ui.tsx';
import { fmtInt, fmtMs, fmtTokS, fmtX } from '../../lib/format.ts';
import { floor, measuredS, type Roofs } from './model.ts';
import { short, SWEEPS, type Lab04Data, type ModelShape, type StepRow, type SweepId } from './types.ts';

type Metric = 'time' | 'tput';
const SHOWN: SweepId[] = ['decode128', 'decode2048', 'prefill'];
const X_TICKS = [1, 4, 16, 64, 256, 1024, 4096];

export function TokensStep({ data, model, roofs }: { data: Lab04Data; model: ModelShape; roofs: Roofs }) {
    const [metric, setMetric] = useState<Metric>('time');
    const [withFloor, setWithFloor] = useState<'no' | 'yes'>('no');
    const [sel, setSel] = useState(64);
    const roof = roofs.measured ?? roofs;
    const t = (r: StepRow) => measuredS(data, model.name, r);
    const y = (r: StepRow, s: number) => (metric === 'time' ? s * 1000 : r.tokens / s);
    const fmtY = (v: number) => (metric === 'time' ? fmtMs(v) : fmtTokS(v));
    const has = model.sweeps.decode128.some((r) => t(r) !== undefined);
    const series: LineSeries[] = [];
    for (const id of SHOWN) {
        const rows = model.sweeps[id];
        if (has)
            series.push({
                key: id,
                label: SWEEPS[id].short,
                color: SWEEPS[id].color,
                dots: true,
                points: rows.filter((r) => t(r) !== undefined).map((r) => ({ x: r.x, y: y(r, t(r)!) })),
            });
        if (withFloor === 'yes' || !has)
            series.push({
                key: `${id}-floor`,
                label: `${SWEEPS[id].short} floor`,
                color: SWEEPS[id].color,
                dashed: true,
                points: rows.map((r) => ({ x: r.x, y: y(r, floor(r.flops, r.flops / r.intensity, roof).t) })),
            });
    }
    const at = (id: SweepId, x: number) => model.sweeps[id].find((r) => r.x === x);
    const tip = (x: number) => {
        const rows: TipRow[] = [];
        for (const id of SHOWN) {
            const r = at(id, x);
            if (!r) continue;
            const s = t(r);
            const f = floor(r.flops, r.flops / r.intensity, roof);
            rows.push({
                value: s !== undefined ? fmtY(y(r, s)) : '—',
                label: `${SWEEPS[id].short}${s !== undefined ? ` · ${fmtX(f.t ? s / f.t : 1)} the floor, ${f.bound}-bound` : ''}`,
                color: SWEEPS[id].color,
            });
        }
        return { title: `${fmtInt(x)} tokens in the step`, rows };
    };
    // The headline numbers, read off the measured points.
    const ms = (id: SweepId, x: number) => {
        const r = at(id, x);
        return r ? t(r) : undefined;
    };
    const d1 = ms('decode128', 1),
        d64 = ms('decode128', 64),
        d256 = ms('decode128', 256),
        l1 = ms('decode2048', 1),
        l32 = ms('decode2048', 32),
        p16 = ms('prefill', 16),
        p8k = ms('prefill', 8192);
    return (
        <Section
            id="tokens"
            step="1 Tokens per step"
            title="Measured: until a few hundred tokens, more tokens in a step are almost free"
            zh="实测：几百个 token 以内，一步里多放 token 几乎是免费的"
            source="measured"
            lead={
                <>
                    Each dot is one real forward step of {short(model.name)} on {roofs.name}, timed by vLLM's own <code>vllm bench forward</code>. The
                    x axis is the number of tokens the step computes. <b>Decode</b>: B requests, 1 new token each, with a short history (128 tokens of
                    KV each) or a long one (2048). <b>Prefill</b>: one fresh prompt of T tokens. Switch on “with floor” for dashed lines: the roofline
                    floor, the slower of “move the bytes” and “do the math” at this GPU's measured speeds.
                    <Zh>
                        每个点都是 {short(model.name)} 在 {roofs.name} 上真实的一步前向计算，由 vLLM 自己的 <code>vllm bench forward</code>{' '}
                        计时。横轴是这一步计算的 token 数。<b>Decode</b>：B 个请求，每个 1 个新 token，历史有短的（各 128 个 token 的
                        KV）和长的（2048）。<b>Prefill</b>：一个 T 个 token 的全新 prompt。打开 “with floor”
                        会看到虚线，也就是屋顶线给出的最短用时：按这张 GPU 实测的速度，“搬字节”和“做数学”中较慢的那个。
                    </Zh>
                </>
            }
        >
            <Card
                title={metric === 'time' ? 'Time of one forward step (log scale)' : 'Tokens computed per second (log scale)'}
                tools={
                    <>
                        <Segmented
                            label="Metric"
                            value={metric}
                            onChange={setMetric}
                            options={[
                                { id: 'time', label: 'step time' },
                                { id: 'tput', label: 'tokens/s' },
                            ]}
                        />
                        {has && (
                            <Segmented
                                label="Floor"
                                value={withFloor}
                                onChange={setWithFloor}
                                options={[
                                    { id: 'yes', label: 'with floor' },
                                    { id: 'no', label: 'measured only' },
                                ]}
                            />
                        )}
                    </>
                }
                table={{
                    headers: ['shape', 'tokens', 'measured', 'floor', 'bound', 'FLOPs/byte'],
                    rows: SHOWN.flatMap((id) =>
                        model.sweeps[id].map((r) => {
                            const f = floor(r.flops, r.flops / r.intensity, roof);
                            const s = t(r);
                            return [r.case, r.tokens, s !== undefined ? fmtMs(s * 1000) : '—', fmtMs(f.t * 1000), f.bound, r.intensity.toFixed(0)];
                        }),
                    ),
                }}
            >
                <LineChart
                    series={series}
                    ariaLabel="Forward step time against tokens in the step"
                    xLabel="tokens in the step (batch size for decode, prompt length for prefill)"
                    xLog
                    yLog
                    xTicks={X_TICKS}
                    xFormat={(v) => fmtInt(v)}
                    yFormat={fmtY}
                    selectedX={sel}
                    onSelectX={setSel}
                    tip={tip}
                />
                {!has && (
                    <p className="note">
                        No GPU measurements yet: measure this lab on a GPU (./lab 04 --source NAME, runner aws). Only the floors are drawn.
                        <Zh>还没有 GPU 实测数据：请在 GPU 上运行这个 Lab（./lab 04 --source NAME，runner 为 aws）。现在只画了理论最短用时。</Zh>
                    </p>
                )}
                {d1 !== undefined && d64 !== undefined && d256 !== undefined && p16 !== undefined && p8k !== undefined && (
                    <div className="readout">
                        <Counter
                            label="decode, 1 → 64 requests"
                            value={`time ${fmtX(d64 / d1)}`}
                            note={<span className="note">throughput {fmtX((64 * d1) / d64)}</span>}
                        />
                        <Counter
                            label="decode, 1 → 256 requests"
                            value={`time ${fmtX(d256 / d1)}`}
                            note={<span className="note">throughput {fmtX((256 * d1) / d256)}</span>}
                        />
                        {l1 !== undefined && l32 !== undefined && (
                            <Counter
                                label="long history, 1 → 32 requests"
                                value={`time ${fmtX(l32 / l1)}`}
                                note={<span className="note">KV read grows with every request</span>}
                            />
                        )}
                        <Counter
                            label="16-token prompt vs 1 decode"
                            value={`time ${fmtX(p16 / d1)}`}
                            note={
                                <span className="note">
                                    {fmtMs(p16 * 1000)} vs {fmtMs(d1 * 1000)}
                                </span>
                            }
                        />
                        <Counter
                            label="prefill speed, 8192 tokens"
                            value={fmtTokS(8192 / p8k)}
                            note={<span className="note">{fmtTokS(1 / d1)} for a lonely decode</span>}
                        />
                    </div>
                )}
            </Card>
            <Why>
                <strong>Read the flat part first.</strong> Left of a few hundred tokens the step time barely moves: the step is waiting for the
                weights to arrive, and extra tokens only use cooks that were idle anyway. That is why throughput grows almost in step with the batch
                size. Then the lines bend up: the step is now waiting for the math, and every extra token costs its own time.{' '}
                <strong>The long-history decode bends up early</strong> because each request also reads its own KV cache, and that read is not shared:
                at 2048 tokens of history one request's KV is {((2048 * model.kvBytesPerToken) / 1e9).toFixed(2)} GB, so 32 requests read more KV than
                weights.
                <Zh>
                    <strong>先看平的那一段。</strong>几百个 token 以内，一步的用时几乎不动：它在等权重送到，多出来的 token
                    用的是本来就闲着的厨师。所以吞吐量几乎和 batch 大小同步增长。之后线开始往上弯：这一步改为等数学，每多一个 token 都要付自己的时间。
                    <strong>长历史的 decode 弯得更早</strong>，因为每个请求还要读自己的 KV cache，而这部分没法共享：历史有 2048 个 token
                    时，一个请求的 KV 是 {((2048 * model.kvBytesPerToken) / 1e9).toFixed(2)} GB，32 个请求读的 KV 比权重还多。
                </Zh>
            </Why>
            <Takeaway>
                For decode, batching is the cheapest throughput you can buy, as long as the histories are short. For prefill there is nothing to win
                from batching: one prompt is already past the ridge. This is the reason behind the knobs of Lab 05: how many tokens a step may hold
                (max_num_batched_tokens) decides how long a step takes, and so how long every running request waits for its next token.
                <Zh>
                    对 decode 来说，只要历史不长，攒批就是最便宜的吞吐量。对 prefill 来说，攒批没有好处：一个 prompt 就已经过了拐点。这就是 Lab 05
                    那些旋钮背后的道理：一步最多放多少 token（max_num_batched_tokens），决定一步要多久，也就决定每个正在跑的请求要等多久才有下一个
                    token。
                </Zh>
            </Takeaway>
        </Section>
    );
}
