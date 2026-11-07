# Lab01 · Life of a request

> Text → token ids → scheduled step by step in the engine loop → streamed back one token at a time; plus what TTFT and TPOT mean.

## What you will see

1. **A map**: the three roles (the API server process with AsyncLLM, the EngineCore process with its busy loop of scheduling and bookkeeping, and
   the GPU worker) and how one request travels between them. Click any box to see what it does and where its source code is.
2. **Tokenization**: how the real tokenizer that vLLM loads for `facebook/opt-125m` cuts “The capital of France is”, and why Chinese text costs
   more tokens (each character is split into UTF-8 byte pieces, shown as hex bytes).
3. **The engine loop**: our request Q and two neighbors (a 700-token document N1 and a short chat N2 that arrives later) scheduled step by step by
   the real v1 `Scheduler`. Q arrives in step 1 but waits one step, because the prefill of N1 uses the whole 256-token budget.
4. **Streaming**: the same tokenizer turns the sampled ids back into text bit by bit. A toy cost model with sliders turns steps into milliseconds,
   so you can see what TTFT, TPOT and throughput are.

## Run it

```bash
./lab 01 --source mac          # rerun the probe here and save it into data source mac
./lab serve --source mac       # http://127.0.0.1:8766/lab/01 now shows mac
```

The probe only fakes the model forward pass (it “samples” a scripted continuation). The tokenizer, Request, Scheduler and KVCacheManager are all
vLLM's own code.

## Where to look in the source

| Where | What it is |
| --- | --- |
| `vllm/v1/engine/async_llm.py` `generate()` | the entry point the API server calls; returns an async generator |
| `vllm/v1/engine/input_processor.py` `process_inputs()` | checks the input, fills in defaults, builds the `EngineCoreRequest` |
| `vllm/v1/engine/core.py` `step()` / `run_busy_loop()` | the busy loop: schedule → execute → bookkeeping |
| `vllm/v1/core/sched/scheduler.py` `schedule()` / `update_from_output()` | who runs in this step / the bookkeeping after new tokens arrive |
| `vllm/v1/engine/output_processor.py` `process_outputs()` | detokenizes bit by bit, checks stop strings, collects stats |

## Questions to think about

- Q has only 6 tokens but waits a whole step. What happens in step 1 if `--long-prefill-token-threshold` is set to 128? (Lab 05 will sweep it.)
- Why does vLLM run the API server and EngineCore in different processes? If they shared one process, how would HTTP handling and tokenizing
  affect how busy the GPU stays?
