// The step cost model, the same formula as probe.py cost(): FLOPs from the matmuls and attention,
// bytes from reading the weights once, reading/writing KV, and each matmul's input and output.
import { DATASHEET, DEFAULT_GPU, type GpuInfo, type Lab04Data, type ModelShape, type Req, type StepRow } from './types.ts';

const BYTES = 2;

export function cost(m: ModelShape, reqs: Req[]) {
    const tokens = reqs.reduce((s, [n, q]) => s + n * q, 0);
    const pairs = reqs.reduce((s, [n, q, kv]) => s + n * (q * (kv - q) + (q * (q + 1)) / 2), 0);
    const kvTokens = reqs.reduce((s, [n, q, kv]) => s + n * (kv + q), 0);
    const bytes = { weights: m.linearParams * BYTES, kv: kvTokens * m.kvBytesPerToken, act: tokens * m.actBytesPerToken };
    const flops = 2 * tokens * m.linearParams + pairs * m.attnFlopsPerPair;
    const total = bytes.weights + bytes.kv + bytes.act;
    return { tokens, flops, bytes, total, intensity: flops / total };
}

export interface Roofs {
    name: string;
    tflops: number;
    bwGBs: number;
    sheet: boolean; // tflops/bwGBs come from a public datasheet; false: no datasheet, they are the measured roofs
    measured?: { tflops: number; bwGBs: number };
}

export function roofsOf(gpu?: GpuInfo): Roofs {
    const measured = gpu ? { tflops: gpu.matmulTflops, bwGBs: gpu.copyGBs } : undefined;
    const sheet = gpu ? DATASHEET.find((d) => d.match.test(gpu.name)) : DEFAULT_GPU;
    // A card with no public datasheet (AWS's A10G) gets no invented numbers: its measured roofs stand in.
    if (!sheet && measured) return { name: gpu!.name, ...measured, sheet: false, measured };
    const s = sheet ?? DEFAULT_GPU;
    return { name: gpu?.name ?? s.name, tflops: s.tflops, bwGBs: s.bwGBs, sheet: true, measured };
}

/** The shortest a step can take: whichever is slower, moving the bytes or doing the math. */
export function floor(flops: number, bytes: number, r: { tflops: number; bwGBs: number }) {
    const tMem = bytes / (r.bwGBs * 1e9);
    const tComp = flops / (r.tflops * 1e12);
    return { tMem, tComp, t: Math.max(tMem, tComp), bound: tComp > tMem ? ('compute' as const) : ('bandwidth' as const) };
}

export const ridge = (r: { tflops: number; bwGBs: number }) => (r.tflops * 1e12) / (r.bwGBs * 1e9);

/** Measured median forward time of one step shape, in seconds. */
export function measuredS(data: Lab04Data, model: string, row: StepRow): number | undefined {
    const us = data.measured?.[model]?.[row.id];
    return us === undefined ? undefined : us / 1e6;
}
