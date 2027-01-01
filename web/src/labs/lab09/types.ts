import type { Trace } from '../../lib/trace.ts';

export const BLOCK = 16;

interface Crossed {
    hitBlocks: number;
    wrongBlocks: number;
}
export interface ChainData {
    promptTokens: number;
    cases: { id: string; label: string; hit: number }[];
    lengths: { prompt: number; hit: number }[];
    crossed: { chained: Crossed; flat: Crossed };
}

export interface ShareRow {
    n: number;
    arrival: 'together' | 'apart';
    caching: boolean;
    hitTokens: number;
    scheduledTokens: number;
    peak: { usedBlocks: number };
}
export interface ShareData {
    systemTokens: number;
    questionTokens: number;
    rows: ShareRow[];
}

interface Kept {
    resident: number;
    hit: number;
}
export interface PressureData {
    prefixBlocks: number;
    rows: { taken: number; tailFirst: Kept; headFirst: Kept }[];
}

export interface CliffRun {
    hitRate: number;
    hitBlocks: [number, number];
    computedPerRequest: number;
    evictions: number;
    preemptions: number;
}
export interface OrderedRun extends CliffRun {
    reuseDistance: number;
    withinPool: number;
}
export interface CliffRow {
    k: number;
    roundRobin: OrderedRun;
    random: OrderedRun;
    headFirst: CliffRun;
    off: CliffRun;
}
export interface CliffData {
    prefixBlocks: number;
    usableBlocks: number;
    rounds: number;
    questionTokens: number;
    rows: CliffRow[];
}

export interface HoleData {
    promptBlocks: number;
    promptTokens: number;
    rows: { missing: number | null; hit: number; computed: number; stranded: number }[];
}

export interface Lab09Data {
    machine?: { summary?: string };
    chain: ChainData;
    share: ShareData;
    timeline: Trace;
    pressure: PressureData;
    cliff: CliffData;
    hole: HoleData;
}
