// The life of every block, step by step, in a real trace: named, shared, idle, hit again, evicted.
import { useState } from 'react';
import { BlockPool, FreeQueue, TraceGantt } from '../../components/sched.tsx';
import { Card, Counter, Section, Segmented, Takeaway } from '../../components/ui.tsx';
import { narrate, replay, type Trace } from '../../lib/trace.ts';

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
            source="timeline"
            lead={
                <>
                    R1 to R5 share a 48-token system prompt (3 blocks) and add their own 20-token question. X is unrelated and large. The pool has{' '}
                    {trace.config.numBlocks - 1} usable blocks. Before you move to the next step, say what the counts of blocks 1, 2 and 3 will be.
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
                <ol className="steplog">
                    {narrate(trace, i).map((line) => (
                        <li key={line}>{line}</li>
                    ))}
                </ol>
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
                </p>
            </Card>
            <Takeaway>
                Compare step 2 (R3 arrives while R1 and R2 run) with step 8 (R4 arrives when everybody has left). Both hit 3 blocks. Which of the two
                makes the free queue shorter, and by how much? Then look at the order in which a finished request's blocks join the queue.
            </Takeaway>
        </Section>
    );
}
