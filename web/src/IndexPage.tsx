import { TopBar } from './components/TopBar.tsx';
import { LAB_PAGES } from './labs/registry.ts';
import { useLabs } from './lib/api.ts';
import { PARTS, WHERE } from './roadmap.ts';

const PATH = [
    { t: '文字', d: 'prompt' },
    { t: 'token id', d: 'tokenizer' },
    { t: '调度', d: 'Scheduler.schedule()' },
    { t: 'KV 块', d: 'KVCacheManager' },
    { t: 'forward', d: 'GPU，读写 HBM' },
    { t: '新 token', d: 'Sampler' },
    { t: '文字流', d: 'detokenize' },
];

export function IndexPage() {
    const { labs, error } = useLabs();
    const live = new Map((labs ?? []).map((l) => [l.id, l]));
    return (
        <>
            <TopBar
                nav={[
                    { href: '#compute', label: '算力建议' },
                    { href: '#start', label: '怎么用' },
                ]}
            />
            <main>
                <h1>vllm-lab</h1>
                <p className="lead">
                    一组可视化的 vLLM 学习 lab：先建立心智模型，再深挖调度器和 KV cache，最后找到能参与开源贡献的切入点。每个页面的数据都来自真实的
                    vLLM 代码：probe 驱动上一层目录里的 vLLM 源码（scheduler、KV cache manager、tokenizer、config），不加载权重、不需要 GPU，所以 Mac
                    上就能跑。
                </p>
                <div className="pathstrip" aria-label="一个请求的主线">
                    {PATH.map((p, i) => (
                        <div key={p.t} className="pathnode">
                            <b>{p.t}</b>
                            <span className="note">{p.d}</span>
                            {i < PATH.length - 1 && <i>→</i>}
                        </div>
                    ))}
                </div>
                {error && <p className="muted">读取 lab 列表失败：{error}</p>}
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
                                                    打开
                                                </a>
                                            ) : lab.id === '11' ? (
                                                <span className="note">
                                                    先看文档：<code>docs/contributing.md</code>
                                                </span>
                                            ) : (
                                                <span className="note">规划中</span>
                                            )}
                                            {l && (
                                                <span className="note">
                                                    {l.measuredAt ? `你最近一次运行：${l.measuredAt}` : `还没在本机跑过：./lab ${lab.id}`}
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
                    <h2>算力建议</h2>
                    <div className="grid2">
                        <div className="card">
                            <h3>现在：这台 M2 Max 就够</h3>
                            <p className="sub">
                                第一、三、四部分讲的是调度和记账：纯 Python 逻辑，确定性的，CPU 上跑真实代码比 GPU
                                上还好观察（每一步只要几毫秒，断点随便打）。Lab 01~03 全部在本机完成。
                            </p>
                        </div>
                        <div className="card">
                            <h3>到第二部分：申请一台单卡 GPU 机器</h3>
                            <p className="sub">
                                TTFT / TPOT / 吞吐的真实数字、CUDA Graph、FlashAttention 只能在 NVIDIA GPU 上量。<b>一张 L4 24GB（或 A10G 24GB）</b>
                                就够跑 Qwen3-0.6B ~ 8B 级别的模型，做
                                <code>vllm bench serve</code> 和 profile；想看 H100 级别的带宽/算力拐点、fp8 KV，再按小时租 1×H100。多卡（TP/PP、PD
                                分离）放到最后，需要时再提。
                            </p>
                        </div>
                    </div>
                </section>
                <section id="start" className="part">
                    <h2>怎么用</h2>
                    <pre className="code">
                        {[
                            './lab env        # 检查 vLLM checkout、.venv、HF 缓存、node',
                            './lab serve      # 打开 http://127.0.0.1:8766/',
                            './lab 03         # 在本机重跑 lab 03 的 probe，页面换成你的数据',
                            'VLLM_SRC=~/wt/pr-123 ./lab 03   # 换一个 vLLM checkout（比如某个 PR）再跑',
                        ].map((l) => (
                            <div key={l}>{l}</div>
                        ))}
                    </pre>
                </section>
            </main>
        </>
    );
}
