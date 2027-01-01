import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Zh } from '../../components/ui.tsx';
import { useLabData } from '../../lib/api.ts';
import { LoopStep } from './LoopStep.tsx';
import { MapStep } from './MapStep.tsx';
import { StreamStep } from './StreamStep.tsx';
import { TokenizeStep } from './TokenizeStep.tsx';
import type { Lab01Data } from './types.ts';

const NAV = [
    { href: '#idea', label: 'Map' },
    { href: '#tokenize', label: '1 Tokenize' },
    { href: '#loop', label: '2 Engine loop' },
    { href: '#stream', label: '3 Streaming' },
];

export default function Lab01Page() {
    const { res, error, reload } = useLabData<Lab01Data>('01');
    if (!res) return <LabLoading id="01" error={error} />;
    const d = res.data;
    return (
        <LabShell
            id="01"
            title="Lab01 · Life of a request"
            zh="一个请求的一生"
            lead={
                <>
                    It starts with one sentence, “{d.tokenize.prompt}”: how it becomes token ids, how it is scheduled step by step in the loop of
                    EngineCore, and how it streams back one token at a time. The tokenizer and the scheduler are real vLLM code; only the model
                    forward pass is fake.
                    <Zh>
                        一切从一句话开始：“{d.tokenize.prompt}”。它怎样变成 token id，怎样在 EngineCore 的循环里被一步步调度，又怎样一个 token 一个
                        token 地流式返回。分词器和调度器都是真实的 vLLM 代码，只有模型的前向计算是假的。
                    </Zh>
                </>
            }
            nav={NAV}
            res={res}
            chips={[`tokenizer: ${d.tokenize.model}`, `${d.trace.steps.length} real scheduler steps`]}
            onReload={reload}
        >
            <MapStep />
            <TokenizeStep data={d} />
            <LoopStep data={d} />
            <StreamStep data={d} />
        </LabShell>
    );
}
