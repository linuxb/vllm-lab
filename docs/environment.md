# 运行环境与算力建议

## 现在：Apple M2 Max（64 GB）就够

这套 lab 的 probe 不加载模型权重，只驱动 vLLM 的纯 Python 部分：`Scheduler`、`KVCacheManager` / `BlockPool`、tokenizer、各种 config 和 KV 规划函数。
它们是确定性的，在 CPU 上一步只要几毫秒，断点随便打，比在 GPU 上更好观察。

前提（`./lab env` 会逐项检查）：

- 上一层目录是 vLLM 源码，`.venv` 里 editable 安装了 vLLM（Python 3.12，按 `../AGENTS.md` 用 `uv`）；
- HF 缓存里有 `facebook/opt-125m`（config + tokenizer）、`Qwen/Qwen3-0.6B`、`Qwen/Qwen1.5-7B`（只要 config）：probe 用 `HF_HUB_OFFLINE=1` 运行；
- Node.js ≥ 20（交互页面）。

已知限制：源码树里的 `vllm/_C.abi3.so` 等原生库是之前在 Linux VM 里编译的，macOS 上加载不了。调度器 / KV cache 的 Python 代码和单测不受影响，但本机跑不了真正的模型服务（`vllm serve`）。

| 部分 | 本机能做什么 |
| --- | --- |
| 第一部分 心智模型（Lab 01~03） | 全部 |
| 第三部分 调度器深挖（Lab 07~08） | 全部：抢占、优先级、准入、投机解码的调度逻辑都是 CPU 上的 Python |
| 第四部分 KV cache 深挖（Lab 09~10） | 大部分：hash 链、淘汰、混合模型的多组 KV 都能在 CPU 上驱动；KV 卸载的真实带宽要 GPU |
| 第二部分 吞吐与延迟（Lab 04~06） | 只能做模型和估算；真实的 TTFT / TPOT / 吞吐、CUDA Graph、FlashAttention 需要 NVIDIA GPU |

## 到第二部分：申请一台单卡 GPU 机器

**建议：1 × NVIDIA L4 24GB（或 A10G 24GB），Ubuntu 22.04+，CUDA 12.x，磁盘 ≥ 100 GB。**

- 足够跑 Qwen3-0.6B ~ 8B（bf16 的 8B 模型权重约 15 GiB，剩下的给 KV）：`vllm serve` + `vllm bench serve` 量真实的 TTFT / TPOT / 吞吐曲线，`--profile` 看 CUDA Graph 与调度重叠；
- 用预编译 wheel 安装（`VLLM_USE_PRECOMPILED=1 uv pip install -e .`），不用自己编 CUDA kernel；
- 和本机的 lab 共用同一份 probe：在 GPU 机器上 clone vLLM 和本仓库，`./lab NN` 写出的 JSON 拷回本机即可在页面上对比。

**可选：按小时租 1 × H100 80GB**，只在想看高带宽 / 高算力下的拐点、fp8 KV cache、FlashAttention 3 时用。

**暂时不需要多卡。** 张量并行、流水并行、PD 分离（prefill / decode 分机器）放到最后，需要时再申请 2~4 卡的机器。

## 两种常见问题

- `import vllm` 时 Python 崩溃（macOS 弹窗）：检查 `uv pip list | grep -E "tvm|xgrammar"`，`apache-tvm-ffi` 要和 `requirements/cuda.txt` 的版本一致。
- probe 很慢或卡住：确认 `HF_HUB_OFFLINE=1`（probe 默认设置），否则每次建 config 都会访问 HF Hub。
