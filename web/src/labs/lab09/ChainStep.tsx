// What a changed token, a salt and the prompt length do to the hit, and what breaks without the parent hash.
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Counter, Legend, Section, Takeaway, Zh } from '../../components/ui.tsx';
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
            zh="前缀从哪里开始对不上"
            source="chain"
            lead={
                <>
                    The probe sends a {fmtInt(data.promptTokens)}-token prompt ({Math.floor(data.promptTokens / BLOCK)} full blocks and 2 tokens),
                    lets it finish, then sends a second prompt that is slightly different. What counts is how many tokens of the second one come from
                    the cache.
                    <Zh>
                        探针先发一个 {fmtInt(data.promptTokens)} 个 token 的 prompt（{Math.floor(data.promptTokens / BLOCK)} 个满块加 2 个
                        token），等它跑完，再发一个稍有不同的 prompt。要看的是第二个 prompt 有多少 token 来自缓存。
                    </Zh>
                </>
            }
        >
            <Predict
                question={
                    <>
                        You change <b>one</b> token. How many of the {fmtInt(data.promptTokens)} tokens still hit if it sits in the last full block?
                        In the middle? In block 0? And what if the prompt is the same but comes from another tenant (<code>cache_salt</code>)?
                        <Zh>
                            你只改<b>一个</b> token。如果它在最后一个满块里，{fmtInt(data.promptTokens)} 个 token 里还能命中多少？在中间呢？在 0
                            号块呢？如果 prompt 一模一样，但来自另一个租户（<code>cache_salt</code> 不同）呢？
                        </Zh>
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
                <Card title="The same prompt twice, at six lengths" zh="同一个 prompt 发两次，六种长度">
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
                        <Zh>每次 prompt 都完全相同，最后一列却从来不是 0，而且不同长度还不一样。是哪两条规则，正好得出这些数字？</Zh>
                    </p>
                </Card>
                <Card title="Control: a hash without the parent" zh="对照实验：哈希里不放上一块的名字">
                    <p>
                        Cached: A = [a, x…] and B = [b, y…]. Now C = [a, y…] arrives. Its y blocks hold the same tokens as B's, at the same positions,
                        but B computed them after b.
                        <Zh>
                            缓存里有 A = [a, x…] 和 B = [b, y…]，现在来了 C = [a, y…]。它的 y 块和 B 的 token 相同、位置也相同，但 B 是接在 b
                            后面算出来的。
                        </Zh>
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
                        <Zh>
                            第二个数字看起来更好。可是这样一来，C 会读到 {flat.wrongBlocks} 个接在另一个开头后面算出来的 KV 块，而且不会有任何报错。
                        </Zh>
                    </p>
                </Card>
            </div>
            <Takeaway>
                A hit is a promise that the KV is the one this request would have computed. What does this say about where to put a timestamp or a
                user name in a prompt?
                <Zh>命中是一种承诺：这份 KV 和这个请求自己算出来的完全一样。那么，时间戳或用户名应该放在 prompt 的什么位置？</Zh>
            </Takeaway>
        </Section>
    );
}
