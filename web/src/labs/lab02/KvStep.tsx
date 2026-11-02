// Step 1: how many bytes one token's KV takes, model by model. GQA is the big lever.
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Section, Why } from '../../components/ui.tsx';
import { fmtBytes, fmtParams } from '../../lib/format.ts';
import { short, type Lab02Data } from './types.ts';

export function KvStep({ data, model }: { data: Lab02Data; model: string }) {
    const m = data.models.find((x) => x.name === model)!;
    const rows = [...data.models].sort((a, b) => a.params - b.params);
    return (
        <Section
            id="kv"
            step="1 每个 token 有多重"
            title="一个 token 的 KV = 2 × 层数 × KV 头数 × 头维度 × 字节数"
            source="models"
            lead={
                <>
                    每一层 attention 都要为每个 token 存一份 K 和一份 V（所以有个 2）。数字来自 vLLM 的 <code>FullAttentionSpec.page_size_bytes</code>
                    （本机缓存了 config 的模型通过 vLLM 的 <code>ModelConfig</code> 读架构，其余用公开 config 的数值）。
                </>
            }
        >
            <div className="grid2">
                <Card title={`${short(m.name)} 的算式`}>
                    <div className="formula">
                        <span>2</span>×<span title="num_hidden_layers">{m.layers} 层</span>×<span title="num_key_value_heads">{m.kv} 个 KV 头</span>×
                        <span title="head_dim">{m.hd} 维</span>×<span>2 B（bf16）</span>=<b>{fmtBytes(m.kvBytesPerToken)}</b>
                    </div>
                    <p className="sub">
                        一个 4k token 的对话 = {fmtBytes(m.kvBytesPerToken * 4096)}；一块（{data.blockSize} token × 全部层）={' '}
                        {fmtBytes(m.kvBytesPerToken * data.blockSize)}。
                        {m.kv < m.heads
                            ? ` 它有 ${m.heads} 个 query 头，却只有 ${m.kv} 个 KV 头：每 ${m.heads / m.kv} 个 query 头共用一组 K/V（GQA），KV 省了 ${m.heads / m.kv} 倍。`
                            : ` 它的 ${m.heads} 个 attention 头各有自己的 K/V（MHA），所以特别占显存。`}
                    </p>
                    <p className="note">来源：{m.source}</p>
                </Card>
                <Card title="和参数量不成正比">
                    <BarChart
                        ariaLabel="每个 token 的 KV 字节数"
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
                                rows: [{ value: fmtBytes(x.kvBytesPerToken), label: `${x.layers} 层 × ${x.kv} KV 头 × ${x.hd} 维 × 2 × 2B` }],
                            }),
                        }))}
                    />
                </Card>
            </div>
            <Why>
                <strong>看出来了吗？</strong> 0.6B 的 Qwen3 每个 token 的 KV（112 KiB）几乎和 8B 的 Llama-3.1（128 KiB）一样大，而 7B 的 Qwen1.5
                用的是 MHA，足足 512 KiB，是 Llama-3.1-8B 的 4 倍。决定 KV 大小的不是参数量，是<b>层数 × KV 头数 × 头维度</b>
                。这也是为什么新模型几乎都用 GQA/MLA，以及 vLLM 为什么支持 fp8 KV cache（再省一半）。
            </Why>
        </Section>
    );
}
