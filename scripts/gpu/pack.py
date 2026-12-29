"""Pack the local source for a GPU box: the vLLM checkout plus this nested repo, uncommitted edits included."""

import datetime as dt
import hashlib
import io
import json
import subprocess
import tarfile
from pathlib import Path

SKIP_DIRS = {".git", ".venv", ".codegraph", "node_modules", "__pycache__", ".cache"}
SKIP_TYPES = {".so", ".dylib", ".pyc", ".pem", ".key", ".safetensors", ".bin"}
REQUIRED = {"setup.py", "pyproject.toml", "requirements/build/cuda.txt", "lab/lab"}
NATIVE = ("csrc", "cmake", "requirements", "setup.py", "pyproject.toml", "CMakeLists.txt")


def _git(root: Path, *args: str) -> str:
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()


def _files(repo: Path) -> list[str]:
    paths = set()
    for root, prefix in ((repo, ""), (repo / "lab", "lab/")):
        for name in _git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0"):
            path = Path(prefix + name)
            parts = path.parts
            if not name or SKIP_DIRS & set(parts) or path.suffix in SKIP_TYPES:
                continue
            if parts[0] in {"build", "dist"} or any(p == ".env" or p.startswith(".env.") for p in parts):
                continue
            if (repo / path).is_file() and not (repo / path).is_symlink():
                paths.add(str(path))
    if missing := REQUIRED - paths:
        raise RuntimeError("Required source inputs missing from snapshot: " + ", ".join(sorted(missing)))
    return sorted(paths)


def pack(repo: Path, dest: Path) -> dict:
    """Write the source archive and return its manifest, which also travels inside it as .gpu-source.json."""
    paths = _files(repo)
    digest, native = hashlib.sha256(), hashlib.sha256()
    with tarfile.open(dest, "w:gz") as archive:
        for name in paths:
            entry = name.encode() + b"\0" + hashlib.sha256((repo / name).read_bytes()).digest()
            digest.update(entry)
            if name.split("/")[0] in NATIVE:
                native.update(entry)
            archive.add(repo / name, arcname=name, recursive=False)
        manifest = {
            "commit": _git(repo, "rev-parse", "HEAD"),
            "lab_commit": _git(repo / "lab", "rev-parse", "HEAD"),
            "sha256": digest.hexdigest(),
            "native_sha256": native.hexdigest(),
            "files": paths,
            "created_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        }
        content = json.dumps(manifest, indent=2).encode()
        member = tarfile.TarInfo(".gpu-source.json")
        member.size = len(content)
        archive.addfile(member, io.BytesIO(content))
    print(f"Packed {dest.stat().st_size / 1024**2:.1f} MiB: {len(paths)} files; source {manifest['sha256'][:12]}", flush=True)
    if _git(repo, "diff", "--name-only", "HEAD", "--", *NATIVE):
        print("Native or build inputs differ from the wheel commit: the precompiled wheel does not contain those edits.", flush=True)
    return manifest
