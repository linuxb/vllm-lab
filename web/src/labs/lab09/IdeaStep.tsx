// The idea: a block's name is a hash of its own tokens and the name of the block before it, so one
// name stands for the whole prefix. A toy chain the reader can break.
import { useState } from 'react';
import { Card, Counter, Section, Segmented, Takeaway, Why } from '../../components/ui.tsx';

const WORDS = ['You are a', 'helpful shop', 'assistant.', 'Answer in', 'one line.', 'Where is it?'];
const CHANGED = ['I am a', 'grumpy shop', 'robot.', 'Reply in', 'ten lines.', 'Who is it?'];

/** A toy 4-digit hash (FNV-1a), only for the picture. vLLM uses SHA-256. */
function toyHash(text: string): string {
    let h = 0x811c9dc5;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
    return (h & 0xffff).toString(16).padStart(4, '0');
}

function names(words: string[]): string[] {
    const out: string[] = [];
    for (const w of words) out.push(toyHash(`${out.at(-1) ?? 'root'}|${w}`));
    return out;
}

export function IdeaStep() {
    const [changed, setChanged] = useState<number | null>(3);
    const before = names(WORDS);
    const words = WORDS.map((w, i) => (i === changed ? CHANGED[i] : w));
    const after = names(words);
    const same = after.findIndex((h, i) => h !== before[i]);
    const hits = same === -1 ? WORDS.length : same;
    const BW = 118,
        GAP = 14,
        L = 76;
    const row = (y: number, label: string, text: string[], hash: string[], hit: (i: number) => boolean) => (
        <g>
            <text x={0} y={y + 30} className="rowlabel">
                {label}
            </text>
            {text.map((w, i) => {
                const x = L + i * (BW + GAP);
                return (
                    <g key={i}>
                        {i > 0 && <path d={`M${x - GAP},${y + 26}H${x - 3}m-5,-4l5,4l-5,4`} fill="none" stroke="var(--ink-2)" />}
                        <rect
                            x={x}
                            y={y}
                            width={BW}
                            height={52}
                            fill={hit(i) ? 'color-mix(in srgb, var(--sA) 22%, transparent)' : 'transparent'}
                            stroke={hit(i) ? 'var(--sA)' : 'var(--axis)'}
                            strokeWidth={1.5}
                        />
                        <text x={x + BW / 2} y={y + 21} textAnchor="middle" className="small">
                            {w}
                        </text>
                        <text x={x + BW / 2} y={y + 41} textAnchor="middle" className="tiny mono">
                            #{hash[i]}
                        </text>
                    </g>
                );
            })}
        </g>
    );
    return (
        <Section
            id="idea"
            step="Mental model"
            title="One name stands for the whole prefix"
            lead={
                <>
                    The KV of a token depends on every token before it. So two requests may share a KV block only when{' '}
                    <b>everything up to and including that block</b> is the same. vLLM makes this cheap to check: it cuts the prompt into blocks of 16
                    tokens and names each full block with a hash of <b>its own tokens plus the name of the block before it</b>.
                </>
            }
        >
            <Card
                title="Change one block of the second prompt"
                tools={
                    <Segmented
                        label="Changed block"
                        value={String(changed ?? 'none')}
                        onChange={(v) => setChanged(v === 'none' ? null : +v)}
                        options={[{ id: 'none', label: 'no change' }, ...WORDS.map((_, i) => ({ id: String(i), label: `block ${i}` }))]}
                    />
                }
            >
                <svg
                    className="chart"
                    viewBox={`0 0 ${L + WORDS.length * (BW + GAP)} 136`}
                    role="img"
                    aria-label={`The first ${hits} of ${WORDS.length} blocks hit`}
                >
                    {row(4, 'cached', WORDS, before, () => false)}
                    {row(78, 'new', words, after, (i) => i < hits)}
                </svg>
                <div className="readout">
                    <Counter label="blocks that hit" value={`${hits} / ${WORDS.length}`} />
                    <Counter label="blocks with a new name" value={WORDS.length - hits} />
                </div>
                <p className="note">
                    Blue = same name, so the cached KV block is shared. The names here are toy hashes; vLLM uses SHA-256 by default, and a block here
                    holds a few words instead of 16 tokens.
                </p>
            </Card>
            <div className="grid2">
                <Card title="Think of a train ticket">
                    <p>
                        The name is like a stamp on a ticket that says “this carriage, <b>and</b> every stop so far”. Two travelers with the same
                        stamp took exactly the same route. You only compare the last stamp, never the whole trip.
                    </p>
                </Card>
                <Card title="The life of one cached block">
                    <ol className="rules">
                        <li>
                            <b>Named</b> when the scheduler gives a full block to a request.
                        </li>
                        <li>
                            <b>Shared</b> when another request looks up the same name: its reference count (<code>ref_cnt</code>) goes up by 1.
                        </li>
                        <li>
                            <b>Idle</b> when the count falls to 0: it joins the free queue but keeps its name, so it can still be hit.
                        </li>
                        <li>
                            <b>Evicted</b> when a new request needs the space and the block reaches the front of that queue.
                        </li>
                    </ol>
                </Card>
            </div>
            <Why>
                So “free” and “cached” are not opposites in vLLM. An idle cached block costs nothing: it is space that anybody may take, with a useful
                copy still inside until they do.
            </Why>
            <Takeaway>Two questions run through this whole lab: which blocks can be found again, and how long do they stay?</Takeaway>
        </Section>
    );
}
