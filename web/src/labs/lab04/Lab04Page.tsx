import { useState } from 'react';
import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Card, Section, Segmented, Why } from '../../components/ui.tsx';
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
    ],
    [
        'vllm/benchmarks/forward/capture.py:99',
        'ForwardBench.run(): one eager warmup, then the forward of exactly this batch captured as a CUDA graph and replayed',
    ],
    [
        'vllm/model_executor/models/qwen3.py:231',
        'Qwen3DecoderLayer.forward(): norm → attention → norm → MLP; the four matmuls counted on this page live in it',
    ],
    ['vllm/model_executor/layers/linear.py:1015', 'QKVParallelLinear: q, k and v as one matmul (690 MergedColumnParallelLinear does gate and up)'],
    [
        'vllm/v1/attention/backends/flash_attn.py:1201',
        'FlashAttentionImpl.forward(): attention reads every request’s KV from the paged cache; this read is never shared',
    ],
    ['vllm/v1/core/sched/scheduler.py:718', 'token_budget = max_num_scheduled_tokens: how many tokens one step may hold, the x axis of step 1'],
    ['vllm/config/scheduler.py:41', 'DEFAULT_MAX_NUM_BATCHED_TOKENS (engine/arg_utils.py:2957 picks the real default per usage context and GPU)'],
];

const QUESTIONS = [
    'An fp8 KV cache halves the KV bytes. Which color on the roofline moves the most, and which barely moves?',
    'With fp8 weights the weight bytes halve too. Where does the ridge go in “tokens per step”? Is that good or bad for decode?',
    'An H100 has about 8× the math and 5.6× the bandwidth of an A10. Is its ridge point higher or lower? What does that mean for the batch size you need?',
    'Speculative decoding verifies 4 draft tokens per request in one step. Which point of step 1 does a 32-request verify step look like?',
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
            lead={
                <>
                    A forward step must move bytes (weights and KV cache) and do math, and it waits for the slower of the two. This page counts both
                    for real step shapes, then times those same steps on a GPU with vLLM's own <code>vllm bench forward</code>: decode is limited by
                    memory bandwidth, prefill by compute, and batching is how decode climbs from one to the other.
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
                lead={
                    g
                        ? 'All dots on this page come from one GPU run. First the probe measures the two roofs of this card with plain PyTorch, then it times every step shape with vLLM.'
                        : 'The counting part runs anywhere. To get the dots, measure on a GPU: ./lab 04 --source NAME with a data source whose runner is ecs.'
                }
            >
                <div className="grid2">
                    <Card title="The two roofs of this card">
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
                        </p>
                    </Card>
                    <Card title="How the steps were timed">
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
                                    {d.machine?.ecs && (
                                        <tr>
                                            <td>machine</td>
                                            <td>
                                                ECS · source <code>{d.machine.ecs.source_commit.slice(0, 12)}</code>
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
            <Section id="source" step="4 Source" title="Where to look in the source, and what to think about">
                <div className="grid2">
                    <Card title="Where to look (line numbers match the current vLLM checkout)">
                        <div className="tablewrap">
                            <table className="srctable">
                                <tbody>
                                    {SOURCES.map(([k, v]) => (
                                        <tr key={k}>
                                            <td>
                                                <code>{k}</code>
                                            </td>
                                            <td>{v}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                    <Card title="Questions to think about">
                        <ol className="rules">
                            {QUESTIONS.map((q) => (
                                <li key={q}>{q}</li>
                            ))}
                        </ol>
                    </Card>
                </div>
            </Section>
        </LabShell>
    );
}
