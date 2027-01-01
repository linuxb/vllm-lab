// Views of a scheduler trace, shared by every scheduler / KV-cache lab:
//   TraceGantt  requests x steps: what each request did in every step (click a step to inspect it)
//   BudgetBar   one step's token budget, split by request
//   TokenBars   each request's tokens: cached hit, computed, this step, still to go
//   BlockPool   the KV block pool after schedule(): owner, ref_cnt, cached-but-free, the eviction order
//   StepLog     why the scheduler did it, in words (English and Chinese)
import { useId } from 'react';
import { KIND, lastOwners, narrate, reqColor, type ReqState, type Trace, type TraceStep } from '../lib/trace.ts';
import { useTipTarget } from './Tooltip.tsx';
import { Zh } from './ui.tsx';

function Hatch({ id, color = 'var(--axis)' }: { id: string; color?: string }) {
    return (
        <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="transparent" />
            <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="2.2" />
        </pattern>
    );
}

export function TraceGantt({ trace, states, sel, onSelect }: { trace: Trace; states: ReqState[][]; sel: number; onSelect: (i: number) => void }) {
    const target = useTipTarget();
    const hatch = useId();
    const n = trace.steps.length;
    const LW = 128,
        RW = 70,
        W = 800,
        top = 22,
        rowH = 26;
    const cw = (W - LW - RW) / n;
    const H = top + trace.requests.length * rowH + 6;
    return (
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="What each request was scheduled to do in every step">
            <defs>
                <Hatch id={hatch} />
            </defs>
            <rect x={LW + sel * cw} y={2} width={cw} height={H - 4} rx={3} className="zone" />
            {trace.steps.map((st, i) => (
                <text
                    key={i}
                    x={LW + i * cw + cw / 2}
                    y={14}
                    textAnchor="middle"
                    className={`tick${i === sel ? ' sel' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onSelect(i)}
                >
                    {n > 30 && i % 2 ? '' : st.step}
                </text>
            ))}
            <text x={W - RW + 8} y={14} className="tick">
                TTFT
            </text>
            {trace.requests.map((r, ri) => {
                const y = top + ri * rowH;
                const sum = trace.summary.find((s) => s.id === r.id)!;
                return (
                    <g key={r.id}>
                        <rect x={0} y={y + 7} width={10} height={10} rx={2} fill={`var(${reqColor(trace, r.id)})`} />
                        <text x={16} y={y + 16} className="rowlabel">
                            {r.id}
                            <tspan className="muted small">
                                {' '}
                                {r.prompt}+{r.maxTokens}
                            </tspan>
                        </text>
                        {trace.steps.map((_, i) => {
                            const s = states[i][ri];
                            const x = LW + i * cw + 1;
                            if (s.row) {
                                const k = KIND[s.row.kind];
                                const h = s.row.kind === 'decode' ? 8 : 18;
                                return (
                                    <g key={i} onClick={() => onSelect(i)} style={{ cursor: 'pointer' }}>
                                        <rect
                                            x={x}
                                            y={y + 13 - h / 2}
                                            width={Math.max(cw - 2, 1)}
                                            height={h}
                                            rx={2}
                                            fill={`var(${k.color})`}
                                            opacity={s.row.done ? 1 : 0.55}
                                            {...target(() => ({
                                                title: `${r.id} · step ${i}`,
                                                rows: [
                                                    { value: `${s.row!.tokens} tokens`, label: k.name, color: k.color },
                                                    ...(s.row!.hit ? [{ value: `${s.row!.hit} tokens`, label: 'prefix cache hit' }] : []),
                                                    { value: s.row!.done ? 'samples 1 token' : 'prompt not finished, no sampling', label: '' },
                                                ],
                                            }))}
                                        />
                                        {s.row.kind !== 'decode' && cw > 22 && (
                                            <text
                                                x={x + cw / 2 - 1}
                                                y={y + 17}
                                                textAnchor="middle"
                                                className="tiny"
                                                style={{ fill: '#fff', pointerEvents: 'none' }}
                                            >
                                                {s.row.tokens}
                                            </text>
                                        )}
                                    </g>
                                );
                            }
                            if (s.phase === 'waiting' || s.phase === 'preempted')
                                return (
                                    <rect
                                        key={i}
                                        x={x}
                                        y={y + 8}
                                        width={Math.max(cw - 2, 1)}
                                        height={10}
                                        rx={2}
                                        fill={s.phase === 'preempted' ? 'color-mix(in srgb, var(--bad) 30%, transparent)' : `url(#${hatch})`}
                                        {...target(() => ({
                                            title: `${r.id} · step ${i}`,
                                            rows: [{ value: s.phase === 'preempted' ? 'preempted, waiting to be recomputed' : 'queued in waiting' }],
                                        }))}
                                    />
                                );
                            return null;
                        })}
                        <text x={W - RW + 8} y={y + 16} className="value2">
                            {sum.firstToken === null
                                ? '—'
                                : sum.firstToken - sum.arrive === 0
                                  ? '1 step'
                                  : `${sum.firstToken - sum.arrive + 1} steps`}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

export function BudgetBar({ trace, step }: { trace: Trace; step: TraceStep }) {
    const target = useTipTarget();
    const hatch = useId();
    const W = 800,
        H = 46;
    const budget = trace.config.budget;
    const scale = (W - 2) / Math.max(budget, step.used);
    let x = 1;
    return (
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Token budget ${budget}, ${step.used} used in this step`}>
            <defs>
                <Hatch id={hatch} />
            </defs>
            <rect x={1} y={4} width={budget * scale} height={24} rx={5} fill={`url(#${hatch})`} opacity={0.6} />
            {step.sched.map((r) => {
                const w = r.tokens * scale;
                const el = (
                    <g key={r.id}>
                        <rect
                            x={x}
                            y={4}
                            width={Math.max(w - 2, 1.5)}
                            height={24}
                            rx={3}
                            fill={`var(${reqColor(trace, r.id)})`}
                            {...target(() => ({
                                title: r.id,
                                rows: [{ value: `${r.tokens} tokens`, label: KIND[r.kind].name, color: reqColor(trace, r.id) }],
                            }))}
                        />
                        {w > 26 && (
                            <text x={x + w / 2} y={20} textAnchor="middle" className="tiny" style={{ fill: '#fff', pointerEvents: 'none' }}>
                                {r.id}·{r.tokens}
                            </text>
                        )}
                    </g>
                );
                x += w;
                return el;
            })}
            <text x={1} y={42} className="tick">
                0
            </text>
            <text x={budget * scale} y={42} textAnchor="end" className="tick">
                max_num_batched_tokens = {budget}
            </text>
        </svg>
    );
}

const PHASE = { future: 'not here yet', waiting: 'waiting', running: 'running', preempted: 'preempted', finished: 'finished' } as const;

export function TokenBars({ trace, states }: { trace: Trace; states: ReqState[] }) {
    const target = useTipTarget();
    const hatch = useId();
    const shown = states.filter((s) => s.phase !== 'future');
    const maxTotal = Math.max(...trace.requests.map((r) => r.prompt + r.maxTokens));
    const LW = 150,
        W = 800,
        rowH = 24;
    const sc = (W - LW - 10) / maxTotal;
    return (
        <svg className="chart" viewBox={`0 0 ${W} ${Math.max(shown.length, 1) * rowH + 4}`} role="img" aria-label="Token progress of each request">
            <defs>
                <Hatch id={hatch} color="rgba(255,255,255,0.55)" />
            </defs>
            {shown.map((s, i) => {
                const y = i * rowH + 4;
                const color = `var(${reqColor(trace, s.id)})`;
                const total = s.prompt + s.maxTokens;
                const thisStep = s.row?.tokens ?? 0;
                const hit = s.row?.hit ?? 0;
                const before = s.computed - thisStep - hit;
                return (
                    <g key={s.id} opacity={s.phase === 'finished' ? 0.45 : 1}>
                        <text x={0} y={y + 13} className="rowlabel">
                            {s.id} <tspan className="muted small">{PHASE[s.phase]}</tspan>
                        </text>
                        <rect x={LW} y={y + 2} width={total * sc} height={14} rx={3} fill="none" stroke="var(--axis)" />
                        {hit > 0 && <rect x={LW} y={y + 2} width={hit * sc} height={14} rx={3} fill={color} opacity={0.5} />}
                        {hit > 0 && <rect x={LW} y={y + 2} width={hit * sc} height={14} rx={3} fill={`url(#${hatch})`} />}
                        {before > 0 && <rect x={LW + hit * sc} y={y + 2} width={before * sc} height={14} rx={3} fill={color} opacity={0.35} />}
                        {thisStep > 0 && (
                            <rect x={LW + (hit + before) * sc} y={y + 2} width={Math.max(thisStep * sc, 2.5)} height={14} rx={2} fill={color} />
                        )}
                        <line x1={LW + s.prompt * sc} x2={LW + s.prompt * sc} y1={y} y2={y + 18} stroke="var(--ink-2)" strokeDasharray="2 2" />
                        <rect
                            x={LW}
                            y={y}
                            width={total * sc}
                            height={18}
                            fill="transparent"
                            {...target(() => ({
                                title: `${s.id} · ${PHASE[s.phase]}`,
                                rows: [
                                    { value: `${s.computed} / ${s.prompt + s.outputs}`, label: 'num_computed_tokens / num_tokens' },
                                    { value: `${s.prompt}`, label: 'prompt tokens (left of the dashed line)' },
                                    { value: `${s.outputs} / ${s.maxTokens}`, label: 'generated / max_tokens' },
                                    ...(thisStep ? [{ value: `${thisStep}`, label: 'scheduled in this step', color: reqColor(trace, s.id) }] : []),
                                    ...(hit ? [{ value: `${hit}`, label: 'prefix cache hit (striped)' }] : []),
                                ],
                            }))}
                        />
                    </g>
                );
            })}
        </svg>
    );
}

export function BlockPool({ trace, stepIndex, which = 'pool' }: { trace: Trace; stepIndex: number; which?: 'pool' | 'after' }) {
    const target = useTipTarget();
    const hatch = useId();
    const snap = trace.steps[stepIndex][which];
    const owners = lastOwners(trace, stepIndex);
    const live = new Map<number, string[]>();
    for (const [id, blocks] of Object.entries(trace.steps[stepIndex].blocks)) for (const b of blocks) live.set(b, [...(live.get(b) ?? []), id]);
    const n = snap.ref.length;
    const cols = Math.min(n, 16);
    const size = 44,
        gap = 6;
    const W = cols * (size + gap);
    const rows = Math.ceil(n / cols);
    const freePos = new Map(snap.free.map((b, i) => [b, i]));
    return (
        <svg
            className="chart"
            viewBox={`0 0 ${Math.max(W, 400)} ${rows * (size + gap) + 4}`}
            style={{ maxWidth: Math.max(W, 400) }}
            role="img"
            aria-label="KV block pool"
        >
            <defs>
                <Hatch id={hatch} />
            </defs>
            {snap.ref.map((ref, b) => {
                const x = (b % cols) * (size + gap),
                    y = Math.floor(b / cols) * (size + gap) + 2;
                const isNull = b === 0;
                const holders = live.get(b) ?? [];
                const owner = holders[0] ?? owners.get(b);
                const cached = ref === 0 && snap.hashed[b] === 1;
                const color = owner ? `var(${reqColor(trace, owner)})` : 'var(--axis)';
                const fill = isNull ? 'var(--ink-2)' : ref > 0 ? color : cached ? color : 'transparent';
                const opacity = isNull ? 0.5 : ref > 0 ? 1 : cached ? 0.28 : 1;
                const order = freePos.get(b);
                return (
                    <g
                        key={b}
                        {...target(() => ({
                            title: `block ${b}${isNull ? ' (null block)' : ''}`,
                            rows: isNull
                                ? [{ value: 'placeholder, never handed out' }]
                                : [
                                      {
                                          value: `ref_cnt = ${ref}`,
                                          label: ref > 1 ? `shared by ${holders.join(', ')}` : holders.length ? `owned by ${holders[0]}` : '',
                                      },
                                      {
                                          value: snap.hashed[b] ? 'has a block hash' : 'no hash',
                                          label: snap.hashed[b] ? 'the prefix cache can hit it' : '',
                                      },
                                      ...(order !== undefined
                                          ? [
                                                {
                                                    value: `position ${order + 1} in the free queue`,
                                                    label: order === 0 ? 'next to be handed out / evicted' : '',
                                                },
                                            ]
                                          : []),
                                  ],
                        }))}
                    >
                        <rect
                            x={x}
                            y={y}
                            width={size}
                            height={size}
                            rx={7}
                            fill={fill}
                            opacity={opacity}
                            stroke={ref > 0 || isNull ? 'none' : 'var(--axis)'}
                            strokeDasharray={cached ? '4 3' : undefined}
                        />
                        {ref === 0 && !cached && !isNull && (
                            <rect x={x + 3} y={y + 3} width={size - 6} height={size - 6} rx={5} fill={`url(#${hatch})`} opacity={0.25} />
                        )}
                        <text x={x + 5} y={y + 13} className="tiny" style={{ fill: ref > 0 ? '#fff' : 'var(--ink-2)', pointerEvents: 'none' }}>
                            {b}
                        </text>
                        {ref > 1 && (
                            <text
                                x={x + size - 5}
                                y={y + size - 7}
                                textAnchor="end"
                                className="small"
                                style={{ fill: '#fff', fontWeight: 700, pointerEvents: 'none' }}
                            >
                                ×{ref}
                            </text>
                        )}
                        {ref > 0 && ref < 2 && holders[0] && (
                            <text
                                x={x + size / 2}
                                y={y + size - 8}
                                textAnchor="middle"
                                className="small"
                                style={{ fill: '#fff', pointerEvents: 'none' }}
                            >
                                {holders[0]}
                            </text>
                        )}
                        {cached && (
                            <text
                                x={x + size / 2}
                                y={y + size - 8}
                                textAnchor="middle"
                                className="tiny"
                                style={{ fill: 'var(--ink-2)', pointerEvents: 'none' }}
                            >
                                cached
                            </text>
                        )}
                    </g>
                );
            })}
        </svg>
    );
}

/** The free block queue as a strip: the front is handed out (and its cached hash evicted) first. */
export function FreeQueue({ trace, stepIndex, which = 'pool' }: { trace: Trace; stepIndex: number; which?: 'pool' | 'after' }) {
    const snap = trace.steps[stepIndex][which];
    const owners = lastOwners(trace, stepIndex);
    return (
        <div className="freeq">
            <span className="note">Free queue (handed out first →)</span>
            {snap.free.length === 0 && <span className="note">empty: no free blocks left</span>}
            {snap.free.map((b) => {
                const cached = snap.hashed[b] === 1;
                const o = owners.get(b);
                return (
                    <span
                        key={b}
                        className={`fq${cached ? ' cached' : ''}`}
                        style={cached && o ? { borderColor: `var(${reqColor(trace, o)})` } : undefined}
                    >
                        {b}
                    </span>
                );
            })}
        </div>
    );
}

/** Why the scheduler did what it did in this step, line by line. */
export function StepLog({ trace, stepIndex }: { trace: Trace; stepIndex: number }) {
    return (
        <ol className="steplog">
            {narrate(trace, stepIndex).map((l, k) => (
                <li key={`${stepIndex}-${k}`} className="pop">
                    {l.en}
                    <Zh>{l.zh}</Zh>
                </li>
            ))}
        </ol>
    );
}
