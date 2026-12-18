# Commute card spec

Commute cards are the reading before a Lab: one card explains one mechanism and takes 3–5 minutes on a phone. The reasoning is in Chinese,
with English lines to read aloud. Cards are written into a Google Doc in batches; diagrams live in the matching Lab's
`labs/labNN_<topic>/diagrams/` (see [Diagrams](#diagrams)).

## Card structure

In this order. Sections marked optional may be left out; every card has all the others.

| # | Section | Content |
| --- | --- | --- |
| 1 | Title | `卡 N · 类型：主题 / Card N · Type: topic`; the type is 回顾 Review / 概念 Concept / 源码 Source / 案例 Case |
| 2 | 难度 Level · 前置 Prereq | Number of ★ + the cards it builds on |
| 3 | 开场回忆 Warm-up | From card 2 on: one question about the previous card, one line in Chinese and one in English, no answer |
| 4 | 一句话 Takeaway | A Chinese conclusion + one English line |
| 5 | ① 物理约束 · Physical constraint | The hard limit that forces the mechanism (memory, bandwidth, latency…) |
| 6 | ② 朴素做法 · Naive approach | The most direct way to do it |
| 7 | ③ 为什么不行 · Why it fails | Magnitudes or a counterexample that break the naive approach |
| 8 | ④ vLLM 的做法 · vLLM's approach | The mechanism itself; at least one diagram goes here or in ③ |
| 9 | ⑤ 同构 · Isomorphism | A familiar system (OS, database, Git…) + how it differs + what it costs |
| 10 | Link to the Lab | For a finished Lab: `Lab NN 里你看到的 · What you saw in Lab NN`; for one not done yet: `Lab NN 实验设计 · How Lab NN should test this` (scenario, metrics, expected result) |
| 11 | Zooming out (optional) | See the next section |
| 12 | 源码 Source + 注释 Notes | A code excerpt whose heading pins `path:line @ commit`; notes explain the key lines one by one |
| 13 | 追问 Follow-ups | 2 questions, answered in section 15 |
| 14 | English Corner | 5 terms (English — Chinese — optional example sentence) + one `Say it:` line |
| 15 | 答案 Answers | Answers to the follow-ups in section 13 |
| 16 | 收尾回忆 Recall | One question, one line in Chinese and one in English, no answer |

Each Chinese conclusion is followed by one English line, set in grey italics for reading aloud.

### 向上一步 · Zooming out: what changes in a multi-node cluster?

The cluster view lives only in this section, never inside ①–⑤, so the single-engine mechanism stays in focus.

- **Length**: 3–5 sentences, no more.
- **It answers two questions only**:
  1. Once this single-engine mechanism sits behind a multi-instance gateway or in a prefill/decode split cluster, where does the bottleneck or
     the state boundary move?
  2. Which concrete design in modern distributed inference does it map to (for example AIBrix, vLLM Production Stack, SGLang Router,
     Mooncake, DistServe, NIXL, LMCache)?
- **Accuracy**: claims about vLLM source (for example `KVConnectorBase_V1`) still pin `path:line @ commit`. Reasoning about cluster
  architecture or comparisons across systems that were not verified on this machine name their source (paper, RFC, official docs link) or
  are marked `⚠️ 推测`.
- Cards with no cluster angle (pure tokenizer details, say) leave this section out.

## Accuracy

- Every source claim pins a commit of the local vLLM checkout: `vllm/v1/core/block_pool.py:792-810 @ f9db1756e9`. Check line numbers at
  that commit before writing.
- An unverified inference is marked `⚠️ 推测` where it appears and collected in the batch's speculation list.
- Issue and PR states carry a date ("OPEN since 2026-10-09"); when they cite file locations that differ from the local source, the card
  says so.

## Diagrams

- At least one diagram per card; all text in diagrams is English.
- Fonts match the Lab pages: Bricolage Grotesque (body), Cascadia Mono (code), PingFang SC (Chinese fallback).
- Files go in `labs/labNN_<topic>/diagrams/`, named per card `cardNN<x>_<name>` (`x` is the diagram's letter within the card: a, b…):
  `.html` is the source, `.png` is rendered from it. A Lab page that needs the same diagram links to this file instead of drawing its own.
- A card's directory is the Lab it prepares for; a review card goes back to the Lab it reviews (card 1 is in `lab01_request_life/diagrams/`).
- The Google Doc inserts diagrams through raw GitHub links pinned to a commit SHA, so diagrams are committed and pushed first.

## End of a batch

Each batch ends with:

- **附录 A · 核对表 / Appendix A · Fact-check table**: card · key claim → source location.
- **附录 B · ⚠️ 推测清单 / Appendix B · Speculation list**: every `⚠️ 推测` in the batch and the Lab that will verify it.
- **附录 C · 下一批建议 / Appendix C · Next batch**: titles for 3 cards. Only the latest batch keeps Appendix C; writing the next batch
  removes the previous one.

The Doc describes the current state only. When a later batch overturns a guess or a fact in an earlier one, the earlier batch's text and
Appendix B are rewritten to the conclusion that now holds, citing the PR or source location; there is no separate corrections section and no
"this batch replaces…" note. Each batch states its own source pin at the top, and its line numbers hold only for that batch. Card numbers
continue across batches.

## Batches

| Batch | Topic | Cards | vLLM commit | Diagrams |
| --- | --- | --- | --- | --- |
| 1 | Prefix caching (Lab 09 prep) | 1–8 | `f9db1756e9` | 1 each in `lab01`–`lab03`, 10 in `lab09_prefix_caching/diagrams/` |
| 2 | Preemption, priority and admission (Lab 07 prep) | 9–16 | `e35ab41175` | 8 in `lab07_preemption/diagrams/` |

Batch 1 has no Zooming out sections. From batch 2 on every card follows the structure above, and cards with a cluster angle include Zooming
out.
