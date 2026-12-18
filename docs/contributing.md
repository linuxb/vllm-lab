# Contribution map: scheduler and KV cache

> The draft for Lab 11: what the community is busy with, where to step in, and which PRs get merged. The data comes from a read-only survey
> of `vllm-project/vllm` with `gh`. Merge statistics (sections 3 and 4) cover the 145 PRs merged from 2026-08-01 to 2026-11-02 that touched
> `v1/core/sched`, `kv_cache_manager`, `kv_cache_coordinator`, `single_type_kv_cache_manager`, `block_pool` or `kv_cache_utils`;
> issue and PR states are as of 2026-12-19.
> Topics move fast: check for duplicates as `../AGENTS.md` describes before starting anything.

## 1. Hot areas

| Area | Representative threads |
| --- | --- |
| Prefix caching for hybrid models (Mamba / GDN / sliding window): correctness and eviction; the busiest area and the most bug-prone | [#64150 pluggable eviction RFC](https://github.com/vllm-project/vllm/issues/64150) (open) · [#53912](https://github.com/vllm-project/vllm/issues/53912) (reopened, 26 comments) · [#60533](https://github.com/vllm-project/vllm/pull/60533) (merged 2026-10-08) |
| Speculative decoding × prefix cache / KV: "EAGLE drops a block" is replaced by lookahead block hashes | [#61589](https://github.com/vllm-project/vllm/pull/61589) (merged 2026-10-26) · [#64096](https://github.com/vllm-project/vllm/pull/64096) (merged 2026-11-03) · [#64808](https://github.com/vllm-project/vllm/issues/64808) (open; [#65263](https://github.com/vllm-project/vllm/pull/65263) merged, 3 more open PRs) |
| Reliability of each KV offload tier (CPU / P2P / object store / file system); dozens of `[KV Offload]` PRs merge every month | [#63602](https://github.com/vllm-project/vllm/issues/63602) (open) · [#33689 roadmap](https://github.com/vllm-project/vllm/issues/33689) (open) |
| Admission control, priority scheduling and preemption | [#40004](https://github.com/vllm-project/vllm/issues/40004) (open) · [#56758 `--max-num-active-seqs`](https://github.com/vllm-project/vllm/pull/56758) (merged 2026-09-17) · [#64460](https://github.com/vllm-project/vllm/issues/64460) (open) |
| KV cache sizing and layout refactor, scheduler cleanup (SIG Core Q4, see [#61024](https://github.com/vllm-project/vllm/issues/61024)) | [#56492 extensible KV cache](https://github.com/vllm-project/vllm/pull/56492) (merged 2026-11-02) · [#61183](https://github.com/vllm-project/vllm/pull/61183) (merged 2026-10-13) · [#64401](https://github.com/vllm-project/vllm/issues/64401) (open RFC) · Model Runner V1 removed by [#63373](https://github.com/vllm-project/vllm/pull/63373) |

## 2. Where to step in (friendliest first)

1. **[PR #59339](https://github.com/vllm-project/vllm/pull/59339) (fixes [#60137](https://github.com/vllm-project/vllm/issues/60137): idle streaming sessions do not
   return KV blocks).** The author, sawsa307, has merged 4 scheduler PRs. Still open with no maintainer review, and it has merge conflicts
   with `main`. One user confirmed the fix on an RTX 5090 with Voxtral Realtime; nobody has posted a CPU reproduction or edge cases yet.
   A deterministic CPU reproduction exists in `../.local-vllm/lab/issue_60137/`, with a review draft beside it: rebase locally, re-run,
   then post it as a review comment. Medium difficulty.
2. **[#57580](https://github.com/vllm-project/vllm/issues/57580) A Mamba align checkpoint stays visible after a same-step priority preemption.** It is the
   reproduction tracker for [#43569](https://github.com/vllm-project/vllm/pull/43569) (a PR by code owner ZJY0516, open since May, with merge
   conflicts) and [#56525](https://github.com/vllm-project/vllm/pull/56525). Someone said in September they were writing a fix, but no PR has
   appeared; apex-mochen posted a CPU fuzzer reproduction on #43569 that also hits sync scheduling. The useful contribution is turning the
   CPU case into a regression test and verifying it on #43569, **not** another competing fix. Medium-high difficulty.
3. **[#64460](https://github.com/vllm-project/vllm/issues/64460) Admission keeps retrying when the KV pool is full; decode TPOT rises about 2.3×.** It now has an open
   PR, [#66680](https://github.com/vllm-project/vllm/pull/66680) (opt-in lifecycle-aware admission, +293 lines, no maintainer review), and a
   contributor traced the cause to the admission gate counting only prompt length, not `max_tokens`. A second fix would be a duplicate;
   what is still missing is careful CPU measurements of #66680 (`schedule()` time per step, preemption count, recomputed tokens), which is
   what the Lab 03 / Lab 07 probes are good at. Medium difficulty.
4. **[#64150](https://github.com/vllm-project/vllm/issues/64150) Pluggable eviction RFC**: still in design. [#63808](https://github.com/vllm-project/vllm/pull/63808) was closed
   unmerged; [#63851](https://github.com/vllm-project/vllm/pull/63851) by code owner ivanium is open and mergeable; two new opt-in PRs,
   [#74694](https://github.com/vllm-project/vllm/pull/74694) and [#74749](https://github.com/vllm-project/vllm/pull/74749) (+5314 lines), arrived on 2026-12-15.
   A good place for an independent hit-rate benchmark across these approaches, not for a first code PR. Needs a GPU; high difficulty.

**Too crowded, stay away:** [#40004](https://github.com/vllm-project/vllm/issues/40004) ("help wanted", 4 open PRs, 3 more closed),
[#21948](https://github.com/vllm-project/vllm/issues/21948) ("good first issue", 5 open PRs, 5 more closed),
[#64853](https://github.com/vllm-project/vllm/issues/64853) (2 PRs on the same day),
[#65161](https://github.com/vllm-project/vllm/issues/65161) (EAGLE + OffloadingConnector; [#66542](https://github.com/vllm-project/vllm/pull/66542) and the benchmark
[#73799](https://github.com/vllm-project/vllm/pull/73799)), [#53049](https://github.com/vllm-project/vllm/issues/53049) (looks unclaimed, but #52954 predates it and #53746
closed itself as a duplicate).

Scheduler and KV cache bugs usually get a PR the same day or the next, often from the person who filed the issue. Racing to fix new
issues rarely works; **reproducing, measuring and reviewing other people's PRs** is the more realistic way in.

## 3. Which PRs get merged

- **The most common merged shape for newcomers**: a very small source fix + a regression test in `tests/v1/core/`. For example
  [#62206](https://github.com/vllm-project/vllm/pull/62206) (source +7, tests +16, merged in 2 days), [#59103](https://github.com/vllm-project/vllm/pull/59103)
  (source +1, tests +49), [#52707](https://github.com/vllm-project/vllm/pull/52707), [#60306](https://github.com/vllm-project/vllm/pull/60306).
- Docs PRs backed by real measurements do get merged: [#66683](https://github.com/vllm-project/vllm/pull/66683) turned the agent-compaction
  prefix-cache report [#63741](https://github.com/vllm-project/vllm/issues/63741) into docs and merged in 9 days.
- Performance PRs carry measured numbers ([#61724](https://github.com/vllm-project/vllm/pull/61724)). Large refactors come from members or as
  numbered series (for example LucasWilkinson's KV cache layout 4/N–6/N).
- Median time from opening to merge is 7 days (p25 1 day, p75 13 days), counting merged PRs only; real waits are longer: 660 open PRs carry
  the `scheduler` label (629 of them with no review at all) and 487 carry `kv-cache-manager`.

**What gets rejected:** the repo has a `closed-as-slop` label ("judged to be a low-quality, agent-generated PR"), already on 154 PRs.
Also rejected: commenting "can I take this?" without sending a PR, piling one more PR onto an issue that already has several, and scope
beyond what maintainers want. Checking for duplicates means searching PRs by keyword, not just the issue's linked PRs (that is how #53746
found it was a duplicate).

## 4. Who reviews

- Approvals on merged PRs: njhill (41 approvals, 28 merges), ivanium 16, ZJY0516 16, LucasWilkinson 15, Isotr0py 9, yewentao256 6,
  WoosukKwon / benchislett / MatthewBonanni / gty111 5 each.
- CODEOWNERS of `vllm/v1/core`: WoosukKwon, robertgshaw2-redhat, njhill, ywang96, alexm-redhat, heheda12345, ApostaC, orozery, ivanium,
  ZJY0516.

## 5. Suggested pace

1. Know Labs 01–03 well, then do Lab 07 (preemption and admission): its probe measures #64460 and PR #66680 directly.
2. Make the first public contribution a review plus a reproduction: post the CPU reproduction on PR #59339, or measurements of PR #66680
   under #64460. Draft it in this repo first, and **read and confirm it yourself before posting**.
3. Make the first code PR the "small fix + regression test" shape, and write the description as `../AGENTS.md` asks: why it is not a
   duplicate, which tests ran, and a note that AI assistance was used.
