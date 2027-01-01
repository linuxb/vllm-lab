// Step 3: a decode step has idle tensor cores, so a small prompt chunk can ride along cheaply.
// Measured: 32 decodes + P prompt tokens in one step, against the same work as two separate steps.
import { useState } from 'react';
import { LineChart } from '../../components/LineChart.tsx';
import { Card, Counter, Section, Takeaway, Why, Zh } from '../../components/ui.tsx';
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
            <Section
                id="mix"
                step="3 Riding along"
                title="A prompt chunk can ride along with the decodes"
                zh="一小块 prompt 可以搭 decode 的顺风车"
                source="measured"
            >
                <p className="note">
                    No GPU measurements yet: measure this lab on a GPU (./lab 04 --source NAME, runner aws).
                    <Zh>还没有 GPU 实测数据：请在 GPU 上运行这个 Lab（./lab 04 --source NAME，runner 为 aws）。</Zh>
                </p>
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
            zh="小块 prompt 搭 decode 的顺风车很便宜，大块就不行"
            source="measured"
            lead={
                <>
                    Step 1 showed that 32 decodes leave most of the tensor cores idle. So what if the same step also computes part of a new prompt? We
                    timed <b>32 decodes (512 tokens of history each) plus a fresh prompt chunk of P tokens</b> in one step, and the same work as two
                    steps: the 32 decodes alone, then the prompt alone. This is what vLLM does every step with chunked prefill: running decodes go
                    first, and the rest of the token budget is filled with prompt tokens (Lab 03, the chunked scenario).
                    <Zh>
                        第 1 节说明，32 个 decode 会让大部分 tensor core 闲着。那么同一步里顺便算一段新 prompt 会怎样？我们给两种做法计时：
                        <b>32 个 decode（各有 512 个 token 的历史）加一段 P 个 token 的新 prompt</b> 放在同一步；同样的工作分成两步，先单独跑 32 个
                        decode，再单独跑 prompt。开启分块 prefill 后，vLLM 每一步都在这样做：正在跑的 decode 优先，剩下的 token 预算用 prompt
                        填满（Lab 03 的 chunked 场景）。
                    </Zh>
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
                <Zh>
                    <strong>为什么小块能省时间：</strong>分两步要把全部权重读两遍，混在一步只读一遍，而小块的数学藏在等显存的时间里。
                    <strong>为什么后来不省了：</strong>一步过了拐点，每个 prompt token 无论搭不搭车，都要付自己的数学时间，没有东西可以分摊了。
                    {worse.length > 0 && (
                        <>
                            在这张卡上，混入 {worse.map((x) => fmtInt(x)).join('、')} 个 token 的小块，甚至比分成两步还慢（加上{' '}
                            <code>--profile-dir</code> 重跑 bench，可以看到是哪个 kernel 造成的）。
                        </>
                    )}
                    <strong>而且对 decode 来说从来不是免费的：</strong>32 个请求都要等整个混合步骤结束，才能拿到下一个 token。
                </Zh>
            </Why>
            <Takeaway>
                So chunked prefill is not mainly a trick to save GPU time. Its real job is latency: running requests keep getting a token every step
                while a long prompt is read in pieces. <code>max_num_batched_tokens</code> sets the size of the pieces. Small: short steps and smooth
                decodes, but the new request waits longer for its first token (TTFT). Large: the prompt finishes in fewer steps, but each of those
                steps delays the next token of every running request (TPOT). Lab 05 turns this knob and measures both.
                <Zh>
                    所以分块 prefill 主要不是为了省 GPU 时间，它真正的作用在延迟上：长 prompt 一段段读的时候，正在跑的请求每步仍然能拿到 token。
                    <code>max_num_batched_tokens</code> 决定每段多大。调小：每步短、decode 平稳，但新请求要等更久才有第一个
                    token（TTFT）。调大：prompt 用更少的步数读完，但每一步都会推迟所有正在跑的请求的下一个 token（TPOT）。Lab 05
                    会拧这个旋钮，把两者都测出来。
                </Zh>
            </Takeaway>
        </Section>
    );
}
