"""Lab 04: the roofline of one forward step.

For every step shape (a prefill of T tokens, B decodes, decodes plus a prefill chunk) we count the math
(FLOPs) and the memory traffic (bytes) it needs, from each model's shape read through vLLM's ModelConfig.
On a CUDA machine we also measure this GPU's own roofs (a big bf16 matmul, a big copy) and time the real
model forward of the same shapes with `vllm bench forward` (dummy weights, one CUDA graph per shape).
"""

import json
import os
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "common"))

from vlab import machine, parse_args, setup, write  # noqa: E402

setup()

from vllm.config import ModelConfig, ParallelConfig  # noqa: E402

MODELS = ["Qwen/Qwen3-4B", "Qwen/Qwen3-0.6B"]
BYTES = 2  # bf16 weights, activations and KV
MAX_LEN = 8192
# Below the 0.92 default: the extensible KV cache caps torch at weights plus the profiled activation peak, and capturing
# an 8192-token prefill as a CUDA graph needs more. 0.84 still leaves 4672 blocks on a 24 GB card for decode2048 x 32 (4096).
GPU_UTIL = 0.84

# sweep id -> [(x, [(count, query_len, kv_len), ...])]; kv_len includes the query, as in `vllm bench forward`.
SWEEPS = {
    "prefill": [(t, [(1, t, t)]) for t in (16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192)],
    "decode128": [(b, [(b, 1, 128)]) for b in (1, 2, 4, 8, 16, 32, 64, 128, 256)],
    "decode2048": [(b, [(b, 1, 2048)]) for b in (1, 2, 4, 8, 16, 32)],
    "mix": [(p, [(32, 1, 512)] + ([(1, p, p)] if p else [])) for p in (0, 64, 128, 256, 512, 1024, 2048)],
}


def shape(name: str) -> dict:
    mc = ModelConfig(model=name, skip_tokenizer_init=True, dtype="bfloat16")
    pc = ParallelConfig()
    hf = mc.hf_text_config
    layers, hidden, inter = mc.get_num_layers(pc), hf.hidden_size, hf.intermediate_size
    heads, kv, hd = hf.num_attention_heads, mc.get_num_kv_heads(pc), mc.get_head_size()
    # vLLM's fused layers: qkv_proj, o_proj, gate_up_proj, down_proj as (in, out).
    linears = [(hidden, (heads + 2 * kv) * hd), (heads * hd, hidden), (hidden, 2 * inter), (inter, hidden)]
    return {
        "name": name,
        "layers": layers,
        "hidden": hidden,
        "heads": heads,
        "kvHeads": kv,
        "headDim": hd,
        "inter": inter,
        "vocab": hf.vocab_size,
        "linearParams": layers * sum(i * o for i, o in linears),  # the weights one forward reads (lm_head is not in forward)
        "actBytesPerToken": layers * sum(i + o for i, o in linears) * BYTES,  # each matmul reads its input, writes its output
        "kvBytesPerToken": 2 * layers * kv * hd * BYTES,
        "attnFlopsPerPair": 4 * layers * heads * hd,  # QK^T and PV for one (query, key) pair
    }


def cost(m: dict, reqs: list[tuple[int, int, int]]) -> dict:
    """FLOPs and HBM bytes of one step; the page uses the same formula (lab04/model.ts)."""
    tokens = sum(n * q for n, q, _ in reqs)
    pairs = sum(n * (q * (kv - q) + q * (q + 1) // 2) for n, q, kv in reqs)  # causal: query j sees the prefix plus j tokens
    kv_tokens = sum(n * (kv + q) for n, q, kv in reqs)  # read the whole KV, write the new tokens' KV
    bytes_ = {
        "weights": m["linearParams"] * BYTES,
        "kv": kv_tokens * m["kvBytesPerToken"],
        "act": tokens * m["actBytesPerToken"],
    }
    return {
        "tokens": tokens,
        "flops": 2 * tokens * m["linearParams"] + pairs * m["attnFlopsPerPair"],
        "bytes": bytes_,
        "intensity": (2 * tokens * m["linearParams"] + pairs * m["attnFlopsPerPair"]) / sum(bytes_.values()),
    }


def case_name(sweep: str, x: int) -> str:
    return f"{sweep}-{x}"


def case_arg(reqs: list[tuple[int, int, int]]) -> str:
    return ",".join(("" if n == 1 else f"{n}*") + str(q) + ("" if kv == q else f"@{kv}") for n, q, kv in reqs)


def bench(model: str) -> dict[str, float]:
    """Median forward time (us) of every case, from vLLM's own benchmark."""
    with tempfile.TemporaryDirectory(prefix="lab04-") as tmp:
        out = Path(tmp) / "forward.json"
        cmd = [sys.executable, "-m", "vllm.entrypoints.cli.main", "bench", "forward", "--model", model]
        cmd += ["--max-model-len", str(MAX_LEN), "--gpu-memory-utilization", str(GPU_UTIL), "--kv-len-jitter", "0"]
        # Time the forward only, as the roofline counts it (by default the bench also times sampling: lm_head over the whole
        # vocabulary). 16-token blocks: before timing, the bench copies every KV block a step writes so each replay starts
        # from the same state, and with the 64-token default that copy for decode128 x 256 (2.3 GiB) breaks the torch cap.
        cmd += ["--exclude-sampler", "--block-size", "16", "--iters", "10", "--samples", "3", "--output-json", str(out)]
        for sweep, points in SWEEPS.items():
            for x, reqs in points:
                cmd += ["--case", f"{case_name(sweep, x)}={case_arg(reqs)}"]
        print(f"vllm bench forward --model {model}: {sum(len(p) for p in SWEEPS.values())} step shapes", flush=True)
        subprocess.run(cmd, check=True, env={**os.environ, "HF_HUB_OFFLINE": "1"})
        return {r["case"]: round(r["median_us"], 1) for r in json.loads(out.read_text())}


def smi(query: str) -> list[str]:
    """One row of `nvidia-smi --query-gpu`, or [] without nvidia-smi."""
    try:
        out = subprocess.run(["nvidia-smi", f"--query-gpu={query}", "--format=csv,noheader,nounits"], capture_output=True, text=True).stdout
    except OSError:
        return []
    return [v.strip() for v in out.splitlines()[0].split(",")] if out.strip() else []


def roofs() -> dict:
    """What this GPU really does: a big bf16 matmul (compute roof) and a big copy (bandwidth roof)."""
    import torch

    def ms(fn, n: int) -> float:
        for _ in range(3):
            fn()
        start, end = torch.cuda.Event(enable_timing=True), torch.cuda.Event(enable_timing=True)
        start.record()
        for _ in range(n):
            fn()
        end.record()
        torch.cuda.synchronize()
        return start.elapsed_time(end) / n

    n = 8192
    a = torch.randn(n, n, dtype=torch.bfloat16, device="cuda")
    b = torch.randn(n, n, dtype=torch.bfloat16, device="cuda")
    # Sample clock and power during a few seconds of matmul: the datasheet assumes the boost clock, a power cap may not.
    samples, done = [], threading.Event()

    def sample() -> None:
        while not done.wait(0.2):
            samples.append(smi("clocks.sm,power.draw,clocks_event_reasons.sw_power_cap"))

    sampler = threading.Thread(target=sample)
    sampler.start()
    tflops = 2 * n**3 / ms(lambda: a @ b, 200) / 1e9
    done.set()
    sampler.join()
    steady = [s for s in samples[len(samples) // 3 :] if len(s) == 3 and s[0].isdigit()]
    x = torch.empty(1 << 30, dtype=torch.uint8, device="cuda")
    y = torch.empty_like(x)
    gbs = 2 * x.numel() / ms(lambda: y.copy_(x), 20) / 1e6  # one read plus one write per byte
    read_gbs = x.numel() / ms(lambda: x.view(torch.float32).sum(), 20) / 1e6
    props = torch.cuda.get_device_properties(0)
    static = smi("clocks.max.sm,power.limit,ecc.mode.current")
    import vllm

    return {
        "name": torch.cuda.get_device_name(0),
        "memGiB": round(props.total_memory / (1 << 30), 1),
        "sms": props.multi_processor_count,
        "matmulTflops": round(tflops, 1),
        "copyGBs": round(gbs, 1),
        "readGBs": round(read_gbs, 1),
        **(
            {
                "maxClockMHz": int(static[0]),
                "powerLimitW": float(static[1]),
                "ecc": static[2] == "Enabled",
                "matmulClockMHz": round(sum(float(s[0]) for s in steady) / len(steady)),
                "matmulPowerW": round(sum(float(s[1]) for s in steady) / len(steady), 1),
                "powerCapped": round(sum(s[2] == "Active" for s in steady) / len(steady), 2),
            }
            if len(static) == 3 and steady
            else {}
        ),
        "torch": torch.__version__,
        "cuda": torch.version.cuda,
        "vllm": vllm.__version__,
        "bench": "vllm bench forward: dummy weights, no torch.compile, one CUDA graph per step shape, median of 30 replays",
    }


def main() -> None:
    args = parse_args(__doc__, lambda p: p.add_argument("--no-gpu", action="store_true", help="only count FLOPs and bytes"))
    import torch

    gpu = torch.cuda.is_available() and not args.no_gpu
    models, measured = [], {}
    for name in MODELS:
        m = shape(name)
        m["sweeps"] = {
            sweep: [{"id": case_name(sweep, x), "x": x, "case": case_arg(reqs), "reqs": reqs, **cost(m, reqs)} for x, reqs in points]
            for sweep, points in SWEEPS.items()
        }
        models.append(m)
        print(f"{name:16s} weights read per step {m['linearParams'] * BYTES / 1e9:5.2f} GB, KV {m['kvBytesPerToken'] / 1024:.0f} KiB/token")
        times = bench(name) if gpu else {}
        if gpu:
            measured[name] = times
        for sweep, rows in m["sweeps"].items():
            cells = (f"{r['x']}:{times[r['id']] / 1000:.2f}ms" if gpu else f"{r['x']}:AI={r['intensity']:.0f}" for r in rows)
            print(f"  {sweep:10s} " + "  ".join(cells))
    data: dict = {"models": models}
    if gpu:
        # Only a GPU run writes these, so a CPU run keeps the measured sections of the reference.
        data["measured"] = measured
        data["gpu"] = roofs()
        # Label the run by its GPU: that is what the measured sections depend on.
        data["machine"] = {**machine(), "cpu": data["gpu"]["name"]}
        print(f"{data['gpu']['name']}: matmul {data['gpu']['matmulTflops']} TFLOP/s, copy {data['gpu']['copyGBs']} GB/s")
    write(
        args.json,
        data,
        evidence={"models": "computed", **({"measured": "measured", "gpu": "measured"} if gpu else {})},
        inputs="fixed step shapes in probe.py (SWEEPS)",
        dtype="bfloat16",
        units="time in microseconds, traffic in bytes, math in FLOPs",
        **(
            {
                "weights": "dummy",
                "warmup": "eager warmup, then one CUDA graph per step shape",
                "window": "the model forward only: no sampling, scheduling or queueing",
                "samples": "median of 30 replays per step shape",
            }
            if gpu
            else {}
        ),
    )


if __name__ == "__main__":
    main()
