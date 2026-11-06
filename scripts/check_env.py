"""Sanity check for the probes: vLLM imports from the checkout, the cached HF configs resolve
offline, and the real Scheduler can be built and stepped without a GPU."""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "labs" / "common"))

from vlab import VLLM_ROOT, setup  # noqa: E402

setup()


def check(label: str, fn) -> None:
    t0 = time.perf_counter()
    try:
        detail = fn()
        print(f"  {label:10s} OK   {detail}  ({time.perf_counter() - t0:.1f}s)")
    except Exception as e:  # noqa: BLE001
        print(f"  {label:10s} FAIL {type(e).__name__}: {str(e)[:120]}")


def vllm_import() -> str:
    import vllm

    return f"{Path(vllm.__path__[0]).parent} (expected {VLLM_ROOT})"


def hf_configs() -> str:
    from huggingface_hub import try_to_load_from_cache

    names = ["facebook/opt-125m", "Qwen/Qwen3-0.6B", "Qwen/Qwen3-4B", "Qwen/Qwen1.5-7B"]
    found = [n for n in names if isinstance(try_to_load_from_cache(n, "config.json"), str)]
    missing = sorted(set(names) - set(found))
    return f"{len(found)}/{len(names)} cached" + (f", missing {missing} (run once online)" if missing else "")


def scheduler() -> str:
    from sched_trace import Spec, run

    trace = run([Spec("A", list(range(40)), 3)], num_blocks=8, budget=64, max_seqs=4)
    return f"stepped {len(trace['steps'])} steps"


def main() -> None:
    print("Probe toolchain")
    check("vllm", vllm_import)
    check("hf cache", hf_configs)
    check("scheduler", scheduler)


if __name__ == "__main__":
    main()
