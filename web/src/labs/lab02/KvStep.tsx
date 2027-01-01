// Step 1: how many bytes the KV of one token takes, model by model. GQA is the big lever.
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Section, Why, Zh } from '../../components/ui.tsx';
import { fmtBytes, fmtParams } from '../../lib/format.ts';
import { short, type Lab02Data } from './types.ts';

export function KvStep({ data, model }: { data: Lab02Data; model: string }) {
    const m = data.models.find((x) => x.name === model)!;
    const rows = [...data.models].sort((a, b) => a.params - b.params);
    return (
        <Section
            id="kv"
            step="1 Bytes per token"
            title="The KV of one token = 2 × layers × KV heads × head size × bytes"
            zh="一个 token 的 KV = 2 × 层数 × KV 头数 × 每头维度 × 字节数"
            source="models"
            lead={
                <>
                    Every attention layer stores one K and one V for every token (that is the 2). The numbers come from vLLM's{' '}
                    <code>FullAttentionSpec.page_size_bytes</code>. Models whose config is cached on this machine are read through vLLM's{' '}
                    <code>ModelConfig</code>; the others use the values from their public configs.
                    <Zh>
                        每个注意力层要为每个 token 存一份 K 和一份 V（这就是那个 2）。数字来自 vLLM 的 <code>FullAttentionSpec.page_size_bytes</code>
                        。本机缓存了配置的模型，通过 vLLM 的 <code>ModelConfig</code> 读取；其余用公开配置里的数值。
                    </Zh>
                </>
            }
        >
            <div className="grid2">
                <Card title={`${short(m.name)}: the math`}>
                    <div className="formula">
                        <span>2</span>×<span title="num_hidden_layers">{m.layers} layers</span>×
                        <span title="num_key_value_heads">{m.kv} KV heads</span>×<span title="head_dim">{m.hd} dims</span>×<span>2 B (bf16)</span>=
                        <b>{fmtBytes(m.kvBytesPerToken)}</b>
                    </div>
                    <p className="sub">
                        A 4k-token chat = {fmtBytes(m.kvBytesPerToken * 4096)}; one block ({data.blockSize} tokens × all layers) ={' '}
                        {fmtBytes(m.kvBytesPerToken * data.blockSize)}.
                        {m.kv < m.heads
                            ? ` It has ${m.heads} query heads but only ${m.kv} KV heads: every ${m.heads / m.kv} query heads share one K/V pair (GQA), which makes the KV ${m.heads / m.kv}× smaller.`
                            : ` Each of its ${m.heads} attention heads has its own K/V (MHA), so it needs a lot of memory.`}
                        <Zh>
                            一段 4k token 的对话 = {fmtBytes(m.kvBytesPerToken * 4096)}；一个块（{data.blockSize} 个 token × 所有层）={' '}
                            {fmtBytes(m.kvBytesPerToken * data.blockSize)}。
                            {m.kv < m.heads
                                ? `它有 ${m.heads} 个查询头，却只有 ${m.kv} 个 KV 头：每 ${m.heads / m.kv} 个查询头共用一对 K/V（GQA），KV 因此缩小到 1/${m.heads / m.kv}。`
                                : `它的 ${m.heads} 个注意力头各有自己的 K/V（MHA），所以很占显存。`}
                        </Zh>
                    </p>
                    <p className="note">Source: {m.source}</p>
                </Card>
                <Card title="Not in line with model size">
                    <BarChart
                        ariaLabel="KV bytes per token"
                        labelWidth={210}
                        right={150}
                        tickFormat={(v) => `${v} KiB`}
                        rows={rows.map((x) => ({
                            key: x.name,
                            label: `${short(x.name)} · ${fmtParams(x.params)}`,
                            segments: [{ value: x.kvBytesPerToken / 1024, color: x.name === model ? '--sA' : x.kv < x.heads ? '--q3' : '--sB' }],
                            valueText: `${fmtBytes(x.kvBytesPerToken)}${x.kv < x.heads ? '' : ' · MHA'}`,
                            tip: () => ({
                                title: short(x.name),
                                rows: [
                                    { value: fmtBytes(x.kvBytesPerToken), label: `${x.layers} layers × ${x.kv} KV heads × ${x.hd} dims × 2 × 2 B` },
                                ],
                            }),
                        }))}
                    />
                </Card>
            </div>
            <Why>
                <strong>See it?</strong> Qwen3-0.6B needs almost as much KV per token (112 KiB) as Llama-3.1-8B (128 KiB), while Qwen1.5-7B uses MHA
                and needs 512 KiB, 4× as much as Llama-3.1-8B. The KV size is set by <b>layers × KV heads × head size</b>, not by the number of
                parameters. That is why almost every new model uses GQA or MLA, and why vLLM supports an fp8 KV cache (another 2× saving).
                <Zh>
                    <strong>看出来了吗？</strong>Qwen3-0.6B 每个 token 的 KV（112 KiB）几乎和 Llama-3.1-8B（128 KiB）一样多，而 Qwen1.5-7B 用的是
                    MHA，要 512 KiB，是 Llama-3.1-8B 的 4 倍。KV 大小由<b>层数 × KV 头数 × 每头维度</b>决定，不看参数量。所以新模型几乎都用 GQA 或
                    MLA，vLLM 也支持 fp8 KV cache（再省一半）。
                </Zh>
            </Why>
        </Section>
    );
}
