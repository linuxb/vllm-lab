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
    prefill: { name: 'prefill（读 prompt）', color: '--sA' },
    decode: { name: 'decode（生成 1 个 token）', color: '--sC' },
    resume: { name: 'resume（被抢占后重算）', color: '--sB' },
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

/** A plain-language account of why the scheduler did what it did in step i. */
export function narrate(trace: Trace, i: number): string[] {
    const st = trace.steps[i];
    const c = trace.config;
    const lines: string[] = [];
    if (st.arrivals.length) lines.push(`新到达：${st.arrivals.join('、')} 进入 waiting 队列。`);
    if (!st.sched.length) {
        lines.push('没有请求可跑：引擎空转，等下一个请求到达。');
        return lines;
    }
    const decodes = st.sched.filter((r) => r.kind === 'decode');
    const running = st.sched.filter((r) => r.kind !== 'decode' && !r.hit && r.start > 0);
    if (decodes.length) lines.push(`① 先排 running：${decodes.map((r) => r.id).join('、')} 各 decode 1 个 token（共 ${decodes.length} 个）。`);
    for (const r of running)
        lines.push(`① running 里的 ${r.id} 还没读完 prompt：接着从第 ${r.start} 个 token 往后读 ${r.tokens} 个（chunked prefill）。`);
    if (st.preempted.length)
        lines.push(
            `⚠ KV 块不够：allocate_slots() 失败，抢占 running 队尾的 ${st.preempted.join('、')}（释放它的块，回到 waiting，之后重算）。本步不再接纳 waiting。`,
        );
    const admitted = st.sched.filter((r) => r.kind !== 'decode' && (r.hit > 0 || r.start === 0));
    for (const r of admitted) {
        const verb = r.kind === 'resume' ? '恢复被抢占的' : '接纳新请求';
        const hit = r.hit ? `prefix cache 命中 ${r.hit} 个 token（${r.hit / c.blockSize} 个块直接复用），` : '';
        const chunk = r.done ? '一口气读完' : '预算不够，只读一段（chunked prefill）';
        lines.push(`② 从 waiting ${verb} ${r.id}：${hit}本步计算 ${r.tokens} 个 token，${chunk}。`);
    }
    const left = c.budget - st.used;
    if (st.waiting.length && !st.preempted.length) {
        const why =
            left === 0
                ? 'token 预算已用完'
                : st.running.length >= c.maxSeqs
                  ? `running 已满 max_num_seqs=${c.maxSeqs}`
                  : 'KV 块不够，allocate_slots() 返回 None';
        lines.push(`③ ${st.waiting.join('、')} 继续等待：${why}。`);
    }
    lines.push(`本步共计算 ${st.used} / ${c.budget} 个 token${left > 0 ? `，剩 ${left} 个预算没用上` : '，预算正好用满'}。`);
    if (st.finished.length) lines.push(`✓ ${st.finished.join('、')} 生成完毕，释放 KV 块（有 hash 的块留在空闲队列里，等着被别人复用或淘汰）。`);
    return lines;
}
