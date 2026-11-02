// Step 2: the engine loop. Our request Q next to two neighbors, as the real scheduler stepped them.
import { useState } from 'react';
import { BudgetBar, TraceGantt } from '../../components/sched.tsx';
import { Card, Legend, Section, Takeaway } from '../../components/ui.tsx';
import { KIND, narrate, replay } from '../../lib/trace.ts';
import type { Lab01Data } from './types.ts';

const LOOP = [
    { k: 'schedule', t: 'scheduler.schedule()', d: 'who runs now, how many tokens each' },
    { k: 'execute', t: 'executor.execute_model()', d: 'one forward pass (GPU)' },
    { k: 'update', t: 'scheduler.update_from_output()', d: 'append new tokens, check for finish' },
];

export function LoopStep({ data }: { data: Lab01Data }) {
    const trace = data.trace;
    const states = replay(trace);
    const q = trace.summary.find((s) => s.id === 'Q')!;
    const qReq = trace.requests.find((r) => r.id === 'Q')!;
    const n1 = trace.requests.find((r) => r.id === 'N1')!;
    const [sel, setSel] = useState(q.firstToken ?? 0);
    const st = trace.steps[sel];
    return (
        <Section
            id="loop"
            step="2 Engine loop"
            title="EngineCore.step(): schedule → forward pass → bookkeeping; one turn is one step"
            source="trace"
            lead={
                <>
                    Our request Q (a {qReq.prompt}-token prompt) does not have the GPU to itself. Here it runs next to two neighbors and is scheduled
                    step by step by the real v1 Scheduler: N1 is a {n1.prompt}-token document, and N2 is a short chat that arrives later. The token
                    budget is {trace.config.budget} per step.
                </>
            }
        >
            <Card title="The busy loop of EngineCore (vllm/v1/engine/core.py:718 step())">
                <div className="loop-strip">
                    {LOOP.map((l, i) => (
                        <div key={l.k} className="loop-box">
                            <div className="mono small">{l.t}</div>
                            <div className="note">{l.d}</div>
                            {i < LOOP.length - 1 && <span className="loop-arrow">→</span>}
                        </div>
                    ))}
                    <span className="loop-back">↺ next step</span>
                </div>
                <TraceGantt trace={trace} states={states} sel={sel} onSelect={setSel} />
                <Legend
                    items={[
                        { label: KIND.prefill.name, color: KIND.prefill.color },
                        { label: KIND.decode.name, color: KIND.decode.color },
                        { label: 'striped = queued in waiting', color: '--axis' },
                    ]}
                />
                <BudgetBar trace={trace} step={st} />
                <ol className="steplog">
                    {narrate(trace, sel).map((l, k) => (
                        <li key={`${sel}-${k}`} className="pop">
                            {l}
                        </li>
                    ))}
                </ol>
                <p className="note">
                    Click a step number above to switch steps. The TTFT column on the right counts the steps from arrival to the first token.
                </p>
            </Card>
            <Takeaway>
                Q arrives in step {q.arrive}, but in that step the long document of N1 is in prefill and uses all {trace.config.budget} tokens of the
                budget, so Q waits. In step {q.firstToken} the rest of N1 is less than a full kettle, so the {qReq.prompt} tokens of Q fit in, and its
                first token is sampled in the same step. <b>Time to first token (TTFT) = queueing + prefill.</b> After that Q gets 1 token per step,
                and the gap between tokens is TPOT. Lab 05 will dig into how to make both shorter.
            </Takeaway>
        </Section>
    );
}
