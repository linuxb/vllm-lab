import type { Trace } from '../../lib/trace.ts';

export interface Piece {
    id: number;
    piece: string; // the vocabulary entry (byte-level BPE: Ġ = a leading space)
    text: string; // what decode([id]) prints (U+FFFD when the token is only part of a character)
    bytes: number[]; // the raw bytes this token stands for
}

export interface Lab01Data {
    machine?: { summary?: string };
    tokenize: {
        model: string;
        tokenizer: string;
        prompt: string;
        ids: number[];
        pieces: Piece[];
        bos: number;
        vocab: number;
        extra: { text: string; pieces: Piece[] }[];
    };
    trace: Trace;
    stream: { step: number; id: number; delta: string; text: string }[];
}
