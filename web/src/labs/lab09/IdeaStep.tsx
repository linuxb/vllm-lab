// The idea: a block's name is a hash of its own tokens and the name of the block before it, so one
// name stands for the whole prefix. A toy chain the reader can break.
import { useState } from 'react';
import { Card, Counter, Section, Segmented, Takeaway, Why, Zh } from '../../components/ui.tsx';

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
            zh="一个名字代表整段前缀"
            lead={
                <>
                    The KV of a token depends on every token before it. So two requests may share a KV block only when{' '}
                    <b>everything up to and including that block</b> is the same. vLLM makes this cheap to check: it cuts the prompt into blocks of 16
                    tokens and names each full block with a hash of <b>its own tokens plus the name of the block before it</b>.
                    <Zh>
                        一个 token 的 KV 取决于它前面的每一个 token。所以两个请求要共用一个 KV 块，必须<b>从开头一直到这个块</b>全都相同。vLLM
                        用一个便宜的办法来检查：把 prompt 切成 16 个 token 一块，给每个满块起个名字，名字是<b>本块的 token 加上前一块名字</b>的哈希。
                    </Zh>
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
                    <Zh>蓝色 = 名字相同，可以共用缓存的 KV 块。这里的名字是玩具哈希，vLLM 默认用 SHA-256；这里一块放几个词，而不是 16 个 token。</Zh>
                </p>
            </Card>
            <div className="grid2">
                <Card title="Think of a train ticket" zh="想象一张火车票">
                    <p>
                        The name is like a stamp on a ticket that says “this carriage, <b>and</b> every stop so far”. Two travelers with the same
                        stamp took exactly the same route. You only compare the last stamp, never the whole trip.
                        <Zh>
                            名字就像票上的一个章：“这一节车厢，<b>以及</b>
                            到这里为止的每一站”。两位旅客的章一样，走过的路线就完全一样。只要比最后一个章，不用比对整段旅程。
                        </Zh>
                    </p>
                </Card>
                <Card title="The life of one cached block" zh="一个缓存块的一生">
                    <ol className="rules">
                        <li>
                            <b>Named</b> when the scheduler gives a full block to a request.
                            <Zh>
                                <b>起名</b>：调度器把一个满块分给请求时。
                            </Zh>
                        </li>
                        <li>
                            <b>Shared</b> when another request looks up the same name: its reference count (<code>ref_cnt</code>) goes up by 1.
                            <Zh>
                                <b>共享</b>：另一个请求查到同样的名字，引用计数（<code>ref_cnt</code>）加 1。
                            </Zh>
                        </li>
                        <li>
                            <b>Idle</b> when the count falls to 0: it joins the free queue but keeps its name, so it can still be hit.
                            <Zh>
                                <b>闲置</b>：计数降到 0，它进入空闲队列，但名字还在，所以仍然能被命中。
                            </Zh>
                        </li>
                        <li>
                            <b>Evicted</b> when a new request needs the space and the block reaches the front of that queue.
                            <Zh>
                                <b>淘汰</b>：新请求需要地方，而它正好排到了队首。
                            </Zh>
                        </li>
                    </ol>
                </Card>
            </div>
            <Why>
                So “free” and “cached” are not opposites in vLLM. An idle cached block costs nothing: it is space that anybody may take, with a useful
                copy still inside until they do.
                <Zh>
                    所以在 vLLM
                    里，“空闲”和“有缓存”并不矛盾。一个闲置的缓存块不花任何代价：这块地方谁都可以拿走，但在被拿走之前，里面还留着一份有用的副本。
                </Zh>
            </Why>
            <Takeaway>
                Two questions run through this whole lab: which blocks can be found again, and how long do they stay?
                <Zh>整个 Lab 都围绕两个问题：哪些块还能再找到，它们能留多久？</Zh>
            </Takeaway>
        </Section>
    );
}
