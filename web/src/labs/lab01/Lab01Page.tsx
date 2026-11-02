import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { useLabData } from '../../lib/api.ts';
import { LoopStep } from './LoopStep.tsx';
import { MapStep } from './MapStep.tsx';
import { StreamStep } from './StreamStep.tsx';
import { TokenizeStep } from './TokenizeStep.tsx';
import type { Lab01Data } from './types.ts';

const NAV = [
    { href: '#idea', label: '地图' },
    { href: '#tokenize', label: '1 分词' },
    { href: '#loop', label: '2 引擎循环' },
    { href: '#stream', label: '3 流式输出' },
];

export default function Lab01Page() {
    const { res, error, reload } = useLabData<Lab01Data>('01');
    if (!res) return <LabLoading id="01" error={error} />;
    const d = res.data;
    return (
        <LabShell
            id="01"
            title="Lab01 · 一个请求的一生"
            lead={
                <>
                    从一句 “{d.tokenize.prompt}” 开始：它怎样变成 token id，怎样在 EngineCore 的循环里一步步被调度，怎样一个 token 一个 token
                    地流回来。分词器和调度器都是真实的 vLLM 代码，只有模型 forward 是假的。
                </>
            }
            nav={NAV}
            res={res}
            chips={[`tokenizer: ${d.tokenize.model}`, `${d.trace.steps.length} 步真实调度`]}
            onReload={reload}
        >
            <MapStep />
            <TokenizeStep data={d} />
            <LoopStep data={d} />
            <StreamStep data={d} />
        </LabShell>
    );
}
