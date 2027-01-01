// One missing block: everything behind it is still in memory, but the lookup never gets there.
import { BarChart } from '../../components/BarChart.tsx';
import { Card, Legend, Section, Takeaway } from '../../components/ui.tsx';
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
            source="hole"
            lead={
                <>
                    A {data.promptBlocks}-block prompt is cached. The probe removes exactly one block with <code>evict_blocks()</code> and sends the
                    same prompt again. vLLM's own eviction goes from the back of a prompt, so it rarely leaves such a hole. A cache outside the GPU
                    (CPU, disk, another machine) that drops blocks on its own can.
                </>
            }
        >
            <Predict
                question={
                    <>99 of {data.promptBlocks} blocks are still there. How many tokens hit if the missing one is block 1? And if it is block 99?</>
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
            </Takeaway>
        </Section>
    );
}
