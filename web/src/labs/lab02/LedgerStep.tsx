// The idea: GPU memory is a ledger. vLLM loads the weights, profiles a peak forward pass, and
// turns everything left under gpu_memory_utilization into a pool of fixed-size KV blocks.
import { Card, Counter, Legend, Section, Segmented, Takeaway, Why } from '../../components/ui.tsx';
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
        { label: '模型权重', v: L.weights, color: '--sD' },
        { label: '激活峰值 + CUDA Graph 等', v: L.reserve, color: '--s7' },
        { label: 'KV cache 块池', v: L.kv, color: '--sA' },
        { label: `留给别人（1 − ${s.util}）`, v: L.total - L.budget, color: '--grid' },
    ];
    let x = 1;
    const local = data.models.find((m) => m.vllmBlocksFor16GiB);
    return (
        <Section
            id="idea"
            step="心智模型"
            title="显存是一本账：先付权重，再留余量，剩下的全给 KV cache"
            source="models"
            lead={
                <>
                    vLLM 启动时做三件事：加载权重；用一批假数据跑一次最大规模的 forward，量出激活值的峰值（<code>determine_available_memory()</code>
                    ）；然后把 <code>gpu_memory_utilization</code> 之内剩下的显存，<b>全部</b>切成固定大小的 KV
                    block。块数一旦定下来，调度器就只能在这么多块里腾挪（Lab 03 的抢占就是块不够了）。
                </>
            }
        >
            <Card
                title="选模型、选显卡，看账本"
                tools={
                    <Segmented
                        label="显卡"
                        value={s.gpu}
                        onChange={(v) => set({ gpu: v })}
                        options={GPUS.map((g) => ({ id: g.id, label: g.name.replace('（本机）', '') }))}
                    />
                }
            >
                <div className="range-row">
                    <span className="sub">模型</span>
                    <select value={s.model} onChange={(e) => set({ model: e.target.value })} aria-label="模型">
                        {data.models.map((m) => (
                            <option key={m.name} value={m.name}>
                                {short(m.name)} · {fmtParams(m.params)}
                            </option>
                        ))}
                    </select>
                    <span className="sub">权重精度</span>
                    <Segmented
                        label="权重精度"
                        value={s.wdt}
                        onChange={(v) => set({ wdt: v })}
                        options={DTYPES.map((t) => ({ id: t.id, label: t.label }))}
                    />
                    <span className="sub">KV 精度</span>
                    <Segmented
                        label="KV 精度"
                        value={s.kvdt}
                        onChange={(v) => set({ kvdt: v })}
                        options={DTYPES.filter((t) => t.id !== 'int4').map((t) => ({ id: t.id, label: t.label }))}
                    />
                </div>
                <svg className="chart" viewBox={`0 0 ${W} 58`} role="img" aria-label="显存账本">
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
                                        rows: [{ value: fmtBytes(sg.v), label: `${((sg.v / L.total) * 100).toFixed(0)}% 的显存`, color: sg.color }],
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
                        {L.g.name}：{fmtBytes(L.total)}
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
                    <span className="sub">激活等余量</span>
                    <input
                        type="range"
                        min={0.5}
                        max={12}
                        step={0.25}
                        value={s.reserve}
                        onChange={(e) => set({ reserve: +e.target.value })}
                        aria-label="激活峰值余量 GiB"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{s.reserve.toFixed(2)} GiB</span>
                    <span className="sub">平均每请求 token</span>
                    <input
                        type="range"
                        min={256}
                        max={32768}
                        step={256}
                        value={s.ctx}
                        onChange={(e) => set({ ctx: +e.target.value })}
                        aria-label="平均上下文长度"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{fmtInt(s.ctx)}</span>
                </div>
                {L.fits ? (
                    <div className="readout">
                        <Counter
                            label="KV block 数"
                            value={fmtInt(L.blocks)}
                            note={
                                <span className="note">
                                    每块 {data.blockSize} token，跨全部 {L.m.layers} 层 {fmtBytes(L.perBlock)}
                                </span>
                            }
                        />
                        <Counter label="能装下的 token 总数" value={fmtInt(L.tokens)} />
                        <Counter label={`同时容纳 ${fmtInt(s.ctx)} token 的请求`} value={`${fmtInt(L.conc)} 个`} />
                        <Counter label="每个 token 的 KV" value={fmtBytes(L.perToken)} />
                    </div>
                ) : (
                    <p className="bad-note">
                        放不下：权重 {fmtBytes(L.weights)} + 余量 {fmtBytes(L.reserve)} 已经超过 {fmtBytes(L.budget)}。vLLM
                        启动时会直接报错（没有显存留给 KV cache）。换大卡、量化权重，或者用张量并行把权重切到多张卡上。
                    </p>
                )}
                {L.fits && L.tokens < L.m.ctx && (
                    <p className="note">
                        注意：这个配置下 KV 池装不下一个满长度（{fmtInt(L.m.ctx)} token）的请求。vLLM 启动时会检查并报错，提示把{' '}
                        <code>--max-model-len</code> 调小到它估算的上限。
                    </p>
                )}
            </Card>
            <Why>
                <strong>为什么默认用满？</strong> KV 块越多，能同时跑的请求越多（吞吐），也越少抢占。所以 vLLM 默认{' '}
                <code>gpu_memory_utilization</code> 是 0.92（开启可扩展 KV cache 时是 1.0，见 <code>vllm/config/cache.py:216</code>），并且
                <b>启动就把块全部预留</b>，而不是用一点申请一点：运行中再向 CUDA 要显存既慢又可能失败。
                {local && (
                    <>
                        {' '}
                        <strong>对一下账：</strong>probe 让 vLLM 自己的规划器（<code>get_kv_cache_config_from_groups()</code>）给 {short(local.name)}{' '}
                        分 16 GiB，得到 <b>{fmtInt(local.vllmBlocksFor16GiB!)}</b> 块；按上面的公式算：16 GiB ÷{' '}
                        {fmtBytes(local.kvBytesPerToken * data.blockSize)} ={' '}
                        {fmtInt(Math.floor((16 * GIB) / (local.kvBytesPerToken * data.blockSize)))} 块。
                    </>
                )}
            </Why>
            <Takeaway>
                一句话：<b>KV 池大小 = 显存 × 利用率 − 权重 − 激活峰值</b>。权重越小（量化、并行切分）、KV 越省（GQA、fp8
                KV），池子就越大，能并发的请求就越多。
            </Takeaway>
        </Section>
    );
}
