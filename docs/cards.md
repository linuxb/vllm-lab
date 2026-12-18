# 通勤图解卡片规范 · Commute card spec

通勤卡片是 Lab 的预习材料：一张卡讲一个机制，手机上 3–5 分钟读完，中文讲道理，英文句子可以跟读。卡片按批次写进 Google Doc，
图统一放在对应 Lab 的 `labs/labNN_<topic>/diagrams/` 里（见下文“图”）。

## 一张卡的固定结构

按顺序，标了“可选”的小节可以省略，其余每张卡都要有。

| # | 小节 | 内容 |
| --- | --- | --- |
| 1 | 标题 | `卡 N · 类型：主题 / Card N · Type: topic`；类型是 回顾 Review / 概念 Concept / 源码 Source / 案例 Case |
| 2 | 难度 Level · 前置 Prereq | ★ 数 + 依赖哪几张卡 |
| 3 | 开场回忆 Warm-up | 第 2 张卡起：一个关于上一张卡的问题，中英各一句，不给答案 |
| 4 | 一句话 Takeaway | 一段中文结论 + 一句英文 |
| 5 | ① 物理约束 · Physical constraint | 这个机制被什么硬约束逼出来（显存、带宽、延迟……） |
| 6 | ② 朴素做法 · Naive approach | 最直接的做法 |
| 7 | ③ 为什么不行 · Why it fails | 用量级或反例说明朴素做法的问题 |
| 8 | ④ vLLM 的做法 · vLLM's approach | 机制本身；至少一张图放在这里或 ③ |
| 9 | ⑤ 同构 · Isomorphism | 一个熟悉的系统（OS、数据库、Git……）+ 差异 + 代价 |
| 10 | 和 Lab 的关系 | 已完成的 Lab 写 `Lab NN 里你看到的 · What you saw in Lab NN`；还没做的写 `Lab NN 实验设计 · How Lab NN should test this`（场景、指标、预期） |
| 11 | 向上一步（可选） | 见下一节 |
| 12 | 源码 Source + 注释 Notes | 节选代码，标题钉死 `path:line @ commit`；注释逐条说明关键行 |
| 13 | 追问 Follow-ups | 2 个问题，答案放在第 15 节 |
| 14 | English Corner | 5 个术语（英文 — 中文 — 可选例句）+ 一句 `Say it:` |
| 15 | 答案 Answers | 回答第 13 节的追问 |
| 16 | 收尾回忆 Recall | 一个问题，中英各一句，不给答案 |

每段中文结论后面跟一句英文，用灰色斜体排版，方便跟读。

### 向上一步：放到现代推理集群里会怎样？ · Zooming out: what changes in a multi-node cluster?

集群视角只放在这一节，不要穿插进 ①–⑤，免得单机机制失焦。

- **长度**：3–5 句，不能更长。
- **只回答两个问题**：
  1. 这张卡讲的单机机制放到多实例网关或 PD 分离集群后，瓶颈或状态边界转移到了哪里？
  2. 它对应现代分布式推理架构里的哪个具体设计（例如 AIBrix、vLLM Production Stack、SGLang Router、Mooncake、DistServe、NIXL、LMCache）？
- **准确性**：讲 vLLM 源码的地方（例如 `KVConnectorBase_V1`）照样钉死 `path:line @ commit`；集群架构的推演或跨系统对照，本机没验证过的，
  写明依据（论文、RFC、官方文档链接），或者标 `⚠️ 推测`。
- 和集群没有关系的卡（比如纯粹的 tokenizer 细节）就省略这一节。

## 准确性

- 源码论断都要钉死在本地 vLLM checkout 的 commit 上：`vllm/v1/core/block_pool.py:792-810 @ f9db1756e9`。写之前在这个 commit 上核对行号。
- 没有验证过的推断就地标 `⚠️ 推测`，并在批次末尾的推测清单里汇总。
- issue、PR 的状态写日期（“2026-10-09 起 OPEN”）；它们说的文件位置和本地源码不一致时，在卡里指出来。

## 图

- 每张卡至少一张图，图里文字全部用英文。
- 字体和 Lab 页面一致：Bricolage Grotesque（正文）、Cascadia Mono（代码）、PingFang SC（中文回退）。
- 文件放在 `labs/labNN_<topic>/diagrams/`，按卡命名 `cardNN<x>_<name>`（`x` 是同一张卡里的第几张图：a、b……）：`.html` 是源文件，
  `.png` 是从它渲染出来的图。Lab 页面要用同一张图时直接引用这里，不另画一份。
- 卡片放在哪个 Lab 的目录，看它预习的是哪个 Lab；回顾卡放回它回顾的那个 Lab（例如卡 1 在 `lab01_request_life/diagrams/`）。
- Google Doc 通过固定到 commit SHA 的 raw GitHub 链接插图，所以图要先 commit 并 push。

## 批次末尾

每批卡片后面附这几节：

- **附录 A · 核对表**：卡号 · 关键断言 → 源码位置。
- **附录 B · ⚠️ 推测清单**：本批全部 `⚠️ 推测`，写明待哪个 Lab 验证。
- **附录 C · 下一批建议**：3 张卡的题目。只有最新一批保留附录 C，写下一批时删掉上一批的。

Doc 只描述最新状态：后一批推翻了前一批的推测或事实时，直接改前一批的正文和附录 B，写成现在成立的结论并注明依据的 PR 或源码位置，
不另设勘误节，也不写“本批取代……”之类的说明。每批开头写明自己的源码基准，行号只对本批有效。卡片编号跨批次连续。

## 批次索引

| 批次 | 主题 | 卡片 | vLLM commit | 图 |
| --- | --- | --- | --- | --- |
| 1 | Prefix Caching（Lab 09 预习） | 1–8 | `f9db1756e9` | `lab01`–`lab03` 各 1 张，`lab09_prefix_caching/diagrams/` 10 张 |
| 2 | Preemption、Priority 与准入（Lab 07 预习） | 9–16 | `e35ab41175` | `lab07_preemption/diagrams/` 8 张 |

批次 1 写在“向上一步”这一节出现之前，已经定稿，不为补这一节重写正文。从批次 2 起每张卡都按上面的结构写，和集群相关的卡带上“向上一步”。
