// The curriculum. Labs that exist on disk get their live status from /api/labs; the rest are planned.

export type Where = 'mac' | 'gpu' | 'both';

export interface PlannedLab {
    id: string;
    title: string;
    blurb: string;
    where: Where;
}

export interface Part {
    title: string;
    goal: string;
    labs: PlannedLab[];
}

export const WHERE = { mac: '本机 CPU 即可', gpu: '需要 GPU', both: '本机 + GPU 实测' } as const;

export const PARTS: Part[] = [
    {
        title: '第一部分 · 心智模型',
        goal: '先有一张全局地图：请求怎么变成 token、显存怎么分、调度器每一步在想什么。',
        labs: [
            { id: '01', title: '一个请求的一生', blurb: '文字 → token → 引擎循环 → 流式输出，以及 TTFT / TPOT 是什么。', where: 'mac' },
            { id: '02', title: 'HBM 账本', blurb: '权重、激活、KV cache 怎么分显存；KV 有多重；带宽怎样给 decode 速度设上限。', where: 'mac' },
            { id: '03', title: '一步调度', blurb: '真实 Scheduler 逐步回放：连续批处理、分块 prefill、抢占、前缀复用。', where: 'mac' },
        ],
    },
    {
        title: '第二部分 · 吞吐与延迟',
        goal: '把 GPU 用满，同时让首 token 快、出字稳。',
        labs: [
            {
                id: '04',
                title: 'Roofline：为什么要攒 batch',
                blurb: 'prefill 卡算力、decode 卡带宽；在本机和 GPU 上实测矩阵乘的拐点。',
                where: 'both',
            },
            {
                id: '05',
                title: 'TTFT 与 TPOT 的拉锯',
                blurb: '扫 max_num_batched_tokens、long_prefill_token_threshold、prefill cadence，看两条延迟曲线怎么此消彼长。',
                where: 'both',
            },
            { id: '06', title: 'CUDA Graph 与异步调度', blurb: 'CPU 调度和 GPU 计算怎样重叠；小 batch 的 kernel 启动开销去哪了。', where: 'gpu' },
        ],
    },
    {
        title: '第三部分 · 调度器深挖',
        goal: '读懂 schedule() 的每个分支，能自己构造边界场景。',
        labs: [
            {
                id: '07',
                title: '抢占、优先级与准入',
                blurb: 'FCFS 与 priority 抢占谁、watermark、max_num_active_seqs，KV 池打满时的重试风暴。',
                where: 'mac',
            },
            { id: '08', title: '投机解码遇上调度器', blurb: 'spec token、lookahead slot、被拒绝的 draft 怎样回滚 KV。', where: 'mac' },
        ],
    },
    {
        title: '第四部分 · KV cache 深挖',
        goal: '从一个 block 的生老病死，到跨机器搬运 KV。',
        labs: [
            {
                id: '09',
                title: 'Prefix caching 的 hash 链与淘汰',
                blurb: 'block hash 怎样链起来、touch / free / evict 的顺序、部分块的 CoW。',
                where: 'mac',
            },
            {
                id: '10',
                title: '混合模型、KV 卸载与 PD 分离',
                blurb: 'sliding window / Mamba 的多组 KV、CPU 卸载、prefill 与 decode 分到不同机器。',
                where: 'both',
            },
        ],
    },
    {
        title: '第五部分 · 走向贡献',
        goal: '知道社区在忙什么、哪里缺人、什么样的 PR 会被合。',
        labs: [{ id: '11', title: '贡献地图', blurb: '调度器 / KV cache 的热点议题、适合切入的 issue、被合并与被拒的 PR 长什么样。', where: 'mac' }],
    },
];
