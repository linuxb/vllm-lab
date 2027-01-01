import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Card, Section, Zh } from '../../components/ui.tsx';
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
    [
        'vllm/v1/core/kv_cache_utils.py:749',
        'hash_block_tokens(): the name of a block = hash(parent name, tokens, extra keys)',
        'hash_block_tokens()：块的名字 = hash(上一块的名字, 本块 token, 额外的键)',
    ],
    [
        'vllm/v1/core/kv_cache_utils.py:679',
        'generate_block_hash_extra_keys(): LoRA, multimodal inputs and cache_salt; the salt goes into the first block only',
        'generate_block_hash_extra_keys()：LoRA、多模态输入和 cache_salt；salt 只放进第一个块',
    ],
    [
        'vllm/v1/core/kv_cache_manager.py:477',
        'get_computed_blocks(): the lookup, and the longest hit it allows',
        'get_computed_blocks()：查找过程，以及它允许的最长命中',
    ],
    [
        'vllm/v1/core/single_type_kv_cache_manager.py:953',
        'The lookup loop: from block 0 to the first miss',
        '查找循环：从 0 号块开始，到第一个没命中的块为止',
    ],
    [
        'vllm/v1/core/kv_cache_manager.py:597',
        'allocate_slots(): takes the hits, allocates the rest, registers the names of the full blocks',
        'allocate_slots()：拿走命中的块，分配其余的块，登记满块的名字',
    ],
    [
        'vllm/v1/core/single_type_kv_cache_manager.py:282',
        'has_unmaterialized_hit(): which hits may share a block that the same step has yet to fill',
        'has_unmaterialized_hit()：哪些命中可以共用“同一步里还没写好”的块',
    ],
    [
        'vllm/v1/core/block_pool.py:704',
        'get_new_blocks() → _maybe_evict_cached_block() (:793) → touch() (:816) → free_blocks() (:840)',
        '取新块 → 淘汰旧缓存（:793）→ 命中（:816）→ 还块（:840）',
    ],
    [
        'vllm/v1/core/kv_cache_coordinator.py:441',
        '_order_blocks_for_free(): the last block of a request is given back first',
        '_order_blocks_for_free()：请求的最后一个块最先还回去',
    ],
    [
        'vllm/v1/core/kv_cache_utils.py:247',
        'FreeKVCacheBlockQueue: a doubly linked list, so a hit leaves the middle of the queue in O(1)',
        'FreeKVCacheBlockQueue：双向链表，所以命中的块能在 O(1) 内从队伍中间离开',
    ],
];

const QUESTIONS = [
    [
        'A chat app adds the current time to the first line of its system prompt. What is its hit rate, and what is the smallest change that fixes it?',
        '一个聊天应用把当前时间写在系统提示词的第一行。它的命中率是多少？最小改哪里就能修好？',
    ],
    [
        'A load balancer sends each request to a random one of 4 replicas. Each replica has its own cache. Use the results of section 4 to say what this does to the hit rate.',
        '负载均衡器把每个请求随机发给 4 个副本中的一个，每个副本有自己的缓存。用第 4 节的结果说说，这对命中率有什么影响。',
    ],
    [
        'The balancer should send requests with the same prefix to the same replica. Which part of the prompt should it hash, and what happens when one prefix is much more popular than all others?',
        '负载均衡器应该把相同前缀的请求发给同一个副本。它该对 prompt 的哪一部分做哈希？如果某个前缀远比其他的热门，会发生什么？',
    ],
    [
        'Two tenants share the same public system prompt. What does a cache_salt per tenant cost, and what does it protect against?',
        '两个租户用同一段公开的系统提示词。给每个租户一个 cache_salt，代价是什么，防的又是什么？',
    ],
];

export default function Lab09Page() {
    const { res, error, reload } = useLabData<Lab09Data>('09');
    if (!res) return <LabLoading id="09" error={error} />;
    const d = res.data;
    return (
        <LabShell
            id="09"
            title="Lab09 · Prefix caching"
            zh="前缀缓存"
            lead={
                <>
                    Many requests start with the same text. Prefix caching computes that part once and lets everybody else reuse its KV blocks. This
                    page asks vLLM's real <code>KVCacheManager</code> three things: what counts as “the same”, how blocks are shared, and what is lost
                    when memory runs short.
                    <Zh>
                        很多请求的开头是同一段文字。前缀缓存只算一次，让其他请求复用它的 KV 块。这一页向 vLLM 真实的 <code>KVCacheManager</code>{' '}
                        问三件事：什么才算“相同”，块怎样共享，以及显存不够时会丢掉什么。
                    </Zh>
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
            <Section id="source" step="6 Source" title="Where to look in the source, and what to think about" zh="去源码哪里看，以及想一想">
                <div className="grid2">
                    <Card title="Where to look (line numbers match the current vLLM checkout)" zh="去哪里看（行号对应当前的 vLLM 版本）">
                        <div className="tablewrap">
                            <table className="srctable">
                                <tbody>
                                    {SOURCES.map(([k, v, zh]) => (
                                        <tr key={k}>
                                            <td>
                                                <code>{k}</code>
                                            </td>
                                            <td>
                                                {v}
                                                <Zh>{zh}</Zh>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                    <Card title="Questions to think about" zh="想一想">
                        <ol className="rules">
                            {QUESTIONS.map(([q, zh]) => (
                                <li key={q}>
                                    {q}
                                    <Zh>{zh}</Zh>
                                </li>
                            ))}
                        </ol>
                    </Card>
                </div>
            </Section>
        </LabShell>
    );
}
