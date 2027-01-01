# Lab09 · Prefix caching

> How vLLM finds a prefix it has already computed, how requests share its KV blocks, and what is lost when memory runs short: hash chains, reference counts, eviction order, and the cliff where the hit rate collapses.

## The mental model

The KV of a token depends on every token before it. Two requests may share a KV block only when everything up to and including that block is the
same. vLLM cuts a prompt into blocks of 16 tokens and names each full block with a hash of its own tokens **and the name of the block before it**,
so one name stands for the whole prefix. A lookup walks the names from block 0 and stops at the first one it does not find.

A cached block is in one of two states. **In use**: `ref_cnt` counts the requests that share it. **Idle**: the count is 0, the block waits in the
free queue, and it can still be hit until somebody takes the space. Two questions run through the lab: which blocks can be found again, and how
long do they stay?

## The experiments

| Section | What changes | Control | What to watch |
| --- | --- | --- | --- |
| `chain` | one token (last, middle or first block), `cache_salt`, prompt length | the same prompt; a hash without the parent | hit tokens of the second request |
| `share` | 1, 4 or 16 questions on one 2,000-token system prompt, in one step or one after another | prefix caching off | computed tokens, peak KV blocks |
| `timeline` | six requests, one at a time and together, in a pool of 14 usable blocks | — | `ref_cnt`, free queue and evictions at every step |
| `pressure` | how many blocks another request takes from an idle 20-block prefix | blocks freed first block first | blocks still cached, blocks hit |
| `cliff` | K = 2 to 30 prefixes of 20 blocks in a pool of 205 | random order; freed first block first; caching off | hit rate, computed tokens, evictions, reuse distance |
| `hole` | which one of 100 cached blocks is missing | nothing missing | hit tokens, blocks that are cached but not reached |

On the page, most results stay hidden until you have made a guess. Write the guess down first: the [mastery questions](../../docs/mastery.md) ask
you to explain the same numbers.

## Run it

```bash
./lab 09                                 # scratch run with the current vLLM checkout, a few seconds
./lab 09 --source mac                    # save it into the local data source mac, for the page
VLLM_SRC=/path/to/pr-worktree ./lab 09   # use another checkout (for example a PR you review) and compare
```

Everything is **simulated**: the real `Scheduler` and `KVCacheManager` decide, and a fake model output stands in for the GPU. The results support
the mechanism, the direction and the counts. They hold no seconds: the TTFT of a hit needs Lab 05.

Two controls replace one vLLM rule each, inside the probe only. The flat hash leaves the parent name out, and "first block first" reverses the
order in which a finished request gives its blocks back.

## How to read the numbers

- **Hit rate** in `cliff` covers the prefix blocks only and leaves out the first round, which loads the cache.
- **Reuse distance** is the number of prefix blocks used from one visit of a prefix to its next visit, itself included. It comes from the
  arrival order alone. "Within the pool size" is the share of revisits whose distance fits into the pool.
- In `pressure` and `cliff`, requests run one at a time. Nothing queues and nothing is preempted, so every difference comes from the cache.
- `hole` removes the block with `evict_blocks()`. The local pool rarely leaves a hole in the middle of a prompt; an external KV cache that drops
  blocks on its own can (see [#74304](https://github.com/vllm-project/vllm/issues/74304)).

Hits on part of a block, with copy-on-write, exist only for hybrid models and belong to Lab 10B.

## Where to look in the source

| Where | What it is |
| --- | --- |
| `vllm/v1/core/kv_cache_utils.py` `hash_block_tokens()` / `generate_block_hash_extra_keys()` | the name of a block, and what goes into it besides tokens |
| `vllm/v1/core/kv_cache_manager.py` `get_computed_blocks()` / `allocate_slots()` | the lookup, then taking the hits and registering new names |
| `vllm/v1/core/single_type_kv_cache_manager.py` `has_unmaterialized_hit()` | which hits may share a block that the same step has yet to fill |
| `vllm/v1/core/block_pool.py` `get_new_blocks()` / `touch()` / `free_blocks()` | handing out and evicting, hitting, giving back |
| `vllm/v1/core/kv_cache_coordinator.py` `_order_blocks_for_free()` | the order in which a request gives its blocks back |
| `vllm/v1/core/kv_cache_utils.py` `FreeKVCacheBlockQueue` | the doubly linked free queue |
| `tests/v1/core/test_prefix_caching.py` | the same rules as unit tests |

## Questions to think about

- A chat app adds the current time to the first line of its system prompt. What is its hit rate, and what is the smallest change that fixes it?
- A load balancer sends each request to a random one of 4 replicas, each with its own cache. What do the `cliff` results say about the hit rate?
- The balancer should send requests with the same prefix to the same replica. Which part of the prompt should it hash, and what happens when one
  prefix is much more popular than all others?
