# Lab02 · The HBM ledger

> How GPU memory is split between weights, activations and the KV cache; how heavy the KV of one token is; how memory bandwidth caps decode speed.

## What you will see

1. **The memory ledger**: pick a model, a GPU, the precisions and `gpu_memory_utilization`, and read the ledger vLLM keeps at startup: weights →
   activation peak → everything left is cut into KV blocks. You get the number of blocks, how many tokens fit, and how many requests fit at once.
2. **KV per token**: `2 × layers × KV heads × head size × bytes`. Qwen3-0.6B and Llama-3.1-8B need almost the same amount, while Qwen1.5-7B (MHA)
   needs 4 times more: the KV size is set by the model's shape, not by its number of parameters.
3. **From memory to speed**: every decode step reads all the weights and the KV history of every request from HBM, so `(weights + ΣKV) ÷
   bandwidth` is the shortest a step can be. A bigger batch shares one read of the weights across more requests, so throughput goes up until it
   hits compute or the size of the KV pool.

## Where the data comes from

`probe.py` does the math with vLLM's own classes and loads no weights:

- models whose `config.json` is cached here (opt-125m, Qwen3-0.6B, Qwen1.5-7B) are read through vLLM's `ModelConfig` to get the number of layers,
  KV heads and the head size;
- the other models (Llama-3.1-8B/70B, Qwen3-8B/32B) use the values from their public configs;
- the size of a block comes from `AttentionSpec.page_size_bytes`; every layer is a full-attention layer
  (`FullAttentionManager.layer_config(spec)`), `get_kv_cache_groups()` groups them, `get_kv_cache_config_from_groups()` places one block to
  measure its bytes across all layers, and 16 GiB divided by that is the number of blocks. `plan_kv_cache()` sizes the pool the same way
  after profiling; the probe does not call it because it also rejects a budget too small for one full-context request (Qwen1.5-7B at 32K
  context needs exactly 16 GiB plus the reserved null block).

GPU memory, bandwidth and compute are public spec numbers (dense bf16). All times on the page are **estimated lower bounds**, not measurements.

## Where to look in the source

| Where | What it is |
| --- | --- |
| `vllm/v1/worker/gpu_worker.py` `determine_available_memory()` | runs one profiling forward pass to find how much memory the KV cache can get |
| `vllm/v1/kv_cache_interface.py` `AttentionSpec.page_size_bytes` | how many bytes one block takes in one layer |
| `vllm/v1/core/kv_cache_planning.py` `plan_kv_cache()` | free memory → number of blocks: memory // bytes of one block across all layers |
| `vllm/config/cache.py` `gpu_memory_utilization` | 0.92 by default (1.0 with the extensible KV cache) |

## Questions to think about

- An fp8 KV cache doubles the number of blocks. What does it cost? When is it not worth it?
- A 70B model's bf16 weights do not fit on one 80GB GPU. With tensor parallelism (TP=2), how big is the KV pool on each GPU? With only 8 KV
  heads, what goes wrong at TP=16?
