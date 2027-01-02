# Mastery questions

## Learning contract

Hand-written boilerplate is not the goal of these labs. Probes, visualizations and collectors are prepared with AI help; the outcome is
understanding the system design behind each Lab well enough to reason about it, checked in a Socratic discussion and, where it helps, with a
minimal reproduction or PR evidence.

A Lab is **mastered** when every question in its set gets an answer that is logically tight, goes straight to cause and effect, and names its
boundary conditions, without reciting API names or line numbers. The questions are the acceptance test; the probe and the cards are the
material for passing it.

A core Lab (09, 07, 05, 06, 10A) has a second outcome: one **architecture decision** argued from the same evidence. The two are judged
separately. Passing the questions does not approve the decision, and a weak decision does not reopen a question.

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

Every round is one Socratic conversation, for the questions and for the architecture decision alike. The learner does the reasoning; the assistant
asks, tests and, when needed, hints. It runs the same way in every session:

1. **One question at a time.** The assistant asks a single question and waits. The learner answers from memory and from the Lab's own run, not by
   reading the cards, the source or this file. The checkpoints and follow-ups stay hidden until the question is closed.
2. **The learner's hypothesis comes first.** They say what they think happens and what it predicts, before the assistant judges or adds anything.
   The assistant then follows that hypothesis down to the basic constraints: why, what if this were removed, which number shows it, when does it
   stop being true. Vague words ("it is more efficient", "it avoids conflicts") must be replaced by the concrete cause.
3. **Test it.** The assistant brings a counterexample, an edge case, a concurrent interleaving (abort mid-step, preemption in the same step, one
   step of async lag, a full pool) or an observation the Lab already recorded, and always the written follow-up. The learner predicts the outcome,
   compares, then keeps or corrects the hypothesis. Changing one's mind here is part of the work and costs nothing.
4. **Hint in small steps when stuck.** First ask for the smallest missing premise, then offer a simpler case or a recorded observation, then a
   counterexample that separates two explanations. Give one step, then wait. Never give the answer before the learner has tried. Only when every
   step has failed does the assistant explain the point.
5. **Close with the learner's own explanation.** The learner rebuilds the whole argument: the mechanism, its cause and its boundary. The question
   passes when that argument covers every checkpoint and holds for the follow-up. Hints and corrected mistakes do not count against it; repeating
   the assistant's explanation does not count for it. Otherwise the question stays open. An error about correctness (wrong KV, a leak, a lost
   update) is always corrected before moving on.
6. **Report the result.** Each round ends with the IDs of passed and open questions, and why the open ones failed, then the feedback below. Open
   questions come first in the next round; a Lab is mastered when it has no open questions and has passed a cumulative round.

Dig where the Lab's evidence leads: a failure boundary, a performance diagnosis, or a check against the system above or around vLLM. This happens
inside the existing questions; it adds no question, experiment or round. Keep to the length of the round and leave room for the decision: a
question that would run over stays open.

**Feedback.** The weights show where to practise next. They are not a pass mark and do not replace the separate judgement of the questions and
the decision. An order of magnitude is enough; long mental arithmetic is never asked.

| Dimension | Weight | What to look at |
| --- | --- | --- |
| Intuition and framing | 30% | names the real problem and makes a prediction that can be tested |
| Mechanism and correctness | 25% | cause and effect, invariants, failure boundary |
| Checking with AI | 20% | asks for evidence, finds the weak spot in an AI answer, separates measured from simulated |
| Transfer and trade-offs | 15% | carries the mechanism to another load or layer and says what it costs there |
| Magnitude and economics | 10% | the right order of magnitude, unit and cost driver |

"Review Lab NN" (「验收 Lab NN」) starts the full interview at its first question, or continues one that was interrupted.
The learner does not have to mention the decision or prepare a draft. Before asking, the assistant reads the Lab's questions, its latest run
and its README.

## Architecture decision

In the full interview of a core Lab, the transfer question from outside the bank is the decision below, set in a concrete synthetic
workload with a quality bar, a latency target and a cost limit. It replaces that question; it adds no question and no review round.

| Lab | Decision | Evidence from the Lab | Change only | Failure to reason through | Chapters |
| --- | --- | --- | --- | --- | --- |
| 09 | Routing affinity: when is the replica that holds the prefix worth its queue, and when is the least busy one better? | hits, evictions, shared blocks, recomputed tokens | prefix concentration: share of requests on the hottest prefix | the replica with the hot prefix restarts | 05, 09, 17 |
| 07 | Mixed load: which work may share GPUs with interactive requests, and when to wait, preempt, reject or fall back to an API? | queue, preemptions, recomputed tokens, rejects, wait limit | arrival rate | rejected requests come back as retries | 06, 11, 16 |
| 05 | Capacity: how many GPUs does a given load need within its latency target? | TTFT, TPOT, turning point, goodput | latency target | one GPU is lost at peak | 07, 16, 17 |
| 06 | Tune or buy: is a better scheduler setting enough, or is another GPU needed? | schedule time, GPU gaps, goodput | scheduling time per step | a stop or an abort arrives one step late | 07, 16, 17 |
| 10A | Move or recompute: when does offloading or transferring KV beat computing it again? | bytes moved, effective bandwidth, restore time, recompute time | effective bandwidth | the request is aborted while its KV is in flight | 10, 13, 17 |

Chapters are those of the inference platform design. Every decision also feeds 18 (where the ranking of two options flips), 19 (when to move to the
next stage or step back), 20 (the recommendation), appendix E (the numbers to recompute) and appendix F (the failure).

1. **The learner decides first.** They compare the options, name the evidence and the cost, and commit to a first choice. Only then does the
   assistant add missing evidence and one counterexample, with the same protocol: a cheaper option, a different load, a number that is only
   simulated. The assistant changes the one variable of the table and keeps everything else fixed; the learner says at which value, or in which
   range still to be measured, the choice fails, what the risk is and how to back out. They walk through the failure from the same data: what must
   stay true, what can be recomputed, what must not be lost. Then they make the final choice alone.
2. **The assistant writes the record.** In the same conversation, right after the list of passed and open questions, it shows the full
   decision record marked **draft**, in the form [report.md](report.md#decision-record) defines. It does so even when questions stay open, the
   interview stops early or evidence is missing: the gaps are marked *to be measured*, never filled with a guess. The first choice, what the
   assistant added and the final choice stay apart.
3. **The learner approves it.** Until then the record stays in the conversation. Once approved, it goes into the Lab's README as its one
   `Architecture decision` section, replacing the earlier version and any text that repeats it. The draft uses the language of the
   conversation; the README keeps simple English, with the same content.

## Review rounds

| Round | Length | What is asked |
| --- | --- | --- |
| Full interview | 60–90 min | Every question of the Lab, then one transfer question not in the bank: the architecture decision for a core Lab; for the others, two passed questions combined or one moved to a new setting |
| Retrieval | 10–15 min | 2–3 questions: open ones first, then the ones least recently asked, mixing dimensions. Same protocol, shorter digging |
| Mixed | 10–15 min | One question from an earlier Lab put next to the Lab in progress: how do the two mechanisms interact or conflict? |
| Cumulative | 30 min | One new transfer question per mastered Lab, not in the bank, so the answer cannot be remembered, only rebuilt |

A question that fails in any round goes back to open and returns in the next retrieval round.

## Question sets

| Lab | Topic | Questions |
| --- | --- | --- |
| 01 | Life of a request: TTFT and TPOT | 5, full |
| 02 | The HBM ledger | 5, full |
| 03 | One scheduler step | 6, full |
| 04 | Roofline | 5, full |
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

## Lab 01 — Life of a request

Data: the probe's own run (the real tokenizer and v1 `Scheduler`, with scripted model outputs). The step numbers below come from that trace.

### Q1.1 (Design trade-off) — Why are the API server and EngineCore separate processes?

Move tokenizing, detokenizing and HTTP handling into the EngineCore process, so one loop does everything. Now serve 200 concurrent
streams, many with long prompts. What happens to GPU busy time and to every running request's TPOT, and what does the two-process split
cost in return?

- **Checkpoints**
  1. The busy loop is one Python thread. Every millisecond it spends tokenizing a prompt, detokenizing deltas or serving HTTP is a
     millisecond the GPU waits for the next step, so the loss shows up as gaps between forward passes, and the TPOT of every running
     request goes up, not only the request being tokenized.
  2. With two processes, the front end's CPU work overlaps the GPU step, and the engine loop only schedules, launches and does the
     bookkeeping.
  3. The cost: requests and outputs are serialized across processes every step, there is one more hop of latency, and state lives in two
     places, so an abort or a crash in one process must be passed on to the other.
  4. A visible consequence: stop strings are matched in the front end during detokenization, so the engine can run extra steps for a
     request that has already stopped, until the abort reaches it.
- **Follow-up**: At high concurrency the front-end process itself runs out of CPU. Which symptom tells you the bottleneck moved from the
  engine loop to the front end, and what do you scale?

### Q1.2 (Evidence attribution) — Why does a 6-token request wait a whole step?

In the trace, Q arrives in step 1 but gets no tokens until the next step, because N1 (700 tokens) is prefilling with a 256-token budget.
Break Q's TTFT into its parts, then predict what `--long-prefill-token-threshold 128` changes for Q and for N1.

- **Checkpoints**
  1. Running requests are scheduled first. N1 is already running in the middle of its prefill and takes the whole budget, so Q waits for
     budget, not for compute: its TTFT is the time waiting for a step that has room, plus the step that runs its prefill and samples
     its first token, plus detokenizing and streaming in the front end.
  2. With the threshold at 128, N1 gets 128 tokens in step 1 and Q's 6 tokens fit beside it, so Q's TTFT drops by a step, while N1 now
     needs 5 steps instead of 3 for its prefill (256, 128, 128, 128, 60). The budget is shared, so one request's gain is another's loss.
  3. The threshold is not applied when only one request is eligible: there is nobody to starve, so N1, alone in step 0, still gets the
     whole 256. Capped from the start, it would need 6 steps.
  4. Q's wait costs a whole N1-sized step, not 6 tokens' worth: what sets a request's latency is the other tokens in its steps.
- **Follow-up**: Make N1 7,000 tokens instead of 700, with no threshold. How long does Q wait now, and is a fixed threshold still the
  right tool?

### Q1.3 (Evidence attribution) — Why does the same sentence cost more in Chinese?

The tokenization page shows `facebook/opt-125m` cutting 你好，世界 into byte pieces, more tokens than characters. Explain why, which costs in the
engine follow the token count rather than the text, and what this does to streaming.

- **Checkpoints**
  1. The tokenizer is byte-level BPE: characters it has no merges for fall back to their UTF-8 bytes (three per CJK character), so one
     character can become several tokens.
  2. Everything the engine pays scales with tokens, not characters: prefill compute, KV blocks, the share of the token budget, and
     output steps. The same meaning in Chinese costs several times the TTFT and KV on this model; the tokenizer is part of capacity
     planning.
  3. A single token can be part of a character. The incremental detokenizer must hold back bytes until they form a whole character,
     so a step can stream nothing, and the number of tokens no longer matches the number of streamed characters.
  4. This depends on the model: a tokenizer trained with CJK merges (Qwen's, for example) changes the ratio, so token budgets and prices
     must be measured per tokenizer.
- **Follow-up**: Set the stop string to 。 and let the model emit it as two byte tokens. In which process is the stop found, after which
  token, and what has the engine done in the meantime?

### Q1.4 (Failure boundary) — What happens when the client goes away?

A client disconnects at token 5 of 20 while its request is running. Trace who notices, how the abort reaches the scheduler, and what is
freed when. Then do the same for a disconnect while the request is still waiting, and while its step is on the GPU.

- **Checkpoints**
  1. The front end notices (the HTTP stream or the async generator is cancelled), drops its own state for the request and sends an abort
     to EngineCore; the scheduler finishes the request as aborted and frees its blocks. Full blocks keep their hashes and stay cached.
  2. The engine is at least one step behind: the step already on the GPU still produces a token for the aborted request, and the front
     end must ignore output for a request it no longer tracks.
  3. A waiting request is just removed from the waiting queue; it holds no blocks unless it already ran some prefill chunks.
  4. Without passing the abort on, the engine decodes to `max_tokens` for nobody: GPU steps and KV blocks are held that other requests
     need.
- **Follow-up**: The disconnect lands in the middle of a chunked prefill, after 2 of 3 chunks. What stays in the cache, and can a retry
  of the same prompt use it?

### Q1.5 (Cross-layer transfer) — What does the gateway's TTFT actually measure?

The agent LLM gateway measures TTFT and TPOT per request from outside, over HTTP streaming. Which parts of those numbers are not GPU
time, and how should it set timeouts and SLOs for an agent that makes 10 tool calls in a row?

- **Checkpoints**
  1. Gateway TTFT is network, gateway queueing, tokenizing, the engine's waiting queue, the prefill steps, detokenizing and the stream
     flush; the engine's own queue-time and TTFT metrics are needed to split queueing from prefill.
  2. TPOT is set by the whole batch's step time, not by the request: other tenants' prefills land in the same steps, so TPOT jitter is
     a co-tenancy signal.
  3. A chain of short tool calls with long contexts is dominated by TTFT (summed over the calls), so prefix reuse and routing matter more
     than TPOT for agents.
  4. Timeouts belong on time to first byte and on the gap between tokens, not on total duration, which grows with output length; a
     retry after a timeout adds load unless the first attempt is aborted.
- **Follow-up**: The gateway sees TTFT p99 jump while the engine's prefill time is flat. Where do you look next?

---

## Lab 02 — The HBM ledger

Data: the probe's own run, using vLLM's `ModelConfig`, `FullAttentionSpec` and KV planning code without loading weights. Times on the page are
estimated lower bounds, not measurements.

### Q2.1 (Design trade-off) — Why carve one fixed KV pool at startup?

vLLM profiles once, then cuts all memory left after weights and the activation peak into fixed-size blocks. Defend this against
"allocate KV per request as it grows, with the normal PyTorch allocator", then name what the fixed pool costs.

- **Checkpoints**
  1. A preallocated pool of equal blocks makes allocation a free-list pop: no allocator call, no fragmentation, and any free block can
     serve any request, so nothing needs a contiguous reservation for its maximum length.
  2. The profiling forward at the largest token budget finds the activation peak up front, so serving never runs out of memory in
     the middle of a step; the ledger is budget = weights + activation peak + non-torch memory (CUDA graphs, communication buffers) +
     KV pool.
  3. A fixed pool turns memory pressure into a scheduling decision (do not admit, or preempt) instead of an out-of-memory crash.
  4. The cost: the memory is claimed even when idle, the pool cannot grow or shrink with load without a restart (unless the
     extensible KV cache is in use), and the result is only as good as the profile.
- **Follow-up**: Two vLLM instances share one GPU at `gpu_memory_utilization=0.45` each. What does each profile see, and what can go
  wrong if they start at the same time?

### Q2.2 (Design trade-off) — Why does an 8B model need less KV than a 7B one?

The page shows Llama-3.1-8B at 128 KiB of KV per token and Qwen1.5-7B at 512 KiB. You must pick one of them for long agent contexts on
a fixed GPU. Explain the gap from the formula, turn it into concurrency, and say what you give up for the smaller KV.

- **Checkpoints**
  1. KV per token = 2 × layers × KV heads × head size × bytes. Parameter count enters through the hidden and MLP sizes, which are not in
     the formula; Llama has 8 KV heads (GQA) where Qwen1.5-7B has 32 (MHA), hence 4×.
  2. For the same pool, the GQA model holds 4× the tokens, so 4× the concurrent long contexts, even though it has more parameters.
  3. Decode reads every request's KV each step, so KV per token also sets decode bytes at long context: a large KV hurts both capacity
     and speed.
  4. The number of KV heads is fixed when the model is trained; at serving time the levers are KV precision (fp8 halves the bytes) and
     model choice.
- **Follow-up**: An fp8 KV cache doubles the number of blocks. What does it cost, and when is it not worth it?

### Q2.3 (Evidence attribution) — How far can the ledger predict decode speed?

The page bounds a decode step by `(weights + ΣKV) ÷ bandwidth`. For Llama-3.1-8B on one H100 (3.35 TB/s), estimate the step time at
batch 1 and batch 64, both with a 2k-token history, and the throughput ratio. Then say what the bound ignores and what measurement would
prove the estimate wrong.

- **Checkpoints**
  1. The weights (about 16 GB) are read once per step and shared by the batch; KV is read per request and not shared. At batch 64 × 2k
     the KV (about 17 GB) is larger than the weights, so the step roughly doubles (about 5 ms to about 10 ms).
  2. Throughput grows about 32×, not 64×: the batch shares only the weight read.
  3. The bound ignores achievable bandwidth (well below the datasheet), kernel and launch overhead, activations and compute; it is a
     floor, not a prediction.
  4. Only timing real steps while changing batch and history, and checking that time grows with bytes at the slope the bandwidth
     predicts, turns the estimate into evidence.
- **Follow-up**: At what history length does KV pass the weights for batch 64, and what does doubling the batch buy beyond that point?

### Q2.4 (Failure boundary) — What happens when the ledger is wrong?

The ledger is computed once, from one profiling run. Name the ways real memory use can exceed what the profile saw, and how each one
fails. Then compare that with a pool that was made too small.

- **Checkpoints**
  1. Anything the profiling run did not exercise at its worst-case shape is missing from the ledger: memory taken outside PyTorch by
     another process on the GPU, inputs larger than the profile assumed (multimodal, adapters), or allocations that only happen later.
  2. The KV pool cannot shrink after startup, so an overflow is a CUDA out-of-memory error in some step, which kills the engine and
     every request in it, not a graceful preemption.
  3. A pool that is too small fails gently: fewer requests fit, there are more preemptions and the TTFT is longer, but nothing crashes.
  4. The knobs are `gpu_memory_utilization` (0.92 by default, 1.0 with the extensible KV cache) and `kv_cache_memory_bytes`, which
     trade headroom for KV blocks.
- **Follow-up**: Which of the two failures would you rather risk in production, and what monitoring tells you which side you are on?

### Q2.5 (Cross-layer transfer) — How do tensor parallelism and KV heads size a cluster?

Llama-3.1-70B in bf16 (about 140 GB) on 80 GB GPUs, 320 KiB of KV per token, 8 KV heads. Compare TP=2, 4, 8 and 16 for the KV pool per
GPU and the total tokens that fit. Then say how per-instance KV capacity should enter the gateway's routing.

- **Checkpoints**
  1. Each GPU holds 1/TP of the weights and 1/TP of each token's KV (KV heads are split across ranks), so the pool per GPU is its budget
     minus weights/TP minus activations; TP=2 leaves almost nothing.
  2. Capacity grows faster than TP: going from TP=4 to TP=8 roughly triples the tokens that fit, because the weights take a smaller
     share of each GPU.
  3. With 8 KV heads, TP=16 cannot split them further: each rank keeps one head, and every head is stored twice, so KV per token per GPU
     stops shrinking: the extra GPUs add weight room but no KV room per token.
  4. For the gateway, a larger TP means fewer, bigger instances: each holds more long sessions but there are fewer separate caches to
     route to; more replicas with smaller TP spread sticky sessions but each fits fewer.
- **Follow-up**: Beyond 8 GPUs per instance, what would you use instead of TP=16, and what does it cost?

---

## Lab 03 — One scheduler step

Data: reference data source `aws-seoul-a10g`, measured at `vllm-project/vllm @ f9db1756e9` (scheduler only, no model). The step numbers below
come from that trace.

### Q3.1 (Design trade-off) — Why are there no prefill and decode phases?

Replace vLLM's rule with a two-phase scheduler: each step is either all prefill or all decode. Replay the `chunked` scenario (budget 32,
A, B and C decoding, L with a 120-token prompt arriving in step 2). What happens to the TPOT of A, B, C and to L's TTFT, in each
design?

- **Checkpoints**
  1. In the trace, steps 2–5 give 3 tokens to the decodes of A, B and C and 29 to a chunk of L; L samples its first token in step 6,
     and A, B and C never miss a decode.
  2. Two phases force a choice: prefill steps stall every decode (A, B, C each miss several tokens in a row), or the prefill waits for
     a pause in decoding and L's TTFT has no bound.
  3. Two numbers per request, `num_computed_tokens` catching up with `num_tokens`, make a prefill chunk, a decode, a recompute after
     preemption and a speculative verify the same operation; there is no phase state machine to keep consistent.
  4. The cost of mixing: every decode in a step waits for that step's chunk too, so the budget trades the TPOT of running requests
     against the TTFT of new ones; and a request only samples when it has fully caught up.
- **Follow-up**: Why does L get 29 tokens a step, not 32, and what happens to its chunks if a fourth decode joins?

### Q3.2 (Design trade-off) — Why admit nobody in a step that preempted?

In the `preempt` scenario, step 3 preempts D and step 4 preempts C, and neither step admits anything from waiting. What breaks if the
waiting loop runs anyway after a preemption?

- **Checkpoints**
  1. A preemption proves that the pool cannot hold the current running set. Admitting a waiting request would take blocks the running
     requests need next, and set up the next preemption: preempt one, admit another, preempt that one.
  2. The victim is put back at the head of waiting; without the rule it could be admitted again in the same step, recomputing with the
     blocks it just gave up.
  3. Running requests have sunk work (computed KV); letting them finish is what frees memory, while a new admission adds a new
     long-lived claim.
  4. The cost: steps under pressure are underused (steps 3 and 4 run only 3 and 2 tokens), so throughput dips until pressure clears.
- **Follow-up**: In steps 5–11 there is no preemption and two blocks are free, yet C and D still wait. Is this the same rule? If not,
  what is it?

### Q3.3 (Evidence attribution) — Why does C come back cheap and D not?

In step 12, C resumes with a 32-token hit and recomputes 1 token, while D recomputes all 32. Both were preempted, one step apart.
Explain the difference from the block pool in steps 2–12, and explain why both wait until step 12.

- **Checkpoints**
  1. D was preempted in step 3 to give A and B their next blocks, so its freed blocks were handed out in the same step and lost their
     hashes: nothing of D is left to hit.
  2. In step 4, C needed a block and was itself `running[-1]`, so it preempted itself. Its two full blocks went back to the free queue
     with their hashes, and nobody needed them before step 12.
  3. Those two cached blocks are the only free blocks. Admitting C takes them out of the free queue as hits, leaving none for its 33rd
     token, so C cannot start until A and B finish; D, which would fit, waits behind C because the waiting queue is served in order.
  4. A hit counts whole blocks and leaves at least the last token to compute: C has 33 tokens, hits 32 and computes 1. With prefix caching
     off, both would recompute everything.
- **Follow-up**: Reverse the preemption order, so C goes first. Predict the step-12 hits for C and D.

### Q3.4 (Evidence attribution) — Why does the system prompt survive X?

In the `prefix` scenario, X (120 tokens, 8 blocks) passes through a 12-block pool in steps 11–15, yet R6 still hits the 48-token system
prompt in step 18. Explain why from the trace, and say whether it would survive if R4 had finished before X arrived.

- **Checkpoints**
  1. While X allocated its blocks in steps 11 and 12, R4 was running and held the three system blocks (`ref_cnt` 1), so they were not in
     the free queue and could not be evicted; X took its 8 blocks from the free queue, evicting stale blocks of earlier requests.
  2. Free queue order: blocks without a hash go to the head and are reused first; hashed blocks go to the tail in reverse order, so a
     request's last block is evicted before its first.
  3. Had R4 finished first, the system blocks would be free and evictable; they would survive only because X needs 8 of 12 blocks and
     they sit near the tail. A prompt of about 10 blocks would evict them.
  4. After X finishes, its hashed blocks sit behind the system blocks in LRU order, so the next large allocation evicts the system prompt
     first. LRU knows recency, not how many requests share a block.
- **Follow-up**: How would you protect a hot system prompt from one-off long requests, and what does each option cost?

### Q3.5 (Failure boundary) — What ties `ref_cnt`, the free queue and the hash table together?

In the `prefix` scenario a block is shared by R1–R3. List every event that changes a block's `ref_cnt` or hash (allocate, hit, free on
finish, free on preempt, abort, eviction), state the invariant that links `ref_cnt`, the free queue and the hash table, and name the bug
each broken link causes.

- **Checkpoints**
  1. The invariant: a block is in the free queue exactly when its `ref_cnt` is 0; it is in the hash table exactly when it has a hash; a
     free block can still be hashed, which is what "cached" means.
  2. A hit on a free block removes it from the middle of the free queue before raising `ref_cnt`; a free lowers `ref_cnt` and, at 0,
     puts the block back (head if it has no hash, tail if it does); eviction happens only when the head is popped for reuse, and
     drops the hash then.
  3. Freeing twice puts one block in the queue twice or drives `ref_cnt` negative, so two requests write the same block: silent
     corruption. A missed free leaks the block: the pool shrinks and preemptions rise.
  4. Reusing a block without dropping its old hash lets a later request hit KV that is no longer there.
- **Follow-up**: An abort arrives for a request that was preempted and is waiting. What does freeing it do to its blocks, and what if the
  code frees them again?

### Q3.6 (Cross-layer transfer) — Where should requests queue?

In the `continuous` scenario (`max_num_seqs=4`), E arrives in step 5 and runs in step 6, even though A and C finish in step 5. Explain
the one-step wait, then say how the gateway's per-instance concurrency limit should relate to `max_num_seqs` and the KV pool, and what
happens if it sends more.

- **Checkpoints**
  1. A and C are known to be finished only when step 5's output is applied, so their slots open in step 6: requests join and leave
     between steps, which is what continuous batching means.
  2. Two limits gate running: `max_num_seqs` (slots) and free KV blocks; whichever binds first decides. Requests beyond that wait inside
     vLLM, first come first served.
  3. Queueing inside vLLM hides the wait from the gateway; queueing at the gateway lets it route elsewhere, prioritize or shed load, so
     it needs per-instance signals (running versus `max_num_seqs`, waiting count, KV usage), not just its own in-flight count.
  4. Sending too much adds TTFT through queueing and, under KV pressure, preemption; sending too little leaves batch slots empty, and
     since a decode step costs about the same with more requests, that wastes throughput.
- **Follow-up**: Why is "requests in flight" a poor load signal for long agent sessions, and what would you use instead?

---

## Lab 04 — Roofline

Data: reference data source `aws-seoul-a10g` (NVIDIA A10G, `vllm bench forward`, Qwen3-4B in bf16, measured at
`vllm-project/vllm @ e35ab41175`). The timings below are from that run.

### Q4.1 (Design trade-off) — Why does the engine fill every step with tokens?

vLLM works to put as many tokens as possible into each step (continuous batching, a shared token budget) instead of running each request
alone for the lowest latency. Defend that from bytes and FLOPs, then name the cases where a smaller batch is the right call.

- **Checkpoints**
  1. Every step reads all 7.27 GB of matmul weights whatever the token count; with few tokens the compute units wait for memory, and
     more tokens share that read. Decode with a 128-token history goes from 17.3 ms at batch 1 to 22.1 ms at batch 64: about 50× the
     throughput for 1.3× the step time.
  2. The ridge, peak FLOP/s ÷ bandwidth, is the token count where that stops: about 208 on the A10 datasheet, about 129 with this card's
     measured roofs (66.4 TFLOP/s, 515 GB/s). Below it extra tokens are nearly free; above it the step grows with the tokens.
  3. KV breaks the sharing: each request reads its own history, so at long histories every added request adds bytes.
  4. A smaller batch is right when a per-user TPOT target is tighter than the step time of a large batch, when the KV pool cannot hold
     more, or when the step is already compute-bound (prefill), where batching buys nothing.
- **Follow-up**: An H100 has about 8× the compute and 5.6× the bandwidth of an A10. Is its ridge higher or lower, and what does that
  mean for the batch it needs?

### Q4.2 (Evidence attribution) — Why does a long history double the decode step?

At batch 32, decode with a 128-token history takes 20.2 ms, and with a 2,048-token history 38.1 ms. Explain the gap in bytes, check it
against the measured read bandwidth, and show that FLOPs do not explain it.

- **Checkpoints**
  1. The weight read is the same 7.27 GB; the KV read is about 0.6 GB at 128 tokens and about 9.7 GB at 2,048 (32 × 2,048 × 144 KiB).
  2. At the measured 515 GB/s, about 7.9 GB and about 17 GB take about 15 ms and about 33 ms: both measured steps run at roughly 75–85%
     of read bandwidth, so the step is bandwidth-bound.
  3. The extra attention FLOPs are tiny next to the compute roof: achieved TFLOP/s falls (11.6 to 7.1) as the step gets slower, the
     sign that bytes, not math, set the time.
  4. The levers are fewer KV bytes per token (fp8 KV, a GQA or MLA model); a shared prefix saves capacity, but standard attention still
     reads it once per request.
- **Follow-up**: The sweep stops at batch 32 for the 2,048-token history. Predict batch 64's step time, and say why the probe could not
  measure it on this card.

### Q4.3 (Evidence attribution) — When does riding along pay?

32 decodes (512-token history) alone take 23.8 ms. Adding a prompt chunk to the same step gives 36.0 ms (64 tokens), 42.6 ms (128),
73.4 ms (256), 102.1 ms (512) and 184.1 ms (1,024). The same chunks alone take 19.3, 24.2, 33.8, 72.8 and 137.7 ms. When does one mixed
step beat two steps, when does it lose, and what does that say about the token budget?

- **Checkpoints**
  1. Below the ridge the chunk rides on the weight read the decodes already pay for, so one mixed step is cheaper than two (64 and 128
     tokens save about 7 and 5 ms).
  2. From 256 tokens up the mixed step is slower than the two separate steps (73.4 against 57.6 ms at 256). The roofline predicts at
     best a tie above the ridge, so the extra time is a cost of the mixed batch itself and needs a per-kernel measurement before it is
     blamed on anything.
  3. Every decode in a mixed step waits for the chunk: with a 512-token chunk the decodes' TPOT for that step goes from 23.8 to
     102.1 ms. The budget trades running requests' TPOT against new requests' TTFT.
  4. So a budget far above the ridge buys no throughput from mixing and costs decode latency; the efficient chunk size on this card and
     model is near the ridge.
- **Follow-up**: Which measurement tells you whether the extra time in the mixed step comes from attention or from the matmuls?

### Q4.4 (Failure boundary) — Where does the roofline stop predicting?

The model says a step takes max(bytes ÷ bandwidth, FLOPs ÷ peak). Name the conditions in this run where the measured step departs from
it, show each in the numbers, and say which ones would mislead a capacity plan.

- **Checkpoints**
  1. The roofs are measured, not taken from the datasheet: this A10G reaches 66.4 TFLOP/s and 515 GB/s against the A10 datasheet's 125
     and 600, and it sits at its 300 W power limit during the matmul. Datasheet roofs would put the ridge at about 208 tokens instead
     of about 129.
  2. Small steps carry fixed costs the model does not have: decode at batch 1 takes 17.3 ms against a 14.1 ms byte floor (7.27 GB ÷
     515 GB/s).
  3. Attention grows with the square of the prompt: prefill-8192 takes 1,338 ms against 587 ms at 4,096 (2.3×), so long prompts are not
     linear in tokens.
  4. The bench uses dummy weights, no torch.compile, no prefix caching, no sampling and one CUDA graph per exact shape; real serving
     pads batches to captured sizes, samples and schedules, so its steps are slower, and any comparison must hold the setup fixed.
- **Follow-up**: Serving pads a 33-request decode up to the next captured graph size. What does the padding cost in decode, and would it
  cost the same in prefill?

### Q4.5 (Cross-layer transfer) — Do prefill and decode belong on the same GPU?

Use this run's roofline to argue whether prefill and decode should share GPUs. If you split them, which hardware property matters for
each pool, and what new cost appears?

- **Checkpoints**
  1. Prefill from about 1,024 tokens runs at 56–59 TFLOP/s, near the 66.4 roof (compute-bound); decode at batch ≤ 32 runs at 0.4–12
     TFLOP/s (bandwidth-bound). A shared GPU leaves one roof idle most of the time, and mixing helps only up to the ridge.
  2. Split pools can be sized and chosen separately: prefill for compute and TTFT, decode for bandwidth, memory capacity (for KV) and
     TPOT.
  3. The new cost is moving KV from prefill to decode: about 0.3 GB for a 2,048-token prompt (2,048 × 144 KiB), plus a second routing
     hop; it pays only if it is cheaper than the interference it removes.
  4. At the gateway, routing becomes two decisions: a prefill node by load and prefix locality, a decode node by KV capacity and
     stickiness.
- **Follow-up**: Over a 25 GB/s link, compare the KV transfer time of a 2,048-token prompt with its 276.6 ms prefill. For which requests
  does the transfer stop being negligible?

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
     step reads it. Two requests in the same step do hit each other (Lab 09, `share`): each layer writes its KV before its attention
     reads it. Partial-block hits are the exception, because their copy-on-write runs before the forward.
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
2. **Evidence**: On the A10G, TPOT versus `max_num_batched_tokens` has a turning point. Attribute it with the Lab 04 roofline:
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
3. **Evidence**: On the A10G, where do loading a prefix from the CPU tier and recomputing it cross over as prompts get longer, and which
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
