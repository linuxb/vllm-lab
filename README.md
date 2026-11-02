# vllm-lab

个人的 vLLM 学习实验室：一组**可视化**的 lab，先建立心智模型（一个请求怎样变成 token、显存怎样分、调度器每一步在想什么），
再深挖调度器和 KV cache，最后找到能参与开源贡献的切入点。

每个 lab 不是习题，而是一个交互页面：动画讲机制，数据来自**真实的 vLLM 代码**。probe 驱动上一层目录里的 vLLM 源码
（Scheduler、KVCacheManager、tokenizer、config），不加载权重、不需要 GPU，所以 Mac 上就能跑。

> 本仓库独立于 `vllm-project/vllm`，只是放在 vLLM 源码目录里方便联动；vLLM 仓库通过 `.git/info/exclude` 在本地忽略了 `lab/`。

## 快速开始

```bash
./lab env        # 检查 vLLM checkout、.venv、HF 缓存、node/npm
./lab serve      # 交互页面：http://127.0.0.1:8766/
./lab list       # 列出 lab
./lab 03         # 在本机重跑 lab 03 的 probe，页面换成你的数据
./lab reference 03               # 刷新 lab 03 提交在仓库里的参考数据
VLLM_SRC=/path/to/vllm ./lab 03  # 换一个 vLLM checkout（比如某个 PR 的 worktree）
```

页面默认显示仓库里的参考运行（`labs/labNN_*/reference.json`），在页面上按「在本机运行」或执行 `./lab NN` 后换成你的数据（`build/labNN.json`）。

## 路线图

| # | Lab | 在哪跑 | 状态 |
| --- | --- | --- | --- |
| 01 | 一个请求的一生：文字 → token → 引擎循环 → 流式输出，TTFT / TPOT | 本机 | ✅ |
| 02 | HBM 账本：权重、激活、KV cache 怎么分显存；带宽给 decode 设上限 | 本机 | ✅ |
| 03 | 一步调度：真实 Scheduler 逐步回放（连续批处理、分块 prefill、抢占、前缀复用） | 本机 | ✅ |
| 04 | Roofline：为什么要攒 batch（prefill 卡算力、decode 卡带宽） | 本机 + GPU | 规划中 |
| 05 | TTFT 与 TPOT 的拉锯：max_num_batched_tokens、long prefill 阈值、prefill cadence | 本机 + GPU | 规划中 |
| 06 | CUDA Graph 与异步调度：CPU 调度和 GPU 计算的重叠 | GPU | 规划中 |
| 07 | 抢占、优先级与准入：FCFS / priority、watermark、KV 池打满时的重试 | 本机 | 规划中 |
| 08 | 投机解码遇上调度器：spec token、lookahead slot、KV 回滚 | 本机 | 规划中 |
| 09 | Prefix caching：block hash 链、touch / free / evict、部分块 CoW | 本机 | 规划中 |
| 10 | 混合模型 KV、KV 卸载与 PD 分离 | 本机 + GPU | 规划中 |
| 11 | 贡献地图：热点、入口、被合与被拒的 PR（草稿：[docs/contributing.md](docs/contributing.md)） | — | 草稿 |

算力怎么安排见 [docs/environment.md](docs/environment.md)：Lab 01~03、07~09 本机即可；到第二部分申请一台 1 × L4 / A10G 24GB 的 GPU 机器。

## 一个 lab 长什么样

```
labs/labNN_<topic>/
  README.md         看什么、为什么、去源码哪里看、想一想
  probe.py          驱动真实 vLLM 代码，--json 写出页面要的数据
  reference.json    提交在仓库里的参考运行
labs/common/        vlab.py（找 vLLM、离线、机器信息）、sched_trace.py（逐步驱动 Scheduler 并记录）
web/                交互页面（TypeScript + React + Vite）和本地服务（Express，tsx 运行）
  src/components/   图表、tooltip、卡片、运行面板、调度视图（Gantt、预算条、block 池）
  src/labs/labNN/   每个 lab 一个页面目录
docs/               环境与算力、贡献地图
```

页面骨架沿用自 [jeppock-lab](https://github.com/linuxb/jeppock-lab)：同一套设计 token、深浅色主题、组件和本地服务。

## 代码风格

缩进 4 空格，150 列；TypeScript/CSS/HTML 用 Prettier（`web/.prettierrc.json`），Python 用 ruff。`./lab fmt` 格式化，`./lab fmt --check` 只检查。
