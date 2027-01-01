// The idea: one request's trip through vLLM's three processes. Play it, or click any box.
import { useId, useState } from 'react';
import { Card, Section, Takeaway, Zh } from '../../components/ui.tsx';
import { useRafLoop } from '../../lib/anim.ts';

type Lane = 0 | 1 | 2;
interface Node {
    id: string;
    lane: Lane;
    row: number;
    title: string;
    sub: string;
    what: string;
    zh: string;
    like: string;
    likeZh: string;
    src: string;
}

const LANE_W = 248;
const LANES = [
    { title: 'API server process', sub: 'AsyncLLM (the front desk)', x: 8 },
    { title: 'EngineCore process', sub: 'a busy loop (the head chef)', x: 352 },
    { title: 'GPU worker process', sub: 'GPUModelRunner (the stove)', x: 696 },
];

const NODES: Node[] = [
    {
        id: 'http',
        lane: 0,
        row: 0,
        title: 'HTTP request arrives',
        sub: '/v1/chat/completions',
        what: 'The OpenAI-compatible API server gets the request: some text plus sampling settings (temperature, max_tokens…). It calls AsyncLLM.generate() and gets back an async generator, which yields every time a new token is ready.',
        like: 'A customer orders at the front desk.',
        zh: '兼容 OpenAI 的 API server 收到请求：一段文字，加上采样设置（temperature、max_tokens 等）。它调用 AsyncLLM.generate()，拿到一个异步生成器，每当有新 token 就会产出一次。',
        likeZh: '顾客在前台点单。',
        src: 'vllm/v1/engine/async_llm.py:740 generate()',
    },
    {
        id: 'render',
        lane: 0,
        row: 1,
        title: 'Renderer: template + tokens',
        sub: 'text → token ids',
        what: 'Chat messages are first wrapped by the chat template into one string, then the tokenizer cuts that string into token ids. The model only understands numbers, not text. Section 1 below shows a real tokenization.',
        like: 'The waiter turns “one fried rice, please” into the kitchen’s menu number.',
        zh: '聊天消息先套上 chat template，拼成一整段文字，再由分词器切成 token id。模型只认数字，不认文字。下面第 1 节有一次真实的分词。',
        likeZh: '服务员把“来一份炒饭”换成厨房用的菜品编号。',
        src: 'vllm/renderers/ · vllm/tokenizers/',
    },
    {
        id: 'input',
        lane: 0,
        row: 2,
        title: 'InputProcessor',
        sub: 'builds an EngineCoreRequest',
        what: 'Checks the parameters, fills in defaults such as max_tokens, and packs everything into an EngineCoreRequest (prompt_token_ids + sampling_params + arrival_time…). It is sent over ZMQ to EngineCore, which runs in another process. Separate processes keep the Python work for HTTP and tokenizing from slowing down the GPU loop.',
        like: 'The order slip goes through the kitchen window.',
        zh: '检查参数，补上 max_tokens 这类默认值，再把所有东西打包成 EngineCoreRequest（prompt_token_ids + sampling_params + arrival_time 等），通过 ZMQ（进程之间传消息的工具）发给另一个进程里的 EngineCore。分成两个进程，HTTP 和分词的 Python 工作就不会拖慢 GPU 循环。',
        likeZh: '点菜单从传菜口递进厨房。',
        src: 'vllm/v1/engine/input_processor.py:382 process_inputs()',
    },
    {
        id: 'queue',
        lane: 1,
        row: 0,
        title: 'Input queue',
        sub: 'add_request → waiting',
        what: 'On every turn of its busy loop, EngineCore first takes in new requests. Each one becomes a Request object in the scheduler’s waiting queue, and its block hashes (one per 16 tokens, used by prefix caching) are computed right away.',
        like: 'The slip is pinned on the kitchen’s to-do rail.',
        zh: 'EngineCore 每转一圈，都先收下新请求。每个请求变成一个 Request 对象，进入调度器的 waiting 队列，并马上算好块哈希（每 16 个 token 一个，给前缀缓存用）。',
        likeZh: '点菜单钉到厨房的待办栏上。',
        src: 'vllm/v1/engine/core.py:1730 run_busy_loop()',
    },
    {
        id: 'sched',
        lane: 1,
        row: 1,
        title: 'Scheduler.schedule()',
        sub: 'who runs now, how many tokens',
        what: 'The heart of the system. Within the token budget (max_num_batched_tokens) and the free KV blocks, it decides which requests run in this forward pass and how many tokens each gets. Running requests (decode) go first, then new ones (prefill). A prompt that does not fit is cut into chunks, and if blocks run out, a request is preempted. Lab 03 is all about it.',
        like: 'The head chef looks at the stove and the prep shelves: which dishes go into this wok, and how much of each.',
        zh: '整个系统的心脏。在 token 预算（max_num_batched_tokens）和空闲 KV 块的限制内，决定这次前向计算跑哪些请求、每个分多少 token。正在跑的请求（decode）优先，然后才是新请求（prefill）。放不下的 prompt 会切成小块；KV 块不够时，会有请求被抢占。Lab 03 专门讲它。',
        likeZh: '主厨看看灶台和备菜架：这一锅炒哪几道菜，每道放多少。',
        src: 'vllm/v1/core/sched/scheduler.py:698',
    },
    {
        id: 'kv',
        lane: 1,
        row: 2,
        title: 'KVCacheManager',
        sub: 'the book of KV blocks',
        what: 'The KV cache on the GPU is cut into fixed-size blocks (16 tokens by default). This part only keeps the books: which request uses which blocks, which blocks other requests can reuse (prefix cache), and in which order free blocks get evicted. The data itself lives in GPU memory.',
        like: 'The sign-up sheet for the prep shelves: whose shelf is whose, and which ones can be shared.',
        zh: 'GPU 上的 KV cache 被切成固定大小的块（默认 16 个 token 一块）。这个部件只管记账：哪个请求用了哪些块，哪些块可以给别人复用（前缀缓存），空闲块按什么顺序淘汰。数据本身放在 GPU 显存里。',
        likeZh: '备菜架的登记表：哪一格是谁的，哪几格可以共用。',
        src: 'vllm/v1/core/kv_cache_manager.py:379 allocate_slots()',
    },
    {
        id: 'runner',
        lane: 2,
        row: 1,
        title: 'GPUModelRunner',
        sub: 'builds the batch + attention data',
        what: 'Turns the scheduler output into tensors the GPU can use directly: the tokens of all requests go into one flat batch, plus the position of every token and the block table of every request (which blocks hold its KV). When it can, it replays a recorded CUDA graph to skip the cost of launching kernels.',
        like: 'Tipping all the ingredients of this round into the wok at once.',
        zh: '把调度结果变成 GPU 能直接用的张量：所有请求的 token 排成一个扁平的 batch，再带上每个 token 的位置和每个请求的块表（KV 存在哪些块里）。条件允许时，它会重放录好的 CUDA graph，省掉逐个启动 kernel 的开销。',
        likeZh: '把这一轮的食材一次倒进锅里。',
        src: 'vllm/v1/worker/gpu_model_runner.py:3906 execute_model()',
    },
    {
        id: 'forward',
        lane: 2,
        row: 2,
        title: 'Model forward pass',
        sub: 'weights + KV cache live in HBM',
        what: 'One forward pass runs through every layer. Each attention layer writes the K and V of the new tokens into their blocks, then reads back the KV of all earlier tokens of the request. Prefill has many tokens, so its time goes into compute. Decode has 1 token per request, so its time goes into reading the weights and the KV from GPU memory (Lab 02).',
        like: 'High-heat stir-fry: several dishes cooked in one wok.',
        zh: '一次前向计算会走完所有层。每个注意力层先把新 token 的 K 和 V 写进对应的块，再读回这个请求之前所有 token 的 KV。prefill 的 token 多，时间花在计算上；decode 每个请求只有 1 个 token，时间花在从显存读权重和 KV 上（Lab 02）。',
        likeZh: '大火爆炒：几道菜在同一口锅里一起做。',
        src: 'vllm/model_executor/models/ · vllm/v1/attention/',
    },
    {
        id: 'sample',
        lane: 2,
        row: 3,
        title: 'Sampler',
        sub: 'logits → next token',
        what: 'Looks only at the logits of the last position of each request that has caught up, and samples 1 new token id using temperature, top-p and so on. A request that is still reading its prompt (a middle chunk of a chunked prefill) gets no token in this step.',
        like: 'Plating the dish, one bite at a time.',
        zh: '只看每个“已经追上进度”的请求最后一个位置的 logits（每个候选 token 的分数），按 temperature、top-p 等设置采样出 1 个新 token id。还在读 prompt 的请求（分块 prefill 的中间块）这一步不产出 token。',
        likeZh: '一口一口地装盘。',
        src: 'vllm/v1/sample/sampler.py:78',
    },
    {
        id: 'update',
        lane: 1,
        row: 3,
        title: 'update_from_output()',
        sub: 'bookkeeping, checks for finish',
        what: 'Appends the new token to the request (num_tokens + 1) and checks for EOS or max_tokens. Finished requests free their KV blocks. Then it goes back to schedule() for the next step: the life of a request is this loop, turn after turn.',
        like: 'The head chef crosses off finished orders and plans the next wok.',
        zh: '把新 token 接到请求后面（num_tokens + 1），检查有没有遇到 EOS 或达到 max_tokens。完成的请求释放 KV 块。然后回到 schedule() 开始下一步：请求的一生，就是这个循环一圈又一圈。',
        likeZh: '主厨划掉做完的单子，再计划下一锅。',
        src: 'vllm/v1/core/sched/scheduler.py:2252',
    },
    {
        id: 'detok',
        lane: 0,
        row: 3,
        title: 'OutputProcessor',
        sub: 'detokenizes bit by bit',
        what: 'New token ids travel back over ZMQ to the API process and are turned back into text bit by bit (some characters need several tokens to be complete). It checks stop strings, computes stats such as TTFT and TPOT, and puts the result in the output queue of the request.',
        like: 'The waiter tells the customer what the dish is.',
        zh: '新 token id 通过 ZMQ 回到 API 进程，一点点还原成文字（有些字要好几个 token 才能拼完整）。它还会检查停止词，统计 TTFT、TPOT 等指标，再把结果放进这个请求的输出队列。',
        likeZh: '服务员告诉顾客，这道菜是什么。',
        src: 'vllm/v1/engine/output_processor.py:728 process_outputs()',
    },
    {
        id: 'stream',
        lane: 0,
        row: 4,
        title: 'Streaming response',
        sub: 'SSE: one chunk per token',
        what: 'The async generator from generate() hands each RequestOutput back to the API server, which pushes it to the client as a Server-Sent Event. The time until the first chunk is TTFT; the gap between later chunks is TPOT.',
        like: 'The dishes reach the table one by one.',
        zh: 'generate() 的异步生成器把每个 RequestOutput 交回 API server，由它以 Server-Sent Event（服务器持续推送）的方式发给客户端。等到第一块的时间是 TTFT，后面每块之间的间隔是 TPOT。',
        likeZh: '菜一道一道端上桌。',
        src: 'vllm/entrypoints/openai/',
    },
];

const PATH = ['http', 'render', 'input', 'queue', 'sched', 'kv', 'runner', 'forward', 'sample', 'update', 'detok', 'stream'];
const CAPTIONS: Record<string, string> = {
    http: 'The request reaches the API server',
    render: 'Text → token ids',
    input: 'Packed and sent to EngineCore over ZMQ',
    queue: 'Joins the waiting queue of the scheduler',
    sched: 'schedule(): it gets a seat in this step',
    kv: 'KV blocks are handed out for its tokens',
    runner: 'Batched together with other requests',
    forward: 'One forward pass: write new KV, read old KV',
    sample: 'Samples 1 new token',
    update: 'Bookkeeping: num_tokens + 1; next step if not done',
    detok: 'Token id → text',
    stream: 'Pushed to the client (the first chunk = TTFT)',
};

// Drawn to the diagram-generator skill (~/.claude/skills/diagram-generator): horizontal and vertical
// segments with square 90-degree turns, small open arrowheads, every arrow anchored to node borders,
// labels kept clear of shapes and connectors, Bricolage Grotesque for text and Cascadia Mono for code,
// hover/focus emphasizes a node's connections, and palette colors per process layer for both themes.
const GUT = 96, // gutter between lanes: wide enough for the arrow labels
    INSET = 22, // node offset inside its lane; the loop arrow runs in this margin
    NW = LANE_W - INSET - 12,
    NH = 46,
    ROW = 86,
    TOP = 56;
const pos = (n: Node) => ({ x: LANES[n.lane].x + INSET, y: TOP + n.row * ROW });
// Titles and subtitles that name code (classes, functions, endpoints) use the monospace font.
const CODE_TITLE = new Set(['input', 'sched', 'kv', 'runner', 'sample', 'update', 'detok']);
const CODE_SUB = new Set(['http', 'queue']);
const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));

type Pal = 'blue' | 'violet' | 'green' | 'teal';
const LANE_PAL: Pal[] = ['blue', 'violet', 'green'];
const palOf = (n: Node): Pal => (n.id === 'kv' ? 'teal' : LANE_PAL[n.lane]);

interface Edge {
    from: string;
    to: string;
    label?: string;
    code?: boolean; // the label is an identifier
}
// Real data flow (not just the animation order): the scheduler asks the KV manager for blocks and
// sends its SchedulerOutput straight to the GPU worker.
const EDGES: Edge[] = [
    { from: 'http', to: 'render' },
    { from: 'render', to: 'input', label: 'token ids' },
    { from: 'input', to: 'queue', label: 'ZMQ' },
    { from: 'queue', to: 'sched' },
    { from: 'sched', to: 'kv', label: 'allocate_slots()', code: true },
    { from: 'sched', to: 'runner', label: 'SchedulerOutput', code: true },
    { from: 'runner', to: 'forward', label: 'input batch' },
    { from: 'forward', to: 'sample', label: 'logits' },
    { from: 'sample', to: 'update', label: 'token ids' },
    { from: 'update', to: 'detok', label: 'ZMQ' },
    { from: 'detok', to: 'stream', label: 'text' },
];

/** Horizontal → vertical (at xm) → horizontal, with square 90-degree turns. */
function elbow(x1: number, y1: number, x2: number, y2: number, xm: number): string {
    return Math.abs(y2 - y1) < 1 ? `M${x1},${y1} H${x2}` : `M${x1},${y1} H${xm} V${y2} H${x2}`;
}

/** The path of an edge, plus where its label sits. */
function route(e: Edge): { d: string; lx: number; ly: number; anchor: 'start' | 'middle' } {
    const a = byId[e.from],
        b = byId[e.to];
    const pa = pos(a),
        pb = pos(b);
    if (a.lane === b.lane) {
        const x = pa.x + NW / 2;
        return { d: `M${x},${pa.y + NH} V${pb.y}`, lx: x + 8, ly: (pa.y + NH + pb.y) / 2 + 4, anchor: 'start' };
    }
    const right = b.lane > a.lane;
    const y1 = pa.y + NH / 2,
        y2 = pb.y + NH / 2;
    const x1 = right ? pa.x + NW : pa.x,
        x2 = right ? pb.x : pb.x + NW;
    const left = Math.min(a.lane, b.lane);
    const xm = LANES[left].x + LANE_W + GUT / 2;
    const d = elbow(x1, y1, x2, y2, xm);
    // Straight runs: label above the line. Elbows: label beside the vertical segment, never on it.
    return Math.abs(y2 - y1) < 1 ? { d, lx: xm, ly: y1 - 8, anchor: 'middle' } : { d, lx: xm + 7, ly: (y1 + y2) / 2 + 4, anchor: 'start' };
}

function loopRoute(): string {
    const u = pos(byId.update),
        s = pos(byId.sched);
    const xl = u.x - 11,
        y1 = u.y + 12,
        y2 = s.y + NH - 12;
    return `M${u.x},${y1} H${xl} V${y2} H${s.x}`;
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
    const [hot, setHot] = useState<string | null>(null); // hovered or focused node
    const active = playing ? PATH[k] : sel;
    const node = byId[hot ?? active];
    const emph = hot ?? (playing ? PATH[k] : null);
    const edgeState = (from: string, to: string) => (emph === null ? '' : from === emph || to === emph ? ' hot' : ' dim');
    const uid = useId().replace(/:/g, '');
    const marker = (c: Pal) => `url(#${uid}-ah-${c})`;
    const W = LANES[2].x + LANE_W + 8,
        H = TOP + 4 * ROW + NH + 14;
    return (
        <Section
            id="idea"
            step="Mental model"
            title="One map: the trip of a request through three processes"
            zh="一张地图：请求穿过三个进程的旅程"
            lead={
                <>
                    Online serving in vLLM has at least three roles: the <b>API server process</b> (takes requests, makes tokens, turns tokens back
                    into text), the <b>EngineCore process</b> (a busy loop that schedules and keeps the books), and the <b>GPU worker</b> (actually
                    runs the model). They pass messages over ZMQ. Press Play to watch one request make the whole trip, or hover, focus or click any
                    box to see what it does and which arrows connect it.
                    <Zh>
                        vLLM 的在线服务至少有三个角色：<b>API server 进程</b>（收请求、把文字变成 token、再把 token 变回文字）、<b>EngineCore 进程</b>
                        （一个不停转的循环，负责调度和记账），以及 <b>GPU worker</b>（真正运行模型）。它们之间用 ZMQ 传消息。按 Play
                        看一个请求走完全程；也可以悬停、聚焦或点击任意方框，看它做什么、和谁相连。
                    </Zh>
                </>
            }
        >
            <Card
                title="The trip of one request"
                tools={
                    <button className="btn" type="button" onClick={() => setT(playing ? -1 : 0)}>
                        {playing ? 'Stop' : 'Play'}
                    </button>
                }
            >
                <svg className="chart map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The path of a request through vLLM">
                    <defs>
                        {(['blue', 'violet', 'green', 'teal'] as Pal[]).map((c) => (
                            <marker
                                key={c}
                                id={`${uid}-ah-${c}`}
                                viewBox="0 0 10 10"
                                refX="9"
                                refY="5"
                                markerWidth="9"
                                markerHeight="9"
                                markerUnits="userSpaceOnUse"
                                orient="auto-start-reverse"
                            >
                                <path d="M2,1.5 L9,5 L2,8.5" className={`ah pal-${c}`} />
                            </marker>
                        ))}
                    </defs>
                    {LANES.map((l, i) => (
                        <g key={i} className={`pal-${LANE_PAL[i]}`}>
                            <rect x={l.x} y={4} width={LANE_W} height={H - 8} rx={14} className="lane" />
                            <text x={l.x + 14} y={24} className="boxtitle">
                                {l.title}
                            </text>
                            <text x={l.x + 14} y={40} className="tiny muted">
                                {l.sub}
                            </text>
                        </g>
                    ))}
                    {EDGES.map((e) => {
                        const r = route(e);
                        const c = palOf(byId[e.from]);
                        return (
                            <g key={`${e.from}-${e.to}`} className={`edge pal-${c}${edgeState(e.from, e.to)}`}>
                                <path d={r.d} markerEnd={marker(c)} />
                                {e.label && (
                                    <text x={r.lx} y={r.ly} textAnchor={r.anchor} className={`elabel${e.code ? ' mono' : ''}`}>
                                        {e.label}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                    <g className={`edge loop pal-violet${edgeState('update', 'sched')}`}>
                        <path d={loopRoute()} markerEnd={marker('violet')} />
                        <text x={pos(byId.update).x + 2} y={pos(byId.update).y - 14} className="elabel">
                            next step
                        </text>
                    </g>
                    {NODES.map((n) => {
                        const p = pos(n);
                        const on = n.id === active;
                        return (
                            <g
                                key={n.id}
                                className={`node pal-${palOf(n)}${on ? ' on' : ''}`}
                                onClick={() => (setSel(n.id), setT(-1))}
                                onKeyDown={(ev) => {
                                    if (ev.key === 'Enter' || ev.key === ' ') {
                                        ev.preventDefault();
                                        setSel(n.id);
                                        setT(-1);
                                    }
                                }}
                                onPointerEnter={() => setHot(n.id)}
                                onPointerLeave={() => setHot(null)}
                                onFocus={() => setHot(n.id)}
                                onBlur={() => setHot(null)}
                                tabIndex={0}
                                role="button"
                                aria-label={`${n.title}: ${n.sub}`}
                            >
                                <rect x={p.x} y={p.y} width={NW} height={NH} rx={10} />
                                <text x={p.x + 12} y={p.y + 20} className={`ntitle${CODE_TITLE.has(n.id) ? ' mono' : ''}`}>
                                    {n.title}
                                </text>
                                <text x={p.x + 12} y={p.y + 37} className={`tiny nsub${CODE_SUB.has(n.id) ? ' mono' : ''}`}>
                                    {n.sub}
                                </text>
                            </g>
                        );
                    })}
                    {dot && <circle cx={dot.x} cy={dot.y} r={8} className="token-dot" />}
                </svg>
                {playing && <p className="caption pop">{CAPTIONS[PATH[k]]}</p>}
                <div className="detail pop" key={node.id}>
                    <h3 className={CODE_TITLE.has(node.id) ? 'mono' : undefined}>{node.title}</h3>
                    <p>
                        {node.what}
                        <Zh>{node.zh}</Zh>
                    </p>
                    <p className="sub">
                        <b>Think of it as: </b>
                        {node.like}
                        <Zh>可以把它想成：{node.likeZh}</Zh>
                    </p>
                    <p className="note">
                        Source: <code>{node.src}</code>
                    </p>
                </div>
            </Card>
            <Takeaway>
                Remember the main line:{' '}
                <b>
                    text → token ids → waiting queue → picked by schedule() in each step → one forward pass gives 1 token → back to text and streamed
                    out
                </b>
                . schedule() → update_from_output() is a loop: to generate N tokens, a request is scheduled at least N times (plus a few more prefill
                steps for a long prompt).
                <Zh>
                    记住这条主线：<b>文字 → token id → waiting 队列 → 每一步由 schedule() 挑中 → 一次前向计算产出 1 个 token → 变回文字流式输出</b>
                    。schedule() → update_from_output() 是一个循环：要生成 N 个 token，请求至少被调度 N 次（长 prompt 还要多几步 prefill）。
                </Zh>
            </Takeaway>
        </Section>
    );
}
