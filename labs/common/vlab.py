"""Plumbing shared by every probe: find the vLLM checkout, keep runs offline and quiet,
describe the machine, and write the JSON a lab page reads.

A probe drives the real vLLM code (scheduler, KV cache manager, tokenizer, config classes)
without a GPU and without model weights, so the numbers on the pages come from vLLM itself.
"""

import argparse
import json
import os
import platform
import subprocess
import sys
import warnings
from pathlib import Path

LAB_ROOT = Path(__file__).resolve().parents[2]
# VLLM_SRC points the probes at another checkout, e.g. a PR worktree.
VLLM_ROOT = Path(os.environ.get("VLLM_SRC") or LAB_ROOT.parent).resolve()


def setup() -> None:
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("VLLM_LOGGING_LEVEL", "ERROR")
    os.environ.setdefault("TORCH_CPP_LOG_LEVEL", "ERROR")
    warnings.filterwarnings("ignore")
    if str(VLLM_ROOT) not in sys.path:
        sys.path.insert(0, str(VLLM_ROOT))


def _sh(*cmd: str) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def machine() -> dict:
    cpu = _sh("sysctl", "-n", "machdep.cpu.brand_string") or platform.processor() or platform.machine()
    commit = _sh("git", "-C", str(VLLM_ROOT), "log", "-1", "--format=%h %cs")
    return {
        "cpu": cpu,
        "summary": f"{cpu} · vLLM {commit}" if commit else cpu,
        "vllm": commit,
        "python": platform.python_version(),
    }


def parse_args(description: str | None, add_args=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=description)
    p.add_argument("--json", type=Path, help="write the measurements here (the page reads build/labNN.json)")
    if add_args:
        add_args(p)
    return p.parse_args()


def write(path: Path | None, data: dict) -> None:
    data = {"machine": machine(), **data}
    if path is None:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"wrote {path}")
