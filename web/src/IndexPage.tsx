import { TopBar } from './components/TopBar.tsx';
import { Zh } from './components/ui.tsx';
import { LAB_PAGES } from './labs/registry.ts';
import { useLabs, useSource } from './lib/api.ts';
import { PARTS, WHERE } from './roadmap.ts';

const PATH = [
    { t: 'text', d: 'the prompt' },
    { t: 'token ids', d: 'tokenizer' },
    { t: 'schedule', d: 'Scheduler.schedule()' },
    { t: 'KV blocks', d: 'KVCacheManager' },
    { t: 'forward', d: 'GPU, reads/writes HBM' },
    { t: 'new token', d: 'Sampler' },
    { t: 'text stream', d: 'detokenize' },
];

export function IndexPage() {
    const { labs, error } = useLabs();
    const source = useSource();
    const live = new Map((labs ?? []).map((l) => [l.id, l]));
    return (
        <>
            <TopBar
                nav={[
                    { href: '#compute', label: 'Compute plan' },
                    { href: '#start', label: 'How to use' },
                ]}
            />
            <main>
                <h1>vllm-lab</h1>
                <p className="lead">
                    Visual labs for learning vLLM. First build a mental model, then dig into the scheduler and the KV cache, and finally find good
                    places to contribute upstream. The data on every page comes from real vLLM code: a probe drives the vLLM source one folder up
                    (scheduler, KV cache manager, tokenizer, config) without loading weights or needing a GPU, so it runs on a Mac.
                    <Zh>
                        学习 vLLM 的可视化 Lab。先建立心智模型，再深入调度器和 KV cache，最后找到适合给上游贡献的地方。每一页的数据都来自真实的 vLLM
                        代码：探针驱动上一级目录里的 vLLM 源码（调度器、KV cache 管理器、分词器、配置），不加载权重，也不需要 GPU，所以在 Mac
                        上就能跑。
                    </Zh>
                </p>
                <div className="pathstrip" aria-label="The main path of a request">
                    {PATH.map((p, i) => (
                        <div key={p.t} className="pathnode">
                            <b>{p.t}</b>
                            <span className="note">{p.d}</span>
                            {i < PATH.length - 1 && <i>→</i>}
                        </div>
                    ))}
                </div>
                {error && (
                    <p className="muted">
                        Could not load the list of labs: {error}
                        <Zh>读不到 Lab 列表。</Zh>
                    </p>
                )}
                {PARTS.map((part) => (
                    <section key={part.title} className="part">
                        <h2>
                            {part.title}
                            <Zh>{part.titleZh}</Zh>
                        </h2>
                        <p className="sub">
                            {part.goal}
                            <Zh>{part.goalZh}</Zh>
                        </p>
                        <div className="labgrid">
                            {part.labs.map((lab) => {
                                const l = live.get(lab.id);
                                const ready = Boolean(l && LAB_PAGES[lab.id]);
                                return (
                                    <div className={`card lab-card${ready ? '' : ' planned'}`} key={lab.id}>
                                        <div className="num">
                                            Lab {lab.id} · <span className={`where ${lab.where}`}>{WHERE[lab.where]}</span>
                                        </div>
                                        <h3>
                                            {lab.title}
                                            <Zh>{lab.titleZh}</Zh>
                                        </h3>
                                        <p className="sub">
                                            {lab.blurb}
                                            <Zh>{lab.blurbZh}</Zh>
                                        </p>
                                        <div className="row">
                                            {ready ? (
                                                <a className="btn" href={`/lab/${lab.id}`}>
                                                    Open
                                                </a>
                                            ) : lab.id === '11' ? (
                                                <span className="note">
                                                    For now, read <code>docs/contributing.md</code> (in Chinese)
                                                </span>
                                            ) : (
                                                <span className="note">planned</span>
                                            )}
                                            {l && source && (
                                                <span className="note">
                                                    {l.measuredAt ? `${source.name}: ${l.measuredAt}` : `not in ${source.name} yet`}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                ))}
                <section id="compute" className="part">
                    <h2>
                        Compute plan<Zh>算力计划</Zh>
                    </h2>
                    <div className="grid2">
                        <div className="card">
                            <h3>
                                Now: this M2 Max is enough<Zh>现在：这台 M2 Max 就够了</Zh>
                            </h3>
                            <p className="sub">
                                Parts 1, 3 and 4 are about scheduling and bookkeeping: plain Python logic that always does the same thing for the same
                                input. Running the real code on a CPU is even easier to watch than on a GPU (one step takes a few milliseconds, and
                                you can set breakpoints anywhere). Labs 01–03 all run on this machine.
                                <Zh>
                                    第 1、3、4 部分讲的是调度和记账：都是普通的 Python 逻辑，同样的输入永远得到同样的结果。在 CPU
                                    上跑真实代码，甚至比在 GPU 上更容易观察（一步只要几毫秒，断点想打在哪里都行）。Lab 01–03 都在这台机器上运行。
                                </Zh>
                            </p>
                        </div>
                        <div className="card">
                            <h3>
                                For Part 2: get a machine with one GPU<Zh>第 2 部分：需要一台单 GPU 的机器</Zh>
                            </h3>
                            <p className="sub">
                                Real TTFT, TPOT and throughput numbers, CUDA graphs and FlashAttention can only be measured on an NVIDIA GPU.{' '}
                                <b>One L4 24GB (or A10G 24GB)</b> is enough to run models from Qwen3-0.6B up to 8B, run <code>vllm bench serve</code>{' '}
                                and profile. To see the turning points of H100-class bandwidth and compute, or an fp8 KV cache, rent 1×H100 by the
                                hour. Multi-GPU work (TP/PP, splitting prefill and decode) comes last; ask for it when you get there.
                                <Zh>
                                    真实的 TTFT、TPOT 和吞吐量，以及 CUDA graph 和 FlashAttention，只能在 NVIDIA GPU 上测。
                                    <b>一张 L4 24GB（或 A10G 24GB）</b>就够跑从 Qwen3-0.6B 到 8B 的模型、运行 <code>vllm bench serve</code>{' '}
                                    和做性能分析。想看 H100 级别带宽和算力的拐点，或者 fp8 KV cache，可以按小时租 1×H100。多 GPU 的内容（TP/PP、拆分
                                    prefill 和 decode）放到最后，到时候再说。
                                </Zh>
                            </p>
                        </div>
                    </div>
                </section>
                <section id="start" className="part">
                    <h2>
                        How to use<Zh>怎么用</Zh>
                    </h2>
                    <pre className="code">
                        {[
                            './lab env        # check the vLLM checkout, .venv, HF cache, node',
                            './lab serve      # open http://127.0.0.1:8766/ with the reference data source',
                            './lab source     # list the data sources (sources/<name>/)',
                            './lab source new mac --runner local --about "M2 Max"   # a new data source',
                            './lab 03 --source mac      # measure lab 03 here and save it into mac',
                            './lab serve --source mac   # pages read mac (reload a page after a run)',
                            'VLLM_SRC=~/wt/pr-123 ./lab 03 --source pr-123   # another vLLM checkout (e.g. a PR)',
                        ].map((l) => (
                            <div key={l}>{l}</div>
                        ))}
                    </pre>
                </section>
            </main>
        </>
    );
}
