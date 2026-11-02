import type { Trace } from '../../lib/trace.ts';

export type ScenarioId = 'continuous' | 'chunked' | 'preempt' | 'prefix';

export interface Lab03Data {
    machine?: { summary?: string; cpu?: string; vllm?: string };
    continuous: Trace;
    chunked: Trace;
    preempt: Trace;
    prefix: Trace;
}

export const SCENARIOS: Record<ScenarioId, { short: string; title: string; what: string; watch: string }> = {
    continuous: {
        short: '连续批处理',
        title: '请求随到随上：continuous batching',
        what: 'A、B 一开始就在，C、D、E、F 陆续到达。每步预算 96 个 token，最多同时跑 4 个请求（max_num_seqs=4）。',
        watch: '新请求不用等别人跑完：第 1 步 C 的整段 prefill 和 A、B 的 decode 挤在同一步里。再看第 5 步：E 到了，可 running 已经满 4 个，它只能等到第 6 步 A、C 退场。',
    },
    chunked: {
        short: '分块 prefill',
        title: '长 prompt 被切块：chunked prefill',
        what: 'A、B、C 三个短请求在 decode，第 2 步来了一个 120 token 的长 prompt L。每步预算只有 32 个 token。',
        watch: 'running 先排：A、B、C 的 3 个 decode 先拿走 3 个预算，L 只能每步读 29 个，分 5 步读完。这 5 步里 A、B、C 一个 token 也没少生成：长 prompt 不会卡住别人的输出（TPOT 平稳），代价是 L 自己的首 token 晚到（TTFT 变长）。',
    },
    preempt: {
        short: '抢占',
        title: 'KV 块不够：preemption 与重算',
        what: 'KV 池只有 8 个可用块（每块 16 个 token），4 个请求各 30 个 token 的 prompt、要生成 12 个 token。',
        watch: '一开始 4 个都能装下，可 token 数一过 32，每个请求都要第 3 个块。第 3 步池子不够了：调度器抢占 running 队尾的 D，第 4 步还不够，再抢占 C。等 A、B 跑完，C 恢复时 prefix cache 还留着它的 2 个整块，只需重算 1 个 token；D 的块已被别人用掉，得重算全部 32 个。',
    },
    prefix: {
        short: '前缀缓存',
        title: '共享前缀：prefix caching',
        what: 'R1~R4、R6 都以同一段 48 token 的 system prompt（3 个整块）开头，后面各接一个问题。中间插进一个无关的 120 token 长请求 X。池子只有 12 个可用块。',
        watch: 'R2、R3 到达时直接命中 R1 算好的 3 个 system 块（×2、×3 是 ref_cnt：几个请求在共享）。R1~R3 跑完后块回到空闲队列：没 hash 的尾块（没写满，永远不会被命中）插到队头先复用；写满、有 hash 的块排到队尾，按 LRU 等着被命中或淘汰（虚线“缓存”块）。所以 R4 第 9 步来时照样命中 48 个。X 第 11 步要 8 个块，从队头拿：先拿没 hash 的，不够再淘汰最老的缓存块（block 5 的 hash 被清掉）。system 块此时正被 R4 用着，不在空闲队列里，毫发无损，第 18 步的 R6 还能命中。',
    },
};
