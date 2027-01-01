// Types for the scheduler traces that labs/common/sched_trace.py records, plus a replay that
// rebuilds every request's token progress at each step.

export type Kind = 'prefill' | 'decode' | 'resume';

export interface SchedRow {
    id: string;
    tokens: number; // num_scheduled_tokens for this request
    kind: Kind;
    done: boolean; // caught up with its tokens this step: the model samples one token for it
    hit: number; // prefix-cache hit tokens taken at admission (new / resumed requests)
    start: number; // num_computed_tokens before this step's tokens (hits included)
}

export interface PoolSnap {
    ref: number[]; // ref_cnt per block id
    hashed: number[]; // 1 when the block holds a prefix-cache hash
    free: number[]; // the free block queue, front = evicted first
}

export interface TraceStep {
    step: number;
    arrivals: string[];
    used: number;
    sched: SchedRow[];
    preempted: string[];
    finished: string[];
    running: string[];
    waiting: string[];
    blocks: Record<string, number[]>;
    pool: PoolSnap; // after schedule(): what the forward pass sees
    after: PoolSnap; // after update_from_output(): finished requests freed
}

export interface TraceReq {
    id: string;
    prompt: number;
    maxTokens: number;
    arrive: number;
    label: string;
}

export interface TraceSummary {
    id: string;
    arrive: number;
    firstToken: number | null;
    finish: number | null;
    preemptions: number;
    hit: number;
}

export interface Trace {
    config: { numBlocks: number; blockSize: number; budget: number; maxSeqs: number; prefixCaching: boolean; longPrefill: number };
    requests: TraceReq[];
    steps: TraceStep[];
    summary: TraceSummary[];
}

export const KIND = {
    prefill: { name: 'prefill (reading the prompt)', color: '--sA' },
    decode: { name: 'decode (1 new token)', color: '--sC' },
    resume: { name: 'resume (recompute after preemption)', color: '--sB' },
} as const;

const REQ_COLORS = ['--sA', '--sB', '--sC', '--sD', '--s5', '--s7', '--s6', '--s8'];
export const reqColor = (trace: Trace, id: string) =>
    REQ_COLORS[
        Math.max(
            0,
            trace.requests.findIndex((r) => r.id === id),
        ) % REQ_COLORS.length
    ];

export type Phase = 'future' | 'waiting' | 'running' | 'preempted' | 'finished';

export interface ReqState {
    id: string;
    phase: Phase;
    computed: number; // num_computed_tokens after this step
    outputs: number; // tokens generated so far (after this step)
    prompt: number;
    maxTokens: number;
    row?: SchedRow; // what this step scheduled for it
}

/** states[i] = every request's state after step i. */
export function replay(trace: Trace): ReqState[][] {
    const cur = new Map<string, ReqState>(
        trace.requests.map((r) => [r.id, { id: r.id, phase: 'future', computed: 0, outputs: 0, prompt: r.prompt, maxTokens: r.maxTokens }]),
    );
    const out: ReqState[][] = [];
    for (const st of trace.steps) {
        for (const s of cur.values()) delete s.row;
        for (const id of st.arrivals) cur.get(id)!.phase = 'waiting';
        for (const row of st.sched) {
            const s = cur.get(row.id)!;
            s.row = row;
            s.computed = row.start + row.tokens;
            if (row.done) s.outputs += 1;
        }
        for (const id of st.running) cur.get(id)!.phase = 'running';
        for (const id of st.waiting) {
            const s = cur.get(id)!;
            s.phase = st.preempted.includes(id) || s.phase === 'preempted' ? 'preempted' : 'waiting';
        }
        for (const id of st.preempted) {
            const s = cur.get(id)!;
            s.phase = 'preempted';
            s.computed = 0;
        }
        for (const id of st.finished) cur.get(id)!.phase = 'finished';
        out.push(trace.requests.map((r) => ({ ...cur.get(r.id)! })));
    }
    return out;
}

/** Which request last owned each block, up to and including step i (for coloring cached free blocks). */
export function lastOwners(trace: Trace, upTo: number): Map<number, string> {
    const owner = new Map<number, string>();
    for (let i = 0; i <= upTo && i < trace.steps.length; i++) {
        for (const [id, blocks] of Object.entries(trace.steps[i].blocks)) for (const b of blocks) owner.set(b, id);
    }
    return owner;
}

const list = (ids: string[]) => ids.join(', ');

/** One sentence of the account, in English and Chinese. */
export interface Line {
    en: string;
    zh: string;
}

/** A plain-language account of why the scheduler did what it did in step i. */
export function narrate(trace: Trace, i: number): Line[] {
    const st = trace.steps[i];
    const c = trace.config;
    const lines: Line[] = [];
    const say = (en: string, zh: string) => lines.push({ en, zh });
    if (st.arrivals.length) say(`New arrivals: ${list(st.arrivals)} join the waiting queue.`, `新到的请求：${list(st.arrivals)} 进入 waiting 队列。`);
    if (!st.sched.length) {
        say('Nothing to run: the engine sits idle until the next request arrives.', '没有请求可跑：引擎空等下一个请求到来。');
        return lines;
    }
    const decodes = st.sched.filter((r) => r.kind === 'decode');
    const running = st.sched.filter((r) => r.kind !== 'decode' && !r.hit && r.start > 0);
    if (decodes.length)
        say(
            `① Running queue first: ${list(decodes.map((r) => r.id))} each decode 1 token (${decodes.length} in total).`,
            `① 先照顾 running 队列：${list(decodes.map((r) => r.id))} 各 decode 1 个 token（共 ${decodes.length} 个）。`,
        );
    for (const r of running)
        say(
            `① ${r.id} is running but has not finished its prompt: it reads the next ${r.tokens} tokens, starting at token ${r.start} (chunked prefill).`,
            `① ${r.id} 已经在跑，但 prompt 还没读完：从第 ${r.start} 个 token 起，再读 ${r.tokens} 个（分块 prefill）。`,
        );
    if (st.preempted.length)
        say(
            `⚠ Out of KV blocks: allocate_slots() failed, so the scheduler preempts ${list(st.preempted)}, the last request in the running queue. ` +
                'Its blocks are freed and it goes back to waiting, to be recomputed later. No waiting request is admitted in this step.',
            `⚠ KV 块不够了：allocate_slots() 失败，调度器抢占 running 队列末尾的 ${list(st.preempted)}。` +
                '它的块被释放，人回到 waiting，以后再重算。这一步不再放新请求进来。',
        );
    const admitted = st.sched.filter((r) => r.kind !== 'decode' && (r.hit > 0 || r.start === 0));
    for (const r of admitted) {
        const resume = r.kind === 'resume';
        const verb = resume ? 'resumes the preempted request' : 'admits the new request';
        const hit = r.hit ? `the prefix cache hits ${r.hit} tokens (${r.hit / c.blockSize} blocks reused as they are), so ` : '';
        const chunk = r.done ? 'the rest of its prompt in one go' : 'only part of it, because the budget ran out (chunked prefill)';
        const hitZh = r.hit ? `前缀缓存命中 ${r.hit} 个 token（直接复用 ${r.hit / c.blockSize} 个块），所以` : '';
        const chunkZh = r.done ? '一口气把剩下的 prompt 读完' : '预算用完了，只读了一部分（分块 prefill）';
        say(
            `② From the waiting queue, the scheduler ${verb} ${r.id}: ${hit}it computes ${r.tokens} tokens in this step, ${chunk}.`,
            `② 从 waiting 队列${resume ? '恢复被抢占的请求' : '接纳新请求'} ${r.id}：${hitZh}这一步计算 ${r.tokens} 个 token，${chunkZh}。`,
        );
    }
    const left = c.budget - st.used;
    if (st.waiting.length && !st.preempted.length) {
        const [why, whyZh] =
            left === 0
                ? ['the token budget is used up', 'token 预算用完了']
                : st.running.length >= c.maxSeqs
                  ? [`the running queue is full (max_num_seqs=${c.maxSeqs})`, `running 队列满了（max_num_seqs=${c.maxSeqs}）`]
                  : ['there are not enough KV blocks (allocate_slots() returned None)', 'KV 块不够（allocate_slots() 返回 None）'];
        say(`③ ${list(st.waiting)} keep waiting: ${why}.`, `③ ${list(st.waiting)} 继续等：${whyZh}。`);
    }
    say(
        `This step computes ${st.used} / ${c.budget} tokens${left > 0 ? `; ${left} tokens of budget go unused` : '; the budget is used exactly'}.`,
        `这一步计算了 ${st.used} / ${c.budget} 个 token${left > 0 ? `，还有 ${left} 个预算没用上` : '，预算刚好用完'}。`,
    );
    if (st.finished.length)
        say(
            `✓ ${list(st.finished)} finished and released their KV blocks (blocks with a hash stay in the free queue, ready to be reused or evicted).`,
            `✓ ${list(st.finished)} 完成，释放了 KV 块（带哈希的块留在空闲队列里，等着被复用或淘汰）。`,
        );
    return lines;
}
