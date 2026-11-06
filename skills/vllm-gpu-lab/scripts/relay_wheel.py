"""Download an official Linux wheel on the Mac and relay verified parts through Workbench."""

import argparse
import hashlib
import json
import re
import shlex
import subprocess
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote, urlparse

from gpu_lab import Runner


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--url", required=True)
    parser.add_argument("--sha256")
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/vllm-gpu-lab/wheels")
    args = parser.parse_args()
    url = urlparse(args.url)
    if (
        url.scheme != "https"
        or url.hostname not in {"download.pytorch.org", "download-r2.pytorch.org", "wheels.vllm.ai", "files.pythonhosted.org"}
        or url.username
    ):
        raise SystemExit("Only credential-free official wheel URLs are accepted.")
    filename = Path(unquote(url.path)).name
    if not filename.endswith(".whl"):
        raise SystemExit("Expected a wheel URL.")
    args.cache.mkdir(parents=True, exist_ok=True)
    wheel = args.cache / filename
    if not wheel.exists():
        headers = args.cache / (filename + ".headers")
        probe = args.cache / (filename + ".probe")
        subprocess.run(
            ["curl", "-fLsS", "--range", "0-0", "--connect-timeout", "10", "--max-time", "30", "-D", str(headers), "-o", str(probe), args.url],
            check=True,
        )
        sizes = re.findall(r"content-range:\s*bytes\s+\d+-\d+/(\d+)", headers.read_text(), re.I)
        if not sizes:
            raise SystemExit("Server did not advertise a byte-range size; do not parallelize this URL blindly.")
        size = int(sizes[-1])
        download_chunk = 64 * 1024**2
        count = max(1, (size + download_chunk - 1) // download_chunk)
        parts = [args.cache / (filename + f".part{i}") for i in range(count)]

        def download(i):
            start, end = i * download_chunk, min((i + 1) * download_chunk, size) - 1
            if parts[i].exists() and parts[i].stat().st_size == end - start + 1:
                return
            subprocess.run(
                [
                    "curl",
                    "-fLsS",
                    "--retry",
                    "2",
                    "--retry-all-errors",
                    "--range",
                    f"{start}-{end}",
                    "--connect-timeout",
                    "15",
                    "--max-time",
                    "600",
                    "-o",
                    str(parts[i]),
                    args.url,
                ],
                check=True,
            )
            if parts[i].stat().st_size != end - start + 1:
                raise RuntimeError(f"Part {i} size mismatch.")
            print(f"Downloaded part {i + 1}/{count}", flush=True)

        print(f"Downloading {filename}: {size / 1024**2:.0f} MiB in {count} ranges", flush=True)
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(download, range(count)))
        staged = wheel.with_suffix(".whl.pending")
        with staged.open("wb") as output:
            for part in parts:
                with part.open("rb") as stream:
                    while block := stream.read(8 * 1024**2):
                        output.write(block)
        if args.sha256 and digest(staged) != args.sha256:
            raise RuntimeError("Publisher SHA256 mismatch; wheel not accepted.")
        staged.rename(wheel)
    sha = digest(wheel)
    if args.sha256 and sha != args.sha256:
        raise RuntimeError("Cached wheel does not match publisher SHA256.")
    print(f"Local SHA256 {sha}", flush=True)
    runner = Runner(args.repo.resolve(), json.loads((args.repo / "lab/.gpu-target.json").read_text()))
    remote_dir = runner.root + "/wheelhouse"
    remote_wheel = remote_dir + "/" + filename
    runner.execute("mkdir -p " + shlex.quote(remote_dir), show=False)
    existing = runner.execute(f"if [ -f {shlex.quote(remote_wheel)} ]; then sha256sum {shlex.quote(remote_wheel)}; fi", show=False)
    if existing.strip():
        if existing.split()[0] != sha:
            raise RuntimeError("Existing remote wheel has a different hash; inspect before replacing.")
        print(f"Already relayed: {remote_wheel}")
        return
    remote_parts = []
    with wheel.open("rb") as stream:
        i = 0
        while block := stream.read(256 * 1024**2):
            local_part = args.cache / (filename + f".relay{i}")
            local_part.write_bytes(block)
            remote_part = "/tmp/vllm-wheel-part-" + uuid.uuid4().hex + ".bin"
            runner.upload(local_part, remote_part)
            remote_parts.append(remote_part)
            print(f"Relayed {min((i + 1) * 256, wheel.stat().st_size / 1024**2):.0f} MiB", flush=True)
            i += 1
    staged = remote_wheel + ".pending"
    runner.execute("cat " + " ".join(shlex.quote(p) for p in remote_parts) + " > " + shlex.quote(staged), show=False)
    actual = runner.execute("sha256sum " + shlex.quote(staged), show=False).split()[0]
    if actual != sha:
        raise RuntimeError("Reassembled remote wheel hash mismatch.")
    runner.execute("mv " + shlex.quote(staged) + " " + shlex.quote(remote_wheel), show=False)
    for part in remote_parts:
        runner.execute("unlink " + shlex.quote(part), show=False)
    (args.cache / (filename + ".receipt.json")).write_text(json.dumps({"url": args.url, "sha256": sha, "remote": remote_wheel}, indent=2))
    print(f"RELAY_OK {remote_wheel}", flush=True)


if __name__ == "__main__":
    main()
