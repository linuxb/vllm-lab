import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Card, Section, Zh } from '../../components/ui.tsx';
import { useLabData } from '../../lib/api.ts';
import { IdeaStep } from './IdeaStep.tsx';
import { PlayerStep } from './PlayerStep.tsx';
import type { Lab03Data } from './types.ts';

const NAV = [
    { href: '#execution', label: 'Your run' },
    { href: '#idea', label: 'Mental model' },
    { href: '#player', label: '1 Replay' },
    { href: '#knobs', label: '2 Knobs & source' },
];

const KNOBS = [
    [
        '--max-num-batched-tokens',
        'The size of the kettle: the most tokens one step can compute. Bigger → more throughput and faster prefill; smaller → shorter steps and smoother decode.',
        '水壶的大小：一步最多计算多少 token。调大 → 吞吐量更高、prefill 更快；调小 → 每步更短、decode 更平稳。',
    ],
    ['--max-num-seqs', 'How many cups fit on the table: the most requests running at once.', '桌上最多放几个杯子：同时运行的请求数上限。'],
    [
        '--long-prefill-token-threshold',
        'The most one request can get per step, so one huge prompt cannot take the whole kettle (ignored when it is the only request).',
        '一个请求每步最多分到多少 token，免得一个超长 prompt 把整壶水都占了（只有它一个请求时不生效）。',
    ],
    [
        '--enable-prefix-caching',
        'On by default. When it is off, get_computed_blocks() always returns 0 hits.',
        '默认开启。关闭后，get_computed_blocks() 永远返回 0 命中。',
    ],
    [
        '--scheduling-policy priority',
        'Preemption no longer picks the tail of the queue; it picks the request with the largest (priority, arrival_time).',
        '抢占时不再挑队尾，而是挑 (priority, arrival_time) 最大的请求。',
    ],
    [
        '--gpu-memory-utilization / --num-gpu-blocks-override',
        'Set how many blocks the KV pool has, and so when preemption starts.',
        '决定 KV 池有多少块，也就决定了什么时候开始抢占。',
    ],
];

const SOURCES = [
    [
        'vllm/v1/core/sched/scheduler.py:698',
        'Scheduler.schedule(): the real version of the pseudo-code above',
        'Scheduler.schedule()：上面伪代码的真实版本',
    ],
    [
        'vllm/v1/core/sched/scheduler.py:1798',
        '_preempt_request(): frees the blocks, sets the status to PREEMPTED, puts the request back at the head of waiting',
        '_preempt_request()：释放块，把状态设为 PREEMPTED，再把请求放回 waiting 队列的最前面',
    ],
    [
        'vllm/v1/core/sched/scheduler.py:2252',
        'update_from_output(): takes the sampled tokens, appends them, checks for finish, frees blocks',
        'update_from_output()：拿到采样出的 token，接到请求后面，检查是否完成，释放块',
    ],
    [
        'vllm/v1/core/kv_cache_manager.py:379',
        'KVCacheManager.allocate_slots(): asks for blocks, returns None if there are not enough',
        'KVCacheManager.allocate_slots()：申请块，不够时返回 None',
    ],
    ['vllm/v1/core/kv_cache_manager.py:266', 'get_computed_blocks(): the prefix cache lookup', 'get_computed_blocks()：前缀缓存的查找'],
    ['vllm/v1/core/block_pool.py:706', 'BlockPool.get_new_blocks() / touch() / free_blocks()', 'BlockPool 的取块、命中和还块'],
    [
        'vllm/v1/core/kv_cache_utils.py:260',
        'FreeKVCacheBlockQueue: a doubly linked list with O(1) removal, in LRU eviction order',
        'FreeKVCacheBlockQueue：能 O(1) 删除的双向链表，按 LRU（最久没用的先走）淘汰顺序排列',
    ],
    [
        'tests/v1/core/test_scheduler.py',
        'Read the unit tests before you change the scheduler: the probe uses create_scheduler() from tests/v1/core/utils.py',
        '改调度器之前先读单元测试：探针用的就是 tests/v1/core/utils.py 里的 create_scheduler()',
    ],
];

export default function Lab03Page() {
    const { res, error, reload } = useLabData<Lab03Data>('03');
    if (!res) return <LabLoading id="03" error={error} />;
    const d = res.data;
    return (
        <LabShell
            id="03"
            title="Lab03 · One scheduler step"
            zh="调度器的一步"
            lead={
                <>
                    Every step, vLLM answers the same question: for this GPU forward pass, which requests run, and how many tokens does each get? This
                    page runs the real v1 <code>Scheduler</code> on four small scenarios and replays its decisions step by step: continuous batching,
                    chunked prefill, preemption when GPU memory runs out, and reuse of a shared prefix.
                    <Zh>
                        每一步，vLLM 都在回答同一个问题：这次 GPU 前向计算，跑哪些请求，每个请求给多少 token？这一页用真实的 v1 <code>Scheduler</code>{' '}
                        跑四个小场景，再一步步回放它的决定：continuous batching、分块 prefill、显存不够时的抢占，以及共享前缀的复用。
                    </Zh>
                </>
            }
            nav={NAV}
            res={res}
            chips={[
                d.machine?.aws ? 'AWS run' : 'Scheduler probe · CPU',
                d.gpu_check ? `${d.gpu_check.gpu} · CUDA verified` : 'The scheduler probe uses synthetic model output',
                `${d.continuous.config.blockSize} tokens per block`,
            ]}
            onReload={reload}
        >
            {d.machine?.aws && (
                <Section
                    id="execution"
                    step="Your AWS run"
                    title="Results from your GPU instance"
                    zh="来自你的 GPU 机器的结果"
                    lead={
                        <>
                            The replay below uses the real Scheduler on the instance's CPU with synthetic model output. The separate CUDA check runs
                            vLLM generation on its GPU.
                            <Zh>
                                下面的回放在这台机器的 CPU 上运行真实的 Scheduler，模型输出是合成的；另外的 CUDA 检查则在它的 GPU 上用 vLLM
                                真正生成文字。
                            </Zh>
                        </>
                    }
                >
                    <div className="grid2">
                        <Card title="Lab03 scheduler trace">
                            <p>
                                <strong>{d.machine.gpu ?? 'AWS'}</strong> · {d.machine.cpu}
                            </p>
                            <p className="muted">
                                Source commit: <code>{d.machine.aws.source_commit.slice(0, 12)}</code>
                            </p>
                            <table>
                                <tbody>
                                    {(['continuous', 'chunked', 'preempt', 'prefix'] as const).map((key) => (
                                        <tr key={key}>
                                            <td>{key}</td>
                                            <td>{d[key].steps.length} scheduler steps</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Card>
                        <Card title={d.gpu_check ? `${d.gpu_check.gpu} · CUDA generation passed` : 'CUDA generation check'}>
                            {d.gpu_check ? (
                                <>
                                    <p>
                                        <strong>{d.gpu_check.tokens} tokens generated on GPU</strong> · {d.gpu_check.model}
                                    </p>
                                    <p className="muted">Verified {new Date(d.gpu_check.verified_at).toLocaleString()}</p>
                                    <table>
                                        <tbody>
                                            <tr>
                                                <td>Runtime</td>
                                                <td>
                                                    PyTorch {d.gpu_check.torch} · CUDA {d.gpu_check.cuda}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td>vLLM</td>
                                                <td>{d.gpu_check.vllm_version}</td>
                                            </tr>
                                            <tr>
                                                <td>Weights</td>
                                                <td>{d.gpu_check.weights}</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                    <p className="muted">
                                        {d.gpu_check.weights.startsWith('dummy')
                                            ? 'Synthetic weights validate CUDA execution; generated text does not measure model quality.'
                                            : 'Generation uses pretrained weights.'}
                                        <Zh>
                                            {d.gpu_check.weights.startsWith('dummy')
                                                ? '合成权重只能验证 CUDA 能跑通，生成的文字不代表模型质量。'
                                                : '生成时用的是预训练权重。'}
                                        </Zh>
                                    </p>
                                    <pre className="runlog">{d.gpu_check.text}</pre>
                                </>
                            ) : (
                                <p>
                                    No matching GPU check is saved for this instance. Run <code>./lab aws verify</code>, then refresh.
                                    <Zh>
                                        这台机器还没有保存匹配的 GPU 检查。先运行 <code>./lab aws verify</code>，再刷新。
                                    </Zh>
                                </p>
                            )}
                        </Card>
                    </div>
                </Section>
            )}
            <IdeaStep />
            <PlayerStep data={d} />
            <Section
                id="knobs"
                step="2 Knobs & source"
                title="These are the knobs you turn in a real deployment"
                zh="真实部署时，你拧的就是这些旋钮"
                lead={
                    <>
                        The four scenarios above use these same settings, just turned very small so the behavior is easy to see.
                        <Zh>上面四个场景用的就是这些设置，只是调得很小，方便看清行为。</Zh>
                    </>
                }
            >
                <div className="grid2">
                    <Card title="vllm serve flag → what it changes in the scenarios" zh="vllm serve 参数 → 它改变场景里的什么">
                        <div className="tablewrap">
                            <table className="srctable">
                                <tbody>
                                    {KNOBS.map(([k, v, zh]) => (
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
                    <Card
                        title="Where to look in the source (line numbers match the current vLLM checkout)"
                        zh="去源码哪里看（行号对应当前的 vLLM 版本）"
                    >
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
                </div>
            </Section>
        </LabShell>
    );
}
