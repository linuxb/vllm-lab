export type SweepId = 'prefill' | 'decode128' | 'decode2048' | 'mix';
export type Req = [count: number, query: number, kv: number];

export interface StepRow {
    id: string; // case name in `vllm bench forward`, e.g. "decode128-32"
    x: number; // prompt tokens, batch size, or prefill tokens added to the decode step
    case: string; // the request list in `vllm bench forward --case` syntax
    reqs: Req[];
    tokens: number;
    flops: number;
    bytes: { weights: number; kv: number; act: number };
    intensity: number; // FLOPs per byte
}

export interface ModelShape {
    name: string;
    layers: number;
    hidden: number;
    heads: number;
    kvHeads: number;
    headDim: number;
    inter: number;
    vocab: number;
    linearParams: number;
    actBytesPerToken: number;
    kvBytesPerToken: number;
    attnFlopsPerPair: number;
    sweeps: Record<SweepId, StepRow[]>;
}

export interface GpuInfo {
    name: string;
    memGiB: number;
    sms: number;
    matmulTflops: number;
    copyGBs: number;
    readGBs?: number; // reading only, no writes
    maxClockMHz?: number;
    powerLimitW?: number;
    ecc?: boolean;
    matmulClockMHz?: number; // average SM clock while the matmul ran
    matmulPowerW?: number;
    powerCapped?: number; // share of samples with the power-cap slowdown active
    torch: string;
    cuda: string;
    vllm: string;
    bench: string;
}

export interface Lab04Data {
    machine?: { summary?: string; cpu?: string; vllm?: string; ecs?: { instance_id: string; region: string; source_commit: string } };
    models: ModelShape[];
    gpu?: GpuInfo;
    measured?: Record<string, Record<string, number>>; // model -> case id -> median forward time (us)
}

/** Datasheet roofs (dense bf16 tensor cores, memory bandwidth). */
export const DATASHEET: { match: RegExp; name: string; tflops: number; bwGBs: number }[] = [
    { match: /A10\b(?!0)/, name: 'A10 24GB', tflops: 125, bwGBs: 600 },
    { match: /L4\b/, name: 'L4 24GB', tflops: 121, bwGBs: 300 },
    { match: /A100/, name: 'A100 80GB', tflops: 312, bwGBs: 2039 },
    { match: /H100/, name: 'H100 SXM', tflops: 989, bwGBs: 3350 },
];
export const DEFAULT_GPU = DATASHEET[0];

export const SWEEPS: Record<SweepId, { label: string; short: string; color: string; what: string }> = {
    prefill: { label: 'one prompt (prefill)', short: 'prefill', color: '--sB', what: 'one fresh prompt of T tokens' },
    decode128: {
        label: 'decode, short history (128)',
        short: 'decode @128',
        color: '--sA',
        what: 'B requests, 1 new token each, 128 tokens of KV each',
    },
    decode2048: {
        label: 'decode, long history (2048)',
        short: 'decode @2048',
        color: '--s7',
        what: 'B requests, 1 new token each, 2048 tokens of KV each',
    },
    mix: {
        label: '32 decodes + a prompt chunk',
        short: 'mixed',
        color: '--sC',
        what: '32 decodes (512 KV each) plus a fresh prompt chunk of P tokens',
    },
};

export const short = (name: string) => name.split('/').pop()!;
