// The idea: GPU memory is a ledger. vLLM loads the weights, profiles a peak forward pass, and
// turns everything left under gpu_memory_utilization into a pool of fixed-size KV blocks.
import { Card, Counter, Legend, Section, Segmented, Takeaway, Why, Zh } from '../../components/ui.tsx';
import { useTipTarget } from '../../components/Tooltip.tsx';
import { fmtBytes, fmtInt, fmtParams, GIB } from '../../lib/format.ts';
import { DTYPES, GPUS, short, type Lab02Data } from './types.ts';

export interface LedgerState {
    model: string;
    gpu: string;
    wdt: (typeof DTYPES)[number]['id'];
    kvdt: (typeof DTYPES)[number]['id'];
    util: number;
    reserve: number; // GiB: activation peak + CUDA graphs + misc
    ctx: number; // average tokens per request (prompt + output)
}

export function ledger(d: Lab02Data, s: LedgerState) {
    const m = d.models.find((x) => x.name === s.model)!;
    const g = GPUS.find((x) => x.id === s.gpu)!;
    const wb = DTYPES.find((x) => x.id === s.wdt)!.bytes;
    const kb = DTYPES.find((x) => x.id === s.kvdt)!.bytes;
    const total = g.memGiB * GIB;
    const budget = total * s.util;
    const weights = m.params * wb;
    const reserve = s.reserve * GIB;
    const kv = Math.max(0, budget - weights - reserve);
    const perToken = (m.kvBytesPerToken * kb) / 2;
    const perBlock = perToken * d.blockSize; // all layers
    const blocks = Math.floor(kv / perBlock);
    const tokens = blocks * d.blockSize;
    return {
        m,
        g,
        wb,
        kb,
        total,
        budget,
        weights,
        reserve,
        kv,
        perToken,
        perBlock,
        blocks,
        tokens,
        fits: budget > weights + reserve,
        conc: Math.floor(tokens / s.ctx),
    };
}

export function LedgerStep({ data, s, set }: { data: Lab02Data; s: LedgerState; set: (p: Partial<LedgerState>) => void }) {
    const target = useTipTarget();
    const L = ledger(data, s);
    const W = 800;
    const sc = (W - 2) / L.total;
    const segs = [
        { label: 'model weights', v: L.weights, color: '--sD' },
        { label: 'activation peak + CUDA graphs etc.', v: L.reserve, color: '--s7' },
        { label: 'KV cache block pool', v: L.kv, color: '--sA' },
        { label: `left for others (1 − ${s.util})`, v: L.total - L.budget, color: '--grid' },
    ];
    let x = 1;
    const local = data.models.find((m) => m.vllmBlocksFor16GiB);
    return (
        <Section
            id="idea"
            step="Mental model"
            title="GPU memory is a ledger: pay for the weights, keep a margin, give the rest to the KV cache"
            zh="显存是一本账：先付权重，再留余量，剩下的全给 KV cache"
            source="models"
            lead={
                <>
                    At startup vLLM does three things. It loads the weights. It runs one forward pass of the largest size on dummy data to measure the
                    activation peak (<code>determine_available_memory()</code>). Then it cuts <b>all</b> the memory left under{' '}
                    <code>gpu_memory_utilization</code> into fixed-size KV blocks. Once the number of blocks is set, the scheduler has to fit
                    everything into those blocks (the preemption in Lab 03 is what happens when they run out).
                    <Zh>
                        vLLM 启动时做三件事。先加载权重；再用假数据跑一次最大规模的前向计算，量出激活值（计算的中间结果）的峰值（
                        <code>determine_available_memory()</code>）；最后把 <code>gpu_memory_utilization</code> 限额内剩下的显存<b>全部</b>
                        切成固定大小的 KV 块。块数一旦定下来，调度器就只能在这些块里安排一切（Lab 03 的抢占，就是块用完时发生的事）。
                    </Zh>
                </>
            }
        >
            <Card
                title="Pick a model and a GPU, then read the ledger"
                tools={
                    <Segmented
                        label="GPU"
                        value={s.gpu}
                        onChange={(v) => set({ gpu: v })}
                        options={GPUS.map((g) => ({ id: g.id, label: g.name.replace(' (this Mac)', '') }))}
                    />
                }
            >
                <div className="range-row">
                    <span className="sub">model</span>
                    <select value={s.model} onChange={(e) => set({ model: e.target.value })} aria-label="Model">
                        {data.models.map((m) => (
                            <option key={m.name} value={m.name}>
                                {short(m.name)} · {fmtParams(m.params)}
                            </option>
                        ))}
                    </select>
                    <span className="sub">weights</span>
                    <Segmented
                        label="Weight precision"
                        value={s.wdt}
                        onChange={(v) => set({ wdt: v })}
                        options={DTYPES.map((t) => ({ id: t.id, label: t.label }))}
                    />
                    <span className="sub">KV cache</span>
                    <Segmented
                        label="KV cache precision"
                        value={s.kvdt}
                        onChange={(v) => set({ kvdt: v })}
                        options={DTYPES.filter((t) => t.id !== 'int4').map((t) => ({ id: t.id, label: t.label }))}
                    />
                </div>
                <svg className="chart" viewBox={`0 0 ${W} 58`} role="img" aria-label="GPU memory ledger">
                    {segs.map((sg) => {
                        const w = sg.v * sc;
                        const el = (
                            <g key={sg.label}>
                                <rect
                                    x={x}
                                    y={6}
                                    width={Math.max(w - 2, 0.5)}
                                    height={30}
                                    rx={4}
                                    fill={`var(${sg.color})`}
                                    {...target(() => ({
                                        title: sg.label,
                                        rows: [
                                            {
                                                value: fmtBytes(sg.v),
                                                label: `${((sg.v / L.total) * 100).toFixed(0)}% of GPU memory`,
                                                color: sg.color,
                                            },
                                        ],
                                    }))}
                                />
                                {w > 70 && (
                                    <text
                                        x={x + 8}
                                        y={26}
                                        className="small"
                                        style={{ fill: sg.color === '--grid' ? 'var(--ink-2)' : '#fff', pointerEvents: 'none' }}
                                    >
                                        {fmtBytes(sg.v)}
                                    </text>
                                )}
                            </g>
                        );
                        x += w;
                        return el;
                    })}
                    <text x={1} y={52} className="tick">
                        0
                    </text>
                    <text x={W - 1} y={52} textAnchor="end" className="tick">
                        {L.g.name}: {fmtBytes(L.total)}
                    </text>
                </svg>
                <Legend items={segs.map((sg) => ({ label: sg.label, color: sg.color }))} />
                <div className="range-row">
                    <span className="sub">gpu_memory_utilization</span>
                    <input
                        type="range"
                        min={0.5}
                        max={1}
                        step={0.01}
                        value={s.util}
                        onChange={(e) => set({ util: +e.target.value })}
                        aria-label="gpu_memory_utilization"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{s.util.toFixed(2)}</span>
                    <span className="sub">activation margin</span>
                    <input
                        type="range"
                        min={0.5}
                        max={12}
                        step={0.25}
                        value={s.reserve}
                        onChange={(e) => set({ reserve: +e.target.value })}
                        aria-label="Activation margin in GiB"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{s.reserve.toFixed(2)} GiB</span>
                    <span className="sub">average tokens per request</span>
                    <input
                        type="range"
                        min={256}
                        max={32768}
                        step={256}
                        value={s.ctx}
                        onChange={(e) => set({ ctx: +e.target.value })}
                        aria-label="Average context length"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{fmtInt(s.ctx)}</span>
                </div>
                {L.fits ? (
                    <div className="readout">
                        <Counter
                            label="KV blocks"
                            value={fmtInt(L.blocks)}
                            note={
                                <span className="note">
                                    {data.blockSize} tokens per block, {fmtBytes(L.perBlock)} across all {L.m.layers} layers
                                </span>
                            }
                        />
                        <Counter label="tokens that fit in total" value={fmtInt(L.tokens)} />
                        <Counter label={`requests of ${fmtInt(s.ctx)} tokens at once`} value={fmtInt(L.conc)} />
                        <Counter label="KV per token" value={fmtBytes(L.perToken)} />
                    </div>
                ) : (
                    <p className="bad-note">
                        It does not fit: the weights ({fmtBytes(L.weights)}) plus the margin ({fmtBytes(L.reserve)}) are already more than{' '}
                        {fmtBytes(L.budget)}. vLLM fails at startup because no memory is left for the KV cache. Use a bigger GPU, quantize the
                        weights, or split them across GPUs with tensor parallelism.
                        <Zh>
                            放不下：权重（{fmtBytes(L.weights)}）加上余量（{fmtBytes(L.reserve)}）已经超过 {fmtBytes(L.budget)}，没有显存留给 KV
                            cache，vLLM 启动就会失败。可以换更大的 GPU、量化权重，或者用张量并行把权重拆到几张卡上。
                        </Zh>
                    </p>
                )}
                {L.fits && L.tokens < L.m.ctx && (
                    <p className="note">
                        Note: with this setup the KV pool cannot hold one request of full length ({fmtInt(L.m.ctx)} tokens). vLLM checks this at
                        startup and fails, and suggests a smaller <code>--max-model-len</code> that fits.
                        <Zh>
                            注意：按这个配置，KV 池连一个满长度的请求（{fmtInt(L.m.ctx)} 个 token）都放不下。vLLM
                            启动时会检查并报错，还会建议一个放得下的、更小的 <code>--max-model-len</code>。
                        </Zh>
                    </p>
                )}
            </Card>
            <Why>
                <strong>Why use (almost) all the memory by default?</strong> More KV blocks means more requests at once (throughput) and fewer
                preemptions. So the default <code>gpu_memory_utilization</code> is 0.92 (1.0 with the extensible KV cache, see{' '}
                <code>vllm/config/cache.py:216</code>), and vLLM <b>reserves all the blocks at startup</b> instead of asking for memory bit by bit:
                asking CUDA for memory while serving is slow and can fail.
                <Zh>
                    <strong>为什么默认就把显存（几乎）用满？</strong>KV 块越多，能同时跑的请求越多（吞吐量高），抢占也越少。所以{' '}
                    <code>gpu_memory_utilization</code> 默认是 0.92（用可扩展 KV cache 时是 1.0，见 <code>vllm/config/cache.py:216</code>），而且 vLLM{' '}
                    <b>在启动时就占好所有的块</b>，不会边跑边申请：服务途中向 CUDA 要显存很慢，还可能失败。
                </Zh>
                {local && (
                    <>
                        {' '}
                        <strong>Check the math:</strong> the probe asked vLLM's own planner (<code>get_kv_cache_config_from_groups()</code>) to give
                        16 GiB to {short(local.name)} and got <b>{fmtInt(local.vllmBlocksFor16GiB!)}</b> blocks. The formula above gives 16 GiB ÷{' '}
                        {fmtBytes(local.kvBytesPerToken * data.blockSize)} ={' '}
                        {fmtInt(Math.floor((16 * GIB) / (local.kvBytesPerToken * data.blockSize)))} blocks.
                        <Zh>
                            <strong>核对一下：</strong>探针让 vLLM 自己的规划函数给 {short(local.name)} 分 16 GiB，得到{' '}
                            <b>{fmtInt(local.vllmBlocksFor16GiB!)}</b> 块；用上面的公式算，是{' '}
                            {fmtInt(Math.floor((16 * GIB) / (local.kvBytesPerToken * data.blockSize)))} 块。
                        </Zh>
                    </>
                )}
            </Why>
            <Takeaway>
                In one line: <b>KV pool = GPU memory × utilization − weights − activation peak</b>. Smaller weights (quantization, splitting across
                GPUs) and lighter KV (GQA, fp8 KV) give a bigger pool, and a bigger pool lets more requests run at once.
                <Zh>
                    一句话：<b>KV 池 = 显存 × 利用率 − 权重 − 激活峰值</b>。权重更小（量化、拆到多张卡）、KV 更轻（GQA、fp8
                    KV），池子就更大；池子更大，就能同时跑更多请求。
                </Zh>
            </Takeaway>
        </Section>
    );
}
