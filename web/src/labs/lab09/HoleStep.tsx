// One missing block: everything behind it is still in memory, but the lookup never gets there.
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Legend, Section, Takeaway, Zh } from '../../components/ui.tsx';
import { fmtInt } from '../../lib/format.ts';
import { Predict } from './Predict.tsx';
import { BLOCK, type HoleData } from './types.ts';

export function HoleStep({ data }: { data: HoleData }) {
    const label = (missing: number | null) => (missing === null ? 'nothing missing' : `block ${missing} missing`);
    return (
        <Section
            id="hole"
            step="5 Hole"
            title="One missing block in the middle"
            zh="中间缺了一块"
            source="hole"
            lead={
                <>
                    A {data.promptBlocks}-block prompt is cached. The probe removes exactly one block with <code>evict_blocks()</code> and sends the
                    same prompt again. vLLM's own eviction goes from the back of a prompt, so it rarely leaves such a hole. A cache outside the GPU
                    (CPU, disk, another machine) that drops blocks on its own can.
                    <Zh>
                        先缓存一段 {data.promptBlocks} 块的 prompt，探针用 <code>evict_blocks()</code> 恰好拿掉一块，再发一次同样的 prompt。vLLM
                        自己的淘汰是从 prompt 的尾部开始的，很少留下这种洞；但 GPU 之外的缓存（CPU、磁盘、另一台机器）如果自行丢块，就可能出现。
                    </Zh>
                </>
            }
        >
            <Predict
                question={
                    <>
                        99 of {data.promptBlocks} blocks are still there. How many tokens hit if the missing one is block 1? And if it is block 99?
                        <Zh>{data.promptBlocks} 块里还有 99 块在。如果缺的是 1 号块，能命中多少 token？如果缺的是 99 号块呢？</Zh>
                    </>
                }
            >
                <Card
                    title="What happens to the 100 cached blocks"
                    table={{
                        headers: ['case', 'hit tokens', 'computed tokens', 'cached but not reached (blocks)'],
                        rows: data.rows.map((r) => [label(r.missing), r.hit, r.computed, r.stranded]),
                    }}
                >
                    <BarChart
                        ariaLabel="Blocks that hit, are missing, or are cached but not reached"
                        labelWidth={150}
                        right={190}
                        max={data.promptBlocks}
                        rows={data.rows.map((r) => ({
                            key: label(r.missing),
                            label: label(r.missing),
                            segments: [
                                { value: r.hit / BLOCK, color: '--sA', name: 'hit' },
                                { value: r.missing === null ? 0 : 1, color: '--bad', name: 'missing' },
                                { value: r.stranded, color: '--sD', name: 'cached but not reached' },
                            ],
                            valueText: `${fmtInt(r.computed)} tokens computed`,
                            tip: (s) => ({ title: label(r.missing), rows: [{ value: `${s.value} blocks`, label: s.name, color: s.color }] }),
                        }))}
                    />
                    <Legend
                        items={[
                            { label: 'hit', color: '--sA' },
                            { label: 'missing', color: '--bad' },
                            { label: 'cached but not reached', color: '--sD' },
                        ]}
                    />
                </Card>
            </Predict>
            <Takeaway>
                The number of cached blocks says little by itself; what counts is the unbroken run from block 0. If a cache must drop one block of a
                prompt, which one should it drop?
                <Zh>缓存了多少块，本身说明不了什么；真正算数的是从 0 号块开始、不间断的那一段。如果缓存必须丢掉一个 prompt 的某一块，该丢哪一块？</Zh>
            </Takeaway>
        </Section>
    );
}
