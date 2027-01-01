import { useState } from 'react';
import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Card, Section, Segmented, Why, Zh } from '../../components/ui.tsx';
import { useLabData } from '../../lib/api.ts';
import { fmtInt } from '../../lib/format.ts';
import { IdeaStep } from './IdeaStep.tsx';
import { MixStep } from './MixStep.tsx';
import { roofsOf } from './model.ts';
import { RooflineStep } from './RooflineStep.tsx';
import { TokensStep } from './TokensStep.tsx';
import { short, type Lab04Data } from './types.ts';

const NAV = [
    { href: '#gpu', label: 'The GPU' },
    { href: '#idea', label: 'Mental model' },
    { href: '#tokens', label: '1 Tokens per step' },
    { href: '#roofline', label: '2 Roofline' },
    { href: '#mix', label: '3 Riding along' },
    { href: '#source', label: '4 Source' },
];

const SOURCES = [
    [
        'vllm/benchmarks/forward/main.py:117',
        '_make_engine_args(): dummy weights, no torch.compile, no prefix caching; the bench that timed every dot',
        '_make_engine_args()：假权重、不用 torch.compile、不开前缀缓存；每个点都由这个 bench 计时',
    ],
    [
        'vllm/benchmarks/forward/capture.py:99',
        'ForwardBench.run(): one eager warmup, then the forward of exactly this batch captured as a CUDA graph and replayed',
        'ForwardBench.run()：先直接预热一次，再把这个 batch 的前向计算录成 CUDA graph 并重放',
    ],
    [
        'vllm/model_executor/models/qwen3.py:231',
        'Qwen3DecoderLayer.forward(): norm → attention → norm → MLP; the four matmuls counted on this page live in it',
        'Qwen3DecoderLayer.forward()：norm → attention → norm → MLP；这一页数的四个矩阵乘法都在里面',
    ],
    [
        'vllm/model_executor/layers/linear.py:1015',
        'QKVParallelLinear: q, k and v as one matmul (690 MergedColumnParallelLinear does gate and up)',
        'QKVParallelLinear：q、k、v 合成一次矩阵乘法（690 行的 MergedColumnParallelLinear 处理 gate 和 up）',
    ],
    [
        'vllm/v1/attention/backends/flash_attn.py:1201',
        'FlashAttentionImpl.forward(): attention reads every request’s KV from the paged cache; this read is never shared',
        'FlashAttentionImpl.forward()：注意力从分页缓存里读每个请求的 KV，这部分读取永远无法共享',
    ],
    [
        'vllm/v1/core/sched/scheduler.py:718',
        'token_budget = max_num_scheduled_tokens: how many tokens one step may hold, the x axis of step 1',
        'token_budget = max_num_scheduled_tokens：一步最多放多少 token，也就是第 1 节的横轴',
    ],
    [
        'vllm/config/scheduler.py:41',
        'DEFAULT_MAX_NUM_BATCHED_TOKENS (engine/arg_utils.py:2957 picks the real default per usage context and GPU)',
        'DEFAULT_MAX_NUM_BATCHED_TOKENS（真正的默认值由 engine/arg_utils.py:2957 按用途和 GPU 选择）',
    ],
];

const QUESTIONS = [
    [
        'An fp8 KV cache halves the KV bytes. Which color on the roofline moves the most, and which barely moves?',
        'fp8 KV cache 让 KV 字节减半。屋顶线图上哪种颜色移动最多，哪种几乎不动？',
    ],
    [
        'With fp8 weights the weight bytes halve too. Where does the ridge go in “tokens per step”? Is that good or bad for decode?',
        '换成 fp8 权重，权重字节也减半。以“每步 token 数”来看，拐点会移到哪里？对 decode 是好是坏？',
    ],
    [
        'An H100 has about 8× the math and 5.6× the bandwidth of an A10. Is its ridge point higher or lower? What does that mean for the batch size you need?',
        'H100 的算力大约是 A10 的 8 倍，带宽是 5.6 倍。它的拐点更高还是更低？这对你需要的 batch 大小意味着什么？',
    ],
    [
        'Speculative decoding verifies 4 draft tokens per request in one step. Which point of step 1 does a 32-request verify step look like?',
        '投机解码在一步里为每个请求验证 4 个草稿 token。32 个请求的验证步骤，像第 1 节里的哪个点？',
    ],
];

export default function Lab04Page() {
    const { res, error, reload } = useLabData<Lab04Data>('04');
    const [pick, setPick] = useState('Qwen/Qwen3-4B');
    if (!res) return <LabLoading id="04" error={error} />;
    const d = res.data;
    const model = d.models.find((m) => m.name === pick) ?? d.models[0];
    const roofs = roofsOf(d.gpu);
    const g = d.gpu;
    return (
        <LabShell
            id="04"
            title="Lab04 · Roofline: why batching pays"
            zh="屋顶线模型：为什么攒批划算"
            lead={
                <>
                    A forward step must move bytes (weights and KV cache) and do math, and it waits for the slower of the two. This page counts both
                    for real step shapes, then times those same steps on a GPU with vLLM's own <code>vllm bench forward</code>: decode is limited by
                    memory bandwidth, prefill by compute, and batching is how decode climbs from one to the other.
                    <Zh>
                        一步前向计算既要搬字节（权重和 KV cache），又要做数学，用时取决于较慢的那个。这一页先为真实的步骤形状数清两者，再用 vLLM
                        自己的 <code>vllm bench forward</code> 在 GPU 上给同样的步骤计时：decode 受显存带宽限制，prefill 受算力限制，而攒批就是 decode
                        从前者爬向后者的办法。
                    </Zh>
                </>
            }
            nav={NAV}
            res={res}
            chips={[
                g ? `${g.name.replace('NVIDIA ', '')} · ${g.matmulTflops} TFLOP/s · ${fmtInt(g.copyGBs)} GB/s measured` : 'No GPU run yet',
                `${d.models.length} models, ${Object.values(model.sweeps).reduce((n, s) => n + s.length, 0)} step shapes each`,
            ]}
            onReload={reload}
        >
            <Section
                id="gpu"
                step="The GPU"
                title={g ? `Measured on ${g.name}` : 'No GPU measurements yet'}
                source="gpu"
                zh={g ? '在这张 GPU 上实测' : '还没有 GPU 实测数据'}
                lead={
                    g ? (
                        <>
                            All dots on this page come from one GPU run. First the probe measures the two roofs of this card with plain PyTorch, then
                            it times every step shape with vLLM.
                            <Zh>
                                这一页所有的点都来自同一次 GPU 运行。探针先用普通的 PyTorch 量出这张卡的两个“屋顶”，再用 vLLM 给每种步骤形状计时。
                            </Zh>
                        </>
                    ) : (
                        <>
                            The counting part runs anywhere. To get the dots, measure on a GPU: ./lab 04 --source NAME with a data source whose runner
                            is aws.<Zh>计数的部分在哪里都能跑。想得到实测的点，要在 GPU 上测：./lab 04 --source NAME，数据源的 runner 要是 aws。</Zh>
                        </>
                    )
                }
            >
                <div className="grid2">
                    <Card title="The two roofs of this card" zh="这张卡的两个屋顶">
                        <table>
                            <tbody>
                                <tr>
                                    <td>math (bf16 tensor cores)</td>
                                    <td>
                                        {g ? (
                                            <>
                                                <b>{g.matmulTflops} TFLOP/s</b> measured (an 8192 × 8192 matmul) ·{' '}
                                            </>
                                        ) : null}
                                        {roofs.sheet ? `${roofs.tflops} TFLOP/s datasheet` : 'no public datasheet'}
                                    </td>
                                </tr>
                                <tr>
                                    <td>memory bandwidth</td>
                                    <td>
                                        {g ? (
                                            <>
                                                <b>{fmtInt(g.copyGBs)} GB/s</b> measured (copying 1 GiB) ·{' '}
                                            </>
                                        ) : null}
                                        {roofs.sheet ? `${roofs.bwGBs} GB/s datasheet` : 'no public datasheet'}
                                    </td>
                                </tr>
                                {g && (
                                    <tr>
                                        <td>memory, SMs</td>
                                        <td>
                                            {g.memGiB} GiB, {g.sms} SMs
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                        <p className="note">
                            The measured roofs are what a plain matmul and a plain copy reach. Real model steps land below them, and the gap is part
                            of the story.
                            <Zh>实测的屋顶，是普通矩阵乘法和普通复制能达到的速度。真实的模型步骤会落在它们下面，这段差距也是故事的一部分。</Zh>
                        </p>
                    </Card>
                    <Card title="How the steps were timed" zh="步骤是怎样计时的">
                        {g ? (
                            <table>
                                <tbody>
                                    <tr>
                                        <td>method</td>
                                        <td>{g.bench}</td>
                                    </tr>
                                    <tr>
                                        <td>runtime</td>
                                        <td>
                                            vLLM {g.vllm} · PyTorch {g.torch} · CUDA {g.cuda}
                                        </td>
                                    </tr>
                                    {d.machine?.aws && (
                                        <tr>
                                            <td>machine</td>
                                            <td>
                                                AWS · source <code>{d.machine.aws.source_commit.slice(0, 12)}</code>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        ) : (
                            <p>No GPU run yet.</p>
                        )}
                        <p className="note">
                            Dummy weights give the same timing as real ones for a dense model: the same shapes, the same kernels, the same bytes. Only
                            the logits (lm_head) and sampling are left out of each step.
                            <Zh>
                                对稠密模型来说，假权重和真权重的用时一样：形状相同、kernel 相同、字节数相同。每一步只省略了 logits（lm_head）和采样。
                            </Zh>
                        </p>
                    </Card>
                </div>
                {roofs.sheet && g?.matmulClockMHz && g.maxClockMHz && g.powerLimitW && (
                    <Why>
                        <strong>Why this card stays below its datasheet.</strong> <b>Math:</b> the datasheet's {roofs.tflops} TFLOP/s assumes the
                        boost clock, {fmtInt(g.maxClockMHz)} MHz. During the matmul the card drew {g.matmulPowerW} W against its {g.powerLimitW} W
                        limit, the power-cap slowdown was on in {Math.round((g.powerCapped ?? 0) * 100)}% of the samples, and the clock fell to about{' '}
                        {fmtInt(g.matmulClockMHz)} MHz. At that clock the most it can do is about{' '}
                        {Math.round((roofs.tflops * g.matmulClockMHz) / g.maxClockMHz)} TFLOP/s, and the matmul reached{' '}
                        {Math.round((g.matmulTflops / ((roofs.tflops * g.matmulClockMHz) / g.maxClockMHz)) * 100)}% of that: the card is not slow, it
                        is short of power. <b>Memory:</b> the datasheet's {roofs.bwGBs} GB/s is the raw speed of the wires. Real DRAM also spends time
                        refreshing and opening rows
                        {g.ecc
                            ? `, and ECC is on: 1/16 of the memory holds check bits (most of why PyTorch sees ${g.memGiB} GiB, not 24), and those bits travel on the same bus`
                            : ''}
                        .{' '}
                        {g.readGBs
                            ? `Only reading reaches ${fmtInt(g.readGBs)} GB/s (${Math.round((g.readGBs / roofs.bwGBs) * 100)}%); a copy keeps switching the bus between reading and writing and reaches ${fmtInt(g.copyGBs)} GB/s. A model step mostly reads, so its real roof is somewhere in between.`
                            : ''}
                        <Zh>
                            <strong>为什么这张卡达不到规格书的数字？</strong>
                            <b>数学：</b>规格书的 {roofs.tflops} TFLOP/s 假设一直跑在最高频率 {fmtInt(g.maxClockMHz)}{' '}
                            MHz。做矩阵乘法时，这张卡的功耗是 {g.matmulPowerW} W，上限是 {g.powerLimitW} W，{Math.round((g.powerCapped ?? 0) * 100)}%
                            的采样都处于功耗限速状态，频率掉到约 {fmtInt(g.matmulClockMHz)} MHz。在这个频率下，它最多只能做到约{' '}
                            {Math.round((roofs.tflops * g.matmulClockMHz) / g.maxClockMHz)} TFLOP/s，而矩阵乘法达到了其中的{' '}
                            {Math.round((g.matmulTflops / ((roofs.tflops * g.matmulClockMHz) / g.maxClockMHz)) * 100)}%：卡不慢，只是电不够。
                            <b>显存：</b>规格书的 {roofs.bwGBs} GB/s 是线路的原始速度，真实的 DRAM 还要花时间刷新和打开行
                            {g.ecc ? '，而且 ECC（纠错）开着：1/16 的显存用来放校验位，这些校验位也走同一条总线' : ''}。
                            {g.readGBs
                                ? `只读能达到 ${fmtInt(g.readGBs)} GB/s（${Math.round((g.readGBs / roofs.bwGBs) * 100)}%）；复制要不停地在读和写之间切换，只有 ${fmtInt(g.copyGBs)} GB/s。模型的一步以读为主，所以真实的屋顶在两者之间。`
                                : ''}
                        </Zh>
                    </Why>
                )}
                <div className="range-row">
                    <span className="sub">model on every chart below</span>
                    <Segmented
                        label="Model"
                        value={model.name}
                        onChange={setPick}
                        options={d.models.map((m) => ({ id: m.name, label: short(m.name) }))}
                    />
                    <span className="note">
                        {model.layers} layers · weights read per step {((model.linearParams * 2) / 1e9).toFixed(2)} GB · KV{' '}
                        {fmtInt(model.kvBytesPerToken / 1024)} KiB per token
                    </span>
                </div>
            </Section>
            <IdeaStep model={model} roofs={roofs} />
            <TokensStep data={d} model={model} roofs={roofs} />
            <RooflineStep data={d} model={model} roofs={roofs} />
            <MixStep data={d} model={model} />
            <Section id="source" step="4 Source" title="Where to look in the source, and what to think about" zh="去源码哪里看，以及想一想">
                <div className="grid2">
                    <Card title="Where to look (line numbers match the current vLLM checkout)" zh="去哪里看（行号对应当前的 vLLM 版本）">
                        <div className="tablewrap">
                            <table className="srctable">
                                <tbody>
                                    {SOURCES.map(([k, v, zh]) => (
                                        <tr key={k}>
                                            <td>
                                                <code>{k}</code>
                                            </td>
                                            <td>
                                                {v}
                                                <Zh>{zh}</Zh>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                    <Card title="Questions to think about" zh="想一想">
                        <ol className="rules">
                            {QUESTIONS.map(([q, zh]) => (
                                <li key={q}>
                                    {q}
                                    <Zh>{zh}</Zh>
                                </li>
                            ))}
                        </ol>
                    </Card>
                </div>
            </Section>
        </LabShell>
    );
}
