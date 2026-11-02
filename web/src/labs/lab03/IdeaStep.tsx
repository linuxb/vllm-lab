// The idea: the scheduler has no "prefill phase" or "decode phase". Every request is a cup
// that must be filled up to its line (num_tokens); each step pours one kettle (the token budget).
import { useState } from 'react';
import { Card, Section, Segmented, Takeaway, Why } from '../../components/ui.tsx';

type Toy = 'prefill' | 'decode' | 'chunk';

// Three cups from the analogy: [already computed, total tokens]
const TOYS: Record<Toy, { label: string; computed: number; total: number; pour: number; say: string }> = {
    prefill: {
        label: 'New request',
        computed: 0,
        total: 40,
        pour: 40,
        say: 'A request that just arrived: num_computed_tokens = 0, num_tokens = 40 (the prompt). It is 40 tokens behind, and if the budget allows, the cup is filled in one go. That is prefill.',
    },
    decode: {
        label: 'Generating',
        computed: 40,
        total: 41,
        pour: 1,
        say: 'The last step sampled 1 new token, so num_tokens is now 41 while the KV is computed only up to 40. It is 1 token behind. That is decode.',
    },
    chunk: {
        label: 'Long prompt',
        computed: 0,
        total: 120,
        pour: 29,
        say: 'It is 120 tokens behind, but only 29 tokens of budget are left in the kettle: pour 29 now and the rest in the next steps. That is chunked prefill.',
    },
};

export function IdeaStep() {
    const [toy, setToy] = useState<Toy>('prefill');
    const t = TOYS[toy];
    const H = 150,
        W = 120;
    const scale = (H - 20) / 120;
    return (
        <Section
            id="idea"
            step="Mental model"
            title="The scheduler does one thing: help every request catch up"
            lead={
                <>
                    A comment by Woosuk at the top of vLLM's <code>schedule()</code> is the key to the whole scheduler: there is <b>no</b> “prefill
                    phase” and no “decode phase”. Each request has just two numbers: <code>num_computed_tokens</code> (tokens whose KV is already
                    computed) and <code>num_tokens</code> (the prompt plus the tokens generated so far). Each step, the scheduler gives requests some
                    tokens so the first number catches up with the second.
                </>
            }
        >
            <div className="grid2">
                <Card
                    title="Think of requests as cups and the token budget as a kettle"
                    tools={
                        <Segmented
                            label="Example"
                            value={toy}
                            onChange={setToy}
                            options={(Object.keys(TOYS) as Toy[]).map((id) => ({ id, label: TOYS[id].label }))}
                        />
                    }
                >
                    <svg className="chart" viewBox={`0 0 ${W * 3} ${H + 30}`} style={{ maxWidth: 360 }} role="img" aria-label="The cup analogy">
                        <rect x={W} y={10} width={W * 0.7} height={H - 10} rx={10} fill="none" stroke="var(--axis)" strokeWidth={2} />
                        <rect
                            x={W + 2}
                            y={H - t.computed * scale}
                            width={W * 0.7 - 4}
                            height={t.computed * scale}
                            rx={6}
                            fill="var(--sA)"
                            opacity={0.35}
                        />
                        <rect
                            key={toy}
                            className="pour"
                            x={W + 2}
                            y={H - (t.computed + t.pour) * scale}
                            width={W * 0.7 - 4}
                            height={t.pour * scale}
                            rx={4}
                            fill="var(--sA)"
                        />
                        <line
                            x1={W - 8}
                            x2={W * 1.7 + 8}
                            y1={H - t.total * scale}
                            y2={H - t.total * scale}
                            stroke="var(--bad)"
                            strokeDasharray="4 3"
                        />
                        <text x={W * 1.7 + 12} y={H - t.total * scale + 4} className="small">
                            num_tokens = {t.total}
                        </text>
                        <text x={W * 1.7 + 12} y={H - t.computed * scale + 4} className="small muted">
                            computed = {t.computed}
                        </text>
                        <text x={W + W * 0.35} y={H + 22} textAnchor="middle" className="small">
                            poured this step: {t.pour}
                        </text>
                    </svg>
                    <p className="sub">{t.say}</p>
                </Card>
                <Card title="The pouring rules (just three)">
                    <ol className="rules">
                        <li>
                            <b>Pour into the cups that are already running first (the running queue).</b> Most of them are only 1 token behind
                            (decode), so requests that are generating never stall: the output keeps flowing.
                        </li>
                        <li>
                            <b>If water is left, take new cups from the line (the waiting queue).</b> Check the prefix cache first: a prefix that
                            someone already computed is reused, so there is no need to pour it again.
                        </li>
                        <li>
                            <b>Before pouring, ask the KV pool for room.</b> Every 16 tokens take one KV block. If there is no room: for a running
                            request, preempt the last one in the queue to make space; a waiting request simply does not get in yet.
                        </li>
                    </ol>
                    <Why>
                        Three knobs decide everything: how big the kettle is (<code>max_num_batched_tokens</code>, 2048–8192 by default for online
                        serving), how many cups fit on the table (<code>max_num_seqs</code>), and how many blocks the KV pool has (set by GPU memory,
                        see Lab 02).
                    </Why>
                </Card>
            </div>
            <Takeaway>
                One step = one GPU forward pass. In that step some requests are reading their prompt, some are generating, some are recomputing, and
                they all form one big batch. That is continuous batching: no need to wait for a full batch to start, and no need to wait for the whole
                batch to finish.
            </Takeaway>
        </Section>
    );
}
