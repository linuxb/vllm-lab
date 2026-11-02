export interface ModelInfo {
    name: string;
    source: string;
    layers: number;
    hidden: number;
    heads: number;
    kv: number; // KV heads (GQA: fewer than attention heads)
    hd: number; // head_dim
    inter: number;
    vocab: number;
    tied: boolean;
    ctx: number; // max_model_len from the config
    gated: boolean;
    params: number;
    pageBytes: number; // vLLM FullAttentionSpec.page_size_bytes: one 16-token block of one layer, bf16
    kvBytesPerToken: number; // all layers, bf16
    vllmBlocksFor16GiB?: number; // vLLM's own planner on a 16 GiB KV budget
}

export interface Lab02Data {
    machine?: { summary?: string };
    blockSize: number;
    models: ModelInfo[];
}

export interface Gpu {
    id: string;
    name: string;
    memGiB: number;
    bwGBs: number; // HBM bandwidth
    tflops: number | null; // dense bf16 tensor-core TFLOPS
    note?: string;
}

// Datasheet numbers (dense, no sparsity). Usable memory is a little below the nominal size.
export const GPUS: Gpu[] = [
    { id: 'l4', name: 'L4 24GB', memGiB: 24, bwGBs: 300, tflops: 121, note: 'a cheap inference card, the easiest one to get in the cloud' },
    { id: 'a100-40', name: 'A100 40GB', memGiB: 40, bwGBs: 1555, tflops: 312 },
    { id: 'a100-80', name: 'A100 80GB', memGiB: 80, bwGBs: 2039, tflops: 312 },
    { id: 'h100', name: 'H100 80GB SXM', memGiB: 80, bwGBs: 3350, tflops: 989 },
    { id: 'h200', name: 'H200 141GB', memGiB: 141, bwGBs: 4800, tflops: 989 },
    {
        id: 'm2max',
        name: 'M2 Max 64GB (this Mac)',
        memGiB: 64,
        bwGBs: 400,
        tflops: null,
        note: 'unified memory; the vLLM CPU backend sets the KV space with VLLM_CPU_KVCACHE_SPACE',
    },
];

export const DTYPES = [
    { id: 'bf16', label: 'bf16', bytes: 2 },
    { id: 'fp8', label: 'fp8', bytes: 1 },
    { id: 'int4', label: 'int4 (weights)', bytes: 0.5 },
] as const;

export const short = (name: string) => name.split('/').pop()!;
