// Step 2: the engine loop. Our request Q next to two neighbours, as the real scheduler stepped them.
import { useState } from 'react';
import { BudgetBar, TraceGantt } from '../../components/sched.tsx';
import { Card, Legend, Section, Takeaway } from '../../components/ui.tsx';
import { KIND, narrate, replay } from '../../lib/trace.ts';
import type { Lab01Data } from './types.ts';

const LOOP = [
    { k: 'schedule', t: 'scheduler.schedule()', d: '这一步排谁、各几个 token' },
    { k: 'execute', t: 'executor.execute_model()', d: '一次 forward（GPU）' },
    { k: 'update', t: 'scheduler.update_from_output()', d: '追加新 token、判断结束' },
];

export function LoopStep({ data }: { data: Lab01Data }) {
    const trace = data.trace;
    const states = replay(trace);
    const q = trace.summary.find((s) => s.id === 'Q')!;
    const [sel, setSel] = useState(q.firstToken ?? 0);
    const st = trace.steps[sel];
    const n1 = trace.requests.find((r) => r.id === 'N1')!;
    return (
        <Section
            id="loop"
            step="2 引擎循环"
            title="EngineCore.step()：调度 → forward → 记账，一圈就是一步"
            source="trace"
            lead={
                <>
                    我们的请求 Q（{trace.requests.find((r) => r.id === 'Q')!.prompt} 个 token 的 prompt）不是一个人在用
                    GPU。这里它和两个邻居一起，被真实的 v1 Scheduler 一步步调度：N1 是一篇 {n1.prompt} token 的长文档，N2 是稍后到达的短对话。每步的
                    token 预算是 {trace.config.budget}。
                </>
            }
        >
            <Card title="EngineCore 的忙循环（vllm/v1/engine/core.py:718 step()）">
                <div className="loop-strip">
                    {LOOP.map((l, i) => (
                        <div key={l.k} className="loop-box">
                            <div className="mono small">{l.t}</div>
                            <div className="note">{l.d}</div>
                            {i < LOOP.length - 1 && <span className="loop-arrow">→</span>}
                        </div>
                    ))}
                    <span className="loop-back">↺ 下一步</span>
                </div>
                <TraceGantt trace={trace} states={states} sel={sel} onSelect={setSel} />
                <Legend
                    items={[
                        { label: KIND.prefill.name, color: KIND.prefill.color },
                        { label: KIND.decode.name, color: KIND.decode.color },
                        { label: '斜线 = 在 waiting 里排队', color: '--axis' },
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
                <p className="note">点上面的步号切换。右边的 TTFT 列 = 从到达到拿到第一个 token 经过了几步。</p>
            </Card>
            <Takeaway>
                Q 在第 {q.arrive} 步就到了，可那一步 N1 的长文档正在 prefill，把 {trace.config.budget} 个 token 的预算全用光了，Q 只能排队。到第{' '}
                {q.firstToken} 步 N1 剩下的部分不到一壶，Q 的 {trace.requests.find((r) => r.id === 'Q')!.prompt} 个 token
                才挤进去，同一步就采样出了第一个 token。
                <b>首 token 延迟（TTFT）= 排队 + prefill</b>；之后每步出 1 个 token，间隔就是 TPOT。Lab 05 会专门拆解怎么缩短它们。
            </Takeaway>
        </Section>
    );
}
