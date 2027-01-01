// Step 2: the engine loop. Our request Q next to two neighbors, as the real scheduler stepped them.
import { useState } from 'react';
import { BudgetBar, StepLog, TraceGantt } from '../../components/sched.tsx';
import { Card, Legend, Section, Takeaway, Zh } from '../../components/ui.tsx';
import { KIND, replay } from '../../lib/trace.ts';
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
            zh="EngineCore.step()：调度 → 前向计算 → 记账，转一圈就是一步"
            source="trace"
            lead={
                <>
                    Our request Q (a {qReq.prompt}-token prompt) does not have the GPU to itself. Here it runs next to two neighbors and is scheduled
                    step by step by the real v1 Scheduler: N1 is a {n1.prompt}-token document, and N2 is a short chat that arrives later. The token
                    budget is {trace.config.budget} per step.
                    <Zh>
                        我们的请求 Q（prompt 有 {qReq.prompt} 个 token）并不独占 GPU。它和两个邻居一起跑，由真实的 v1 Scheduler 一步步调度：N1 是一份{' '}
                        {n1.prompt} 个 token 的文档，N2 是晚一点到的简短对话。每一步的 token 预算是 {trace.config.budget}。
                    </Zh>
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
                <StepLog trace={trace} stepIndex={sel} />
                <p className="note">
                    Click a step number above to switch steps. The TTFT column on the right counts the steps from arrival to the first token.
                    <Zh>点击上面的步数可以切换步骤。右边的 TTFT 一栏，数的是从到达到第一个 token 经过了几步。</Zh>
                </p>
            </Card>
            <Takeaway>
                Q arrives in step {q.arrive}, but in that step the long document of N1 is in prefill and uses all {trace.config.budget} tokens of the
                budget, so Q waits. In step {q.firstToken} the rest of N1 is less than a full kettle, so the {qReq.prompt} tokens of Q fit in, and its
                first token is sampled in the same step. <b>Time to first token (TTFT) = queueing + prefill.</b> After that Q gets 1 token per step,
                and the gap between tokens is TPOT. Lab 05 will dig into how to make both shorter.
                <Zh>
                    Q 在第 {q.arrive} 步到达，但那一步 N1 的长文档正在 prefill，把 {trace.config.budget} 个 token 的预算全占了，所以 Q 只能等。到第{' '}
                    {q.firstToken} 步，N1 剩下的不够装满一壶，Q 的 {qReq.prompt} 个 token 就放得下了，第一个 token 也在同一步采样出来。
                    <b>首 token 时间（TTFT）= 排队 + prefill。</b>之后 Q 每步得到 1 个 token，token 之间的间隔就是 TPOT。怎样让两者都变短，留给 Lab 05
                    细讲。
                </Zh>
            </Takeaway>
        </Section>
    );
}
