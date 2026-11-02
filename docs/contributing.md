# 贡献地图：调度器与 KV cache（2026-11-02 快照）

> 这份地图是 Lab 11 的草稿：社区在忙什么、哪里适合切入、什么样的 PR 会被合。数据来自对 `vllm-project/vllm` 的只读调研（`gh`），
> 覆盖 8/1 ~ 11/2 合并的 145 个改动过 `v1/core/sched`、`kv_cache_manager`、`kv_cache_coordinator`、`single_type_kv_cache_manager`、`block_pool`、`kv_cache_utils` 的 PR。
> 议题变化很快：动手前务必按 `../AGENTS.md` 做一遍查重。

## 1. 现在的热点

| 热点 | 代表议题 |
| --- | --- |
| 混合模型（Mamba / GDN / 滑动窗口）的 prefix caching：正确性与淘汰策略，最活跃也最容易出 bug | [#64150 可插拔淘汰策略 RFC](https://github.com/vllm-project/vllm/issues/64150) · [#53912](https://github.com/vllm-project/vllm/issues/53912)（26 条评论、约 5 个竞争 PR） · [#60533](https://github.com/vllm-project/vllm/pull/60533) |
| 投机解码 × prefix cache / KV：“EAGLE 丢块”正在被 lookahead block hash 取代 | [#61589](https://github.com/vllm-project/vllm/pull/61589)（10/26 合并） · [#64096](https://github.com/vllm-project/vllm/pull/64096) · [#64808](https://github.com/vllm-project/vllm/issues/64808) |
| KV 卸载各层（CPU / P2P / 对象存储 / 文件系统）的可靠性，最近 10 天合了约 30 个 `[KV Offload]` PR | [#63602](https://github.com/vllm-project/vllm/issues/63602) · [#33689 路线图](https://github.com/vllm-project/vllm/issues/33689) |
| 准入控制、优先级调度与抢占 | [#40004](https://github.com/vllm-project/vllm/issues/40004) · [#56758 `--max-num-active-seqs`](https://github.com/vllm-project/vllm/pull/56758) · [#64460](https://github.com/vllm-project/vllm/issues/64460) |
| KV cache 大小与布局重构、调度器清理（SIG Core Q4，见 [#61024](https://github.com/vllm-project/vllm/issues/61024)） | [#56492 可扩展 KV cache](https://github.com/vllm-project/vllm/pull/56492)（11/2 合并） · [#61183](https://github.com/vllm-project/vllm/pull/61183) · [#64401](https://github.com/vllm-project/vllm/issues/64401) |

## 2. 适合切入的地方（按新手友好度排序）

1. **[#64460](https://github.com/vllm-project/vllm/issues/64460) KV 池打满时准入不断重试，decode TPOT 涨约 2.3 倍。** 没有关联 PR；5 条评论都来自非维护者，有人在纯 CPU 上复现不出“每步约 100 ms”。
   真正待回答的问题是：慢在扫描本身，还是在抢占来回折腾？**纯 CPU 就能复现**，正好是 Lab 03 / Lab 07 的 probe 擅长的：先贡献严谨的测量（每步 `schedule()` 耗时 vs 抢占次数），再提小的策略改动。
   风险：维护者可能认为 `--max-num-active-seqs` 已经够了。难度中等；要懂 running/waiting 两个循环、`allocate_slots`、`_preempt_request`。
2. **[#57580](https://github.com/vllm-project/vllm/issues/57580) 同一步内的优先级抢占之后，Mamba align checkpoint 仍然可见。** 它是 [#43569](https://github.com/vllm-project/vllm/pull/43569)（code owner ZJY0516 的 PR，5 月起开着）和 [#56525](https://github.com/vllm-project/vllm/pull/56525) 的复现追踪器。
   有用的贡献是把它的 CPU 用例变成回归测试、在 #43569 上验证，**不是**再开一个竞争的修复。难度中高。
3. **[PR #59339](https://github.com/vllm-project/vllm/pull/59339)（修复 [#60137](https://github.com/vllm-project/vllm/issues/60137)：空闲的 streaming 会话不归还 KV 块）**：作者 sawsa307 已合过 4 个调度器 PR，9/30 起开着、只有 2 条评论。
   你在 10/7 已经在 CPU 上做了确定性复现（`../.local-vllm/lab/issue_60137/`），可以把测试结果和边界情况作为 review 评论贡献出去。难度中等。
4. **[#64150](https://github.com/vllm-project/vllm/issues/64150) 可插拔淘汰策略 RFC**：还在设计阶段，竞争 PR [#63808](https://github.com/vllm-project/vllm/pull/63808)、[#63851](https://github.com/vllm-project/vllm/pull/63851) 都没有维护者 review。适合贡献混合模型上独立的命中率 benchmark，不适合作为第一个代码 PR。需要 GPU，难度高。
5. **[#63741](https://github.com/vllm-project/vllm/issues/63741) 智能体压缩上下文会让自动 prefix caching 失效，该怎么构造 prompt**：没有 PR、没有维护者回复。归宿可以是 `docs/design/prefix_caching.md`；`docs/design/` 里至今没有调度器设计文档。
   只有带着实测例子才值得做：单薄的文档 PR 会被打上 slop 标签（见下文）。难度低到中。
6. **[#65161](https://github.com/vllm-project/vllm/issues/65161) EAGLE + OffloadingConnector 会从 CPU 加载被丢弃的最后一块**：今天刚提，可能和 #64096、已合并的 [#61961](https://github.com/vllm-project/vllm/pull/61961) 重叠，先确认。需要 GPU，难度高。

**太挤，别去：** [#40004](https://github.com/vllm-project/vllm/issues/40004)（“help wanted”，6 个开着的 PR）、[#21948](https://github.com/vllm-project/vllm/issues/21948)（“good first issue”，约 10 个 PR）、[#64853](https://github.com/vllm-project/vllm/issues/64853)、[#65131](https://github.com/vllm-project/vllm/issues/65131)（当天就有 PR）、
[#53049](https://github.com/vllm-project/vllm/issues/53049)（看着没人认领，但 #52954 早于它，#53746 已因重复自行关闭）、[#63549](https://github.com/vllm-project/vllm/issues/63549)（只涉及 Model Runner V1，Q4 计划要移除 MRV1）。

调度器 / KV cache 的 bug 通常当天或第二天就有 PR，提 issue 的人往往自己就是修复者。所以“盯新 issue 抢着修”很难，**复现、测量、review 别人的 PR** 反而是更现实的入口。

## 3. 什么样的 PR 会被合

- **新手最常见的合并形态**：很小的源码修复 + `tests/v1/core/` 里的回归测试。例如 [#62206](https://github.com/vllm-project/vllm/pull/62206)（源码 +7、测试 +16，2 天合并）、[#59103](https://github.com/vllm-project/vllm/pull/59103)（源码 +1、测试 +49）、[#52707](https://github.com/vllm-project/vllm/pull/52707)、[#60306](https://github.com/vllm-project/vllm/pull/60306)。
- 性能 PR 都带实测数字（[#61724](https://github.com/vllm-project/vllm/pull/61724)）。大的重构来自成员，或者是编号的系列 PR（比如 LucasWilkinson 的 KV cache 布局 4/N~6/N）。
- 从创建到合并的中位数 7 天（25% 分位 1 天，75% 分位 13 天），这只统计了已合并的，真实等待更长：带 `scheduler` 标签的开着的 PR 有 443 个，`kv-cache-manager` 340 个，抽样中约九成还没有维护者 review。

**会被拒的：** 仓库有 `closed-as-slop` 标签（“被判定为低质量、由 agent 生成的 PR”），9/8 一次性关了十几个琐碎的文档 PR；只评论“能分配给我吗”却不交 PR；在已有多个 PR 的 issue 上再堆一个；范围超出维护者想要的方向。
查重不能只看 issue 的关联 PR，还要按关键词搜 PR（#53746 就是这样才发现自己重复了）。

## 4. 谁在 review

- 合并 PR 的批准次数：njhill（41 次批准、28 次合并）、ivanium 16、ZJY0516 16、LucasWilkinson 15、Isotr0py 9、yewentao256 6、WoosukKwon / benchislett / MatthewBonanni / gty111 各 5。
- `vllm/v1/core` 的 CODEOWNERS：WoosukKwon、robertgshaw2-redhat、njhill、ywang96、alexm-redhat、heheda12345、ApostaC、orozery、ivanium、ZJY0516。

## 5. 建议的节奏

1. 先把 Lab 01~03 吃透，再做 Lab 07（抢占与准入）：它的 probe 直接拿来测 #64460。
2. 第一个对外贡献选“review + 复现”：在 PR #59339 上贴 CPU 复现结果，或在 #64460 下贴测量数据。草稿先放在本仓库，**发出去之前一定自己读一遍、自己确认**。
3. 第一个代码 PR 选“小修复 + 回归测试”的形态，PR 描述里按 `../AGENTS.md` 写清：为什么不重复、跑了哪些测试、声明用了 AI 辅助。
