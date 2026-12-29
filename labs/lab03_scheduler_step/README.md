# Lab03 · One scheduler step

> A step-by-step replay of the real v1 Scheduler on four small scenarios: continuous batching, chunked prefill, preemption when KV blocks run out, and reuse of a shared prefix.

## The mental model

The scheduler has no “prefill phase” and no “decode phase”. Each request has just two numbers, `num_computed_tokens` and `num_tokens`. In every
step the scheduler gives requests some tokens so the first number catches up with the second (see Woosuk's comment at the top of `schedule()`).
There are only three rules:

1. running requests go first (most of them are only 1 token behind: decode);
2. if budget is left, take new requests from waiting (check the prefix cache first);
3. always ask the KV pool for blocks first; if a running request gets none, preempt the last one in the queue; if a waiting request gets none, it
   does not get in yet.

## Four scenarios

| Scenario | Which knob is turned | What to watch |
| --- | --- | --- |
| `continuous` | requests arrive over time, `max_num_seqs=4` | new requests share a step with the decodes of others; when running is full, they wait |
| `chunked` | `max_num_batched_tokens=32` | a 120-token prompt is cut into 29-token chunks, while the others never miss a decode |
| `preempt` | the KV pool has only 8 blocks | the tail of the queue is preempted; on resume the prefix cache saves work (C recomputes just 1 token) |
| `prefix` | a shared 48-token system prompt, a pool of 12 blocks | shared blocks with ref_cnt, free blocks that keep their hash, the LRU eviction order |

For every step the page shows: why the scheduler did what it did (a generated explanation), which lines of a simplified `schedule()` made the
call, how the token budget was split, the token progress of every request, and the KV block pool with its free queue.

Each scenario's JSON also has a `metrics` section: hit, scheduled and recomputed tokens, preemptions, evictions, wait in steps, and peak block use.
[docs/report.md](../../docs/report.md) defines each one. They count scheduler steps, never seconds.

## Run it

```bash
./lab 03                                 # rerun the four scenarios with the current vLLM checkout
VLLM_SRC=/path/to/pr-worktree ./lab 03   # use another checkout (for example a PR you review) and compare
```

The probe uses `create_scheduler()` from vLLM's own test helpers in `tests/v1/core/utils.py`. There is no model: after every step it fakes a
`ModelRunnerOutput` (it “samples” one token for each request that has caught up) and hands it to `update_from_output()`.

## A detail that is easy to miss

When `BlockPool.free_blocks()` frees blocks, it treats two kinds differently. **Blocks without a hash** (tail blocks that are not full and can
never be hit) go to the **front** of the free queue and are reused first. **Blocks with a hash** go to the **back** and wait in LRU order to be
hit or evicted. That is why, in the prefix scenario, X first takes the blocks without a hash when it asks for 8 blocks, and only then evicts the
oldest cached block. `get_new_blocks()` then sorts each batch it hands out by block id (so KV transfers can copy contiguous runs), which is
why a request's block table often reads in ascending order rather than in free-queue order; which blocks are taken does not change.

## Where to look in the source

| Where | What it is |
| --- | --- |
| `vllm/v1/core/sched/scheduler.py` `schedule()` | the running loop (comment “First, schedule the RUNNING requests”) and the waiting loop |
| `vllm/v1/core/sched/scheduler.py` `_preempt_request()` | frees the blocks, sets the status to PREEMPTED, puts the request back at the head of waiting |
| `vllm/v1/core/kv_cache_manager.py` `allocate_slots()` | the ASCII picture of the block layout is worth reading slowly |
| `vllm/v1/core/block_pool.py` `get_new_blocks()` / `touch()` / `free_blocks()` | handing out, hitting and freeing blocks |
| `vllm/v1/core/kv_cache_utils.py` `FreeKVCacheBlockQueue` | a doubly linked list with O(1) removal |
| `tests/v1/core/test_scheduler.py` | read it before you change the scheduler |

## Questions to think about

- In the preempt scenario, why does the scheduler admit no waiting request in a step where it preempted someone? What breaks without this rule?
- In the prefix scenario, would the system blocks survive if X had 200 tokens? Does it matter whether R4 is still running or already finished?
- Upstream issue #64460 says that when the KV pool is full, the scheduler keeps retrying admission and decode TPOT grows 2.3×. Can this probe
  reproduce “every step tries to admit, every step fails”? (That is where Lab 07 starts.)
