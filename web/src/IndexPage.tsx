import { TopBar } from './components/TopBar.tsx';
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
                {error && <p className="muted">Could not load the list of labs: {error}</p>}
                {PARTS.map((part) => (
                    <section key={part.title} className="part">
                        <h2>{part.title}</h2>
                        <p className="sub">{part.goal}</p>
                        <div className="labgrid">
                            {part.labs.map((lab) => {
                                const l = live.get(lab.id);
                                const ready = Boolean(l && LAB_PAGES[lab.id]);
                                return (
                                    <div className={`card lab-card${ready ? '' : ' planned'}`} key={lab.id}>
                                        <div className="num">
                                            Lab {lab.id} · <span className={`where ${lab.where}`}>{WHERE[lab.where]}</span>
                                        </div>
                                        <h3>{lab.title}</h3>
                                        <p className="sub">{lab.blurb}</p>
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
                    <h2>Compute plan</h2>
                    <div className="grid2">
                        <div className="card">
                            <h3>Now: this M2 Max is enough</h3>
                            <p className="sub">
                                Parts 1, 3 and 4 are about scheduling and bookkeeping: plain Python logic that always does the same thing for the same
                                input. Running the real code on a CPU is even easier to watch than on a GPU (one step takes a few milliseconds, and
                                you can set breakpoints anywhere). Labs 01–03 all run on this machine.
                            </p>
                        </div>
                        <div className="card">
                            <h3>For Part 2: get a machine with one GPU</h3>
                            <p className="sub">
                                Real TTFT, TPOT and throughput numbers, CUDA graphs and FlashAttention can only be measured on an NVIDIA GPU.{' '}
                                <b>One L4 24GB (or A10G 24GB)</b> is enough to run models from Qwen3-0.6B up to 8B, run <code>vllm bench serve</code>{' '}
                                and profile. To see the turning points of H100-class bandwidth and compute, or an fp8 KV cache, rent 1×H100 by the
                                hour. Multi-GPU work (TP/PP, splitting prefill and decode) comes last; ask for it when you get there.
                            </p>
                        </div>
                    </div>
                </section>
                <section id="start" className="part">
                    <h2>How to use</h2>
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
