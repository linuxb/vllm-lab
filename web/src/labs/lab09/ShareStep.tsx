// One system prompt, N questions: the tokens and the blocks that sharing saves.
import { useState } from 'react';
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Legend, Section, Segmented, Takeaway, Zh } from '../../components/ui.tsx';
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
            zh="一段系统提示词，很多个问题"
            source="share"
            lead={
                <>
                    Every request starts with the same {fmtInt(data.systemTokens)}-token system prompt and ends with its own {data.questionTokens}
                    -token question. The control is the same traffic with prefix caching turned off.
                    <Zh>
                        每个请求都以同一段 {fmtInt(data.systemTokens)} 个 token 的系统提示词开头，后面接自己的 {data.questionTokens} 个 token
                        的问题。对照组是同样的流量，但关掉前缀缓存。
                    </Zh>
                </>
            }
        >
            <Predict
                question={
                    <>
                        16 such requests arrive in the <b>same step</b>, and the cache is empty. Nothing has been computed yet when the scheduler
                        looks them up. Can the second request already share the blocks of the first one? So how many prompt tokens does the GPU
                        compute in total?
                        <Zh>
                            16 个这样的请求在<b>同一步</b>
                            到达，缓存是空的。调度器查找的时候，什么都还没算出来。第二个请求能不能已经共用第一个请求的块？那么 GPU 一共要算多少 prompt
                            token？
                        </Zh>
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
                        <Zh>
                            “blocks” 是同时占用的 KV
                            块数的峰值。开着缓存时，同一步里的请求也会共用系统提示词的块：调度器在分出块的时候就登记了名字，比前向计算真正写入还早。如果请求一个接一个地来，不管开不开缓存，峰值都只是一个请求的量，所以缓存省的是计算，不是峰值显存。
                        </Zh>
                    </p>
                </Card>
            </Predict>
            <Takeaway>
                Sharing pays twice: fewer tokens to compute and fewer blocks in use, which leaves room for more requests. Sharing before the KV exists
                is a bold move. What has to be true inside the forward pass for it to be safe?
                <Zh>
                    共享有两份回报：要算的 token 更少；占用的块也更少，能留给更多请求。KV
                    还没写出来就先共享，是很大胆的一步。前向计算内部必须满足什么条件，这样做才安全？
                </Zh>
            </Takeaway>
        </Section>
    );
}
