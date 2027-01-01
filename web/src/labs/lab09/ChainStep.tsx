// What a changed token, a salt and the prompt length do to the hit, and what breaks without the parent hash.
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Counter, Legend, Section, Takeaway } from '../../components/ui.tsx';
import { fmtInt } from '../../lib/format.ts';
import { Predict } from './Predict.tsx';
import { BLOCK, type ChainData } from './types.ts';

export function ChainStep({ data }: { data: ChainData }) {
    const { chained, flat } = data.crossed;
    return (
        <Section
            id="chain"
            step="1 Chain"
            title="Where a prefix stops matching"
            source="chain"
            lead={
                <>
                    The probe sends a {fmtInt(data.promptTokens)}-token prompt ({Math.floor(data.promptTokens / BLOCK)} full blocks and 2 tokens),
                    lets it finish, then sends a second prompt that is slightly different. What counts is how many tokens of the second one come from
                    the cache.
                </>
            }
        >
            <Predict
                question={
                    <>
                        You change <b>one</b> token. How many of the {fmtInt(data.promptTokens)} tokens still hit if it sits in the last full block?
                        In the middle? In block 0? And what if the prompt is the same but comes from another tenant (<code>cache_salt</code>)?
                    </>
                }
            >
                <Card
                    title="Hit tokens of the second request"
                    table={{
                        headers: ['second request', 'hit tokens', 'computed tokens'],
                        rows: data.cases.map((c) => [c.label, c.hit, data.promptTokens - c.hit]),
                    }}
                >
                    <BarChart
                        ariaLabel="Hit tokens of the second request for each change"
                        labelWidth={330}
                        right={90}
                        max={data.promptTokens}
                        tickFormat={fmtInt}
                        rows={data.cases.map((c) => ({
                            key: c.id,
                            label: c.label,
                            segments: [
                                { value: c.hit, color: '--sA', name: 'from the cache' },
                                { value: data.promptTokens - c.hit, color: '--grid', name: 'computed again' },
                            ],
                            valueText: fmtInt(c.hit),
                            tip: (s) => ({ title: c.label, rows: [{ value: `${fmtInt(s.value)} tokens`, label: s.name, color: s.color }] }),
                        }))}
                    />
                    <Legend
                        items={[
                            { label: 'from the cache', color: '--sA' },
                            { label: 'computed again', color: '--grid' },
                        ]}
                    />
                </Card>
            </Predict>
            <div className="grid2">
                <Card title="The same prompt twice, at six lengths">
                    <div className="tablewrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>prompt tokens</th>
                                    <th>full blocks</th>
                                    <th>hit</th>
                                    <th>computed</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.lengths.map((r) => (
                                    <tr key={r.prompt}>
                                        <td>{fmtInt(r.prompt)}</td>
                                        <td>{Math.floor(r.prompt / BLOCK)}</td>
                                        <td>{fmtInt(r.hit)}</td>
                                        <td>{r.prompt - r.hit}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="note">
                        The prompt is identical every time, yet the last column is never 0, and it is not the same for every length. Which two rules
                        give exactly these numbers?
                    </p>
                </Card>
                <Card title="Control: a hash without the parent">
                    <p>
                        Cached: A = [a, x…] and B = [b, y…]. Now C = [a, y…] arrives. Its y blocks hold the same tokens as B's, at the same positions,
                        but B computed them after b.
                    </p>
                    <div className="readout">
                        <Counter
                            label="vLLM's chained hash"
                            value={`${chained.hitBlocks} hit`}
                            note={<span className="note">{chained.wrongBlocks} blocks taken from B</span>}
                        />
                        <Counter
                            label="position + tokens only"
                            value={`${flat.hitBlocks} hit`}
                            note={<span className="note">{flat.wrongBlocks} blocks taken from B</span>}
                        />
                    </div>
                    <p className="note">
                        The second number looks better. C would then read {flat.wrongBlocks} blocks of KV that were computed after a different
                        beginning, and nothing would report an error.
                    </p>
                </Card>
            </div>
            <Takeaway>
                A hit is a promise that the KV is the one this request would have computed. What does this say about where to put a timestamp or a
                user name in a prompt?
            </Takeaway>
        </Section>
    );
}
