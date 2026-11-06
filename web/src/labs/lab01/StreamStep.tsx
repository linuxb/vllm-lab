// Step 3: token ids -> streamed text, and what TTFT / TPOT / throughput mean on a timeline.
// The step durations come from a toy cost model (sliders); the schedule itself is the real trace.
import { useId, useMemo, useState } from 'react';
import { Card, Counter, Legend, Section, Takeaway, Why } from '../../components/ui.tsx';
import { useTipTarget } from '../../components/Tooltip.tsx';
import { fmtMs } from '../../lib/format.ts';
import { GPUS } from '../lab02/types.ts';
import type { Lab01Data } from './types.ts';

// Llama-3.1-8B, the example model for "where the two costs come from"; bf16 = 2 bytes per weight.
const PARAMS = 8.03e9;
const WEIGHT_BYTES = 2 * PARAMS;

type Pal = 'blue' | 'teal' | 'green';
interface Spot {
    id: string;
    x: number;
    pal: Pal;
    title: string;
    sub: string;
    what: string;
    like: string;
}

// Drawn to the diagram-generator skill like the map in MapStep: straight connectors anchored to node
// borders, small open arrowheads, labels clear of shapes and lines, hover/focus emphasizes connections.
const NW = 180,
    NH = 54,
    NY = 10;
const SPOTS: Spot[] = [
    {
        id: 'disk',
        x: 8,
        pal: 'blue',
        title: 'Model files',
        sub: 'disk or the HF cache',
        what: 'The model files live on a disk (or in the Hugging Face cache). When the server starts, vLLM copies the weights from here into GPU memory. That is the long “Loading weights” wait at startup, and it happens only once.',
        like: 'The market: you shop there once, before the restaurant opens.',
    },
    {
        id: 'hbm',
        x: 336,
        pal: 'teal',
        title: 'GPU memory (HBM)',
        sub: 'the weights stay here',
        what: 'GPU memory is big (80 GB on an H100). The weights stay here for as long as the server runs, next to the KV cache. But it sits outside the compute units, and data leaves it through a narrow door: the memory bandwidth (3.35 TB/s on an H100).',
        like: 'The storeroom: all the food is kept here, behind one narrow door.',
    },
    {
        id: 'core',
        x: 664,
        pal: 'green',
        title: 'Compute units',
        sub: 'on-chip: about 50 MB',
        what: 'The compute units are where the math happens. Their on-chip memory is tiny (an H100 has 50 MB of L2 cache), far too small for 16 GB of weights. So every step streams all the weights through here, layer by layer, and drops each piece once every token of the step has used it.',
        like: 'The chopping board: only a handful of food fits on it at a time.',
    },
];
const MOVES = [
    { from: 'disk', to: 'hbm', top: 'once, at startup', bottom: 'copy in the weights' },
    { from: 'hbm', to: 'core', top: 'every step', bottom: 'all the weights' },
];
const spot = Object.fromEntries(SPOTS.map((s) => [s.id, s]));

/** Why the fixed cost is the big one: the weights live in HBM, but the math happens on a tiny chip. */
function CostOrigin({ fixed, perTok }: { fixed: number; perTok: number }) {
    const [sel, setSel] = useState('hbm');
    const [hot, setHot] = useState<string | null>(null);
    const node = spot[hot ?? sel];
    const edgeState = (from: string, to: string) => (hot === null ? '' : from === hot || to === hot ? ' hot' : ' dim');
    const uid = useId().replace(/:/g, '');
    const gpus = GPUS.filter((g) => g.tflops !== null).map((g) => ({
        name: g.name,
        read: (WEIGHT_BYTES / (g.bwGBs * 1e9)) * 1e3,
        math: ((2 * PARAMS) / (g.tflops! * 1e12)) * 1e3,
        ratio: (g.tflops! * 1e12) / (g.bwGBs * 1e9),
    }));
    const byName = (n: string) => gpus.find((g) => g.name.startsWith(n))!;
    const mine = fixed / perTok;
    const near = gpus.reduce((a, g) => (Math.abs(Math.log(g.ratio / mine)) < Math.abs(Math.log(a.ratio / mine)) ? g : a));
    const y = NY + NH / 2;
    return (
        <Card title="Where the two costs come from">
            <svg className="chart map" viewBox={`0 0 852 ${NY + NH + 10}`} role="img" aria-label="Where the weights live and how they move">
                <defs>
                    {SPOTS.map((s) => (
                        <marker
                            key={s.pal}
                            id={`${uid}-ah-${s.pal}`}
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="9"
                            markerHeight="9"
                            markerUnits="userSpaceOnUse"
                            orient="auto-start-reverse"
                        >
                            <path d="M2,1.5 L9,5 L2,8.5" className={`ah pal-${s.pal}`} />
                        </marker>
                    ))}
                </defs>
                {MOVES.map((m) => {
                    const a = spot[m.from],
                        b = spot[m.to];
                    const xm = (a.x + NW + b.x) / 2;
                    return (
                        <g key={m.from} className={`edge pal-${a.pal}${edgeState(m.from, m.to)}`}>
                            <path d={`M${a.x + NW},${y} H${b.x}`} markerEnd={`url(#${uid}-ah-${a.pal})`} />
                            <text x={xm} y={y - 9} textAnchor="middle" className="elabel">
                                {m.top}
                            </text>
                            <text x={xm} y={y + 18} textAnchor="middle" className="elabel">
                                {m.bottom}
                            </text>
                        </g>
                    );
                })}
                {SPOTS.map((s) => (
                    <g
                        key={s.id}
                        className={`node pal-${s.pal}${s.id === sel ? ' on' : ''}`}
                        onClick={() => setSel(s.id)}
                        onKeyDown={(ev) => {
                            if (ev.key === 'Enter' || ev.key === ' ') {
                                ev.preventDefault();
                                setSel(s.id);
                            }
                        }}
                        onPointerEnter={() => setHot(s.id)}
                        onPointerLeave={() => setHot(null)}
                        onFocus={() => setHot(s.id)}
                        onBlur={() => setHot(null)}
                        tabIndex={0}
                        role="button"
                        aria-label={`${s.title}: ${s.sub}`}
                    >
                        <rect x={s.x} y={NY} width={NW} height={NH} rx={10} />
                        <text x={s.x + 12} y={NY + 22} className="ntitle">
                            {s.title}
                        </text>
                        <text x={s.x + 12} y={NY + 40} className="tiny nsub">
                            {s.sub}
                        </text>
                    </g>
                ))}
            </svg>
            <div className="detail pop" key={node.id}>
                <h3>{node.title}</h3>
                <p>{node.what}</p>
                <p className="sub">
                    <b>Think of it as: </b>
                    {node.like}
                </p>
            </div>
            <div className="grid2">
                <Why>
                    <strong>Aren’t the weights already in GPU memory?</strong> Yes. They are copied in once, at startup, and stay there. But the math
                    happens in the compute units, which can hold only a sliver of them. So every step moves all the weights from GPU memory into the
                    compute units again. For Llama-3.1-8B in bf16 ({(WEIGHT_BYTES / 1e9).toFixed(0)} GB) that takes at least{' '}
                    {fmtMs(byName('H100').read)} on an H100 and {fmtMs(byName('L4').read)} on an L4, however few tokens the step has. That is the{' '}
                    <b>fixed cost</b> slider. Launching the kernels adds a little more; Lab 06 shows how CUDA graphs cut it.
                </Why>
                <Why>
                    <strong>Why is one more token so cheap?</strong> While a piece of the weights is in the compute units, every token of the step
                    uses it. One more token adds a little math, not another trip. Moving the weights takes 2 bytes × params ÷ bandwidth; the math of
                    one token takes 2 × params ÷ compute (one multiply and one add per weight). Divide the two and params cancels: the ratio is just{' '}
                    <b>compute ÷ bandwidth</b>, set by the GPU alone, not by the model.
                </Why>
            </div>
            <div className="tablewrap">
                <table>
                    <thead>
                        <tr>
                            <th>GPU</th>
                            <th>move all 16 GB of weights (fixed cost)</th>
                            <th>math of 1 more token</th>
                            <th>ratio = compute ÷ bandwidth</th>
                        </tr>
                    </thead>
                    <tbody>
                        {gpus.map((g) => (
                            <tr key={g.name} style={g === near ? { fontWeight: 600 } : undefined}>
                                <td>{g.name}</td>
                                <td>{fmtMs(g.read)}</td>
                                <td>{(g.math * 1e3).toFixed(0)} µs</td>
                                <td>{g.ratio.toFixed(0)}×</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="sub">
                Your sliders: {fmtMs(fixed)} ÷ {perTok.toFixed(3)} ms = <b>{mine.toFixed(0)}×</b>, closest to {near.name} (in bold).
            </p>
            <p className="note">
                Three limits of this picture. It holds only up to about that many tokens per step: past it, the math becomes the slow part, and that
                is prefill. The timeline above adds the two costs; a real step takes closer to the larger of the two (Lab 02 draws it). And the KV
                cache is not shared: each request reads its own KV history every step, so long contexts make decode slower.
            </p>
        </Card>
    );
}

export function StreamStep({ data }: { data: Lab01Data }) {
    const target = useTipTarget();
    const trace = data.trace;
    const q = trace.summary.find((s) => s.id === 'Q')!;
    const [k, setK] = useState(4);
    const [fixed, setFixed] = useState(8); // ms per step regardless of size (read weights, launch)
    const [perTok, setPerTok] = useState(0.06); // ms per scheduled token (compute)
    const shown = data.stream.slice(0, k + 1);

    const timing = useMemo(() => {
        const dur = trace.steps.map((st) => (st.used ? fixed + perTok * st.used : 0));
        const t0: number[] = [];
        dur.reduce((acc, d, i) => ((t0[i] = acc), acc + d), 0);
        const end = (i: number) => t0[i] + dur[i];
        const first = q.firstToken!;
        const ttft = end(first) - t0[q.arrive];
        const decodeSteps = trace.steps.filter((st, i) => i > first && st.sched.some((r) => r.id === 'Q')).map((st) => dur[st.step]);
        const tpot = decodeSteps.reduce((a, b) => a + b, 0) / Math.max(decodeSteps.length, 1);
        const total = end(trace.steps.length - 1);
        const outTokens = trace.steps.reduce((a, st) => a + st.sched.filter((r) => r.done).length, 0);
        return { dur, t0, ttft, tpot, total, tput: (outTokens / total) * 1000 };
    }, [trace, q, fixed, perTok]);

    const W = 800,
        H = 70;
    const sc = (W - 2) / timing.total;
    return (
        <Section
            id="stream"
            step="3 Streaming"
            title="Token ids → text: streamed back piece by piece"
            source="stream"
            lead={
                <>
                    Each forward pass samples 1 token id for Q. OutputProcessor uses the same tokenizer to turn it back into text bit by bit and
                    pushes it to the client. The text below is decoded by the real tokenizer (the model output itself is a script, because no weights
                    are loaded).
                </>
            }
        >
            <Card title="What the client sees">
                <div className="streamed">
                    <span className="prompt-text">{data.tokenize.prompt}</span>
                    {shown.map((s, i) => (
                        <span key={i} className={i === k ? 'delta' : undefined}>
                            {s.delta}
                        </span>
                    ))}
                    <span className="caret" />
                </div>
                <div className="range-row">
                    <span className="sub">output token</span>
                    <input
                        type="range"
                        min={0}
                        max={data.stream.length - 1}
                        value={k}
                        onChange={(e) => setK(+e.target.value)}
                        aria-label="Output token number"
                    />
                    <span className="mono">
                        #{k + 1}: id {data.stream[k].id} → “{data.stream[k].delta}” (step {data.stream[k].step})
                    </span>
                </div>
            </Card>
            <Card title="From steps to milliseconds: TTFT, TPOT and throughput">
                <p className="sub">
                    How long is one step? Roughly: a fixed cost (every step moves all the weights from GPU memory into the compute units and launches
                    its kernels) plus some work per token. Drag the two sliders to see the same schedule on a time axis. The next card shows where the
                    two costs come from.
                </p>
                <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="How long each step takes">
                    {trace.steps.map((st, i) => {
                        const hasQ = st.sched.some((r) => r.id === 'Q');
                        const w = timing.dur[i] * sc;
                        if (!w) return null;
                        return (
                            <rect
                                key={i}
                                x={1 + timing.t0[i] * sc}
                                y={14}
                                width={Math.max(w - 1.5, 1)}
                                height={26}
                                rx={3}
                                fill={hasQ ? (i === q.firstToken ? 'var(--sA)' : 'var(--sC)') : 'var(--axis)'}
                                {...target(() => ({
                                    title: `step ${st.step}`,
                                    rows: [
                                        { value: fmtMs(timing.dur[i]), label: `${st.used} tokens` },
                                        { value: hasQ ? 'Q is in this step' : 'Q is not in this step (queued, or not here yet)', label: '' },
                                    ],
                                }))}
                            />
                        );
                    })}
                    <line x1={1 + timing.t0[q.arrive] * sc} x2={1 + timing.t0[q.arrive] * sc} y1={6} y2={48} stroke="var(--bad)" strokeWidth={2} />
                    <text x={3 + timing.t0[q.arrive] * sc} y={60} className="tiny" style={{ fill: 'var(--bad)' }}>
                        Q arrives
                    </text>
                    <text x={W - 2} y={60} textAnchor="end" className="tick">
                        {fmtMs(timing.total)}
                    </text>
                </svg>
                <Legend
                    items={[
                        { label: 'steps without Q', color: '--axis' },
                        { label: 'prefill of Q (gives the first token)', color: '--sA' },
                        { label: 'decode of Q', color: '--sC' },
                    ]}
                />
                <div className="range-row">
                    <span className="sub">fixed cost per step</span>
                    <input
                        type="range"
                        min={1}
                        max={30}
                        step={0.5}
                        value={fixed}
                        onChange={(e) => setFixed(+e.target.value)}
                        aria-label="Fixed cost per step in ms"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{fmtMs(fixed)}</span>
                    <span className="sub">compute per token</span>
                    <input
                        type="range"
                        min={0.005}
                        max={0.3}
                        step={0.005}
                        value={perTok}
                        onChange={(e) => setPerTok(+e.target.value)}
                        aria-label="Compute per token in ms"
                        style={{ flex: '0 1 160px' }}
                    />
                    <span className="mono">{perTok.toFixed(3)} ms</span>
                </div>
                <div className="readout">
                    <Counter label="TTFT of Q (arrival → first token)" value={fmtMs(timing.ttft)} />
                    <Counter label="TPOT of Q (each later token)" value={fmtMs(timing.tpot)} />
                    <Counter label="system output throughput (all requests)" value={`${timing.tput.toFixed(0)} tok/s`} />
                </div>
                <Why>
                    <strong>Why batch the decodes?</strong> A step that only decodes has very few tokens, so its time is almost all “fixed cost”: one
                    request takes about as long as ten requests together, but ten requests produce ten times the tokens. That is why vLLM packs every
                    request it can into the same step (throughput), and also why a long prefill mixed in makes that step slower for everyone (TPOT
                    jitter). The real numbers must be measured on a GPU: Lab 02 estimates the fixed cost from memory bandwidth, and on a GPU machine
                    you can measure it with <code>vllm bench serve</code>.
                </Why>
            </Card>
            <CostOrigin fixed={fixed} perTok={perTok} />
            <Takeaway>
                The weights are loaded into GPU memory once, but <b>every step must move all of them into the compute units again</b>: that is the
                fixed cost, and it sets TPOT. The tokens of one step share that one trip, so each extra token only adds a little math. That is why
                batching is almost free, until the math itself becomes the slow part.
            </Takeaway>
        </Section>
    );
}
