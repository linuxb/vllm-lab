import { useState } from 'react';
import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Zh } from '../../components/ui.tsx';
import { useLabData } from '../../lib/api.ts';
import { FloorStep } from './FloorStep.tsx';
import { KvStep } from './KvStep.tsx';
import { LedgerStep, type LedgerState } from './LedgerStep.tsx';
import type { Lab02Data } from './types.ts';

const NAV = [
    { href: '#idea', label: 'Memory ledger' },
    { href: '#kv', label: '1 Bytes per token' },
    { href: '#floor', label: '2 Memory to speed' },
];

export default function Lab02Page() {
    const { res, error, reload } = useLabData<Lab02Data>('02');
    const [s, setS] = useState<LedgerState>({
        model: 'meta-llama/Llama-3.1-8B',
        gpu: 'l4',
        wdt: 'bf16',
        kvdt: 'bf16',
        util: 0.92,
        reserve: 1.5,
        ctx: 4096,
    });
    if (!res) return <LabLoading id="02" error={error} />;
    const d = res.data;
    const set = (p: Partial<LedgerState>) => setS((x) => ({ ...x, ...p }));
    return (
        <LabShell
            id="02"
            title="Lab02 · The HBM ledger"
            zh="显存账本"
            lead={
                <>
                    GPU memory (HBM) holds two big things: the model weights and the KV cache. The weights decide whether the model can run at all;
                    the KV cache decides how many requests can run at once and how long each one can be. This page does the math with vLLM's own
                    classes, then shows how memory bandwidth caps the speed of decode.
                    <Zh>
                        GPU 显存（HBM）里有两大件：模型权重和 KV cache。权重决定模型能不能跑起来；KV cache
                        决定能同时跑多少请求、每个请求能有多长。这一页用 vLLM 自己的类来算账，再看显存带宽怎样给 decode 的速度封顶。
                    </Zh>
                </>
            }
            nav={NAV}
            res={res}
            chips={[`${d.models.length} models`, `block_size = ${d.blockSize}`]}
            onReload={reload}
        >
            <LedgerStep data={d} s={s} set={set} />
            <KvStep data={d} model={s.model} />
            <FloorStep data={d} s={s} />
        </LabShell>
    );
}
