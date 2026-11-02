import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Card, Section } from '../../components/ui.tsx';
import { useLabData } from '../../lib/api.ts';
import { IdeaStep } from './IdeaStep.tsx';
import { PlayerStep } from './PlayerStep.tsx';
import type { Lab03Data } from './types.ts';

const NAV = [
    { href: '#idea', label: '心智模型' },
    { href: '#player', label: '1 逐步回放' },
    { href: '#knobs', label: '2 旋钮与源码' },
];

const KNOBS = [
    ['--max-num-batched-tokens', '壶的大小：一步最多算多少 token。大 → 吞吐高、prefill 快；小 → 每步短，decode 更平稳。'],
    ['--max-num-seqs', '桌上最多几个杯子：同时 running 的请求数上限。'],
    ['--long-prefill-token-threshold', '单个请求一步最多倒多少：防止一个超长 prompt 把整壶独占（只有一个请求时不生效）。'],
    ['--enable-prefix-caching', '默认开。关掉后 get_computed_blocks() 永远返回 0 命中。'],
    ['--scheduling-policy priority', '抢占不再挑队尾，而是挑 (priority, arrival_time) 最大的那个。'],
    ['--gpu-memory-utilization / --num-gpu-blocks-override', '决定 KV 池的块数，也就决定什么时候开始抢占。'],
];

const SOURCES = [
    ['vllm/v1/core/sched/scheduler.py:698', 'Scheduler.schedule()：上面伪代码的真身'],
    ['vllm/v1/core/sched/scheduler.py:1798', '_preempt_request()：释放块、状态改为 PREEMPTED、放回 waiting 队首'],
    ['vllm/v1/core/sched/scheduler.py:2252', 'update_from_output()：拿到采样结果，追加 token，判断结束，释放块'],
    ['vllm/v1/core/kv_cache_manager.py:379', 'KVCacheManager.allocate_slots()：要块，不够就返回 None'],
    ['vllm/v1/core/kv_cache_manager.py:266', 'get_computed_blocks()：prefix cache 查找'],
    ['vllm/v1/core/block_pool.py:706', 'BlockPool.get_new_blocks() / touch() / free_blocks()'],
    ['vllm/v1/core/kv_cache_utils.py:260', 'FreeKVCacheBlockQueue：O(1) 摘除的双向链表，LRU 淘汰顺序'],
    ['tests/v1/core/test_scheduler.py', '想改调度器，先读它的单测：probe 用的 create_scheduler() 就来自 tests/v1/core/utils.py'],
];

export default function Lab03Page() {
    const { res, error, reload } = useLabData<Lab03Data>('03');
    if (!res) return <LabLoading id="03" error={error} />;
    const d = res.data;
    return (
        <LabShell
            id="03"
            title="Lab03 · 一步调度"
            lead={
                <>
                    vLLM 每一步都要回答同一个问题：这一次 GPU forward，哪些请求、各算多少个 token？这一页把真实的 v1 <code>Scheduler</code>{' '}
                    跑在四个小场景上，一步一步回放它的决定：连续批处理、分块 prefill、显存不够时的抢占、共享前缀的复用。
                </>
            }
            nav={NAV}
            res={res}
            chips={['不需要 GPU：probe 伪造模型输出', `每块 ${d.continuous.config.blockSize} token`]}
            onReload={reload}
        >
            <IdeaStep />
            <PlayerStep data={d} />
            <Section
                id="knobs"
                step="2 旋钮与源码"
                title="真实部署里拧的就是这几个旋钮"
                lead="上面四个场景，其实就是把这些参数拧到很小，让行为一眼可见。"
            >
                <div className="grid2">
                    <Card title="vllm serve 参数 → 场景里的什么">
                        <table>
                            <tbody>
                                {KNOBS.map(([k, v]) => (
                                    <tr key={k}>
                                        <td>
                                            <code>{k}</code>
                                        </td>
                                        <td>{v}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </Card>
                    <Card title="去源码里看（行号对应当前 vLLM checkout）">
                        <table>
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
                    </Card>
                </div>
            </Section>
        </LabShell>
    );
}
