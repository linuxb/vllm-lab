import type { Trace } from '../../lib/trace.ts';

export type ScenarioId = 'continuous' | 'chunked' | 'preempt' | 'prefix';

export interface Lab03Data {
    machine?: {
        summary?: string;
        cpu?: string;
        vllm?: string;
        gpu?: string;
        ecs?: { source_commit: string };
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

export const SCENARIOS: Record<ScenarioId, { short: string; title: string; what: string; watch: string }> = {
    continuous: {
        short: 'Continuous batching',
        title: 'Requests join as they arrive: continuous batching',
        what: 'A and B are there from the start; C, D, E and F arrive later. Each step has a budget of 96 tokens, and at most 4 requests can run at once (max_num_seqs=4).',
        watch: 'New requests do not wait for others to finish: in step 1, the whole prefill of C shares the step with the decodes of A and B. Then look at step 5: E arrives, but 4 requests are already running, so it waits one step and joins in step 6, after A and C finish.',
    },
    chunked: {
        short: 'Chunked prefill',
        title: 'A long prompt is cut into chunks: chunked prefill',
        what: 'Three short requests A, B and C are decoding. In step 2 a long 120-token prompt L arrives. The budget is only 32 tokens per step.',
        watch: 'Running requests go first: the 3 decodes of A, B and C take 3 tokens of budget, so L can read only 29 tokens per step and needs 5 steps. During those 5 steps A, B and C never miss a token: a long prompt does not stall the output of others (steady TPOT). The price is that the first token of L comes later (longer TTFT).',
    },
    preempt: {
        short: 'Preemption',
        title: 'Out of KV blocks: preemption and recompute',
        what: 'The KV pool has only 8 usable blocks (16 tokens each). Four requests each have a 30-token prompt and want 12 output tokens.',
        watch: 'At first all 4 fit. But once a request passes 32 tokens it needs a 3rd block. In step 3 the pool runs out: the scheduler preempts D, the last request in the running queue. In step 4 it is still short, so it preempts C too. When A and B finish, C comes back and the prefix cache still holds its 2 full blocks, so it recomputes just 1 token. The blocks of D were already reused by others, so D must recompute all 32 tokens.',
    },
    prefix: {
        short: 'Prefix caching',
        title: 'Shared prefix: prefix caching',
        what: 'R1–R4 and R6 all start with the same 48-token system prompt (3 full blocks), followed by their own question. An unrelated 120-token request X comes in between. The pool has only 12 usable blocks.',
        watch: 'R2 and R3 hit the 3 system blocks that R1 already computed (×2, ×3 is ref_cnt: how many requests share the block). When R1–R3 finish, their blocks go back to the free queue: tail blocks without a hash (not full, so they can never be hit) go to the front and are reused first; full blocks with a hash go to the back and wait in LRU order to be hit or evicted (the dashed “cached” blocks). So R4 still hits 48 tokens in step 9. X needs 8 blocks, taken from the front, but the 64-token budget cuts its prompt into two chunks: in step 11 it gets 63 tokens and 4 blocks without a hash; in step 12 it gets the last 57 tokens and 4 more blocks, and the last one evicts the oldest cached block (block 5 loses its hash). The system blocks are in use by R4 during both steps, so they are not in the free queue at all and survive: R6 still hits them in step 18.',
    },
};
