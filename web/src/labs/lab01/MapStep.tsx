// The idea: one request's trip through vLLM's three processes. Play it, or click any box.
import { useState } from 'react';
import { Card, Section, Takeaway } from '../../components/ui.tsx';
import { useRafLoop } from '../../lib/anim.ts';
import { curvePath } from '../../lib/svg.ts';

type Lane = 0 | 1 | 2;
interface Node {
    id: string;
    lane: Lane;
    row: number;
    title: string;
    sub: string;
    what: string;
    like: string;
    src: string;
}

const LANES = [
    { title: 'API 服务进程', sub: 'AsyncLLM（前台）', x: 12 },
    { title: 'EngineCore 进程', sub: '忙循环（后厨主管）', x: 276 },
    { title: 'GPU Worker 进程', sub: 'GPUModelRunner（灶台）', x: 540 },
];

const NODES: Node[] = [
    {
        id: 'http',
        lane: 0,
        row: 0,
        title: 'HTTP 请求进来',
        sub: '/v1/chat/completions',
        what: 'OpenAI 兼容的 API server 收到请求：一段文字 + 采样参数（temperature、max_tokens…）。它调用 AsyncLLM.generate()，拿到一个异步生成器，之后每来一个新 token 就往外推一次。',
        like: '顾客在前台点单。',
        src: 'vllm/v1/engine/async_llm.py:740 generate()',
    },
    {
        id: 'render',
        lane: 0,
        row: 1,
        title: 'Renderer：模板 + 分词',
        sub: 'text → token ids',
        what: '聊天消息先套上 chat template 变成一整段文字，再用 tokenizer 切成 token id。模型只认识数字，不认识文字。Lab 01 的第 1 节就是真实的分词结果。',
        like: '服务员把“来份宫保鸡丁”翻译成后厨的菜单编号。',
        src: 'vllm/renderers/ · vllm/tokenizers/',
    },
    {
        id: 'input',
        lane: 0,
        row: 2,
        title: 'InputProcessor',
        sub: '打包 EngineCoreRequest',
        what: '校验参数、补全 max_tokens 等默认值，打包成 EngineCoreRequest（prompt_token_ids + sampling_params + arrival_time…），通过 ZMQ 发给另一个进程里的 EngineCore。分进程是为了让 Python 的 HTTP/分词开销不拖慢 GPU 循环。',
        like: '把点菜单从前台递进后厨的窗口。',
        src: 'vllm/v1/engine/input_processor.py:382 process_inputs()',
    },
    {
        id: 'queue',
        lane: 1,
        row: 0,
        title: '输入队列',
        sub: 'add_request → waiting',
        what: 'EngineCore 的忙循环每一圈先把新请求收进来：变成 Request 对象，放进调度器的 waiting 队列，并按 16 个 token 一块算好 block hash（给 prefix caching 用）。',
        like: '单子挂到后厨的待做栏上。',
        src: 'vllm/v1/engine/core.py:1730 run_busy_loop()',
    },
    {
        id: 'sched',
        lane: 1,
        row: 1,
        title: 'Scheduler.schedule()',
        sub: '这一步谁上、各算几个 token',
        what: '整个系统的心脏：在 token 预算（max_num_batched_tokens）和 KV 块数之内，决定这一步 forward 里哪些请求、各算多少 token。先照顾已经在跑的（decode），再接新的（prefill），装不下就切块，块不够就抢占。Lab 03 专门讲它。',
        like: '后厨主管看一眼灶台和备菜台：这一锅炒哪几份、每份炒多少。',
        src: 'vllm/v1/core/sched/scheduler.py:698',
    },
    {
        id: 'kv',
        lane: 1,
        row: 2,
        title: 'KVCacheManager',
        sub: 'KV block 账本',
        what: 'GPU 上的 KV cache 被切成固定大小的 block（默认 16 token 一块）。这里只记账：哪个请求用了哪些块、哪些块能被别的请求复用（prefix cache）、空闲块按什么顺序淘汰。真正的数据在 GPU 显存里。',
        like: '备菜台的格子登记表：哪格是谁的、哪格能共用。',
        src: 'vllm/v1/core/kv_cache_manager.py:379 allocate_slots()',
    },
    {
        id: 'runner',
        lane: 2,
        row: 1,
        title: 'GPUModelRunner',
        sub: '拼 batch、建 attention 元数据',
        what: '把调度结果变成 GPU 能直接吃的张量：所有请求的 token 拼成一个扁平 batch，加上每个 token 的位置、每个请求的 block table（它的 KV 在哪几个块里）。能用 CUDA Graph 时直接重放录好的图，省掉 kernel 启动开销。',
        like: '把这一锅要炒的料一次性倒进锅里。',
        src: 'vllm/v1/worker/gpu_model_runner.py:3906 execute_model()',
    },
    {
        id: 'forward',
        lane: 2,
        row: 2,
        title: '模型 forward',
        sub: '权重 + KV cache 都在 HBM',
        what: '一次 forward 跑完所有层。每层的 attention 把新 token 的 K、V 写进它们的 block，再读回这个请求以前所有 token 的 KV。prefill 时 token 多，主要花在算力上；decode 时每请求只有 1 个 token，主要花在从 HBM 读权重和 KV 上（Lab 02）。',
        like: '大火爆炒：一锅同时炒好几份。',
        src: 'vllm/model_executor/models/ · vllm/v1/attention/',
    },
    {
        id: 'sample',
        lane: 2,
        row: 3,
        title: 'Sampler',
        sub: 'logits → 下一个 token',
        what: '只看每个“读到头”的请求最后一个位置的 logits，按 temperature / top-p 等采样出 1 个新 token id。没读完 prompt 的请求（chunked prefill 的中间块）这一步不采样。',
        like: '出锅装盘，一次出一口。',
        src: 'vllm/v1/sample/sampler.py:78',
    },
    {
        id: 'update',
        lane: 1,
        row: 3,
        title: 'update_from_output()',
        sub: '记账、判断结束',
        what: '把新 token 追加到请求上（num_tokens +1），检查是否遇到 EOS / max_tokens。结束的请求释放 KV 块。然后回到 schedule() 开始下一步：一个请求的一生，就是在这个循环里一圈圈地被调度。',
        like: '主管划掉做完的单子，看下一锅。',
        src: 'vllm/v1/core/sched/scheduler.py:2252',
    },
    {
        id: 'detok',
        lane: 0,
        row: 3,
        title: 'OutputProcessor',
        sub: '增量 detokenize',
        what: '新 token id 经 ZMQ 回到 API 进程，增量地变回文字（有些字要几个 token 才拼得完整），检查 stop 字符串，算 TTFT/TPOT 等统计，放进这个请求的输出队列。',
        like: '传菜员把菜名念给顾客。',
        src: 'vllm/v1/engine/output_processor.py:728 process_outputs()',
    },
    {
        id: 'stream',
        lane: 0,
        row: 4,
        title: '流式返回',
        sub: 'SSE：一个 token 一块',
        what: 'generate() 的异步生成器把 RequestOutput 交回 API server，以 Server-Sent Events 推给客户端。第一块到达的时间就是 TTFT，之后每块的间隔就是 TPOT。',
        like: '菜一道道上桌。',
        src: 'vllm/entrypoints/openai/',
    },
];

const PATH = ['http', 'render', 'input', 'queue', 'sched', 'kv', 'runner', 'forward', 'sample', 'update', 'detok', 'stream'];
const CAPTIONS: Record<string, string> = {
    http: '请求到达 API server',
    render: '文字 → token id',
    input: '打包，经 ZMQ 发往 EngineCore',
    queue: '进入调度器的 waiting 队列',
    sched: 'schedule()：这一步排上它了',
    kv: '给它的 token 分配 KV block',
    runner: '和别的请求拼成一个 batch',
    forward: '一次 forward：写入新 KV、读历史 KV',
    sample: '采样出 1 个新 token',
    update: '记账：num_tokens + 1，没结束就进下一步',
    detok: 'token id → 文字',
    stream: '推给客户端（第一块 = TTFT）',
};

const NW = 236,
    NH = 46,
    ROW = 74,
    TOP = 56;
const pos = (n: Node) => ({ x: LANES[n.lane].x + 12, y: TOP + n.row * ROW });
const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));

function edge(a: Node, b: Node) {
    const pa = pos(a),
        pb = pos(b);
    if (a.lane === b.lane) return `M${pa.x + NW / 2},${pa.y + NH} L${pb.x + NW / 2},${pb.y}`;
    const right = b.lane > a.lane;
    return curvePath(right ? pa.x + NW : pa.x, pa.y + NH / 2, right ? pb.x : pb.x + NW, pb.y + NH / 2);
}

export function MapStep() {
    const [sel, setSel] = useState('sched');
    const [t, setT] = useState(-1); // position along PATH while playing (fractional)
    const playing = t >= 0;
    useRafLoop(playing, (dt) =>
        setT((x) => {
            const nx = x + dt / 1300;
            if (nx >= PATH.length) {
                setSel('stream');
                return -1;
            }
            return nx;
        }),
    );
    const k = Math.floor(Math.max(t, 0));
    const f = Math.min(1, (Math.max(t, 0) - k) * 2.2);
    let dot: { x: number; y: number } | null = null;
    if (playing) {
        const a = pos(byId[PATH[k]]),
            b = pos(byId[PATH[Math.min(k + 1, PATH.length - 1)]]);
        dot = { x: a.x + NW / 2 + (b.x - a.x) * f, y: a.y + NH / 2 + (b.y - a.y) * f };
    }
    const active = playing ? PATH[k] : sel;
    const node = byId[active];
    const W = 800,
        H = TOP + 5 * ROW + 6;
    return (
        <Section
            id="idea"
            step="心智模型"
            title="一张地图：请求在三个进程之间走一圈"
            lead={
                <>
                    vLLM 在线服务至少有三个角色：<b>API 服务进程</b>（收请求、分词、把 token 变回文字）、<b>EngineCore 进程</b>（调度 +
                    记账的忙循环）、
                    <b>GPU Worker</b>（真正跑模型）。它们之间用 ZMQ 传消息。按「播放」看一个请求走完全程，或者点任意一个方块看它在干什么。
                </>
            }
        >
            <Card
                title="一个请求的旅程"
                tools={
                    <button className="btn" type="button" onClick={() => setT(playing ? -1 : 0)}>
                        {playing ? '停止' : '播放'}
                    </button>
                }
            >
                <svg className="chart map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="vLLM 请求路径架构图">
                    <defs>
                        <marker id="map-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                            <path d="M0,0 L10,5 L0,10 z" fill="var(--ink-2)" />
                        </marker>
                    </defs>
                    {LANES.map((l, i) => (
                        <g key={i}>
                            <rect x={l.x} y={4} width={NW + 24} height={H - 8} rx={14} className="lane" />
                            <text x={l.x + 14} y={24} className="boxtitle">
                                {l.title}
                            </text>
                            <text x={l.x + 14} y={40} className="tiny muted">
                                {l.sub}
                            </text>
                        </g>
                    ))}
                    {PATH.slice(0, -1).map((id, i) => (
                        <path key={id} d={edge(byId[id], byId[PATH[i + 1]])} className="arrow" markerEnd="url(#map-arrow)" />
                    ))}
                    <path
                        d={`M${pos(byId.update).x},${pos(byId.update).y + 12} C${pos(byId.update).x - 16},${pos(byId.update).y + 12} ${pos(byId.sched).x - 16},${pos(byId.sched).y + NH - 12} ${pos(byId.sched).x},${pos(byId.sched).y + NH - 12}`}
                        className="arrow loop"
                        markerEnd="url(#map-arrow)"
                    />
                    <text x={pos(byId.sched).x + NW / 2 + 8} y={pos(byId.sched).y + NH + 18} className="tiny" style={{ fill: 'var(--sC)' }}>
                        ↺ 每一步回到 schedule()
                    </text>
                    {NODES.map((n) => {
                        const p = pos(n);
                        const on = n.id === active;
                        return (
                            <g
                                key={n.id}
                                className={`node${on ? ' on' : ''}`}
                                onClick={() => (setSel(n.id), setT(-1))}
                                tabIndex={0}
                                role="button"
                                aria-label={n.title}
                            >
                                <rect x={p.x} y={p.y} width={NW} height={NH} rx={10} />
                                <text x={p.x + 12} y={p.y + 20} className="ntitle">
                                    {n.title}
                                </text>
                                <text x={p.x + 12} y={p.y + 37} className="tiny muted">
                                    {n.sub}
                                </text>
                            </g>
                        );
                    })}
                    {dot && <circle cx={dot.x} cy={dot.y} r={8} className="token-dot" />}
                </svg>
                {playing && <p className="caption pop">{CAPTIONS[PATH[k]]}</p>}
                <div className="detail pop" key={active}>
                    <h3>{node.title}</h3>
                    <p>{node.what}</p>
                    <p className="sub">
                        <b>打个比方：</b>
                        {node.like}
                    </p>
                    <p className="note">
                        源码：<code>{node.src}</code>
                    </p>
                </div>
            </Card>
            <Takeaway>
                记住这条主线：<b>文字 → token id → 进 waiting → 每一步被 schedule() 排上 → 一次 forward 出 1 个 token → 变回文字流出去</b>。其中
                schedule() 到 update_from_output() 是一个循环：一个请求生成 N 个 token，就要被调度至少 N 次（prompt 长时还要多几次 prefill）。
            </Takeaway>
        </Section>
    );
}
