// What memory pressure takes away: one prefix losing blocks, then many prefixes competing for the pool.
import { useState } from 'react';
import { LineChart, type LineSeries } from '../../components/LineChart.tsx';
import { Card, Section, Segmented, Takeaway, Zh } from '../../components/ui.tsx';
import { Predict } from './Predict.tsx';
import type { CliffData, CliffRow, CliffRun, PressureData } from './types.ts';

const pct = (v: number) => `${(v * 100).toFixed(v > 0 && v < 1 ? 1 : 0)}%`;

type Metric = 'hitRate' | 'computedPerRequest';
type Run = 'roundRobin' | 'random' | 'headFirst' | 'off';
const RUNS: { key: Run; label: string; color: string; dashed?: boolean }[] = [
    { key: 'roundRobin', label: 'round-robin', color: '--sA' },
    { key: 'random', label: 'random order', color: '--sC' },
    { key: 'headFirst', label: 'freed head first', color: '--sB', dashed: true },
    { key: 'off', label: 'caching off', color: '--s7', dashed: true },
];

export function EvictStep({ pressure, cliff }: { pressure: PressureData; cliff: CliffData }) {
    const [metric, setMetric] = useState<Metric>('hitRate');
    const [k, setK] = useState(cliff.rows[0].k);
    const row = cliff.rows.find((r) => r.k === k) ?? cliff.rows[0];
    const show = (v: number) => (metric === 'hitRate' ? pct(v) : v.toFixed(0));
    const series = (key: 'tailFirst' | 'headFirst', label: string, color: string): LineSeries => ({
        key,
        label,
        color,
        dots: true,
        points: pressure.rows.map((r) => ({ x: r.taken, y: r[key].hit })),
    });
    const spread = (r: CliffRun) => (r.hitBlocks[0] === r.hitBlocks[1] ? `${r.hitBlocks[0]}` : `${r.hitBlocks[0]}–${r.hitBlocks[1]}`);
    const cells = (r: CliffRow) => [
        r.k,
        `${r.k * cliff.prefixBlocks}`,
        ...RUNS.slice(0, 3).map((run) => pct(r[run.key].hitRate)),
        pct(r.random.withinPool),
        r.random.reuseDistance.toFixed(0),
        r.roundRobin.evictions,
        ...RUNS.map((run) => r[run.key].computedPerRequest.toFixed(0)),
    ];
    return (
        <Section
            id="evict"
            step="4 Evict"
            title="What pressure takes away"
            zh="显存紧张时会丢掉什么"
            source="cliff"
            lead={
                <>
                    Requests run strictly one at a time here, so nothing ever queues. Whatever changes, changes because of the cache. The dashed
                    orange control replaces one vLLM rule: when a request ends, its blocks are given back <b>first block first</b> instead of last
                    block first.
                    <Zh>
                        这里的请求严格地一个接一个跑，所以从来没有排队。任何变化都来自缓存。橙色虚线的对照组替换了 vLLM 的一条规则：请求结束时，
                        <b>从第一个块开始</b>还，而不是从最后一个块开始还。
                    </Zh>
                </>
            }
        >
            <Predict
                question={
                    <>
                        A {pressure.prefixBlocks}-block prefix is idle in the cache. Another request takes 10 blocks, so 9 cached blocks must go. Does
                        it matter <b>which</b> 9 go? How many blocks does the next request with this prefix hit in each case?
                        <Zh>
                            缓存里闲置着一段 {pressure.prefixBlocks} 块的前缀。另一个请求拿走 10 个块，所以有 9 个缓存块必须让位。让<b>哪</b> 9
                            个走，有没有区别？两种情况下，下一个用这段前缀的请求各能命中几个块？
                        </Zh>
                    </>
                }
            >
                <Card
                    title="One prefix under pressure"
                    table={{
                        headers: ['blocks taken', 'still cached', 'hit, last block first (vLLM)', 'hit, first block first (control)'],
                        rows: pressure.rows.map((r) => [r.taken, r.tailFirst.resident, r.tailFirst.hit, r.headFirst.hit]),
                    }}
                >
                    <LineChart
                        ariaLabel="Blocks hit after another request took some of the cache"
                        xLabel="blocks taken by the other request"
                        height={280}
                        series={[
                            series('tailFirst', 'last block first (vLLM)', '--sA'),
                            { ...series('headFirst', 'first block first', '--sB'), dashed: true },
                        ]}
                        tip={(x) => {
                            const r = pressure.rows.find((p) => p.taken === x)!;
                            return {
                                title: `${x} blocks taken`,
                                rows: [
                                    { value: `${r.tailFirst.resident}`, label: 'prefix blocks still cached, in both runs' },
                                    { value: `${r.tailFirst.hit}`, label: 'hit, last block first', color: '--sA' },
                                    { value: `${r.headFirst.hit}`, label: 'hit, first block first', color: '--sB' },
                                ],
                            };
                        }}
                    />
                    <p className="note">
                        Both runs keep the same number of blocks. Only the choice of blocks differs.
                        <Zh>两次运行留下的块一样多，区别只在于留下的是哪些块。</Zh>
                    </p>
                </Card>
            </Predict>
            <Predict
                question={
                    <>
                        Now K different prefixes of {cliff.prefixBlocks} blocks take turns in a pool of {cliff.usableBlocks} blocks. Draw the hit rate
                        as K grows from 2 to 30: once when they come round-robin (1, 2, … K, 1, 2, …) and once in random order. Where does each curve
                        start to fall, and how steeply?
                        <Zh>
                            现在有 K 段不同的前缀，每段 {cliff.prefixBlocks} 块，轮流使用一个 {cliff.usableBlocks} 块的池子。画一画 K 从 2 增加到 30
                            时的命中率：一次是按顺序轮流来（1、2、… K、1、2、…），一次是随机顺序。两条曲线分别从哪里开始掉，掉得有多陡？
                        </Zh>
                    </>
                }
            >
                <Card
                    title={metric === 'hitRate' ? 'Hit rate of the prefix blocks' : 'Prompt tokens computed per request'}
                    tools={
                        <Segmented
                            label="Metric"
                            value={metric}
                            onChange={setMetric}
                            options={[
                                { id: 'hitRate', label: 'hit rate' },
                                { id: 'computedPerRequest', label: 'computed tokens' },
                            ]}
                        />
                    }
                    table={{
                        headers: [
                            'K',
                            'blocks needed for all',
                            'hit: round-robin',
                            'hit: random',
                            'hit: head first',
                            'random: revisits within the pool size',
                            'random: mean reuse distance (blocks)',
                            'evictions: round-robin',
                            ...RUNS.map((r) => `computed: ${r.label}`),
                        ],
                        rows: cliff.rows.map(cells),
                    }}
                >
                    <LineChart
                        ariaLabel="Result for each number of prefixes"
                        xLabel="K = number of different prefixes"
                        yFormat={(v) => (metric === 'hitRate' ? `${Math.round(v * 100)}%` : String(v))}
                        selectedX={k}
                        onSelectX={setK}
                        series={RUNS.filter((r) => metric !== 'hitRate' || r.key !== 'off').map((r) => ({
                            ...r,
                            dots: !r.dashed,
                            points: cliff.rows.map((c) => ({ x: c.k, y: c[r.key][metric] })),
                        }))}
                        tip={(x) => {
                            const r = cliff.rows.find((c) => c.k === x)!;
                            return {
                                title: `K = ${x}: ${x * cliff.prefixBlocks} blocks for a pool of ${cliff.usableBlocks}`,
                                rows: RUNS.map((run) => ({ value: show(r[run.key][metric]), label: run.label, color: run.color })),
                            };
                        }}
                    />
                    <div className="tablewrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>K = {row.k}</th>
                                    <th>hit blocks per request (min–max)</th>
                                    <th>mean reuse distance</th>
                                    <th>revisits within the pool size</th>
                                    <th>hit rate</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(['roundRobin', 'random'] as const).map((key) => (
                                    <tr key={key}>
                                        <td>{key === 'random' ? 'random order' : 'round-robin'}</td>
                                        <td>
                                            {spread(row[key])} of {cliff.prefixBlocks}
                                        </td>
                                        <td>{row[key].reuseDistance.toFixed(0)} blocks</td>
                                        <td>{pct(row[key].withinPool)}</td>
                                        <td>{pct(row[key].hitRate)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="note">
                        Move over the chart to pick K. <b>Reuse distance</b> = how many blocks of prefixes were used from one visit of a prefix to its
                        next visit, itself included. It comes from the arrival order alone, before any cache is simulated. Compare the last two
                        columns. The first round, which only loads the cache, is left out.
                        <Zh>
                            在图上移动来选择 K。<b>重用距离</b> =
                            从一段前缀的这次访问到下次访问之间，一共用到了多少块前缀（包括它自己）。它只由到达顺序算出，不需要模拟缓存。比较最后两列。第一轮只是在装填缓存，没有计入。
                        </Zh>
                    </p>
                </Card>
            </Predict>
            <Takeaway>
                The pool and the prefixes are the same in the round-robin and the random run; only the order differs. So “how many different prefixes
                do we have?” is not enough to size a cache. And nothing queues here, yet the work per request still jumps: switch to computed tokens
                and compare with caching off.
                <Zh>
                    轮流和随机两次运行，池子和前缀都一样，只有顺序不同。所以只知道“有多少种前缀”，还不足以决定缓存该多大。而且这里没有任何排队，每个请求的工作量却照样猛增：切换到
                    computed tokens，再和关掉缓存的那条线比一比。
                </Zh>
            </Takeaway>
        </Section>
    );
}
