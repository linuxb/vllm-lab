# Mastery questions

## Learning contract

Hand-written boilerplate is not the goal of these labs. Probes, visualizations and collectors are prepared with AI help; the outcome is
understanding the system design behind each Lab well enough to reason about it, checked in a Socratic discussion and, where it helps, with a
minimal reproduction or PR evidence.

A Lab is **mastered** when every question in its set gets an answer that is logically tight, goes straight to cause and effect, and names its
boundary conditions, without reciting API names or line numbers. The questions are the acceptance test; the probe and the cards are the
material for passing it.

## Four dimensions

Each Lab has 4–6 questions covering all four dimensions. "What is X" questions are not allowed.

1. **Design trade-off**: why this data structure, policy or state machine and not the naive alternative; what breaks, in which scenario, if
   the mechanism is removed.
2. **Evidence attribution**: explain a curve, turning point or outlier from the Lab's probe (hit rate, fragmentation, TTFT/TPOT, CPU flame
   graph), and separate correlation from causation.
3. **Failure boundary**: where aborts, cancels, preemption at a full pool, async overlap or timeouts and retries leak block references,
   orphan blocks, livelock or leave state inconsistent. This is the instinct a vLLM bugfix PR needs.
4. **Cross-layer transfer**: how the mechanism meets the agent LLM gateway above (sticky routing, tiered prompt caching) or the cluster
   around it (prefill/decode disaggregation, distributed training).

Every question has three parts:

- **Question**: a scenario that can be probed further.
- **Checkpoints**: 2–4 points a clear answer must hit; the Socratic review checks against them.
- **Follow-up**: the counterexample or boundary to push on when an answer stays on the surface.

## How the questions are used

- **Before the Lab**: read its questions first, then the cards and the source with them in mind. No answers yet; trying a question
  before learning the material makes the later reading stick better.
- **While the Lab runs**: note which probe output answers which evidence question. The figures come from the Lab's own run, not from
  the cards.
- **After the Lab**: a full interview, then shorter review rounds spread out over the following weeks and months (formats below). When
  each round happens belongs to the learner's own plan, not to this repo.

## Interview protocol

Every round is an interrogation, not a quiz. The assistant runs it the same way in every session:

1. **One question at a time, no material.** The learner answers from memory and from the Lab's own run, not by reading the cards,
   the source or this file. The checkpoints and follow-ups stay hidden until the question is closed.
2. **Answer first, then dig.** The assistant never hints. Each reply gets at least one probe: why, what if this were removed, which
   number shows it, when does it stop being true. Vague words ("it is more efficient", "it avoids conflicts") must be replaced by the
   concrete cause.
3. **Attack the answer.** The assistant brings a counterexample, an edge case or a concurrent interleaving (abort mid-step, preemption in
   the same step, one step of async lag, a full pool), including the written follow-up. A correct answer survives it unchanged or names
   the boundary where it breaks.
4. **Close against the checkpoints.** A question passes only when every checkpoint was reached by the learner's own reasoning. A
   checkpoint the assistant had to supply does not count: it is explained after the question closes, and the question stays open.
5. **Report the result.** Each round ends with the IDs of passed and open questions. Open questions come first in the next round; a Lab
   is mastered when it has no open questions and has passed a cumulative round.

## Review rounds

| Round | Length | What is asked |
| --- | --- | --- |
| Full interview | 60–90 min | Every question of the Lab, then one transfer question not in the bank, built by combining two passed questions or moving one to a new setting |
| Retrieval | 10–15 min | 2–3 questions: open ones first, then the ones least recently asked, mixing dimensions. Same protocol, shorter digging |
| Mixed | 10–15 min | One question from an earlier Lab put next to the Lab in progress: how do the two mechanisms interact or conflict? |
| Cumulative | 30 min | One new transfer question per mastered Lab, not in the bank, so the answer cannot be remembered, only rebuilt |

A question that fails in any round goes back to open and returns in the next retrieval round.

## Question sets

| Lab | Topic | Questions |
| --- | --- | --- |
| 09 | Prefix caching | 6, full |
| 07 | Preemption, priority and admission | 6, full |
| 05 | TTFT vs TPOT | 5, outline |
| 06 | Async scheduling | 5, outline |
| 10A | KV connectors, offload, prefill/decode split | 6, outline |
| 08 (optional) | Speculative decoding meets the scheduler | 4, outline |
| Cluster Ext A (optional) | KV-aware routing across instances | 4, outline |
| Cluster Ext B (optional) | Mock prefill/decode nodes with fault injection | 4, outline |

Outline questions get their checkpoints and follow-ups before their Lab starts.

---

## Lab 09 — Prefix caching

Source pin: `vllm-project/vllm @ e35ab41175`. Background: commute cards 4–8.

### Q9.1 (Design trade-off) — Why a hash chain and not a content hash?

Replace the block hash with `hash(position, the block's 16 tokens, extra_keys)`, dropping the parent hash. Two customers send prompts whose
block 3 is the same 16 tokens at the same position. What goes wrong, how would anyone notice, and what does the chain cost in return?

- **Checkpoints**
  1. A block's K/V is produced after attending to every earlier token, so its identity is its whole history, not its content or position.
     Same content after a different history means different KV; reusing it corrupts output silently.
  2. Folding the parent hash in makes one hash stand for the full prefix (a Merkle chain), so equal hashes imply equal history.
  3. The cost: lookups must walk from block 0 and stop at the first miss; one changed early token invalidates every later block; hashing is
     sequential and, with sha256, costs CPU.
  4. `extra_keys` separate identical text that must not share KV: LoRA, multimodal inputs, prompt embeds, and `cache_salt`, which is added
     only to block 0 and reaches every later block through the chain.
- **Follow-up**: Two requests share a 2,000-token system prompt, but one carries an image whose placeholder sits at token 10. Which blocks
  can still be shared, and why?

### Q9.2 (Design trade-off) — Why does the free queue keep hashes, evict lazily and take a request's blocks tail-first?

When a request finishes, its blocks go back with `ref_cnt = 0` but keep their hashes; full blocks are appended in reverse order, and
unhashed partial blocks go to the head. Remove the reverse order and free blocks head-first instead. What happens to the cache under
memory pressure?

- **Checkpoints**
  1. A block with `ref_cnt = 0` is both free and cached: it can be handed out, and it can still be hit. Eviction happens only when the
     pool hands it out (`popleft` from the head), so the cache keeps its value until memory is actually needed.
  2. Lookup stops at the first missing block, so evicting `b0` first strands `b1…bn`: still resident, never reachable. Tail-first eviction
     shrinks a prefix from the end, so whatever survives is still usable.
  3. An unhashed partial block can never be hit, so it is the cheapest block to reuse and goes to the head.
  4. Middle removal on `touch` must be O(1) without allocating Python objects, which is why the queue is a hand-written doubly linked list.
- **Follow-up**: An agent fans out 8 branches from one 4k-token prefix and they diverge after it. Under pressure, which blocks does LRU
  evict first, and is that the order you want?

### Q9.3 (Evidence attribution) — Why does the hit rate fall off a cliff instead of sloping?

The probe shrinks the pool with `num_gpu_blocks_override` and sends K distinct long prefixes round-robin, sweeping K from "fits" to three
times capacity. The hit rate stays high and then collapses within a narrow range of K. TTFT rises at the same time. Explain the cliff, and
show that the misses, not something else, cause the TTFT rise.

- **Checkpoints**
  1. Round-robin over more prefixes than fit is LRU's worst case: each prefix is evicted just before it comes back, so the hit rate drops
     sharply rather than in proportion to the overflow.
  2. Tail-first eviction leaves short leading pieces of some prefixes, so the floor is not exactly zero; the per-request hit-block counts
     show this.
  3. Causation needs a control that changes only the hit path: compare prefill tokens actually computed per request, and rerun the same K
     with prefix caching off. TTFT that tracks computed tokens and matches the caching-off run is caused by misses; TTFT that rises without
     more computed tokens points at queueing.
  4. Hits of preempted requests are counted separately (`preempted_hits`), so preemption cannot inflate the hit rate in this run.
- **Follow-up**: Send the same K prefixes in random order instead of round-robin. How should the curve change, and what does the
  difference say about the policy versus the workload?

### Q9.4 (Evidence attribution) — Why is a fully cached prompt never a 100% hit?

The probe sends the same prompt twice. The second request reports a hit, but some tokens are still computed. With `block_size = 16`,
predict the computed tokens for a 2,048-token prompt and for a 2,050-token prompt, then explain the rule.

- **Checkpoints**
  1. The last token must run through the model to produce the logits for sampling, so the longest usable hit is `num_tokens - 1`.
  2. Hits count whole blocks only, so the hit is rounded down to a block boundary: 2,048 tokens hit 127 blocks (2,032) and compute 16;
     2,050 tokens hit all 128 full blocks (2,048) and compute 2.
  3. A partial last block has no hash and is never shared.
  4. Requests that need prompt logprobs skip the lookup, because every prompt token must actually be computed.
- **Follow-up**: Which of these rules would change if sampling did not need the last token's logits, and what would break if the hit were
  not rounded to a block boundary?

### Q9.5 (Failure boundary) — When is it safe to publish a hash before the KV exists?

`allocate_slots` registers the hashes of new full blocks before the forward pass writes their KV, so a request admitted later in the same
step can hit them. Argue why this is normally safe, then give every path you can find where a block gets a hash but its KV is never
written.

- **Checkpoints**
  1. The safety argument rests on "every request registered this step runs the forward this step", so the KV is written before any later
     step reads it. Whether two requests in the same step can hit each other is the hypothesis Lab 09 tests.
  2. Under PRIORITY, a request scheduled earlier in the step can be preempted later in the same step; it never runs forward, so its hashed
     blocks hold garbage. #73405 added `evict_uncomputed_blocks` to the undo for exactly this case.
  3. Draft tokens from speculative decoding may be rejected, so they are never registered (`min(..., request.num_tokens)`).
  4. With P/D disaggregation, KV arrives from a remote node; `delay_cache_blocks` holds registration until the load finishes.
- **Follow-up**: An async external KV load fails after its blocks were allocated. What must happen to those blocks' hashes and to the
  request's `num_computed_tokens`, and what is the silent failure if either is missed?

### Q9.6 (Cross-layer transfer) — What should the gateway hash?

The agent LLM gateway puts N vLLM instances behind sticky routing by session, and the tiered prompt cache orders content as system prompt,
tool definitions, conversation history. The router decides by hashing the first 4 KB of request text. Describe the hit-rate versus hotspot
trade-off across round robin, least loaded, sticky and prefix-aware routing, and say what the router must mirror from vLLM's hashing to
get real hits.

- **Checkpoints**
  1. Each instance's cache is local, so a hit needs the same instance; sticky routing maximizes multi-turn hits, while a hot shared prefix
     or a heavy tenant skews load onto a few instances.
  2. vLLM hits are by token blocks after the chat template, chained from block 0 and split by extra keys (LoRA, images, `cache_salt`). A
     router hashing raw text can group requests that vLLM will not match, and miss ones it would.
  3. Because one change early invalidates everything after it, the tiered layout must put the most stable content first; a timestamp or a
     per-request ID in the system prompt destroys every hit.
  4. A per-tenant `cache_salt` buys isolation at the price of no cross-tenant sharing; that is a policy decision, not a free default.
- **Follow-up**: Give a concrete pair of requests that the 4 KB text hash routes together but that share zero vLLM blocks.

---

## Lab 07 — Preemption, priority and admission

Source pin: `vllm-project/vllm @ e35ab41175`. Background: commute cards 9–16.

### Q7.1 (Design trade-off) — Why does V1 only recompute?

V1 has no swap path: a preempted request frees all its blocks, `num_computed_tokens` goes to 0, and it is recomputed later. Defend that
choice against "copy the KV to CPU and back", then describe the workload where it loses badly even with prefix caching on.

- **Checkpoints**
  1. Swap needs CPU buffers, async copies and a request whose KV is half on GPU and half on CPU; recompute resets one integer. The
     difference is engineering complexity more than raw speed.
  2. Freed blocks keep their hashes and go back tail-first, with the unhashed tail at the head, so a returning victim re-hits most of its
     own prefix (its generated tokens are part of the hash chain) and recomputes only what was evicted.
  3. It loses when the victim's own blocks are evicted before it returns (sustained pressure, churn) or prefix caching is off: #73436 saw
     an 8k-token victim stall for about a second.
  4. Keeping KV off the GPU is a separate path, the KV offload connector, which serves every request and is not a preemption mode.
- **Follow-up**: With prefix caching on, describe the arrival pattern that makes a victim's recompute cost close to its whole context.

### Q7.2 (Design trade-off) — Who gets off the bus, and how often?

FCFS evicts `running[-1]`; PRIORITY evicts the request with the largest `(priority, arrival_time)`. Why not evict whoever holds the most
blocks? Then explain why the same request can be preempted again and again under FCFS.

- **Checkpoints**
  1. Evicting the largest holder frees the most blocks but throws away the most computed work and the biggest cached prefix; FCFS picks the
     newest request, which is predictable and usually loses the least work, at the price of sometimes having to evict several.
  2. A returning victim is appended to the end of `running`, so under FCFS it is the next `running[-1]` and bounces: preemption
     concentrates on a few requests instead of spreading.
  3. Under PRIORITY the victim is chosen from all of `running`; a high-priority request in `waiting` still cannot preempt a running
     low-priority one (#40004).
  4. When the victim would be the requester itself, the loop stops (FCFS) or moves on (PRIORITY): there is no one left to evict.
- **Follow-up**: Design a rule that caps how many times one request can be preempted. What new failure does the cap create?

### Q7.3 (Evidence attribution) — Is #64460's slowdown the scan or the churn?

The probe shrinks the pool, raises `max_num_seqs` and fixes output lengths, and decode TPOT roughly doubles. Total preemptions rise with
concurrency too. Show which of "the scheduler's per-step scan" and "preempt-recompute churn" causes the slowdown, with which controls.

- **Checkpoints**
  1. Default admission checks only the tokens known now (`request.num_tokens`), not future decode growth, so admitted requests outgrow the
     pool together; #71763 adds that blocks promised to admitted-but-unallocated prefills are not subtracted either.
  2. The signal is concentration, not the total: the tail of `request_num_preemptions` (requests preempted more than 5 times) and recomputed
     prefill tokens per output token.
  3. Separate the two causes by timing `schedule()` per step apart from the steps spent recomputing; hold concurrency fixed and change only
     the reservation policy (`--max-num-active-seqs`, watermark, the #66680 lifecycle reservation through a `VLLM_SRC` worktree).
  4. Preemptions and TPOT both rise with concurrency, so their correlation alone proves nothing; only the controlled run attributes it.
- **Follow-up**: Lifecycle reservation brings preemptions near zero but TPOT barely improves. What is the next suspect, and how do you
  measure it?

### Q7.4 (Evidence attribution) — Why does async scheduling preempt itself?

In #73436, 92 of 102 preemptions came from a false shortage. The probe simulates async depth 1 by calling `schedule()` twice before
`update_from_output`. Explain the false shortage, why the victim is the requester itself, and how to tell a false shortage from a real one.

- **Checkpoints**
  1. With async scheduling the scheduler plans step N+1 before step N's output is applied, so a request that finished in step N still
     holds blocks the scheduler cannot see as free.
  2. Under FCFS the request that fails to get a block is often the last in `running`, so `running[-1]` is itself: it throws away all its KV.
  3. A shortage is false when the in-flight step frees enough blocks; the connector path already waits instead of preempting when
     `has_pending_block_frees()` is true.
  4. The fix proposed in #73567 waits, bounded by the async depth, because an unbounded wait turns a real shortage into a stall.
- **Follow-up**: What does the probe have to record per step to label each preemption false or real after the fact?

### Q7.5 (Failure boundary) — What must be undone when a scheduled request is preempted in the same step?

Under PRIORITY, a higher-priority request later in the running loop preempts a lower-priority request that this step has already
scheduled. List everything the undo must cover, and what goes wrong for each item that is forgotten.

- **Checkpoints**
  1. The plan is a ledger: remove the request from this step's schedule, refund its token and encoder budgets, drop its new block mappings
     and draft tokens, and evict its blocks whose hashes were registered but whose KV was never written (#73405).
  2. Each forgotten item has a symptom: a lost budget shrinks the batch for the rest of the step (#73393 was the encoder refund); an
     unevicted hashed block silently corrupts the next request that hits it.
  3. FCFS never takes this path: its victim `running[-1]` has not been scheduled yet when the loop reaches the shortage.
  4. With connectors the undo crosses processes: a pending remote load must be rolled back, and a request whose KV hand-off is still
     pending is recomputed instead of handing off blocks the preemption already freed (`requires_kv_delivery`).
- **Follow-up**: The preempted request had an async KV load in flight to blocks it just gave back. What can the late load write into, and
  who must stop the blocks from being reused?

### Q7.6 (Cross-layer transfer) — Where should "no" be said?

The gateway routes sticky by session, so long conversations stay on one instance. One instance starts a preemption storm. Explain why
rejecting, queueing and preempting cost so differently, where each belongs in a cluster, and what the gateway needs from vLLM to decide.

- **Checkpoints**
  1. The cost order is reject < queue < preempt: rejecting at the door wastes nothing, preempting throws away computed work and stalls a
     user mid-stream.
  2. Sticky routing concentrates growing conversations, so storms are local to an instance; the gateway needs per-instance signals such as
     `vllm:kv_cache_usage_perc`, `vllm:num_requests_waiting` and the `request_num_preemptions` tail, not just request counts.
  3. With prefill/decode disaggregation, output growth lands only on decode instances, so #64460 becomes decode-side admission; DistServe
     sizes the two pools separately because their resource curves differ.
  4. Mooncake's Conductor rejects early on predicted SLO; Llumnix migrates running requests with their KV instead of dropping them.
- **Follow-up**: An instance sits at 95% KV usage with zero preemptions. Is that a reason to shed load? What do you check first?

---

## Lab 05 — TTFT vs TPOT (outline)

1. **Design**: Why one token budget with chunked prefill instead of separate prefill and decode phases, and what
   `long_prefill_token_threshold` protects (and why it is not applied when the request is alone in the batch).
2. **Evidence**: On the A10, TPOT versus `max_num_batched_tokens` has a turning point. Attribute it with the Lab 04 roofline:
   bandwidth-bound decode versus compute-bound prefill, not batch size alone.
3. **Evidence**: TTFT p50 stays flat while p99 explodes under a mix of long and short prompts. Separate queueing from compute.
4. **Failure**: A 30k-token prompt is aborted halfway through its chunks. What is freed, what stays cached, and what can a concurrent request
   still hit?
5. **Transfer**: Map the measured interference to DistServe's argument for splitting prefill and decode, and to SLO-aware routing at the
   gateway.

## Lab 06 — Async scheduling (outline)

1. **Design**: Why overlap the CPU schedule of step N+1 with the GPU run of step N, and which request state is stale while it overlaps
   (`num_output_placeholders`).
2. **Evidence**: In the `py-spy` / `cProfile` flame graph, which scheduler paths grow with the number of running requests, and at what
   ratio of CPU step time to GPU step time does async stop paying.
3. **Failure**: A stop token, an abort and a block shortage all arrive one step late. For each, what does the scheduler act on wrongly, and
   when may blocks written by an in-flight step be reused?
4. **Failure**: Structured output and speculative decoding under async scheduling: what must wait for the previous step's output, and what
   breaks if it does not.
5. **Transfer**: Async depth against streaming latency at the gateway, and against DP ranks that must step in lockstep.

## Lab 10A — KV connectors, offload and the prefill/decode split (outline)

1. **Design**: Why the connector is split into a scheduler side and a worker side, and why `get_num_new_matched_tokens` may answer "not
   yet" (`None`) and "load asynchronously" (`WAITING_FOR_REMOTE_KVS`) instead of a plain number.
2. **Design**: `request_finished` returning True hands the job of freeing blocks to the connector until `get_finished` reports the send.
   Why is ownership transferred this way, and what invariant does "report each completed send only once" protect?
3. **Evidence**: On the A10, where do loading a prefix from the CPU tier and recomputing it cross over as prompts get longer, and which
   resource (PCIe, prefill compute, scheduling) sets the crossover?
4. **Failure**: A request is aborted while its KV load or send is in flight. Who frees which blocks, when, and how are late completions for
   already-freed requests discarded? Where do a failed load's blocks go (`kv_load_failure_policy`, load-error block IDs)?
5. **Failure**: A request is preempted while its hand-off is still pending. Why is it recomputed rather than allowed to hand off, and what
   leak or corruption does that prevent?
6. **Transfer**: The connector contract reports only the longest contiguous prefix (#74304). What does that cost against tiered stores like
   Mooncake Store or LMCache, and why must RDMA-backed connectors register the KV memory up front?

## Lab 08 — Speculative decoding meets the scheduler (optional, outline)

1. **Design**: Why lookahead slots are allocated before the drafts are verified, and what the scheduler gives up if it allocates only after
   acceptance.
2. **Failure**: Rejected draft tokens: how `num_computed_tokens`, the blocks and the hash registration roll back, and why draft tokens are
   never cached.
3. **Evidence**: Acceptance rate against block usage and preemption count in the probe: when does speculation make a full pool worse?
4. **Transfer**: Lookahead block hashes with an external KV store: what changes when drafts can cross a block boundary.

## Cluster Ext A — KV-aware routing across instances (optional, outline)

1. **Design**: Why a router keeps an approximate global prefix index instead of asking every instance, and what staleness costs.
2. **Evidence**: Global hit rate against hotspot skew and P99 latency for round robin, least loaded and prefix-aware sticky routing on agent
   traffic.
3. **Failure**: An instance restarts or evicts a hot prefix the router still believes it holds. How long are requests mis-routed, and what
   bounds it?
4. **Transfer**: Which of these routing decisions belong in the agent gateway and which in a serving router like AIBrix or SGLang Router.

## Cluster Ext B — Mock prefill/decode nodes with fault injection (optional, outline)

1. **Design**: Why the decode side owns block lifetime during a transfer, and what the prefill side may free and when.
2. **Failure**: Inject a timeout, a disconnect and an abort mid-transfer. Where do orphan blocks appear, and which component must reclaim
   them?
3. **Failure**: A completion arrives twice, or after the request was freed. Which idempotence rule keeps block reference counts correct?
4. **Transfer**: Map backpressure between mock nodes to credit-based flow control, where a sender may only send while the receiver has
   posted buffers: what stalls first when the receiver stops consuming.
