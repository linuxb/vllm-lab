"""Lab 02: where the GPU memory goes, sized by vLLM's own classes.

For each model we read its architecture through vLLM's ModelConfig (local cached configs) or
from public config values, then ask vLLM's AttentionSpec for the KV page size and
the KV cache planner for the number of KV blocks a memory budget buys. No weights are loaded.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "common"))

from vlab import parse_args, setup, write  # noqa: E402

setup()

import torch  # noqa: E402

from vllm.config import CacheConfig, ModelConfig, ParallelConfig, VllmConfig  # noqa: E402
from vllm.v1.core.kv_cache_planning import get_kv_cache_config_from_groups, get_kv_cache_groups  # noqa: E402
from vllm.v1.core.single_type_kv_cache_manager import FullAttentionManager  # noqa: E402
from vllm.v1.kv_cache_interface import AttentionSpec  # noqa: E402

BLOCK = 16
GiB = 1 << 30

LOCAL = ["facebook/opt-125m", "Qwen/Qwen3-0.6B", "Qwen/Qwen1.5-7B"]
# Values copied from each model's public config.json (not cached on this machine).
PUBLIC = [
    dict(name="meta-llama/Llama-3.1-8B", layers=32, hidden=4096, heads=32, kv=8, hd=128, inter=14336, vocab=128256, tied=False, ctx=131072),
    dict(name="Qwen/Qwen3-8B", layers=36, hidden=4096, heads=32, kv=8, hd=128, inter=12288, vocab=151936, tied=False, ctx=40960),
    dict(name="Qwen/Qwen3-32B", layers=64, hidden=5120, heads=64, kv=8, hd=128, inter=25600, vocab=151936, tied=False, ctx=40960),
    dict(name="meta-llama/Llama-3.1-70B", layers=80, hidden=8192, heads=64, kv=8, hd=128, inter=28672, vocab=128256, tied=False, ctx=131072),
]


def params(m: dict) -> int:
    attn = m["hidden"] * m["heads"] * m["hd"] * 2 + m["hidden"] * m["kv"] * m["hd"] * 2
    mlp = (3 if m["gated"] else 2) * m["hidden"] * m["inter"]
    embed = m["vocab"] * m["hidden"] * (1 if m["tied"] else 2)
    return m["layers"] * (attn + mlp) + embed


def from_local(name: str) -> dict:
    mc = ModelConfig(model=name, skip_tokenizer_init=True, dtype="bfloat16")
    pc = ParallelConfig()
    hf = mc.hf_text_config
    return dict(
        name=name,
        source="local config.json via vLLM ModelConfig",
        layers=mc.get_num_layers(pc),
        hidden=hf.hidden_size,
        heads=hf.num_attention_heads,
        kv=mc.get_num_kv_heads(pc),
        hd=mc.get_head_size(),
        inter=getattr(hf, "intermediate_size", None) or hf.ffn_dim,
        vocab=hf.vocab_size,
        tied=bool(getattr(hf, "tie_word_embeddings", False)),
        ctx=mc.max_model_len,
        gated=hf.model_type != "opt",
        config=mc,
    )


def describe(m: dict) -> dict:
    spec = AttentionSpec(block_size=BLOCK, num_kv_heads=m["kv"], head_size=m["hd"], dtype=torch.bfloat16)
    out = {k: v for k, v in m.items() if k != "config"}
    out["params"] = params(m)
    out["pageBytes"] = spec.page_size_bytes  # one block of one layer: 2 (K,V) x 16 x kv x hd x 2 bytes
    out["kvBytesPerToken"] = spec.page_size_bytes // BLOCK * m["layers"]
    if "config" in m:
        # The same planning path the engine takes after profiling: one spec per attention layer -> groups -> blocks.
        vc = VllmConfig(model_config=m["config"], cache_config=CacheConfig(block_size=BLOCK))
        vc.cache_config.kv_cache_layout = "LBNHC"  # normally resolved by the engine core from the attention backends (NHD)
        layers = {f"model.layers.{i}.self_attn.attn": FullAttentionManager.layer_config(spec) for i in range(m["layers"])}
        groups = get_kv_cache_groups(vc, layers)
        # plan_kv_cache() sizes the pool the same way: place one block, read its bytes, divide the memory by it.
        # It is not called here because it also rejects a budget that cannot hold one full-context request.
        (block_bytes,) = {t.size for t in get_kv_cache_config_from_groups(vc, groups, 1).kv_cache_tensors}
        out["vllmBlocksFor16GiB"] = 16 * GiB // block_bytes
    return out


def main() -> None:
    args = parse_args(__doc__)
    models = [describe(from_local(n)) for n in LOCAL]
    models += [describe({**m, "gated": True, "source": "public config.json values"}) for m in PUBLIC]
    for m in models:
        print(
            f"{m['name']:28s} {m['params'] / 1e9:6.2f}B  layers={m['layers']:3d} kv_heads={m['kv']:2d} head_dim={m['hd']:3d}"
            f"  KV/token={m['kvBytesPerToken'] / 1024:6.0f} KiB" + (f"  blocks@16GiB={m['vllmBlocksFor16GiB']}" if "vllmBlocksFor16GiB" in m else "")
        )
    write(
        args.json,
        {"blockSize": BLOCK, "models": models},
        evidence={"blockSize": "computed", "models": "computed"},
        inputs="model configs (local cache and public values in probe.py)",
        dtype="bfloat16",
        units="bytes and blocks",
    )


if __name__ == "__main__":
    main()
