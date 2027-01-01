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

export const WHERE = { mac: 'runs on this Mac', gpu: 'needs a GPU', both: 'Mac + GPU numbers' } as const;

export const PARTS: Part[] = [
    {
        title: 'Part 1 · Mental model',
        goal: 'Get the big picture first: how a request becomes tokens, how GPU memory is split, and what the scheduler thinks about in every step.',
        labs: [
            {
                id: '01',
                title: 'Life of a request',
                blurb: 'Text → tokens → engine loop → streamed output, and what TTFT and TPOT mean.',
                where: 'mac',
            },
            {
                id: '02',
                title: 'The HBM ledger',
                blurb: 'How weights, activations and the KV cache share GPU memory; how heavy the KV is; how bandwidth caps decode speed.',
                where: 'mac',
            },
            {
                id: '03',
                title: 'One scheduler step',
                blurb: 'A step-by-step replay of the real Scheduler: continuous batching, chunked prefill, preemption, prefix reuse.',
                where: 'mac',
            },
        ],
    },
    {
        title: 'Part 2 · Throughput and latency',
        goal: 'Keep the GPU busy, while the first token comes fast and the output stays steady.',
        labs: [
            {
                id: '04',
                title: 'Roofline: why batching pays',
                blurb: 'Prefill is limited by compute, decode by bandwidth: count the FLOPs and bytes of a step on the Mac, time real forward steps on a GPU.',
                where: 'both',
            },
            {
                id: '05',
                title: 'The TTFT vs TPOT tug of war',
                blurb: 'Sweep max_num_batched_tokens, long_prefill_token_threshold and the prefill cadence, and watch the two latency curves trade off.',
                where: 'both',
            },
            {
                id: '06',
                title: 'CUDA graphs and async scheduling',
                blurb: 'How CPU scheduling overlaps GPU compute, and where the kernel launch cost of small batches goes.',
                where: 'gpu',
            },
        ],
    },
    {
        title: 'Part 3 · Scheduler deep dive',
        goal: 'Understand every branch of schedule() and build edge cases on your own.',
        labs: [
            {
                id: '07',
                title: 'Preemption, priority and admission',
                blurb: 'Who gets preempted under FCFS vs priority, the watermark, max_num_active_seqs, and the retry storm when the KV pool is full.',
                where: 'mac',
            },
            {
                id: '08',
                title: 'Speculative decoding meets the scheduler',
                blurb: 'Spec tokens, lookahead slots, and how rejected drafts roll back the KV.',
                where: 'mac',
            },
        ],
    },
    {
        title: 'Part 4 · KV cache deep dive',
        goal: 'From the life and death of one block to moving KV between machines.',
        labs: [
            {
                id: '09',
                title: 'Prefix caching: hash chains and eviction',
                blurb: 'How block hashes chain together, how requests share blocks, the order of touch / free / evict, and the hit-rate cliff.',
                where: 'mac',
            },
            {
                id: '10',
                title: 'Hybrid models, KV offload and the PD split',
                blurb: 'Several KV groups for sliding window and Mamba, offloading to CPU, prefill and decode on different machines.',
                where: 'both',
            },
        ],
    },
    {
        title: 'Part 5 · Toward contributing',
        goal: 'Know what the community is busy with, where help is needed, and what kind of PR gets merged.',
        labs: [
            {
                id: '11',
                title: 'Contribution map',
                blurb: 'Hot topics in the scheduler and KV cache, issues worth starting from, and what merged and rejected PRs look like.',
                where: 'mac',
            },
        ],
    },
];
