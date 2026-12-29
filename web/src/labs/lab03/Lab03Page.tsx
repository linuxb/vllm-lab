import { LabLoading, LabShell } from '../../components/LabShell.tsx';
import { Card, Section } from '../../components/ui.tsx';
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
    ],
    ['--max-num-seqs', 'How many cups fit on the table: the most requests running at once.'],
    [
        '--long-prefill-token-threshold',
        'The most one request can get per step, so one huge prompt cannot take the whole kettle (ignored when it is the only request).',
    ],
    ['--enable-prefix-caching', 'On by default. When it is off, get_computed_blocks() always returns 0 hits.'],
    [
        '--scheduling-policy priority',
        'Preemption no longer picks the tail of the queue; it picks the request with the largest (priority, arrival_time).',
    ],
    ['--gpu-memory-utilization / --num-gpu-blocks-override', 'Set how many blocks the KV pool has, and so when preemption starts.'],
];

const SOURCES = [
    ['vllm/v1/core/sched/scheduler.py:698', 'Scheduler.schedule(): the real version of the pseudo-code above'],
    [
        'vllm/v1/core/sched/scheduler.py:1798',
        '_preempt_request(): frees the blocks, sets the status to PREEMPTED, puts the request back at the head of waiting',
    ],
    ['vllm/v1/core/sched/scheduler.py:2252', 'update_from_output(): takes the sampled tokens, appends them, checks for finish, frees blocks'],
    ['vllm/v1/core/kv_cache_manager.py:379', 'KVCacheManager.allocate_slots(): asks for blocks, returns None if there are not enough'],
    ['vllm/v1/core/kv_cache_manager.py:266', 'get_computed_blocks(): the prefix cache lookup'],
    ['vllm/v1/core/block_pool.py:706', 'BlockPool.get_new_blocks() / touch() / free_blocks()'],
    ['vllm/v1/core/kv_cache_utils.py:260', 'FreeKVCacheBlockQueue: a doubly linked list with O(1) removal, in LRU eviction order'],
    [
        'tests/v1/core/test_scheduler.py',
        'Read the unit tests before you change the scheduler: the probe uses create_scheduler() from tests/v1/core/utils.py',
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
            lead={
                <>
                    Every step, vLLM answers the same question: for this GPU forward pass, which requests run, and how many tokens does each get? This
                    page runs the real v1 <code>Scheduler</code> on four small scenarios and replays its decisions step by step: continuous batching,
                    chunked prefill, preemption when GPU memory runs out, and reuse of a shared prefix.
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
                    lead="The replay below uses the real Scheduler on the instance's CPU with synthetic model output. The separate CUDA check runs vLLM generation on its GPU."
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
                                    </p>
                                    <pre className="runlog">{d.gpu_check.text}</pre>
                                </>
                            ) : (
                                <p>
                                    No matching GPU check is saved for this instance. Run <code>./lab aws verify</code>, then refresh.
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
                lead="The four scenarios above use these same settings, just turned very small so the behavior is easy to see."
            >
                <div className="grid2">
                    <Card title="vllm serve flag → what it changes in the scenarios">
                        <div className="tablewrap">
                            <table className="srctable">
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
                        </div>
                    </Card>
                    <Card title="Where to look in the source (line numbers match the current vLLM checkout)">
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
                </div>
            </Section>
        </LabShell>
    );
}
