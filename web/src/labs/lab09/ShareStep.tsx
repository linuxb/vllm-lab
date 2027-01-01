// One system prompt, N questions: the tokens and the blocks that sharing saves.
import { useState } from 'react';
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Legend, Section, Segmented, Takeaway } from '../../components/ui.tsx';
import { fmtInt } from '../../lib/format.ts';
import { Predict } from './Predict.tsx';
import type { ShareData, ShareRow } from './types.ts';

const ARRIVAL = { together: 'all in the same step', apart: 'one after another' } as const;

export function ShareStep({ data }: { data: ShareData }) {
    const [arrival, setArrival] = useState<ShareRow['arrival']>('together');
    const rows = data.rows.filter((r) => r.arrival === arrival);
    const name = (r: ShareRow) => `${r.n} request${r.n > 1 ? 's' : ''}, caching ${r.caching ? 'on' : 'off'}`;
    return (
        <Section
            id="share"
            step="2 Share"
            title="One system prompt, many questions"
            source="share"
            lead={
                <>
                    Every request starts with the same {fmtInt(data.systemTokens)}-token system prompt and ends with its own {data.questionTokens}
                    -token question. The control is the same traffic with prefix caching turned off.
                </>
            }
        >
            <Predict
                question={
                    <>
                        16 such requests arrive in the <b>same step</b>, and the cache is empty. Nothing has been computed yet when the scheduler
                        looks them up. Can the second request already share the blocks of the first one? So how many prompt tokens does the GPU
                        compute in total?
                    </>
                }
            >
                <Card
                    title="Prompt tokens: computed and reused"
                    tools={
                        <Segmented
                            label="Arrival"
                            value={arrival}
                            onChange={setArrival}
                            options={(Object.keys(ARRIVAL) as ShareRow['arrival'][]).map((id) => ({ id, label: ARRIVAL[id] }))}
                        />
                    }
                    table={{
                        headers: ['requests', 'computed tokens', 'hit tokens', 'hit rate', 'peak KV blocks'],
                        rows: rows.map((r) => [
                            name(r),
                            r.scheduledTokens,
                            r.hitTokens,
                            `${((r.hitTokens / (r.hitTokens + r.scheduledTokens)) * 100).toFixed(1)}%`,
                            r.peak.usedBlocks,
                        ]),
                    }}
                >
                    <BarChart
                        ariaLabel="Computed and reused prompt tokens for each number of requests"
                        labelWidth={190}
                        right={230}
                        tickFormat={fmtInt}
                        rows={rows.map((r) => ({
                            key: name(r),
                            label: name(r),
                            segments: [
                                { value: r.scheduledTokens, color: '--sB', name: 'computed' },
                                { value: r.hitTokens, color: '--sA', name: 'reused from the cache' },
                            ],
                            valueText: `${fmtInt(r.scheduledTokens)} computed · ${fmtInt(r.peak.usedBlocks)} blocks`,
                            tip: (s) => ({ title: name(r), rows: [{ value: `${fmtInt(s.value)} tokens`, label: s.name, color: s.color }] }),
                        }))}
                    />
                    <Legend
                        items={[
                            { label: 'computed', color: '--sB' },
                            { label: 'reused from the cache', color: '--sA' },
                        ]}
                    />
                    <p className="note">
                        “blocks” is the peak number of KV blocks in use. With caching on, the requests of one step share the system prompt's blocks
                        too: the scheduler registers the names of a request's blocks when it hands them out, before the forward pass fills them. When
                        the requests come one after another, the peak is a single request either way, so caching saves computation but not peak
                        memory.
                    </p>
                </Card>
            </Predict>
            <Takeaway>
                Sharing pays twice: fewer tokens to compute and fewer blocks in use, which leaves room for more requests. Sharing before the KV exists
                is a bold move. What has to be true inside the forward pass for it to be safe?
            </Takeaway>
        </Section>
    );
}
