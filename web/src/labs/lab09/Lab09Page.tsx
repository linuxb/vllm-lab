import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Card, Section } from '../../components/ui.tsx';
import { useLabData } from '../../lib/api.ts';
import { ChainStep } from './ChainStep.tsx';
import { EvictStep } from './EvictStep.tsx';
import { HoleStep } from './HoleStep.tsx';
import { IdeaStep } from './IdeaStep.tsx';
import { ShareStep } from './ShareStep.tsx';
import { TimelineStep } from './TimelineStep.tsx';
import { BLOCK, type Lab09Data } from './types.ts';

const NAV = [
    { href: '#idea', label: 'Mental model' },
    { href: '#chain', label: '1 Chain' },
    { href: '#share', label: '2 Share' },
    { href: '#timeline', label: '3 Life of a block' },
    { href: '#evict', label: '4 Evict' },
    { href: '#hole', label: '5 Hole' },
    { href: '#source', label: '6 Source' },
];

const SOURCES = [
    ['vllm/v1/core/kv_cache_utils.py:749', 'hash_block_tokens(): the name of a block = hash(parent name, tokens, extra keys)'],
    [
        'vllm/v1/core/kv_cache_utils.py:679',
        'generate_block_hash_extra_keys(): LoRA, multimodal inputs and cache_salt; the salt goes into the first block only',
    ],
    ['vllm/v1/core/kv_cache_manager.py:477', 'get_computed_blocks(): the lookup, and the longest hit it allows'],
    ['vllm/v1/core/single_type_kv_cache_manager.py:953', 'The lookup loop: from block 0 to the first miss'],
    ['vllm/v1/core/kv_cache_manager.py:597', 'allocate_slots(): takes the hits, allocates the rest, registers the names of the full blocks'],
    ['vllm/v1/core/single_type_kv_cache_manager.py:282', 'has_unmaterialized_hit(): which hits may share a block that the same step has yet to fill'],
    ['vllm/v1/core/block_pool.py:704', 'get_new_blocks() → _maybe_evict_cached_block() (:793) → touch() (:816) → free_blocks() (:840)'],
    ['vllm/v1/core/kv_cache_coordinator.py:441', '_order_blocks_for_free(): the last block of a request is given back first'],
    ['vllm/v1/core/kv_cache_utils.py:247', 'FreeKVCacheBlockQueue: a doubly linked list, so a hit leaves the middle of the queue in O(1)'],
];

const QUESTIONS = [
    'A chat app adds the current time to the first line of its system prompt. What is its hit rate, and what is the smallest change that fixes it?',
    'A load balancer sends each request to a random one of 4 replicas. Each replica has its own cache. Use the results of section 4 to say what this does to the hit rate.',
    'The balancer should send requests with the same prefix to the same replica. Which part of the prompt should it hash, and what happens when one prefix is much more popular than all others?',
    'Two tenants share the same public system prompt. What does a cache_salt per tenant cost, and what does it protect against?',
];

export default function Lab09Page() {
    const { res, error, reload } = useLabData<Lab09Data>('09');
    if (!res) return <LabLoading id="09" error={error} />;
    const d = res.data;
    return (
        <LabShell
            id="09"
            title="Lab09 · Prefix caching"
            lead={
                <>
                    Many requests start with the same text. Prefix caching computes that part once and lets everybody else reuse its KV blocks. This
                    page asks vLLM's real <code>KVCacheManager</code> three things: what counts as “the same”, how blocks are shared, and what is lost
                    when memory runs short.
                </>
            }
            nav={NAV}
            res={res}
            chips={['Simulated: real scheduler, no model', `${BLOCK} tokens per block`, 'Counts only, no timings']}
            onReload={reload}
        >
            <IdeaStep />
            <ChainStep data={d.chain} />
            <ShareStep data={d.share} />
            <TimelineStep trace={d.timeline} />
            <EvictStep pressure={d.pressure} cliff={d.cliff} />
            <HoleStep data={d.hole} />
            <Section id="source" step="6 Source" title="Where to look in the source, and what to think about">
                <div className="grid2">
                    <Card title="Where to look (line numbers match the current vLLM checkout)">
                        <div className="tablewrap">
                            <table className="srctable">
                                <tbody>
                                    {SOURCES.map(([k, v]) => (
                                        <tr key={k}>
                                            <td>
                                                <code>{k}</code>
                                            </td>
                                            <td>{v}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                    <Card title="Questions to think about">
                        <ol className="rules">
                            {QUESTIONS.map((q) => (
                                <li key={q}>{q}</li>
                            ))}
                        </ol>
                    </Card>
                </div>
            </Section>
        </LabShell>
    );
}
