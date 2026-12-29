"""Plumbing shared by every probe: find the vLLM checkout, keep runs offline and quiet,
describe the machine, and write the JSON a lab page reads.

A probe drives the real vLLM code (scheduler, KV cache manager, tokenizer, config classes)
without a GPU and without model weights, so the numbers on the pages come from vLLM itself.
"""

import argparse
import datetime as dt
import json
import os
import platform
import shlex
import subprocess
import sys
import uuid
import warnings
from pathlib import Path

LAB_ROOT = Path(__file__).resolve().parents[2]
# VLLM_SRC points the probes at another checkout, e.g. a PR worktree.
VLLM_ROOT = Path(os.environ.get("VLLM_SRC") or LAB_ROOT.parent).resolve()
STARTED = dt.datetime.now(dt.timezone.utc)
EVIDENCE = ("measured", "simulated", "computed")  # what a probe may claim for a section; see docs/report.md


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


def _linux_cpu() -> str:
    try:
        lines = Path("/proc/cpuinfo").read_text().splitlines()
    except OSError:
        return ""
    return next((line.split(":", 1)[1].strip() for line in lines if line.startswith("model name")), "")


def _commit() -> str:
    commit = _sh("git", "-C", str(VLLM_ROOT), "log", "-1", "--format=%h %cs")
    if commit:
        return commit
    # The GPU box holds a git-free snapshot; the runner records its source commit here.
    try:
        return json.loads((VLLM_ROOT / ".gpu-source.json").read_text())["commit"][:10]
    except (OSError, ValueError, KeyError):
        return ""


def machine() -> dict:
    cpu = _sh("sysctl", "-n", "machdep.cpu.brand_string") or _linux_cpu() or platform.processor() or platform.machine()
    gpu = next(iter(_sh("nvidia-smi", "--query-gpu=name", "--format=csv,noheader").splitlines()), "")
    commit = _commit()
    return {
        "cpu": cpu,
        **({"gpu": gpu} if gpu else {}),
        "summary": " · ".join(filter(None, [cpu, gpu, f"vLLM {commit}" if commit else ""])),
        "vllm": commit,
        "python": platform.python_version(),
    }


def _checkout(root: Path) -> str:
    """The commit of a checkout, with "+dirty" when tracked files differ from it. Empty on a git-free mirror."""
    commit = _sh("git", "-C", str(root), "rev-parse", "HEAD")
    return commit + ("+dirty" if commit and _sh("git", "-C", str(root), "status", "--porcelain", "--untracked-files=no") else "")


def run_record(evidence: dict[str, str], method: dict) -> dict:
    """What it takes to find, repeat and judge this run (docs/report.md)."""
    lab = Path(sys.argv[0]).resolve().parent.name[3:5]
    args, skip = [], False
    for a in sys.argv[1:]:  # where the JSON goes is not part of the experiment
        if not skip and not a.startswith("--json"):
            args.append(a)
        skip = a == "--json"
    src = [] if VLLM_ROOT == LAB_ROOT.parent else [f"VLLM_SRC={shlex.quote(str(VLLM_ROOT))}"]
    commits = {"labCommit": _checkout(LAB_ROOT), "vllmCommit": _checkout(VLLM_ROOT) or _commit()}
    return {
        "id": f"lab{lab}-{STARTED:%Y%m%dT%H%M%SZ}-{uuid.uuid4().hex[:4]}",
        "command": " ".join([*src, "./lab", lab, *map(shlex.quote, args)]),
        "startedAt": STARTED.isoformat(timespec="seconds"),
        "seconds": round((dt.datetime.now(dt.timezone.utc) - STARTED).total_seconds(), 1),
        **{k: v for k, v in commits.items() if v},
        "evidence": evidence,
        "method": method,
    }


def parse_args(description: str | None, add_args=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=description)
    p.add_argument("--json", type=Path, help="write the measurements here (./lab saves them into a data source, sources/<name>/labNN.json)")
    if add_args:
        add_args(p)
    return p.parse_args()


def write(path: Path | None, data: dict, *, evidence: dict[str, str], **method) -> None:
    """Save a probe's sections. `evidence` labels each one; `method` says how they were taken (inputs, seed, samples, units ...)."""
    unlabeled = data.keys() - evidence.keys() - {"machine"}
    if unlabeled or not set(evidence.values()) <= set(EVIDENCE):
        raise ValueError(f"Label every section with one of {EVIDENCE}; missing: {sorted(unlabeled)}")
    data = {"machine": machine(), "run": run_record(evidence, method), **data}
    if path is None:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"wrote {path}")
