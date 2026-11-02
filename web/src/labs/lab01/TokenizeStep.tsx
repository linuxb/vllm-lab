// Step 1: text -> token ids, with the real tokenizer vLLM loads for facebook/opt-125m.
import { useState } from 'react';
import { Card, Section, Why } from '../../components/ui.tsx';
import type { Lab01Data, Piece } from './types.ts';

const show = (p: string) => p.replace(/Ġ/g, '␣');

function Pieces({ pieces, bos }: { pieces: Piece[]; bos?: number }) {
    const [hover, setHover] = useState<number | null>(null);
    return (
        <div className="tokens">
            {pieces.map((p, i) => (
                <span
                    key={i}
                    className={`tok${p.id === bos ? ' special' : ''}${hover === i ? ' on' : ''}`}
                    onPointerEnter={() => setHover(i)}
                    onPointerLeave={() => setHover(null)}
                    title={`decode([${p.id}]) = ${JSON.stringify(p.text)}`}
                >
                    <span className="piece">{show(p.piece)}</span>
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
            step="1 分词"
            title="文字 → token id：模型只认识数字"
            source="tokenize"
            lead={
                <>
                    这是 vLLM 为 <code>{t.model}</code> 加载的真实 tokenizer（<code>{t.tokenizer}</code>，词表 {t.vocab.toLocaleString()}{' '}
                    个）切出来的结果。一个 token 不一定是一个字或一个词：常见词是一个 token，生僻的会被拆成几块。
                </>
            }
        >
            <div className="grid2">
                <Card title={`“${t.prompt}”`}>
                    <Pieces pieces={t.pieces} bos={t.bos} />
                    <p className="sub">
                        prompt_token_ids = <code>[{t.ids.join(', ')}]</code>，共 <b>{t.ids.length}</b> 个 token。
                    </p>
                    <Why>
                        <strong>␣ 是什么？</strong> 这是 byte-level BPE：词表里存的是“带前导空格的词”，原文里写作 <code>Ġ</code>。所以 “ capital” 和
                        “capital” 是两个不同的 token。<strong>开头的 {show(t.pieces[0].piece)}</strong> 是 OPT 自动加的起始符（BOS，id={t.bos}）。
                    </Why>
                </Card>
                <Card title="再看几个例子">
                    {t.extra.map((e) => (
                        <div key={e.text} className="tok-example">
                            <div className="sub">
                                “{e.text}” → {e.pieces.length} 个 token
                            </div>
                            <Pieces pieces={e.pieces} />
                        </div>
                    ))}
                    <p className="note">
                        中文在这个英文词表里会被拆成 UTF-8 字节碎片（看起来像乱码），所以同样的意思，中文往往要多得多的 token。对 vLLM 来说，token
                        数才是成本：它决定 prefill 要算多久、KV cache 要占多少块。
                    </p>
                </Card>
            </div>
        </Section>
    );
}
