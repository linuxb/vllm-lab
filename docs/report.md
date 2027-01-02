# Turning a run into a report

One run should serve two readers. A **contributor** needs a minimal case that anyone can repeat. An **architect** needs a number, its unit and the
conditions under which it holds. This page defines the record every run keeps, the report template, the decision record, the meaning of each metric,
and which chapter of the inference platform design (chapters 01–20) each lab feeds.

Two rules hold everywhere. Use public or synthetic inputs only. If a field has no data, write **to be measured** and say what that blocks; do not run
an experiment only to fill a cell.

## Evidence labels

| Label | Meaning | What it can support |
| --- | --- | --- |
| **measured** | timed or counted on the hardware named in the record | that hardware, model, dtype, load and vLLM commit |
| **simulated** | real vLLM Python code driven by a fake model or a fake network | mechanism, order, counts of tokens and blocks; never seconds or money |
| **computed** | exact arithmetic on configs and shapes (Lab 02, the counts of Lab 04) | sizes and ratios |
| **extrapolated** | a formula applied to one of the above plus an assumption | a range, together with the assumption and what breaks it |
| **to be measured** | no data yet | nothing; name the conclusion it blocks |

A probe labels each section of its JSON with one of the first three (`run.evidence`). *Extrapolated* exists only in reports.

## The run record

Every `./lab NN` writes these. With `--source NAME`, `sources/NAME/runs/<id>.json` keeps every run and `labNN.json` holds the latest.

| Field | What it is |
| --- | --- |
| `run.id` | `labNN-<UTC start>-<suffix>`; quote it wherever you quote a number |
| `run.command` | the command that repeats the run; add `--source NAME` to keep the result |
| `run.startedAt`, `run.seconds` | UTC start, and how long the probe took |
| `run.labCommit`, `run.vllmCommit` | the code that ran; `+dirty` means uncommitted edits, so commit before quoting |
| `run.evidence` | the label of each section |
| `run.method` | inputs, seed (`null`: nothing random), samples, units; for GPU timings also weights, dtype, warmup and timing window |
| `machine` | CPU, GPU, Python, vLLM commit |
| `machine.aws` | source commit and hash of the snapshot an AWS run executed |

A result without a `run` section predates the record. Quote its `machine` and `measuredAt` (in `source.json`) instead.

## Template

Copy this into the lab's README or a report and fill it in. Keep it short: the page already shows the mechanism.

```markdown
## Result
Question:       one sentence
Runs:           baseline <run id> · changed <run id> (exactly one thing differs: ...)
Setup:          device × count, model, dtype, vLLM commit, input distribution, seed, warmup, window, samples
| Metric | Unit | Baseline | Changed | Label |
Failures:       failed or excluded runs, and where the raw log is

## For a contribution
Expected / actual behaviour, the smallest input, the command, the source location, issue or PR

## Production-scale reading
Feeds:          chapter, figure or table, formula
Metric:         one number from Result, with its label
Assumption:     one synthetic load
Result:         one capacity or cost figure, as a range, labelled extrapolated
Quality, P99:   met / not met / to be measured
Stops being true when: ...
```

[Lab 04](../labs/lab04_roofline/README.md#production-scale-reading) is a filled-in example.

## Decision record

Each core Lab (09, 07, 05, 06, 10A) turns its evidence into one architecture decision. [mastery.md](mastery.md#architecture-decision) lists the
decisions and how a draft gets approved; only an approved record goes into the Lab's README. Quote the numbers from Result and Production-scale
reading instead of describing the experiment again.

```markdown
## Architecture decision
Decision:       one sentence: what to do, for which load
Goal, limits:   the business goal; quality bar, latency target, cost limit (synthetic)
Options:        baseline (what happens if nothing changes) · best alternative · others
Evidence:       <run id> · metric and value · label (one line each)
Recommendation: the choice and why it beats the best alternative
Cost, capacity: GPU hours or GPU count, as a range with its label; money only with a price snapshot
Fixed:          what stays the same in the comparison
Changed:        the one variable and its unit · baseline value → changed value
Reverses when:  the threshold, or the range still to be measured · which option wins at each end · no crossing: the range covered
Failure:        where it breaks · what must stay true · what can be recomputed, what must not be lost · expected / observed (or: reasoned, not run)
Risks, exit:    what can go wrong, how it would be noticed · what to go back to, and what to check before recovering
To be measured: missing evidence, and the part of the decision it blocks
Feeds:          chapters, appendix E (numbers), appendix F (failure)
First choice:   what the learner decided before any help
Assistant:      the evidence and the counterexample it added
Final choice:   what the learner decided in the end, and why it changed or held
```

A simulated number can support the mechanism and the direction of a choice. It cannot support a latency, a GPU count or a saving.

### Example

Every number, price and judgement here is made up, to show the form. It is not one of the five Lab decisions.

```markdown
## Architecture decision
Decision:       self-host the nightly check of image-text pairs, as long as the API costs more than about $0.000133 per pair
Goal, limits:   500,000 pairs a day, done by morning, same matching quality as the API
Options:        baseline: pay-per-use API · best alternative: self-hosted GPUs, 5% of pairs falling back to the API
Evidence:       no run · 4 pairs/s per GPU · assumption
Recommendation: self-host: about $2,040 a month against $3,000
Cost, capacity: saves about $960 a month; the $6,000 migration pays back in about 6.3 months · extrapolated from made-up prices
Fixed:          15 million pairs a month; $1,000 fixed cost a month; $0.854 per GPU hour, paid only while busy; 4 pairs/s; 5% fallback
Changed:        API price, $ per pair · 0.0002 → 0.0001; the fallback price moves with it
Reverses when:  below $0.000133 per pair (34% cheaper) the API wins; above it self-hosting wins
Failure:        a GPU dies at night · every pair is checked once by morning · results can be recomputed, the list of finished pairs must not be
                lost · reasoned, not run
Risks, exit:    the API gets cheaper, seen in the monthly price check · switch back to the API after comparing the list of finished pairs
To be measured: pairs/s and matching quality; they block the GPU count and the saving
Feeds:          16, 17, 18, appendix E, appendix F
First choice:   self-host, because the monthly bill is lower
Assistant:      at half the API price, self-hosting loses about $465 a month
Final choice:   self-host, with the price threshold as the exit condition: the saving depends on a price we do not control
```

The threshold comes from setting both bills equal: 15,000,000 × 0.95 × price = 1,000 + 15,000,000 × 0.854 ÷ (4 × 3,600).

## Metrics

"Window" is what one value covers. "Ready" means the current probes write it; the others say which lab will.

| Metric | Unit | Window | Where it comes from | Status |
| --- | --- | --- | --- | --- |
| Prefix hit | tokens | whole run | `metrics.hitTokens`, against `metrics.promptTokens` | ready (Labs 01, 03, 09) |
| Recomputed | tokens | whole run | `metrics.recomputedTokens`: tokens a request had already computed, lost to preemption and computed again | ready |
| Scheduled | tokens | whole run | `metrics.scheduledTokens` | ready |
| Preemptions, evictions | count | whole run | `metrics.preemptions`; `metrics.evictions`: cached blocks handed out again, so their prefix is lost | ready |
| Wait before first schedule | scheduler steps | per request | `metrics.waitSteps`, in the order of `requests` | ready; seconds need Lab 05 |
| Peak blocks in use, shared | blocks | peak over steps | `metrics.peak.usedBlocks`, `sharedBlocks` (more than one request) | ready |
| Unused slots in allocated blocks | tokens | peak over steps | `metrics.peak.tailSlots` | ready |
| Reuse distance | blocks | per revisit of a prefix | Lab 09 `cliff`: `reuseDistance` (mean), `withinPool` (share that fits into the pool) | ready |
| Reference counts, free queue | count, blocks | per step | `steps[].pool` and `after`: `ref`, `hashed`, `free` (Labs 03, 09) | ready |
| Rejects, wait limit, FCFS vs priority | count, steps | whole run | Lab 07; the shared trace runs FCFS only | to be measured |
| Forward time | µs | one model forward | Lab 04 `measured` | ready |
| Prefill speed | tokens/s | one model forward | prompt tokens ÷ forward time | ready (an upper bound on a server's) |
| TTFT, TPOT, end-to-end latency | ms, P50/P95/P99 | after warmup, per request | Lab 05 | to be measured |
| Goodput, failure rate | tasks/s, % | after warmup | Lab 05, with a stated deadline and quality bar; a retried task counts once | to be measured |
| Scheduler CPU time, GPU gaps | µs per step | steady state | Lab 06, with sampler, frequency and stack for flame graphs | to be measured |
| KV moved, effective bandwidth, restore time | bytes, bytes/s, ms | per transfer | Lab 10A | to be measured |
| Unreleased blocks, duplicate runs | count | after cancel, timeout or abort | Lab 10A, Cluster Ext B | to be measured |
| Paid GPU hours | GPU hours | billing period | billed time, not busy time; price needs provider, region, currency and date | to be measured |

## Lab map

The baseline is the run you compare against. Change one thing at a time and keep both run ids. Commands of planned labs work once their probe exists.

| Lab | Keep first | Feeds chapters | Figures, tables, formulas | Baseline | Repeat with | State |
| --- | --- | --- | --- | --- | --- | --- |
| 02 | KV bytes per token, blocks per memory budget | 05, 10 | formulas 2, 6 | same model, other dtype or KV heads | `./lab 02` | computed |
| 03 | hits, recompute, preemptions, evictions, waits | 05, 06 | figure 3 | same requests, larger pool | `./lab 03` | simulated |
| 04 | prefill speed, step time by batch size | 05, 07, 10, 16 | formulas 3, 5, 7 | same model, other step shape | `./lab 04 --source NAME` | measured |
| 09 | hits, evictions, shared blocks, unused slots, recompute | 02, 05, 06, 09, 10, 11, 16, 17 | formulas 3, 5; table 8 | prefix caching off; same requests | `./lab 09 --source NAME` | simulated |
| 07 | queue, preemptions, recompute, admission, wait limit | 02, 03, 06, 09, 11, 13, 16, 17 | figure 3; formula 4; table 8 | FCFS, same arrivals | `./lab 07 --source NAME` | planned, simulated |
| 05 | TTFT, TPOT, concurrency, turning point, throughput | 03, 05, 07, 09–11, 16, 17 | table 3; formulas 1, 5, 7, 9, 11 | default scheduler limits, same lengths and arrival rate | `./lab 05 --source NAME` | planned, measured |
| 06 | CPU hot spots, schedule time, CPU/GPU overlap | 04, 07, 11, 14, 16, 17 | figure 2; tables 3, 8 | synchronous scheduling, same load | `./lab 06 --source NAME` | planned, measured |
| 10A | offload, transfer, references, reclaim | 10, 13, 14, 17, 19 | figure 5; formulas 6, 7 | recompute the same prefix | `./lab 10 --source NAME` | planned |
| 08 (optional) | acceptance, draft cost, rollback | 07, 17 | table 8 | no speculation | `./lab 08 --source NAME` | planned, simulated |
| 11 | issue, minimal case, source location | all, appendix G | — | before the fix: another checkout | `VLLM_SRC=... ./lab NN --source pr-123` | alongside |
| Cluster Ext A (optional) | routing, hit rate, hot spots, simulated tail | 08, 09, 11, 17, 19 | figure 4; formulas 4, 5 | round robin, same arrivals | after Lab 09 | planned, simulated |
| Cluster Ext B (optional) | disconnects, timeouts, cancels, leftover blocks | 10, 13, 19 | figure 5; formula 6 | no injected fault | after Lab 10A | planned, simulated |

## Formulas

| # | Formula | Units |
| --- | --- | --- |
| 1 | goodput = distinct tasks that succeed within deadline and quality ÷ observed time | tasks/s |
| 2 | GPU memory = weights + KV + activations + runtime + reserved | bytes, same moment and device |
| 3 | prefill tokens saved ≈ input tokens × (new reuse − old reuse) | tokens |
| 4 | replica time = queue + prefill + decode + transfer (only the part that does not overlap) | s |
| 5 | prefill time ≈ (input − cached tokens) ÷ prefill speed | s |
| 6 | transfer time = queue + KV bytes ÷ effective bandwidth + restore | s |
| 7 | recompute time = tokens ÷ prefill speed | s |
| 9 | GPUs = ⌈tasks ÷ (tasks/s per GPU × window × available share)⌉ | GPUs |
| 11 | cost per 1,000 good tasks = 1,000 × total cost ÷ tasks done on time and to quality | currency |

GPU hours saved = tokens saved ÷ prefill speed ÷ 3,600, for a comparable load only. Gains from several optimizations overlap: compare the combined
setup with the baseline instead of adding them up.

## Limits of today's data

| Missing | What it blocks |
| --- | --- |
| Seconds for queueing, TTFT, TPOT, P99, goodput | service levels, capacity (formula 9) and cost per good task |
| Probes for Labs 07, 05, 06 and 10A | their rows above; Labs 03 and 09 cover the block, preemption and prefix cache mechanics only |
| Multi-GPU and multi-node runs | scaling factors, network bandwidth, node failure; report ranges only |
| Fault injection | recovery time; write "not rehearsed" next to any recovery design |
| Image and vision-language workloads | images/s, pairs/s and matching quality; text throughput is no substitute |
| Price snapshots and bills | every cost figure; stop at GPU hours |
