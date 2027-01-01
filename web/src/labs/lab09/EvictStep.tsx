// What memory pressure takes away: one prefix losing blocks, then many prefixes competing for the pool.
import { useState } from 'react';
import { LineChart, type LineSeries } from '../../components/LineChart.tsx';
import { Card, Section, Segmented, Takeaway } from '../../components/ui.tsx';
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
            source="cliff"
            lead={
                <>
                    Requests run strictly one at a time here, so nothing ever queues. Whatever changes, changes because of the cache. The dashed
                    orange control replaces one vLLM rule: when a request ends, its blocks are given back <b>first block first</b> instead of last
                    block first.
                </>
            }
        >
            <Predict
                question={
                    <>
                        A {pressure.prefixBlocks}-block prefix is idle in the cache. Another request takes 10 blocks, so 9 cached blocks must go. Does
                        it matter <b>which</b> 9 go? How many blocks does the next request with this prefix hit in each case?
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
                    <p className="note">Both runs keep the same number of blocks. Only the choice of blocks differs.</p>
                </Card>
            </Predict>
            <Predict
                question={
                    <>
                        Now K different prefixes of {cliff.prefixBlocks} blocks take turns in a pool of {cliff.usableBlocks} blocks. Draw the hit rate
                        as K grows from 2 to 30: once when they come round-robin (1, 2, … K, 1, 2, …) and once in random order. Where does each curve
                        start to fall, and how steeply?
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
                    </p>
                </Card>
            </Predict>
            <Takeaway>
                The pool and the prefixes are the same in the round-robin and the random run; only the order differs. So “how many different prefixes
                do we have?” is not enough to size a cache. And nothing queues here, yet the work per request still jumps: switch to computed tokens
                and compare with caching off.
            </Takeaway>
        </Section>
    );
}
