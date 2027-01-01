// The curriculum. Labs that exist on disk get their live status from /api/labs; the rest are planned.

export type Where = 'mac' | 'gpu' | 'both';

export interface PlannedLab {
    id: string;
    title: string;
    blurb: string;
    titleZh: string;
    blurbZh: string;
    where: Where;
}

export interface Part {
    title: string;
    goal: string;
    titleZh: string;
    goalZh: string;
    labs: PlannedLab[];
}

export const WHERE = { mac: 'runs on this Mac', gpu: 'needs a GPU', both: 'Mac + GPU numbers' } as const;

export const PARTS: Part[] = [
    {
        title: 'Part 1 · Mental model',
        goal: 'Get the big picture first: how a request becomes tokens, how GPU memory is split, and what the scheduler thinks about in every step.',
        titleZh: '第 1 部分 · 心智模型',
        goalZh: '先看全貌：请求怎样变成 token，显存怎样分配，调度器每一步在想什么。',
        labs: [
            {
                id: '01',
                title: 'Life of a request',
                blurb: 'Text → tokens → engine loop → streamed output, and what TTFT and TPOT mean.',
                titleZh: '一个请求的一生',
                blurbZh: '文字 → token → 引擎循环 → 流式输出，以及 TTFT 和 TPOT 是什么意思。',
                where: 'mac',
            },
            {
                id: '02',
                title: 'The HBM ledger',
                blurb: 'How weights, activations and the KV cache share GPU memory; how heavy the KV is; how bandwidth caps decode speed.',
                titleZh: '显存账本',
                blurbZh: '权重、激活值和 KV cache 怎样分显存；KV 有多重；带宽怎样给 decode 速度封顶。',
                where: 'mac',
            },
            {
                id: '03',
                title: 'One scheduler step',
                blurb: 'A step-by-step replay of the real Scheduler: continuous batching, chunked prefill, preemption, prefix reuse.',
                titleZh: '调度器的一步',
                blurbZh: '一步步回放真实的 Scheduler：continuous batching、分块 prefill、抢占、前缀复用。',
                where: 'mac',
            },
        ],
    },
    {
        title: 'Part 2 · Throughput and latency',
        goal: 'Keep the GPU busy, while the first token comes fast and the output stays steady.',
        titleZh: '第 2 部分 · 吞吐量和延迟',
        goalZh: '让 GPU 忙起来，同时第一个 token 来得快，输出也平稳。',
        labs: [
            {
                id: '04',
                title: 'Roofline: why batching pays',
                blurb: 'Prefill is limited by compute, decode by bandwidth: count the FLOPs and bytes of a step on the Mac, time real forward steps on a GPU.',
                titleZh: '屋顶线模型：为什么攒批划算',
                blurbZh: 'prefill 受算力限制，decode 受带宽限制：在 Mac 上数清一步的运算和字节，在 GPU 上给真实步骤计时。',
                where: 'both',
            },
            {
                id: '05',
                title: 'The TTFT vs TPOT tug of war',
                blurb: 'Sweep max_num_batched_tokens, long_prefill_token_threshold and the prefill cadence, and watch the two latency curves trade off.',
                titleZh: 'TTFT 和 TPOT 的拔河',
                blurbZh: '扫描 max_num_batched_tokens、long_prefill_token_threshold 和 prefill 的节奏，看两条延迟曲线此消彼长。',
                where: 'both',
            },
            {
                id: '06',
                title: 'CUDA graphs and async scheduling',
                blurb: 'How CPU scheduling overlaps GPU compute, and where the kernel launch cost of small batches goes.',
                titleZh: 'CUDA graph 和异步调度',
                blurbZh: 'CPU 调度怎样和 GPU 计算重叠，小 batch 的 kernel 启动成本花在哪里。',
                where: 'gpu',
            },
        ],
    },
    {
        title: 'Part 3 · Scheduler deep dive',
        goal: 'Understand every branch of schedule() and build edge cases on your own.',
        titleZh: '第 3 部分 · 深入调度器',
        goalZh: '看懂 schedule() 的每个分支，并能自己构造边界情况。',
        labs: [
            {
                id: '07',
                title: 'Preemption, priority and admission',
                blurb: 'Who gets preempted under FCFS vs priority, the watermark, max_num_active_seqs, and the retry storm when the KV pool is full.',
                titleZh: '抢占、优先级和准入',
                blurbZh: 'FCFS（先来先服务）和 priority 下谁会被抢占，水位线、max_num_active_seqs，以及 KV 池满时的重试风暴。',
                where: 'mac',
            },
            {
                id: '08',
                title: 'Speculative decoding meets the scheduler',
                blurb: 'Spec tokens, lookahead slots, and how rejected drafts roll back the KV.',
                titleZh: '投机解码遇上调度器',
                blurbZh: '草稿 token、预留的槽位，以及草稿被拒绝后怎样回滚 KV。',
                where: 'mac',
            },
        ],
    },
    {
        title: 'Part 4 · KV cache deep dive',
        goal: 'From the life and death of one block to moving KV between machines.',
        titleZh: '第 4 部分 · 深入 KV cache',
        goalZh: '从一个块的生与死，到在机器之间搬运 KV。',
        labs: [
            {
                id: '09',
                title: 'Prefix caching: hash chains and eviction',
                blurb: 'How block hashes chain together, how requests share blocks, the order of touch / free / evict, and the hit-rate cliff.',
                titleZh: '前缀缓存：哈希链和淘汰',
                blurbZh: '块哈希怎样串成链，请求怎样共享块，命中、还块、淘汰的顺序，以及命中率的悬崖。',
                where: 'mac',
            },
            {
                id: '10',
                title: 'Hybrid models, KV offload and the PD split',
                blurb: 'Several KV groups for sliding window and Mamba, offloading to CPU, prefill and decode on different machines.',
                titleZh: '混合模型、KV 卸载和 PD 分离',
                blurbZh: '滑动窗口和 Mamba 的多个 KV 组，卸载到 CPU，prefill 和 decode 放在不同的机器上。',
                where: 'both',
            },
        ],
    },
    {
        title: 'Part 5 · Toward contributing',
        goal: 'Know what the community is busy with, where help is needed, and what kind of PR gets merged.',
        titleZh: '第 5 部分 · 走向贡献',
        goalZh: '知道社区在忙什么、哪里需要帮手、什么样的 PR 会被合并。',
        labs: [
            {
                id: '11',
                title: 'Contribution map',
                blurb: 'Hot topics in the scheduler and KV cache, issues worth starting from, and what merged and rejected PRs look like.',
                titleZh: '贡献地图',
                blurbZh: '调度器和 KV cache 的热门话题、适合入手的 issue，以及被合并和被拒绝的 PR 长什么样。',
                where: 'mac',
            },
        ],
    },
];
