// The idea: the scheduler has no "prefill phase" or "decode phase". Every request is a cup
// that must be filled up to its line (num_tokens); each step pours one kettle (the token budget).
import { useState } from 'react';
import { Card, Section, Segmented, Takeaway, Why } from '../../components/ui.tsx';

type Toy = 'prefill' | 'decode' | 'chunk';

// Three cups from the analogy: [already computed, total tokens]
const TOYS: Record<Toy, { label: string; computed: number; total: number; pour: number; say: string }> = {
    prefill: {
        label: '新请求',
        computed: 0,
        total: 40,
        pour: 40,
        say: '刚到的请求：num_computed_tokens = 0，num_tokens = 40（prompt）。差 40 个，预算够就一次倒满：这就是 prefill。',
    },
    decode: {
        label: '正在生成',
        computed: 40,
        total: 41,
        pour: 1,
        say: '上一步刚采样出 1 个新 token，num_tokens 变成 41，而 KV 只算到 40。差 1 个：这就是 decode。',
    },
    chunk: {
        label: '长 prompt',
        computed: 0,
        total: 120,
        pour: 29,
        say: '差 120 个，可壶里只剩 29 个预算：先倒 29 个，下一步接着倒。这就是 chunked prefill。',
    },
};

export function IdeaStep() {
    const [toy, setToy] = useState<Toy>('prefill');
    const t = TOYS[toy];
    const H = 150,
        W = 120;
    const scale = (H - 20) / 120;
    return (
        <Section
            id="idea"
            step="心智模型"
            title="调度器只做一件事：让每个请求“追上”自己"
            lead={
                <>
                    vLLM 的 <code>schedule()</code> 开头有一段 Woosuk 写的注释，是理解整个调度器的钥匙：调度器里<b>没有</b> “prefill 阶段”和 “decode
                    阶段”。每个请求只有两个数：<code>num_computed_tokens</code>（KV 已经算好的 token 数）和 <code>num_tokens</code>（prompt + 已生成的
                    token）。每一步，调度器给请求分配一些 token，让前者追上后者。
                </>
            }
        >
            <div className="grid2">
                <Card
                    title="把请求想成杯子，把 token 预算想成一壶水"
                    tools={
                        <Segmented
                            label="例子"
                            value={toy}
                            onChange={setToy}
                            options={(Object.keys(TOYS) as Toy[]).map((id) => ({ id, label: TOYS[id].label }))}
                        />
                    }
                >
                    <svg className="chart" viewBox={`0 0 ${W * 3} ${H + 30}`} style={{ maxWidth: 360 }} role="img" aria-label="杯子类比">
                        <rect x={W} y={10} width={W * 0.7} height={H - 10} rx={10} fill="none" stroke="var(--axis)" strokeWidth={2} />
                        <rect
                            x={W + 2}
                            y={H - t.computed * scale}
                            width={W * 0.7 - 4}
                            height={t.computed * scale}
                            rx={6}
                            fill="var(--sA)"
                            opacity={0.35}
                        />
                        <rect
                            key={toy}
                            className="pour"
                            x={W + 2}
                            y={H - (t.computed + t.pour) * scale}
                            width={W * 0.7 - 4}
                            height={t.pour * scale}
                            rx={4}
                            fill="var(--sA)"
                        />
                        <line
                            x1={W - 8}
                            x2={W * 1.7 + 8}
                            y1={H - t.total * scale}
                            y2={H - t.total * scale}
                            stroke="var(--bad)"
                            strokeDasharray="4 3"
                        />
                        <text x={W * 1.7 + 12} y={H - t.total * scale + 4} className="small">
                            num_tokens = {t.total}
                        </text>
                        <text x={W * 1.7 + 12} y={H - t.computed * scale + 4} className="small muted">
                            computed = {t.computed}
                        </text>
                        <text x={W + W * 0.35} y={H + 22} textAnchor="middle" className="small">
                            本步倒入 {t.pour}
                        </text>
                    </svg>
                    <p className="sub">{t.say}</p>
                </Card>
                <Card title="倒水的规矩（就这三条）">
                    <ol className="rules">
                        <li>
                            <b>先给已经在跑的杯子倒（running 队列）。</b> 它们大多只差 1 个（decode），这样正在生成的请求每一步都不停：输出流畅。
                        </li>
                        <li>
                            <b>壶里还有水，再从排队的杯子里接新的（waiting 队列）。</b> 先查 prefix cache：别人已经算过的前缀直接拿来用，不用再倒。
                        </li>
                        <li>
                            <b>倒之前先问 KV 池要地方。</b> 每 16 个 token 占一个 KV block。要不到：对 running 的请求就抢占队尾的人腾地方；对 waiting
                            的请求就先别进来。
                        </li>
                    </ol>
                    <Why>
                        三个旋钮决定一切：壶有多大（<code>max_num_batched_tokens</code>，默认在线服务 2048~8192），桌上最多几个杯子（
                        <code>max_num_seqs</code>），KV 池有多少块（由显存决定，见 Lab 02）。
                    </Why>
                </Card>
            </div>
            <Takeaway>
                一步 = 一次 GPU forward。这一步里，有的请求在读 prompt、有的在生成、有的在重算，全部拼成一个大 batch 一起算。这就是 continuous
                batching：不用凑齐一批再开始，也不用等整批结束。
            </Takeaway>
        </Section>
    );
}
