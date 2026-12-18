# Contribution map: scheduler and KV cache

> The draft for Lab 11: what the community is busy with, where to step in, and which PRs get merged. The data comes from a read-only survey
> of `vllm-project/vllm` with `gh`, as of 2026-11-02: the 145 PRs merged from 2026-08-01 to 2026-11-02 that touched `v1/core/sched`,
> `kv_cache_manager`, `kv_cache_coordinator`, `single_type_kv_cache_manager`, `block_pool` or `kv_cache_utils`.
> Topics move fast: check for duplicates as `../AGENTS.md` describes before starting anything.

## 1. Hot areas

| Area | Representative threads |
| --- | --- |
| Prefix caching for hybrid models (Mamba / GDN / sliding window): correctness and eviction; the busiest area and the most bug-prone | [#64150 pluggable eviction RFC](https://github.com/vllm-project/vllm/issues/64150) · [#53912](https://github.com/vllm-project/vllm/issues/53912) (26 comments, about 5 competing PRs) · [#60533](https://github.com/vllm-project/vllm/pull/60533) |
| Speculative decoding × prefix cache / KV: "EAGLE drops a block" is being replaced by lookahead block hashes | [#61589](https://github.com/vllm-project/vllm/pull/61589) (merged 2026-10-26) · [#64096](https://github.com/vllm-project/vllm/pull/64096) · [#64808](https://github.com/vllm-project/vllm/issues/64808) |
| Reliability of each KV offload tier (CPU / P2P / object store / file system); about 30 `[KV Offload]` PRs merged in the 10 days before 2026-11-02 | [#63602](https://github.com/vllm-project/vllm/issues/63602) · [#33689 roadmap](https://github.com/vllm-project/vllm/issues/33689) |
| Admission control, priority scheduling and preemption | [#40004](https://github.com/vllm-project/vllm/issues/40004) · [#56758 `--max-num-active-seqs`](https://github.com/vllm-project/vllm/pull/56758) · [#64460](https://github.com/vllm-project/vllm/issues/64460) |
| KV cache sizing and layout refactor, scheduler cleanup (SIG Core Q4, see [#61024](https://github.com/vllm-project/vllm/issues/61024)) | [#56492 extensible KV cache](https://github.com/vllm-project/vllm/pull/56492) (merged 2026-11-02) · [#61183](https://github.com/vllm-project/vllm/pull/61183) · [#64401](https://github.com/vllm-project/vllm/issues/64401) |

## 2. Where to step in (friendliest first)

1. **[#64460](https://github.com/vllm-project/vllm/issues/64460) Admission keeps retrying when the KV pool is full; decode TPOT rises about 2.3×.** No linked PR;
   all 5 comments are from non-maintainers, and one could not reproduce "about 100 ms per step" on CPU only. The open question is whether the
   time goes into the scan itself or into preemption churn. **It reproduces on CPU**, which is what the Lab 03 / Lab 07 probes are good at:
   contribute careful measurements first (`schedule()` time per step vs preemption count), then a small policy change.
   Risk: maintainers may consider `--max-num-active-seqs` enough. Medium difficulty; needs the running and waiting loops, `allocate_slots`
   and `_preempt_request`.
2. **[#57580](https://github.com/vllm-project/vllm/issues/57580) A Mamba align checkpoint stays visible after a same-step priority preemption.** It is the
   reproduction tracker for [#43569](https://github.com/vllm-project/vllm/pull/43569) (a PR by code owner ZJY0516, open since May) and
   [#56525](https://github.com/vllm-project/vllm/pull/56525). The useful contribution is turning its CPU case into a regression test and
   verifying it on #43569, **not** another competing fix. Medium-high difficulty.
3. **[PR #59339](https://github.com/vllm-project/vllm/pull/59339) (fixes [#60137](https://github.com/vllm-project/vllm/issues/60137): idle streaming sessions do not
   return KV blocks)**: the author, sawsa307, has merged 4 scheduler PRs; open since 2026-09-30 with only 2 comments. A deterministic CPU
   reproduction exists in `../.local-vllm/lab/issue_60137/`; its results and edge cases can go in as a review comment. Medium difficulty.
4. **[#64150](https://github.com/vllm-project/vllm/issues/64150) Pluggable eviction RFC**: still in design; the competing PRs
   [#63808](https://github.com/vllm-project/vllm/pull/63808) and [#63851](https://github.com/vllm-project/vllm/pull/63851) have no maintainer review.
   A good place for an independent hit-rate benchmark on hybrid models, not for a first code PR. Needs a GPU; high difficulty.
5. **[#63741](https://github.com/vllm-project/vllm/issues/63741) How to build prompts when agent context compaction breaks automatic prefix caching**: no PR, no
   maintainer reply. It could land in `docs/design/prefix_caching.md`; `docs/design/` has no scheduler design doc. Worth doing only with
   measured examples: a thin docs PR gets the slop label (see below). Low to medium difficulty.
6. **[#65161](https://github.com/vllm-project/vllm/issues/65161) EAGLE + OffloadingConnector loads the dropped last block from CPU**: opened on 2026-11-02; it may
   overlap #64096 and the merged [#61961](https://github.com/vllm-project/vllm/pull/61961), so confirm first. Needs a GPU; high difficulty.

**Too crowded, stay away:** [#40004](https://github.com/vllm-project/vllm/issues/40004) ("help wanted", 6 open PRs),
[#21948](https://github.com/vllm-project/vllm/issues/21948) ("good first issue", about 10 PRs), [#64853](https://github.com/vllm-project/vllm/issues/64853),
[#65131](https://github.com/vllm-project/vllm/issues/65131) (PRs on the same day), [#53049](https://github.com/vllm-project/vllm/issues/53049) (looks unclaimed, but
#52954 predates it and #53746 closed itself as a duplicate), [#63549](https://github.com/vllm-project/vllm/issues/63549) (Model Runner V1 only, which the
Q4 plan removes).

Scheduler and KV cache bugs usually get a PR the same day or the next, often from the person who filed the issue. Racing to fix new
issues rarely works; **reproducing, measuring and reviewing other people's PRs** is the more realistic way in.

## 3. Which PRs get merged

- **The most common merged shape for newcomers**: a very small source fix + a regression test in `tests/v1/core/`. For example
  [#62206](https://github.com/vllm-project/vllm/pull/62206) (source +7, tests +16, merged in 2 days), [#59103](https://github.com/vllm-project/vllm/pull/59103)
  (source +1, tests +49), [#52707](https://github.com/vllm-project/vllm/pull/52707), [#60306](https://github.com/vllm-project/vllm/pull/60306).
- Performance PRs carry measured numbers ([#61724](https://github.com/vllm-project/vllm/pull/61724)). Large refactors come from members or as
  numbered series (for example LucasWilkinson's KV cache layout 4/N–6/N).
- Median time from opening to merge is 7 days (p25 1 day, p75 13 days), counting merged PRs only; real waits are longer: 443 open PRs carry
  the `scheduler` label and 340 carry `kv-cache-manager`, and about nine in ten of a sample had no maintainer review.

**What gets rejected:** the repo has a `closed-as-slop` label ("judged to be a low-quality, agent-generated PR"); on 2026-09-08 a dozen trivial
docs PRs were closed at once. Also rejected: commenting "can I take this?" without sending a PR, piling one more PR onto an issue that
already has several, and scope beyond what maintainers want. Checking for duplicates means searching PRs by keyword, not just the
issue's linked PRs (that is how #53746 found it was a duplicate).

## 4. Who reviews

- Approvals on merged PRs: njhill (41 approvals, 28 merges), ivanium 16, ZJY0516 16, LucasWilkinson 15, Isotr0py 9, yewentao256 6,
  WoosukKwon / benchislett / MatthewBonanni / gty111 5 each.
- CODEOWNERS of `vllm/v1/core`: WoosukKwon, robertgshaw2-redhat, njhill, ywang96, alexm-redhat, heheda12345, ApostaC, orozery, ivanium,
  ZJY0516.

## 5. Suggested pace

1. Know Labs 01–03 well, then do Lab 07 (preemption and admission): its probe measures #64460 directly.
2. Make the first public contribution a review plus a reproduction: post the CPU reproduction on PR #59339, or measurements under #64460.
   Draft it in this repo first, and **read and confirm it yourself before posting**.
3. Make the first code PR the "small fix + regression test" shape, and write the description as `../AGENTS.md` asks: why it is not a
   duplicate, which tests ran, and a note that AI assistance was used.
