// Step through a real scheduler trace: what schedule() decided, why, which line of the
// algorithm did it, and what the token budget, the requests and the KV block pool look like.
import { useState } from 'react';
import { BlockPool, BudgetBar, FreeQueue, TokenBars, TraceGantt } from '../../components/sched.tsx';
import { Card, Counter, Legend, Section, Segmented } from '../../components/ui.tsx';
import { useRafLoop } from '../../lib/anim.ts';
import { KIND, narrate, replay, reqColor, type Trace } from '../../lib/trace.ts';
import { SCENARIOS, type Lab03Data, type ScenarioId } from './types.ts';

// The core of Scheduler.schedule(), stripped of encoders, spec decode, LoRA and KV connectors.
const CODE: { id?: string; text: string; ref?: string }[] = [
    { text: 'def schedule():', ref: 'scheduler.py:698' },
    { text: '    token_budget = max_num_batched_tokens' },
    { text: '    # ① 先排 RUNNING：已经在跑的请求优先（decode 优先）', ref: ':792' },
    { id: 'run', text: '    for req in running:' },
    { id: 'run', text: '        n = req.num_tokens - req.num_computed_tokens   # 还差几个没算' },
    { id: 'chunkrun', text: '        n = min(n, long_prefill_token_threshold, token_budget)' },
    { id: 'preempt', text: '        while not kv.allocate_slots(req, n):         # 块不够', ref: 'kv_cache_manager.py:379' },
    { id: 'preempt', text: '            preempt(running.pop())                 # 抢占队尾，释放它的块' },
    { id: 'run', text: '        token_budget -= n' },
    { text: '    # ② 再排 WAITING：本步只要发生过抢占就跳过', ref: ':1048' },
    { id: 'wait', text: '    while waiting and token_budget > 0:' },
    { id: 'seqs', text: '        if len(running) == max_num_seqs: break' },
    { id: 'hit', text: '        blocks, n_hit = kv.get_computed_blocks(req)   # prefix cache', ref: 'kv_cache_manager.py:266' },
    { id: 'chunk', text: '        n = min(req.num_tokens - n_hit, token_budget)  # 放不下就切块' },
    { id: 'nokv', text: '        if not kv.allocate_slots(req, n, blocks): break' },
    { id: 'wait', text: '        running.append(waiting.pop()); token_budget -= n' },
    { text: '    return SchedulerOutput(num_scheduled_tokens, ...)' },
];

function activeLines(trace: Trace, i: number): Set<string> {
    const st = trace.steps[i];
    const on = new Set<string>();
    const fromRunning = st.sched.filter((r) => r.kind === 'decode' || (r.start > 0 && !r.hit));
    const admitted = st.sched.filter((r) => r.kind !== 'decode' && (r.hit > 0 || r.start === 0));
    if (fromRunning.length) on.add('run');
    if (fromRunning.some((r) => r.kind !== 'decode')) on.add('chunkrun');
    if (st.preempted.length) on.add('preempt');
    if (admitted.length) on.add('wait');
    if (admitted.some((r) => r.hit > 0)) on.add('hit');
    if (admitted.some((r) => !r.done)) on.add('chunk');
    if (st.waiting.length && !st.preempted.length) {
        if (st.running.length >= trace.config.maxSeqs) on.add('seqs');
        else if (st.used < trace.config.budget) on.add('nokv');
    }
    return on;
}

export function PlayerStep({ data }: { data: Lab03Data }) {
    const [sc, setSc] = useState<ScenarioId>('continuous');
    const [sel, setSel] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [acc, setAcc] = useState(0);
    const trace = data[sc];
    const states = replay(trace);
    const i = Math.min(sel, trace.steps.length - 1);
    const st = trace.steps[i];
    const on = activeLines(trace, i);
    const snap = st.pool;
    const usable = snap.ref.length - 1;
    const inUse = snap.ref.filter((r, b) => b > 0 && r > 0).length;
    const cached = snap.ref.filter((r, b) => b > 0 && r === 0 && snap.hashed[b]).length;
    const meta = SCENARIOS[sc];

    useRafLoop(playing, (dt) => {
        const next = acc + dt;
        if (next < 1100) return setAcc(next);
        setAcc(0);
        setSel((s) => {
            if (s + 1 >= trace.steps.length) {
                setPlaying(false);
                return s;
            }
            return s + 1;
        });
    });
    const pick = (v: ScenarioId) => {
        setSc(v);
        setSel(0);
        setPlaying(false);
    };

    return (
        <Section
            id="player"
            step="1 逐步回放"
            title="真实 Scheduler 的每一步"
            source={sc}
            lead={
                <>
                    下面每一格都来自 vLLM 自己的 <code>Scheduler.schedule()</code>：probe 把请求喂给它，假装 GPU 跑完了，再调用{' '}
                    <code>update_from_output()</code>，一步一步记下它的决定。选一个场景，按「播放」或点上面的步号。
                </>
            }
        >
            <Card
                title={meta.title}
                tools={
                    <Segmented
                        label="场景"
                        value={sc}
                        onChange={pick}
                        options={(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => ({ id, label: SCENARIOS[id].short }))}
                    />
                }
            >
                <p className="sub">
                    {meta.what} <b>看点：</b>
                    {meta.watch}
                </p>
                <div className="chips-row">
                    <span className="chip">max_num_batched_tokens = {trace.config.budget}</span>
                    <span className="chip">max_num_seqs = {trace.config.maxSeqs}</span>
                    <span className="chip">
                        KV 池 {usable} 块 × {trace.config.blockSize} token
                    </span>
                    <span className="chip">prefix caching {trace.config.prefixCaching ? '开' : '关'}</span>
                </div>
                <TraceGantt trace={trace} states={states} sel={i} onSelect={(v) => (setSel(v), setPlaying(false))} />
                <Legend
                    items={[
                        { label: KIND.prefill.name, color: KIND.prefill.color },
                        { label: KIND.decode.name, color: KIND.decode.color },
                        { label: KIND.resume.name, color: KIND.resume.color },
                        { label: '浅色 = 还没读完（不采样）', color: '--axis' },
                        { label: '斜线 = waiting 排队；红 = 被抢占', color: '--grid' },
                    ]}
                />
                <div className="range-row">
                    <button className="btn" type="button" onClick={() => (i + 1 >= trace.steps.length && setSel(0), setPlaying((p) => !p))}>
                        {playing ? '暂停' : '播放'}
                    </button>
                    <button className="ghost" type="button" onClick={() => setSel(Math.max(0, i - 1))} disabled={i === 0}>
                        ◀ 上一步
                    </button>
                    <button
                        className="ghost"
                        type="button"
                        onClick={() => setSel(Math.min(trace.steps.length - 1, i + 1))}
                        disabled={i + 1 >= trace.steps.length}
                    >
                        下一步 ▶
                    </button>
                    <input
                        type="range"
                        min={0}
                        max={trace.steps.length - 1}
                        value={i}
                        aria-label="选择第几步"
                        onChange={(e) => (setSel(+e.target.value), setPlaying(false))}
                    />
                    <span className="mono">
                        step {st.step} / {trace.steps.length - 1}
                    </span>
                </div>
            </Card>

            <div className="grid2">
                <Card title={`step ${st.step}：调度器为什么这么排`}>
                    <ol className="steplog">
                        {narrate(trace, i).map((l, k) => (
                            <li key={k} className="pop">
                                {l}
                            </li>
                        ))}
                    </ol>
                </Card>
                <Card title="对应 schedule() 里的哪几行">
                    <pre className="code">
                        {CODE.map((l, k) => (
                            <div key={k} className={l.id && on.has(l.id) ? 'hl' : undefined}>
                                <span>{l.text}</span>
                                {l.ref && <span className="ref">{l.ref}</span>}
                            </div>
                        ))}
                    </pre>
                    <p className="note">
                        简化版：去掉了多模态 encoder、投机解码、LoRA、KV connector 等分支。真身在 vllm/v1/core/sched/scheduler.py。
                    </p>
                </Card>
            </div>

            <Card title="这一步的 token 预算（一个水壶，按顺序倒进各个杯子）">
                <BudgetBar trace={trace} step={st} />
                <div className="queues">
                    <span className="note">running</span>
                    {st.running.map((id) => (
                        <span key={id} className="qchip" style={{ borderColor: `var(${reqColor(trace, id)})` }}>
                            {id}
                        </span>
                    ))}
                    <span className="note" style={{ marginLeft: 14 }}>
                        waiting
                    </span>
                    {st.waiting.length === 0 && <span className="note">空</span>}
                    {st.waiting.map((id) => (
                        <span key={id} className={`qchip${st.preempted.includes(id) ? ' bad' : ''}`}>
                            {id}
                        </span>
                    ))}
                </div>
                <TokenBars trace={trace} states={states[i]} />
                <p className="note">
                    每条是一个请求的全部 token（prompt + max_tokens，虚线是 prompt 的结尾）。斜线 = prefix cache 命中，浅色 = 以前步骤算过，深色 =
                    本步算的。
                </p>
            </Card>

            <Card title="KV block 池（schedule() 之后，也就是这一步 forward 时 GPU 上的样子）">
                <div className="readout">
                    <Counter label="正在用的块" value={`${inUse} / ${usable}`} />
                    <Counter label="空闲但留着缓存" value={cached} note={<span className="note">ref_cnt=0 但有 hash</span>} />
                    <Counter label="空闲队列长度" value={snap.free.length} />
                    <Counter label="本步抢占" value={st.preempted.length ? st.preempted.join('、') : '无'} />
                </div>
                <BlockPool trace={trace} stepIndex={i} />
                <FreeQueue trace={trace} stepIndex={i} />
                <p className="note">
                    颜色 = 属于哪个请求；×N = ref_cnt（N 个请求共享这个块）；虚线浅色“缓存”= 没人用了但 hash 还在，命中时用 <code>touch()</code>{' '}
                    从空闲队列里摘出来。<code>free_blocks()</code> 释放时，没 hash 的块插到队头（先复用），有 hash
                    的排到队尾（LRU）；分配新块从队头拿，顺手清掉它的 hash（<code>_maybe_evict_cached_block</code>）。block 0 是 null block。
                </p>
            </Card>
        </Section>
    );
}
