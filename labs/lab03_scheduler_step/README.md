# Lab03 · 一步调度

> 真实的 v1 Scheduler 在四个小场景上逐步回放：连续批处理、分块 prefill、KV 不够时的抢占、共享前缀的复用。

## 心智模型

调度器里没有“prefill 阶段”和“decode 阶段”。每个请求只有 `num_computed_tokens` 和 `num_tokens` 两个数，每一步调度器给请求分 token，让前者追上后者（见 `schedule()` 开头 Woosuk 的注释）。规矩只有三条：

1. 先排 running（大多只差 1 个 token：decode），
2. 预算还有剩，再从 waiting 接新的（先查 prefix cache），
3. 每次都要先问 KV 池要块；running 要不到就抢占队尾，waiting 要不到就先别进来。

## 四个场景

| 场景 | 拧了哪个旋钮 | 看点 |
| --- | --- | --- |
| `continuous` | 请求陆续到达，`max_num_seqs=4` | 新请求和别人的 decode 挤在同一步；running 满了就得等 |
| `chunked` | `max_num_batched_tokens=32` | 120 token 的 prompt 被切成 29 token 一块，别人的 decode 一步没停 |
| `preempt` | KV 池只有 8 块 | 抢占队尾、恢复时靠 prefix cache 少算（C 只重算 1 个 token） |
| `prefix` | 48 token 的共享 system prompt，池子 12 块 | ref_cnt 共享、空闲但留着 hash 的块、LRU 淘汰顺序 |

页面上每一步都有：调度器为什么这么排（自动生成的说明）、对应 `schedule()` 简化版的哪几行、token 预算怎么分、每个请求的 token 进度、KV block 池和空闲队列。

## 运行

```bash
./lab 03                          # 用当前 vLLM checkout 重跑四个场景
VLLM_SRC=/path/to/pr-worktree ./lab 03   # 换一个 checkout（比如要 review 的 PR）对比行为
```

probe 用的 `create_scheduler()` 来自 vLLM 自己的单测工具 `tests/v1/core/utils.py`，没有模型：每步之后伪造 `ModelRunnerOutput`（给追上进度的请求“采样”一个 token），再交给 `update_from_output()`。

## 一个容易忽略的细节

`BlockPool.free_blocks()` 释放块时分两种：**没有 hash 的块**（没写满的尾块，永远不会被命中）插到空闲队列**队头**，下次优先复用；**有 hash 的块**排到**队尾**，按 LRU 等着被命中或淘汰。所以 prefix 场景里 X 来要 8 个块时，先拿走的是没 hash 的块，最后才淘汰最老的缓存块。

## 去源码里看

| 位置 | 是什么 |
| --- | --- |
| `vllm/v1/core/sched/scheduler.py` `schedule()` | running 循环（行内注释 “First, schedule the RUNNING requests”）和 waiting 循环 |
| `vllm/v1/core/sched/scheduler.py` `_preempt_request()` | 释放块、状态改 PREEMPTED、放回 waiting 队首 |
| `vllm/v1/core/kv_cache_manager.py` `allocate_slots()` | 块布局的 ASCII 图值得细读 |
| `vllm/v1/core/block_pool.py` `get_new_blocks()` / `touch()` / `free_blocks()` | 块的分配、命中、释放 |
| `vllm/v1/core/kv_cache_utils.py` `FreeKVCacheBlockQueue` | O(1) 摘除的双向链表 |
| `tests/v1/core/test_scheduler.py` | 想改调度器，先读它 |

## 想一想

- preempt 场景里，为什么本步发生过抢占就不再接纳 waiting？去掉这个条件会怎样？
- prefix 场景里如果 X 有 200 个 token，system 块还能活下来吗？R4 还在跑和已经跑完，结果有什么不同？
- 上游 issue #64460 说 KV 池打满时调度器反复重试准入，让 decode 的 TPOT 涨了 2.3 倍。用这个 probe 能不能复现“每步都在尝试接纳、每步都失败”？（Lab 07 的起点。）
