# Lab04 · Roofline: why batching pays

> Every forward step moves bytes and does math, and waits for the slower one. Count both for real step shapes, then time the same steps on a GPU: decode is limited by bandwidth, prefill by compute, and batching moves decode from one to the other.

## The mental model

One forward step has two jobs that run at the same time: **move** the weights and the KV cache from GPU memory (HBM) into the compute units,
and **do the math** on them. The step takes as long as the slower job.

- Moving the weights costs the same however many tokens share the step: the whole recipe book passes the cooks once.
- The math grows with the tokens: each bf16 weight (2 bytes) gives 2 FLOPs per token.

So the **arithmetic intensity** (FLOPs per byte) of the weights is about the number of tokens in the step. The **ridge point** is where both jobs
take equally long: compute ÷ bandwidth, about 208 FLOPs per byte on an A10 datasheet (125 TFLOP/s ÷ 600 GB/s). Fewer tokens than that:
the step waits for memory (decode). More: it waits for the math (prefill). The KV cache is the exception: every request reads its own, so its
bytes grow with the batch and never get shared.

## What you will see

0. **The GPU**: the two roofs this card really reaches (an 8192³ bf16 matmul, a 1 GiB copy) next to its datasheet.
1. **Mental model**: a slider for the tokens in a step, and two bars, "move the bytes" and "do the math". The longer one sets the step time.
2. **Tokens per step** (measured): forward time against tokens in the step, for decode batches with a short (128) and a long (2048) history,
   and for single prompts. Decode time barely moves from 1 to 64 requests, so throughput grows almost as fast as the batch; long histories
   bend up early because their KV reads grow with every request.
3. **The roofline** (measured): every step at its FLOPs per byte and its TFLOP/s, under the measured and the datasheet roofs.
4. **Riding along** (measured): 32 decodes plus a prompt chunk in one step, against the same work in two steps. This is what chunked prefill
   does every step, and why `max_num_batched_tokens` trades the first token of new requests against the next token of running ones (Lab 05).

## Where the data comes from

`probe.py` reads each model's shape (layers, heads, KV heads, head size, MLP size) through vLLM's `ModelConfig` and counts, for each step shape:

- **FLOPs**: `2 × tokens × matmul weights` plus attention, `4 × layers × heads × head size` per (query, key) pair, causal;
- **bytes**: the matmul weights once (bf16), the KV of every request (read the history, write the new tokens), and each matmul's input and
  output. The lm_head is not part of the forward, so it is not counted.

On a CUDA machine it then measures the roofs with plain PyTorch and times every shape with `vllm bench forward` (see the vLLM skill
`.agents/skills/model-microbenchmark`): dummy weights, no torch.compile, the forward of exactly that batch captured as one CUDA graph, median of
30 replays. The bench runs with `--exclude-sampler`, so like the counts above the timings leave out sampling (the lm_head over the vocabulary). Dummy weights time the same as real ones for a dense model. Without a GPU, the probe only counts; the page takes the measured
sections from the reference data source when that one has a GPU run.

Models: `Qwen/Qwen3-4B` (7.3 GB of matmul weights, 144 KiB of KV per token) and `Qwen/Qwen3-0.6B` for contrast. `--gpu-memory-utilization`
is 0.84, not the default: the extensible KV cache caps torch at the weights plus the profiled activation peak, and capturing the 8192-token prefill
as a CUDA graph needs more. Blocks are 16 tokens (`--block-size 16`, not the 64-token default): before timing, the bench copies every KV block the
step writes so each replay starts from the same state, and with 64-token blocks that copy for 256 decodes (about 2.3 GiB) breaks the torch cap.

## Run it

```bash
./lab 04 --source mac --no-gpu   # count FLOPs and bytes only (the Mac), into data source mac
./lab 04 --source a10g           # a source with runner aws: count and measure on the GPU box, save into a10g
```

## Production-scale reading

What the measured numbers mean at a larger scale, in the form [docs/report.md](../../docs/report.md) asks for. The load is synthetic.

**Measured** (Qwen3-4B, bf16, 1 × A10G, vLLM `e35ab41175`, one prompt per step, forward only, median of 30 replays):

| Prompt tokens | Forward time | Prefill speed (`R`) | Break-even bandwidth (extrapolated) |
| --- | --- | --- | --- |
| 512 | 72.8 ms | 7,035 tokens/s | 1.04 GB/s |
| 1,024 | 137.7 ms | 7,438 tokens/s | 1.10 GB/s |
| 2,048 | 276.6 ms | 7,405 tokens/s | 1.09 GB/s |
| 4,096 | 587.5 ms | 6,972 tokens/s | 1.03 GB/s |
| 8,192 | 1,338.0 ms | 6,123 tokens/s | 0.90 GB/s |

Speed is `tokens ÷ measured["Qwen/Qwen3-4B"]["prefill-<tokens>"]`. The last column is `R × 147,456 bytes of KV per token`: above that effective
bandwidth, fetching a prefix's KV is faster than computing it again.

- **Capacity (extrapolated).** Assume 1 billion prompt tokens a day, and a prefix reuse rate that rises from 50% to 90%. That removes 400 million
  prefill tokens a day. At 6,123–7,438 tokens/s this is **15–18 A10G hours a day**.
- **Cost: to be measured.** There is no price snapshot, and GPU hours only become money when the bill really shrinks.
- **Stops being true when** the model, dtype, GPU or vLLM version changes, or prefill shares its steps with decodes (section 4 of the page). The
  timing leaves out sampling, scheduling and queueing, so it is an upper bound on real prefill speed; a transfer also pays for its own queue and
  restore. Neither number says anything about TTFT, P99 or goodput: those are Lab 05's.

## Where to look in the source

| Where | What it is |
| --- | --- |
| `vllm/benchmarks/forward/main.py` `_make_engine_args()` | the bench: dummy weights, no compile, no prefix caching |
| `vllm/benchmarks/forward/capture.py` `ForwardBench.run()` | eager warmup, then one CUDA graph of exactly this batch, replayed and timed |
| `vllm/model_executor/models/qwen3.py` `Qwen3DecoderLayer.forward()` | the layer whose four matmuls this page counts |
| `vllm/model_executor/layers/linear.py` `QKVParallelLinear`, `MergedColumnParallelLinear` | q/k/v and gate/up fused into single matmuls |
| `vllm/v1/attention/backends/flash_attn.py` `FlashAttentionImpl.forward()` | attention reads each request's own KV from the paged cache |
| `vllm/v1/core/sched/scheduler.py` `schedule()` (`token_budget`) | how many tokens one step may hold |

## Questions to think about

- An fp8 KV cache halves the KV bytes. Which color on the roofline moves the most, and which barely moves?
- With fp8 weights, the weight bytes halve too. Where does the ridge go in "tokens per step"? Is that good or bad for decode?
- An H100 has about 8× the math and 5.6× the bandwidth of an A10. Is its ridge point higher or lower? What batch size does it need?
- Speculative decoding verifies 4 draft tokens per request in one step. Which point of the tokens-per-step chart does a 32-request verify step
  look like?
