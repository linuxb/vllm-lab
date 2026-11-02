# Lab01 · 一个请求的一生

> 文字 → token id → 引擎循环里一步步被调度 → 一个 token 一个 token 流回来；顺便搞懂 TTFT 和 TPOT。

## 你会看到什么

1. **一张地图**：API 服务进程（AsyncLLM）、EngineCore 进程（调度 + 记账的忙循环）、GPU Worker 三个角色，请求在它们之间怎么走一圈。点任意方块看它在干什么、源码在哪。
2. **分词**：vLLM 为 `facebook/opt-125m` 加载的真实 tokenizer 怎样切 “The capital of France is”，以及为什么中文更费 token。
3. **引擎循环**：我们的请求 Q 和两个邻居（一篇 700 token 的长文档 N1、一个稍后到达的短对话 N2）被真实的 v1 `Scheduler` 一步步调度。Q 第 1 步到达，却因为 N1 的 prefill 占满了 256 的预算，排队一步。
4. **流式输出**：同一个 tokenizer 把采样出的 id 增量地解码回文字；再用一个可调的玩具耗时模型，把“步”换成毫秒，看 TTFT、TPOT、吞吐分别是什么。

## 运行

```bash
./lab 01          # 重跑 probe，写 build/lab01.json，页面自动换成你的数据
./lab serve       # http://127.0.0.1:8766/lab/01
```

probe 只伪造了模型 forward（按剧本“采样”一段续写），分词器、Request、Scheduler、KVCacheManager 都是 vLLM 自己的代码。

## 去源码里看

| 位置 | 是什么 |
| --- | --- |
| `vllm/v1/engine/async_llm.py` `generate()` | API server 调用的入口，返回异步生成器 |
| `vllm/v1/engine/input_processor.py` `process_inputs()` | 校验、补默认值、打包 `EngineCoreRequest` |
| `vllm/v1/engine/core.py` `step()` / `run_busy_loop()` | 调度 → 执行 → 记账 的忙循环 |
| `vllm/v1/core/sched/scheduler.py` `schedule()` / `update_from_output()` | 这一步排谁 / 拿到新 token 之后记账 |
| `vllm/v1/engine/output_processor.py` `process_outputs()` | 增量 detokenize、stop 判断、统计 |

## 想一想

- Q 只有 6 个 token，却等了一整步。如果把 `--long-prefill-token-threshold` 设成 128，第 1 步会发生什么？（Lab 05 会真的扫一遍。）
- 为什么 vLLM 要把 API 服务和 EngineCore 放在不同进程里？如果放在一起，分词、HTTP 处理会怎样影响 GPU 的利用率？
