// Step 1: text -> token ids, with the real tokenizer vLLM loads for facebook/opt-125m.
import { useState } from 'react';
import { Card, Section, Why } from '../../components/ui.tsx';
import type { Lab01Data, Piece } from './types.ts';

const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, '0');
// A token that is only part of a UTF-8 character decodes to U+FFFD: show its bytes instead.
// Runs recorded before the probe exported bytes have none; show those pieces as they are.
const partial = (p: Piece) => Boolean(p.bytes?.length) && p.text.includes('�');
const label = (p: Piece) => (partial(p) ? p.bytes.map(hex).join(' ') : p.piece.replace(/Ġ/g, '␣'));

/** For each character of the text: its UTF-8 bytes and which tokens carry them. */
function charMap(text: string, pieces: Piece[]) {
    const enc = new TextEncoder();
    const ends: number[] = [];
    let acc = 0;
    for (const p of pieces) ends.push((acc += p.bytes.length));
    const tokenAt = (byte: number) => ends.findIndex((e) => byte < e);
    const out: { ch: string; bytes: string; first: number; last: number }[] = [];
    let off = 0;
    for (const ch of text) {
        const b = enc.encode(ch);
        out.push({ ch, bytes: [...b].map(hex).join(' '), first: tokenAt(off), last: tokenAt(off + b.length - 1) });
        off += b.length;
    }
    return out;
}

function Pieces({ pieces, bos }: { pieces: Piece[]; bos?: number }) {
    const [hover, setHover] = useState<number | null>(null);
    return (
        <div className="tokens">
            {pieces.map((p, i) => (
                <span
                    key={i}
                    className={`tok${p.id === bos ? ' special' : ''}${partial(p) ? ' partial' : ''}${hover === i ? ' on' : ''}`}
                    onPointerEnter={() => setHover(i)}
                    onPointerLeave={() => setHover(null)}
                    title={
                        partial(p)
                            ? `token #${i + 1}: bytes ${p.bytes.map(hex).join(' ')} (part of a character)`
                            : `token #${i + 1}: decode([${p.id}]) = ${JSON.stringify(p.text)}`
                    }
                >
                    <span className="piece">{label(p)}</span>
                    <span className="tid">{p.id}</span>
                </span>
            ))}
        </div>
    );
}

export function TokenizeStep({ data }: { data: Lab01Data }) {
    const t = data.tokenize;
    return (
        <Section
            id="tokenize"
            step="1 Tokenize"
            title="Text → token ids: the model only knows numbers"
            source="tokenize"
            lead={
                <>
                    This is the real tokenizer vLLM loads for <code>{t.model}</code> (<code>{t.tokenizer}</code>, a vocabulary of{' '}
                    {t.vocab.toLocaleString()} tokens). A token is not always a word: common words are one token, rare ones are split into pieces.
                </>
            }
        >
            <div className="grid2">
                <Card title={`“${t.prompt}”`}>
                    <Pieces pieces={t.pieces} bos={t.bos} />
                    <p className="sub">
                        prompt_token_ids = <code>[{t.ids.join(', ')}]</code>, <b>{t.ids.length}</b> tokens in total.
                    </p>
                    <Why>
                        <strong>What is ␣?</strong> This tokenizer uses byte-level BPE: its vocabulary stores “words with a space in front”, written
                        as <code>Ġ</code> inside the vocabulary file. So “ capital” and “capital” are two different tokens.{' '}
                        <strong>The first token</strong>, <code>{t.pieces[0].piece}</code>, is the begin-of-sequence token (BOS, id={t.bos}) that OPT
                        adds by itself.
                    </Why>
                </Card>
                <Card title="More examples">
                    {t.extra.map((e) => (
                        <div key={e.text} className="tok-example">
                            <div className="sub">
                                “{e.text}” → {e.pieces.length} tokens
                            </div>
                            <Pieces pieces={e.pieces} />
                            {e.pieces.some(partial) && (
                                <div className="charmap">
                                    {charMap(e.text, e.pieces).map((c, i) => (
                                        <span key={i}>
                                            <b>{c.ch}</b> = <code>{c.bytes}</code> →{' '}
                                            {c.first === c.last ? `token #${c.first + 1}` : `tokens #${c.first + 1}–#${c.last + 1}`}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                    <p className="note">
                        The vocabulary of this tokenizer is mostly English, so each Chinese character (3 bytes in UTF-8) is split across byte pieces.
                        The chips show those pieces as hex bytes, because one piece alone is not a valid character. The same meaning in Chinese often
                        needs many more tokens. For vLLM the token count is the real cost: it decides how long prefill takes and how many KV blocks a
                        request needs.
                    </p>
                </Card>
            </div>
        </Section>
    );
}
