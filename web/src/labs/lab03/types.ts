import type { Trace } from '../../lib/trace.ts';

export type ScenarioId = 'continuous' | 'chunked' | 'preempt' | 'prefix';

export interface Lab03Data {
    machine?: {
        summary?: string;
        cpu?: string;
        vllm?: string;
        gpu?: string;
        aws?: { source_commit: string };
    };
    gpu_check?: {
        verified_at: string;
        model: string;
        weights: string;
        gpu: string;
        torch: string;
        cuda: string;
        vllm_version: string;
        tokens: number;
        text: string;
    };
    continuous: Trace;
    chunked: Trace;
    preempt: Trace;
    prefix: Trace;
}

export const SCENARIOS: Record<
    ScenarioId,
    { short: string; title: string; what: string; watch: string; titleZh: string; whatZh: string; watchZh: string }
> = {
    continuous: {
        short: 'Continuous batching',
        title: 'Requests join as they arrive: continuous batching',
        what: 'A and B are there from the start; C, D, E and F arrive later. Each step has a budget of 96 tokens, and at most 4 requests can run at once (max_num_seqs=4).',
        watch: 'New requests do not wait for others to finish: in step 1, the whole prefill of C shares the step with the decodes of A and B. Then look at step 5: E arrives, but 4 requests are already running, so it waits one step and joins in step 6, after A and C finish.',
        titleZh: '请求随到随进：continuous batching',
        whatZh: 'A 和 B 一开始就在，C、D、E、F 晚一点到。每步预算 96 个 token，最多同时跑 4 个请求（max_num_seqs=4）。',
        watchZh:
            '新请求不用等别人跑完：第 1 步里，C 的整段 prefill 和 A、B 的 decode 挤在同一步。再看第 5 步：E 到了，但已经有 4 个请求在跑，它只好等一步；A 和 C 完成后，第 6 步才进来。',
    },
    chunked: {
        short: 'Chunked prefill',
        title: 'A long prompt is cut into chunks: chunked prefill',
        what: 'Three short requests A, B and C are decoding. In step 2 a long 120-token prompt L arrives. The budget is only 32 tokens per step.',
        watch: 'Running requests go first: the 3 decodes of A, B and C take 3 tokens of budget, so L can read only 29 tokens per step and needs 5 steps. During those 5 steps A, B and C never miss a token: a long prompt does not stall the output of others (steady TPOT). The price is that the first token of L comes later (longer TTFT).',
        titleZh: '长 prompt 切成小块：分块 prefill',
        whatZh: '三个短请求 A、B、C 正在 decode。第 2 步来了一个 120 个 token 的长 prompt L。每步预算只有 32 个 token。',
        watchZh:
            '正在跑的请求优先：A、B、C 的 decode 占掉 3 个预算，L 每步只能读 29 个，要读 5 步。这 5 步里 A、B、C 一个 token 都没落下：长 prompt 不会卡住别人的输出（TPOT 平稳）。代价是 L 的第一个 token 来得更晚（TTFT 变长）。',
    },
    preempt: {
        short: 'Preemption',
        title: 'Out of KV blocks: preemption and recompute',
        what: 'The KV pool has only 8 usable blocks (16 tokens each). Four requests each have a 30-token prompt and want 12 output tokens.',
        watch: 'At first all 4 fit. But once a request passes 32 tokens it needs a 3rd block. In step 3 the pool runs out: the scheduler preempts D, the last request in the running queue. In step 4 it is still short, so it preempts C too. When A and B finish, C comes back and the prefix cache still holds its 2 full blocks, so it recomputes just 1 token. The blocks of D were already reused by others, so D must recompute all 32 tokens.',
        titleZh: 'KV 块用完了：抢占和重算',
        whatZh: 'KV 池只有 8 个可用的块（每块 16 个 token）。四个请求的 prompt 都是 30 个 token，各要输出 12 个 token。',
        watchZh:
            '一开始 4 个都放得下。但请求一旦超过 32 个 token，就需要第 3 个块。第 3 步池子用光了：调度器抢占 running 队列末尾的 D；第 4 步还是不够，又抢占 C。A 和 B 完成后 C 回来，前缀缓存还留着它的 2 个满块，所以只重算 1 个 token。D 的块已经被别人用掉，只能把 32 个 token 全部重算。',
    },
    prefix: {
        short: 'Prefix caching',
        title: 'Shared prefix: prefix caching',
        what: 'R1–R4 and R6 all start with the same 48-token system prompt (3 full blocks), followed by their own question. An unrelated 120-token request X comes in between. The pool has only 12 usable blocks.',
        watch: 'R2 and R3 hit the 3 system blocks that R1 already computed (×2, ×3 is ref_cnt: how many requests share the block). When R1–R3 finish, their blocks go back to the free queue: tail blocks without a hash (not full, so they can never be hit) go to the front and are reused first; full blocks with a hash go to the back and wait in LRU order to be hit or evicted (the dashed “cached” blocks). So R4 still hits 48 tokens in step 9. X needs 8 blocks, taken from the front, but the 64-token budget cuts its prompt into two chunks: in step 11 it gets 63 tokens and 4 blocks without a hash; in step 12 it gets the last 57 tokens and 4 more blocks, and the last one evicts the oldest cached block (block 5 loses its hash). The system blocks are in use by R4 during both steps, so they are not in the free queue at all and survive: R6 still hits them in step 18.',
        titleZh: '共享前缀：前缀缓存',
        whatZh: 'R1–R4 和 R6 都以同一段 48 个 token 的系统提示词开头（3 个满块），后面接各自的问题。中间插进一个不相关的、120 个 token 的请求 X。池子只有 12 个可用的块。',
        watchZh:
            'R2 和 R3 命中了 R1 算好的 3 个系统块（×2、×3 就是 ref_cnt：几个请求在共用这个块）。R1–R3 完成后，它们的块回到空闲队列：没有哈希的尾块（没填满，永远不会被命中）排到前面，先被重用；有哈希的满块排到后面，按 LRU 顺序等着被命中或淘汰（虚线的 “cached” 块）。所以第 9 步 R4 仍然命中 48 个 token。X 需要 8 个块，从队首拿，但 64 个 token 的预算把它的 prompt 切成两段：第 11 步读 63 个 token，拿 4 个没有哈希的块；第 12 步读完最后 57 个 token，再拿 4 个块，其中最后一个淘汰了最老的缓存块（5 号块丢掉哈希）。这两步里 R4 一直在用系统块，它们根本不在空闲队列里，所以保住了：第 18 步 R6 照样命中。',
    },
};
