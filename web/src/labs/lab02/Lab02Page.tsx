import { useState } from 'react';
import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { useLabData } from '../../lib/api.ts';
import { FloorStep } from './FloorStep.tsx';
import { KvStep } from './KvStep.tsx';
import { LedgerStep, type LedgerState } from './LedgerStep.tsx';
import type { Lab02Data } from './types.ts';

const NAV = [
    { href: '#idea', label: '显存账本' },
    { href: '#kv', label: '1 每个 token 多重' },
    { href: '#floor', label: '2 从显存到速度' },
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
            title="Lab02 · HBM 账本"
            lead={
                <>
                    GPU 显存（HBM）里装着两样东西：模型权重和 KV cache。前者决定模型能不能跑起来，后者决定能同时跑多少个请求、每个能多长。这一页用
                    vLLM 自己的类来算账，再看显存带宽怎样给 decode 速度设上限。
                </>
            }
            nav={NAV}
            res={res}
            chips={[`${d.models.length} 个模型`, `block_size = ${d.blockSize}`]}
            onReload={reload}
        >
            <LedgerStep data={d} s={s} set={set} />
            <KvStep data={d} model={s.model} />
            <FloorStep data={d} s={s} />
        </LabShell>
    );
}
