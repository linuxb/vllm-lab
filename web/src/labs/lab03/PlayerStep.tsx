// Step through a real scheduler trace: what schedule() decided, why, which line of the
// algorithm did it, and what the token budget, the requests and the KV block pool look like.
import { useState } from 'react';
import { BlockPool, BudgetBar, FreeQueue, StepLog, TokenBars, TraceGantt } from '../../components/sched.tsx';
import { Card, Counter, Legend, Section, Segmented, Zh } from '../../components/ui.tsx';
import { useRafLoop } from '../../lib/anim.ts';
import { KIND, replay, reqColor, type Trace } from '../../lib/trace.ts';
import { SCENARIOS, type Lab03Data, type ScenarioId } from './types.ts';

// The core of Scheduler.schedule(), stripped of encoders, spec decode, LoRA and KV connectors.
const CODE: { id?: string; text: string; ref?: string }[] = [
    { text: 'def schedule():', ref: 'scheduler.py:698' },
    { text: '    token_budget = max_num_batched_tokens' },
    { text: '    # ① RUNNING first: requests already running go first', ref: ':792' },
    { id: 'run', text: '    for req in running:' },
    { id: 'run', text: '        n = req.num_tokens - req.num_computed_tokens  # still to do' },
    { id: 'chunkrun', text: '        n = min(n, long_prefill_token_threshold, token_budget)' },
    { id: 'preempt', text: '        while not kv.allocate_slots(req, n):  # no room', ref: 'kv_cache_manager.py:379' },
    { id: 'preempt', text: '            preempt(running.pop())  # evict the tail, free its blocks' },
    { id: 'run', text: '        token_budget -= n' },
    { text: '    # ② then WAITING: skipped if anything was preempted', ref: ':1048' },
    { id: 'wait', text: '    while waiting and token_budget > 0:' },
    { id: 'seqs', text: '        if len(running) == max_num_seqs: break' },
    { id: 'hit', text: '        blocks, n_hit = kv.get_computed_blocks(req)  # prefix cache', ref: 'kv_cache_manager.py:266' },
    { id: 'chunk', text: '        n = min(req.num_tokens - n_hit, token_budget)  # chunk it' },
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
            step="1 Replay"
            title="Every step of the real Scheduler"
            zh="真实调度器的每一步"
            source={sc}
            lead={
                <>
                    Every cell below comes from vLLM's own <code>Scheduler.schedule()</code>: the probe feeds it requests, pretends the GPU ran, calls{' '}
                    <code>update_from_output()</code>, and records each decision, step by step. Pick a scenario, then press Play or click a step
                    number.
                    <Zh>
                        下面每一格都来自 vLLM 自己的 <code>Scheduler.schedule()</code>：探针喂给它请求，假装 GPU 跑完了，再调用{' '}
                        <code>update_from_output()</code>，把每个决定一步步记下来。先选一个场景，再按 Play，或者点击步数。
                    </Zh>
                </>
            }
        >
            <Card
                title={meta.title}
                zh={meta.titleZh}
                tools={
                    <Segmented
                        label="Scenario"
                        value={sc}
                        onChange={pick}
                        options={(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => ({ id, label: SCENARIOS[id].short }))}
                    />
                }
            >
                <p className="sub">
                    {meta.what} <b>What to watch:</b> {meta.watch}
                    <Zh>
                        {meta.whatZh}
                        <b>看点：</b>
                        {meta.watchZh}
                    </Zh>
                </p>
                <div className="chips-row">
                    <span className="chip">max_num_batched_tokens = {trace.config.budget}</span>
                    <span className="chip">max_num_seqs = {trace.config.maxSeqs}</span>
                    <span className="chip">
                        KV pool: {usable} blocks × {trace.config.blockSize} tokens
                    </span>
                    <span className="chip">prefix caching {trace.config.prefixCaching ? 'on' : 'off'}</span>
                </div>
                <TraceGantt trace={trace} states={states} sel={i} onSelect={(v) => (setSel(v), setPlaying(false))} />
                <Legend
                    items={[
                        { label: KIND.prefill.name, color: KIND.prefill.color },
                        { label: KIND.decode.name, color: KIND.decode.color },
                        { label: KIND.resume.name, color: KIND.resume.color },
                        { label: 'light = prompt not finished (no sampling)', color: '--axis' },
                        { label: 'striped = queued in waiting; red = preempted', color: '--grid' },
                    ]}
                />
                <div className="range-row">
                    <button className="btn" type="button" onClick={() => (i + 1 >= trace.steps.length && setSel(0), setPlaying((p) => !p))}>
                        {playing ? 'Pause' : 'Play'}
                    </button>
                    <button className="ghost" type="button" onClick={() => setSel(Math.max(0, i - 1))} disabled={i === 0}>
                        ◀ Back
                    </button>
                    <button
                        className="ghost"
                        type="button"
                        onClick={() => setSel(Math.min(trace.steps.length - 1, i + 1))}
                        disabled={i + 1 >= trace.steps.length}
                    >
                        Next ▶
                    </button>
                    <input
                        type="range"
                        min={0}
                        max={trace.steps.length - 1}
                        value={i}
                        aria-label="Pick a step"
                        onChange={(e) => (setSel(+e.target.value), setPlaying(false))}
                    />
                    <span className="mono">
                        step {st.step} / {trace.steps.length - 1}
                    </span>
                </div>
            </Card>

            <div className="grid2">
                <Card title={`Step ${st.step}: why the scheduler did this`} zh="调度器为什么这样做">
                    <StepLog trace={trace} stepIndex={i} />
                </Card>
                <Card title="Which lines of schedule() made the call" zh="是 schedule() 的哪几行做的决定">
                    <pre className="code">
                        {CODE.map((l, k) => (
                            <div key={k} className={l.id && on.has(l.id) ? 'hl' : undefined}>
                                <span>{l.text}</span>
                                {l.ref && <span className="ref">{l.ref}</span>}
                            </div>
                        ))}
                    </pre>
                    <p className="note">
                        Simplified: the branches for multimodal encoders, speculative decoding, LoRA and KV connectors are left out. The real code is
                        in vllm/v1/core/sched/scheduler.py.
                        <Zh>这是简化版：省略了多模态编码器、投机解码、LoRA 和 KV connector 的分支。真实代码在 vllm/v1/core/sched/scheduler.py。</Zh>
                    </p>
                </Card>
            </div>

            <Card title="This step's token budget (one kettle, poured into the cups in order)">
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
                    {st.waiting.length === 0 && <span className="note">empty</span>}
                    {st.waiting.map((id) => (
                        <span key={id} className={`qchip${st.preempted.includes(id) ? ' bad' : ''}`}>
                            {id}
                        </span>
                    ))}
                </div>
                <TokenBars trace={trace} states={states[i]} />
                <p className="note">
                    Each bar holds all the tokens of one request (prompt + max_tokens; the dashed line marks the end of the prompt). Striped = prefix
                    cache hit, light = computed in earlier steps, dark = computed in this step.
                    <Zh>
                        每条横条是一个请求的全部 token（prompt + max_tokens，虚线是 prompt 的结尾）。条纹 = 前缀缓存命中，浅色 =
                        之前的步骤算好的，深色 = 这一步算的。
                    </Zh>
                </p>
            </Card>

            <Card title="KV block pool (after schedule(): what the GPU sees during this step's forward pass)">
                <div className="readout">
                    <Counter label="blocks in use" value={`${inUse} / ${usable}`} />
                    <Counter label="free but still cached" value={cached} note={<span className="note">ref_cnt=0 but has a hash</span>} />
                    <Counter label="free queue length" value={snap.free.length} />
                    <Counter label="preempted this step" value={st.preempted.length ? st.preempted.join(', ') : 'none'} />
                </div>
                <BlockPool trace={trace} stepIndex={i} />
                <FreeQueue trace={trace} stepIndex={i} />
                <p className="note">
                    Color = which request owns the block; ×N = ref_cnt (N requests share it); dashed and light “cached” = nobody uses it, but its hash
                    is kept, and a hit takes it back out of the free queue with <code>touch()</code>. When <code>free_blocks()</code> releases blocks,
                    the ones without a hash go to the front of the queue (reused first) and the ones with a hash go to the back (LRU). New blocks come
                    from the front, and their old hash is dropped (<code>_maybe_evict_cached_block</code>). Block 0 is the null block.
                    <Zh>
                        颜色 = 块属于哪个请求；×N = ref_cnt（N 个请求共用）；虚线浅色的 “cached” = 没人在用，但哈希还留着，一旦命中，
                        <code>touch()</code> 会把它从空闲队列里拿回来。<code>free_blocks()</code>{' '}
                        还块时，没有哈希的排到队首（先被重用），有哈希的排到队尾（LRU）。新块从队首拿，原来的哈希随之丢掉（
                        <code>_maybe_evict_cached_block</code>）。0 号块是占位的空块。
                    </Zh>
                </p>
            </Card>
        </Section>
    );
}
