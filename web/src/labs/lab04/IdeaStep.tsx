// The idea: a step runs two clocks at once, moving bytes from HBM and doing the math, and takes as
// long as the slower one. The number of tokens sharing the step decides which one is slower.
import { useState } from 'react';
import { Card, Counter, Section, Segmented, Takeaway, Why, Zh } from '../../components/ui.tsx';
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
            zh="每一步都有两个钟在赛跑：搬字节和做数学"
            lead={
                <>
                    One forward step has two jobs. The GPU must <b>move</b> the weights (and the KV cache) from its memory (HBM) into its compute
                    units, and it must <b>do the math</b> (multiply and add) on them. Both jobs run at the same time, so the step takes as long as the
                    slower one. Which one is slower depends mostly on one number: how many tokens share the step.
                    <Zh>
                        一步前向计算有两件事要做：GPU 要把权重（和 KV cache）从显存（HBM）<b>搬</b>进计算单元，还要用它们<b>做数学</b>
                        （乘法和加法）。两件事同时进行，所以一步的用时取决于较慢的那件。谁更慢，主要看一个数：这一步有多少 token 一起分摊。
                    </Zh>
                </>
            }
        >
            <div className="grid2">
                <Card title="The GPU is a kitchen" zh="GPU 是一间厨房">
                    <ol className="rules">
                        <li>
                            The <b>recipe book</b> is the weights: {weightsGB.toFixed(1)} GB for {short(model.name)}. It lives in the <b>pantry</b>{' '}
                            (HBM). Every step, the whole book is carried past the cooks once, on a belt that moves <b>{roofs.bwGBs} GB per second</b>.
                            <Zh>
                                <b>菜谱</b>就是权重：{short(model.name)} 有 {weightsGB.toFixed(1)} GB，放在<b>储藏室</b>
                                （HBM）里。每一步，整本菜谱都要从厨师面前过一遍，传送带的速度是<b>每秒 {roofs.bwGBs} GB</b>。
                            </Zh>
                        </li>
                        <li>
                            The <b>cooks</b> are the tensor cores: <b>{roofs.tflops} trillion operations per second</b>. For every token in the step,
                            each weight is used for 2 operations (one multiply, one add).
                            <Zh>
                                <b>厨师</b>是 tensor core：<b>每秒 {roofs.tflops} 万亿次运算</b>。这一步里每个 token，都要用每个权重做 2
                                次运算（一次乘、一次加）。
                            </Zh>
                        </li>
                        <li>
                            Cook <b>1 dish</b> (1 token) per step: the book takes {fmtMs((weightsGB * 1e9 * 1000) / (roofs.bwGBs * 1e9))} to pass, the
                            math takes {fmtMs(((2 * model.linearParams) / (roofs.tflops * 1e12)) * 1000)}. The cooks wait almost all the time.
                            <Zh>
                                每步只做 <b>1 道菜</b>（1 个 token）：菜谱过一遍要 {fmtMs((weightsGB * 1e9 * 1000) / (roofs.bwGBs * 1e9))}，数学只要{' '}
                                {fmtMs(((2 * model.linearParams) / (roofs.tflops * 1e12)) * 1000)}。厨师几乎一直在等。
                            </Zh>
                        </li>
                        <li>
                            Cook <b>about {fmtInt(ridge(roofs))} dishes</b> per step: the math now takes as long as the book. Nobody waits. Past that
                            point every extra dish adds time: now the cooks are the bottleneck.
                            <Zh>
                                每步做<b>大约 {fmtInt(ridge(roofs))} 道菜</b>
                                ：做数学和过菜谱一样久，谁也不用等。再多做，每道菜都要加时间：现在轮到厨师成为瓶颈。
                            </Zh>
                        </li>
                    </ol>
                    <Why>
                        <strong>Arithmetic intensity</strong> = math done ÷ bytes moved (FLOPs per byte). With bf16 weights, each weight is 2 bytes
                        and gives 2 FLOPs per token, so the intensity of the weights is about <b>1 FLOP per byte per token</b> in the step. The{' '}
                        <strong>ridge point</strong> is where both clocks tie: {roofs.tflops} TFLOP/s ÷ {roofs.bwGBs} GB/s ≈{' '}
                        <b>{fmtInt(ridge(roofs))} FLOPs per byte</b>, so about {fmtInt(ridge(roofs))} tokens per step.
                        <Zh>
                            <strong>算术强度</strong> = 做了多少数学 ÷ 搬了多少字节（FLOPs per byte）。bf16 权重每个占 2 字节，给每个 token 做 2
                            次运算，所以权重部分的强度大约是<b>每个 token 每字节 1 次运算</b>。两个钟打平的地方叫<strong>拐点</strong>：{roofs.tflops}{' '}
                            TFLOP/s ÷ {roofs.bwGBs} GB/s ≈ <b>每字节 {fmtInt(ridge(roofs))} 次运算</b>，也就是每步大约 {fmtInt(ridge(roofs))} 个
                            token。
                        </Zh>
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
                            <Zh>
                                现在搬运的字节里还有 {(c.bytes.kv / 1e9).toFixed(1)} GB 的 KV
                                cache：每个请求都要读自己的历史。攒批能分摊权重，分摊不了 KV，所以 decode 比同样大小的 prompt 更晚到达拐点。
                            </Zh>
                        </p>
                    )}
                </Card>
            </div>
            <Takeaway>
                Decode gives each request just 1 token per step, so a lonely request leaves the cooks idle. That is why vLLM puts many requests into
                one step (continuous batching, Lab 03): they all share the same pass of the recipe book. A prompt brings hundreds of tokens at once,
                so prefill is already past the ridge on its own.
                <Zh>
                    decode 每步只给每个请求 1 个 token，所以一个孤零零的请求会让厨师闲着。vLLM 因此把很多请求放进同一步（continuous batching，Lab
                    03），让它们共用同一趟菜谱。而一个 prompt 一次就带来几百个 token，prefill 单靠自己就过了拐点。
                </Zh>
            </Takeaway>
        </Section>
    );
}
