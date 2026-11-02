# Lab02 · HBM 账本

> 显存怎么分给权重、激活和 KV cache；一个 token 的 KV 有多重；显存带宽怎样给 decode 速度设上限。

## 你会看到什么

1. **显存账本**：选模型、显卡、精度、`gpu_memory_utilization`，看 vLLM 启动时那本账：权重 → 激活峰值 → 剩下的全部切成 KV block。块数、能装多少 token、能同时容纳多少请求。
2. **每个 token 的 KV**：`2 × 层数 × KV 头数 × 头维度 × 字节数`。0.6B 的 Qwen3 和 8B 的 Llama-3.1 几乎一样重，7B 的 Qwen1.5（MHA）是它们的 4 倍：决定 KV 大小的是结构，不是参数量。
3. **从显存到速度**：decode 每一步都要把全部权重和每个请求的历史 KV 从 HBM 读一遍，于是 `(权重 + ΣKV) ÷ 带宽` 是每步时间的下限。batch 越大，权重读一遍被越多请求分摊，吞吐越高，直到撞上算力或 KV 池的容量。

## 数据从哪来

`probe.py` 用 vLLM 自己的类算账，不加载权重：

- 本机缓存了 `config.json` 的模型（opt-125m、Qwen3-0.6B、Qwen1.5-7B）经 vLLM 的 `ModelConfig` 读出层数、KV 头数、头维度；
- 其余模型（Llama-3.1-8B/70B、Qwen3-8B/32B）用公开 config 的数值；
- 每块大小来自 `FullAttentionSpec.page_size_bytes`，16 GiB 能分多少块来自 `get_kv_cache_config_from_groups()`（引擎 profile 之后走的同一条路）。

显卡的显存、带宽、算力是公开规格（dense bf16），页面上的耗时都是**估算的下限**，不是实测。

## 去源码里看

| 位置 | 是什么 |
| --- | --- |
| `vllm/v1/worker/gpu_worker.py` `determine_available_memory()` | 跑一次 profile forward，量出能给 KV 的显存 |
| `vllm/v1/kv_cache_interface.py` `AttentionSpec.page_size_bytes` | 一个 block 在一层里占多少字节 |
| `vllm/v1/core/kv_cache_planning.py` `get_kv_cache_config_from_groups()` | 可用显存 → block 数 |
| `vllm/config/cache.py` `gpu_memory_utilization` | 默认 0.92（可扩展 KV cache 时 1.0） |

## 想一想

- 把 KV 换成 fp8，块数翻倍。代价是什么？什么时候不值？
- 70B 模型在一张 80GB 卡上放不下 bf16 权重。张量并行（TP=2）之后，每张卡上的 KV 池有多大？KV 头只有 8 个时，TP=16 会遇到什么问题？
