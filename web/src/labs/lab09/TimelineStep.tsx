// The life of every block, step by step, in a real trace: named, shared, idle, hit again, evicted.
import { useState } from 'react';
import { BlockPool, FreeQueue, StepLog, TraceGantt } from '../../components/sched.tsx';
import { Card, Counter, Section, Segmented, Takeaway, Zh } from '../../components/ui.tsx';
import { replay, type Trace } from '../../lib/trace.ts';

type Moment = 'pool' | 'after';

export function TimelineStep({ trace }: { trace: Trace }) {
    const [i, setI] = useState(0);
    const [moment, setMoment] = useState<Moment>('pool');
    const last = trace.steps.length - 1;
    const st = trace.steps[i];
    const snap = st[moment];
    const count = (test: (ref: number, block: number) => boolean) => snap.ref.filter((r, b) => b > 0 && test(r, b)).length;
    return (
        <Section
            id="timeline"
            step="3 Life of a block"
            title="Follow the reference counts"
            zh="盯住引用计数"
            source="timeline"
            lead={
                <>
                    R1 to R5 share a 48-token system prompt (3 blocks) and add their own 20-token question. X is unrelated and large. The pool has{' '}
                    {trace.config.numBlocks - 1} usable blocks. Before you move to the next step, say what the counts of blocks 1, 2 and 3 will be.
                    <Zh>
                        R1 到 R5 共用一段 48 个 token 的系统提示词（3 个块），再加上各自 20 个 token 的问题。X 和它们无关，而且很大。池子有{' '}
                        {trace.config.numBlocks - 1} 个可用的块。进入下一步之前，先说说 1、2、3 号块的计数会变成多少。
                    </Zh>
                </>
            }
        >
            <Card title="Steps">
                <TraceGantt trace={trace} states={replay(trace)} sel={i} onSelect={setI} />
                <div className="range-row">
                    <button className="ghost" type="button" onClick={() => setI(i - 1)} disabled={i === 0}>
                        ◀ Back
                    </button>
                    <button className="btn" type="button" onClick={() => setI(i + 1)} disabled={i === last}>
                        Next ▶
                    </button>
                    <input type="range" min={0} max={last} value={i} aria-label="Pick a step" onChange={(e) => setI(+e.target.value)} />
                    <span className="mono">
                        step {st.step} / {last}
                    </span>
                </div>
                <StepLog trace={trace} stepIndex={i} />
            </Card>
            <Card
                title={`KV block pool, step ${st.step}`}
                tools={
                    <Segmented
                        label="Moment"
                        value={moment}
                        onChange={setMoment}
                        options={[
                            { id: 'pool', label: 'during the forward pass' },
                            { id: 'after', label: 'after finished requests left' },
                        ]}
                    />
                }
            >
                <div className="readout">
                    <Counter label="in use" value={count((r) => r > 0)} />
                    <Counter label="shared (ref_cnt ≥ 2)" value={count((r) => r > 1)} />
                    <Counter label="idle but cached" value={count((r, b) => r === 0 && snap.hashed[b] === 1)} />
                    <Counter label="free queue length" value={snap.free.length} />
                </div>
                <BlockPool trace={trace} stepIndex={i} which={moment} />
                <FreeQueue trace={trace} stepIndex={i} which={moment} />
                <p className="note">
                    ×N = <code>ref_cnt</code>. Dashed and light “cached” = count 0, in the free queue, still has its name. Blocks without a name go to
                    the front of the queue, named blocks go to the back. Block 0 is a placeholder.
                    <Zh>
                        ×N = <code>ref_cnt</code>。虚线浅色的 “cached” = 计数为 0、在空闲队列里、名字还在。没有名字的块排到队首，有名字的排到队尾。0
                        号块只是占位。
                    </Zh>
                </p>
            </Card>
            <Takeaway>
                Compare step 2 (R3 arrives while R1 and R2 run) with step 8 (R4 arrives when everybody has left). Both hit 3 blocks. Which of the two
                makes the free queue shorter, and by how much? Then look at the order in which a finished request's blocks join the queue.
                <Zh>
                    比较第 2 步（R1、R2 还在跑时 R3 到达）和第 8 步（所有人都走了以后 R4 到达）。两次都命中 3
                    个块。哪一次会让空闲队列变短，短多少？再看看一个请求完成后，它的块按什么顺序进入队列。
                </Zh>
            </Takeaway>
        </Section>
    );
}
