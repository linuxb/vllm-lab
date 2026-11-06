#!/usr/bin/env python
"""Keep source and UI local; use a replaceable ECS as a vLLM execution mirror."""

import argparse
import base64
import datetime as dt
import hashlib
import hmac
import io
import json
import re
import shlex
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid
from contextlib import nullcontext
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import urlopen


def shell(*args):
    return subprocess.check_output(args, text=True).strip()


def api(target, action, service="ecs", version="2014-05-26", **extra):
    config = json.loads((Path.home() / ".workbench/config.json").read_text())
    profile = config["profiles"][target["profile"]]
    if profile["mode"] not in ("AK", "StsToken"):
        raise RuntimeError("Lifecycle API currently requires an AK or StsToken profile.")
    params = {
        "Action": action,
        "Version": version,
        "Format": "JSON",
        "RegionId": target["region"],
        "AccessKeyId": profile["access_key_id"],
        "SignatureMethod": "HMAC-SHA1",
        "SignatureVersion": "1.0",
        "SignatureNonce": str(uuid.uuid4()),
        "Timestamp": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        **extra,
    }
    if profile.get("sts_token") or profile.get("security_token"):
        params["SecurityToken"] = profile.get("sts_token") or profile["security_token"]

    def enc(v):
        return quote(str(v), safe="~")

    canonical = "&".join(enc(k) + "=" + enc(v) for k, v in sorted(params.items()))
    signature = hmac.new((profile["access_key_secret"] + "&").encode(), ("GET&%2F&" + enc(canonical)).encode(), hashlib.sha1).digest()
    params["Signature"] = base64.b64encode(signature).decode()
    try:
        endpoint = "ram.aliyuncs.com" if service == "ram" else f"{service}.{target['region']}.aliyuncs.com"
        with urlopen(f"https://{endpoint}/?" + urlencode(params), timeout=35) as r:
            result = json.load(r)
    except HTTPError as error:
        result = json.load(error)
    except OSError:
        raise RuntimeError(f"{action}: network failure (request URL suppressed)") from None
    if "Code" in result:
        raise RuntimeError(f"{action}: {result['Code']}: {result.get('Message', '')}")
    return result


class Runner:
    def __init__(self, repo, target):
        self.repo, self.target = repo, target
        self.root = target["remote_root"]
        self.remote_repo = self.root + "/vllm"
        self.state = self.root + "/state"
        self.wb = shutil.which("workbench") or str(Path.home() / ".local/bin/workbench")

    def workbench(self, *args):
        command = [self.wb, *args, "--profile", self.target["profile"], "--region", self.target["region"], "--output", "json"]
        p = subprocess.run(command, capture_output=True, text=True)
        try:
            result = json.loads(p.stdout)
        except json.JSONDecodeError:
            if p.returncode == 0 and args[0] in ("upload", "download"):
                # v1.0.4 transfers emit text even with --output json.
                return {"output": p.stdout}
            raise RuntimeError(f"Workbench did not return JSON: {p.stderr[-1000:]}") from None
        if p.returncode or result.get("exit_code", 0):
            raise RuntimeError(json.dumps(result, ensure_ascii=False))
        return result

    def execute(self, command, timeout=60, show=True, prefer_ssh=True):
        ssh = self.ssh_transport() if prefer_ssh else None
        if ssh:
            args, destination = ssh
            bounded = 'timeout --signal=TERM --kill-after=5 ' + str(timeout) + ' sh -c ' + shlex.quote(command)
            try:
                process = subprocess.run([*args, '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2', destination, bounded],
                                         capture_output=True, text=True, timeout=timeout + 15)
            except subprocess.TimeoutExpired:
                raise RuntimeError('SSH command timed out; inspect remote state before retrying.') from None
            if process.returncode:
                raise RuntimeError(f'SSH command failed with exit {process.returncode}: {process.stderr[-4000:]}')
            result = {'stdout': process.stdout, 'stderr': process.stderr}
        else:
            result = self.workbench("exec", "-i", self.target["instance_id"], "-c", command, "--timeout", str(timeout))
        output = result.get("stdout", result.get("output", ""))
        if show:
            print(output, end="" if output.endswith("\n") else "\n", flush=True)
            if result.get("stderr"):
                print(result["stderr"], file=sys.stderr)
        return output

    def upload(self, local, remote):
        # Unique upload paths avoid Workbench's interactive overwrite prompt.
        self.execute("test ! -e " + shlex.quote(remote), show=False)
        ssh = self.ssh_transport()
        if ssh:
            args, destination = ssh
            subprocess.run(["rsync", "-a", "--partial", "-e", shlex.join(args), str(local), destination + ":" + shlex.quote(remote)], check=True)
        else:
            self.workbench("upload", str(local), remote, "-i", self.target["instance_id"])
        expected = hashlib.sha256(Path(local).read_bytes()).hexdigest()
        actual = self.execute("sha256sum " + shlex.quote(remote), show=False).split()[0]
        if expected != actual:
            raise RuntimeError("Upload checksum mismatch; archive was not extracted.")

    def download(self, remote, local):
        ssh = self.ssh_transport()
        if ssh:
            args, destination = ssh
            subprocess.run(["rsync", "-a", "--partial", "-e", shlex.join(args), destination + ":" + shlex.quote(remote), str(local)], check=True)
        else:
            self.workbench("download", remote, str(local), "-i", self.target["instance_id"])

    def ssh_transport(self):
        path = self.repo / "lab/.gpu-ssh.json"
        if not path.exists():
            return None
        config = json.loads(path.read_text())
        if config["instance_id"] != self.target["instance_id"]:
            return None
        current = api(self.target, "DescribeInstances", InstanceIds=json.dumps([self.target["instance_id"]]))["Instances"]["Instance"][0]
        ips = current.get("PublicIpAddress", {}).get("IpAddress", [])
        if config["ip"] not in ips:
            print("Public IP changed; using Workbench until ssh-config is refreshed.", flush=True)
            return None
        args = [
            "ssh",
            "-o",
            "BatchMode=yes",
            "-o",
            "IdentitiesOnly=yes",
            "-o",
            "ConnectTimeout=10",
            "-o",
            "ServerAliveInterval=15",
            "-o",
            "ServerAliveCountMax=2",
            "-o",
            "StrictHostKeyChecking=yes",
            "-o",
            "UserKnownHostsFile=" + config["known_hosts"],
            "-i",
            config["identity"],
        ]
        return args, config["user"] + "@" + config["ip"]

    def configure_ssh(self, identity, user):
        identity = identity.expanduser().resolve()
        if not identity.is_file():
            raise RuntimeError("Dedicated private key not found; bind its public key when creating ECS.")
        instance = api(self.target, "DescribeInstances", InstanceIds=json.dumps([self.target["instance_id"]]))["Instances"]["Instance"][0]
        ips = instance.get("PublicIpAddress", {}).get("IpAddress", [])
        if not ips:
            raise RuntimeError("No public IP; retain Workbench transport or configure an authorized tunnel.")
        public = self.execute("cat /etc/ssh/ssh_host_ed25519_key.pub", show=False, prefer_ssh=False).split()
        if len(public) < 2 or public[0] != "ssh-ed25519":
            raise RuntimeError("Expected a valid Ed25519 host public key from Workbench.")
        known = self.repo / "lab/.gpu-known-hosts"
        known.write_text(ips[0] + " " + " ".join(public[:2]) + "\n")
        config = {"instance_id": self.target["instance_id"], "ip": ips[0], "user": user, "identity": str(identity), "known_hosts": str(known)}
        args = [
            "ssh",
            "-o",
            "BatchMode=yes",
            "-o",
            "IdentitiesOnly=yes",
            "-o",
            "StrictHostKeyChecking=yes",
            "-o",
            "ConnectTimeout=10",
            "-o",
            "UserKnownHostsFile=" + str(known),
            "-i",
            str(identity),
            user + "@" + ips[0],
        ]
        subprocess.run([*args, "command -v rsync >/dev/null && printf SSH_RSYNC_OK"], check=True)
        path = self.repo / "lab/.gpu-ssh.json"
        path.write_text(json.dumps(config, indent=2))
        path.chmod(0o600)
        print("\nVerified host key through Workbench; commands now prefer SSH and file transfers prefer resumable rsync. No VS Code Remote needed.")

    def pack(self, dest):
        paths = set()
        for directory, prefix in [(self.repo, ""), (self.repo / "lab", "lab/")]:
            output = subprocess.check_output(["git", "-C", str(directory), "ls-files", "-z", "--cached", "--others", "--exclude-standard"])
            for value in output.decode().split("\0"):
                if not value:
                    continue
                relative = prefix + value
                parts = Path(relative).parts
                if any(p in {".git", ".venv", ".codegraph", "node_modules", "__pycache__", ".cache"} for p in parts):
                    continue
                if parts[0] in {"build", "dist"} or parts[:2] == ("lab", "build") or parts[:3] == ("lab", "web", "dist"):
                    continue
                if any(p == ".env" or p.startswith(".env.") for p in parts):
                    continue
                if Path(relative).suffix in {".so", ".dylib", ".pyc", ".pem", ".key", ".safetensors", ".bin"}:
                    continue
                path = self.repo / relative
                if path.is_file() and not path.is_symlink():
                    paths.add(relative)
        digest = hashlib.sha256()
        required = {"setup.py", "pyproject.toml", "requirements/build/cuda.txt", "lab/lab"}
        if missing := required - paths:
            raise RuntimeError("Required source inputs missing from snapshot: " + ", ".join(sorted(missing)))
        native = hashlib.sha256()
        with tarfile.open(dest, "w:gz") if dest is not None else nullcontext() as archive:
            for relative in sorted(paths):
                data = (self.repo / relative).read_bytes()
                entry = relative.encode() + b"\0" + hashlib.sha256(data).digest()
                digest.update(entry)
                if relative.startswith(("csrc/", "cmake/", "requirements/")) or relative in {"setup.py", "pyproject.toml", "CMakeLists.txt"}:
                    native.update(entry)
                if archive is not None:
                    archive.add(self.repo / relative, arcname=relative, recursive=False)
            manifest = {
                "commit": shell("git", "-C", str(self.repo), "rev-parse", "HEAD"),
                "lab_commit": shell("git", "-C", str(self.repo / "lab"), "rev-parse", "HEAD"),
                "sha256": digest.hexdigest(),
                "native_sha256": native.hexdigest(),
                "native_dirty": shell(
                    "git",
                    "-C",
                    str(self.repo),
                    "diff",
                    "--name-only",
                    "HEAD",
                    "--",
                    "csrc",
                    "cmake",
                    "requirements",
                    "setup.py",
                    "pyproject.toml",
                    "CMakeLists.txt",
                ).splitlines(),
                "files": sorted(paths),
                "created_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            }
            content = json.dumps(manifest, indent=2).encode()
            if archive is not None:
                member = tarfile.TarInfo(".gpu-source.json")
                member.size = len(content)
                archive.addfile(member, io.BytesIO(content))
        if dest is not None and dest.stat().st_size >= 1024**3:
            raise RuntimeError("Source archive exceeds Workbench 1GB transfer limit.")
        description = f"Packed {dest.stat().st_size / 1024**2:.1f} MiB" if dest is not None else "Hashed for incremental rsync"
        print(f"{description}: {len(paths)} files; source {manifest['sha256'][:12]}", flush=True)
        return manifest

    def sync(self):
        legacy = shlex.quote(self.state + "/bootstrap.lock")
        pattern = "^bash " + re.escape(self.remote_repo + "/lab/skills/vllm-gpu-lab/scripts/bootstrap.sh " + self.root) + "$"
        self.execute(
            f"if [ -d {legacy} ] && ! pgrep -f {shlex.quote(pattern)} >/dev/null; then mv {legacy} {shlex.quote(self.state + '/bootstrap-stale-' + uuid.uuid4().hex[:8])}; fi",
            show=False,
        )
        lock = shlex.quote(self.state + "/bootstrap.flock")
        self.execute(
            f'if [ -d {shlex.quote(self.state + "/bootstrap.lock")} ] || {{ [ -f {lock} ] && ! flock -n {lock} -c true; }}; then echo "Installation in progress; source sync deferred."; exit 1; fi',
            show=False,
        )
        with tempfile.TemporaryDirectory(prefix="vllm-gpu-") as tmp:
            bundle = Path(tmp) / "source.tar.gz"
            ssh = self.ssh_transport()
            manifest = self.pack(None if ssh else bundle)
            old = self.execute(
                f'if [ -f {shlex.quote(self.remote_repo + "/.gpu-source.json")} ]; then cat {shlex.quote(self.remote_repo + "/.gpu-source.json")}; else echo "{{}}"; fi',
                show=False,
            )
            previous = json.loads(old)
            if previous.get("sha256") == manifest["sha256"]:
                print("Remote source already matches the local snapshot.")
                return manifest
            removed = set(previous.get("files", [])) - set(manifest["files"])
            if removed:
                raise RuntimeError(
                    "Source files were deleted; choose a fresh remote root and bootstrap to avoid stale code: " + ", ".join(sorted(removed)[:8])
                )
            if ssh and previous:
                if any("\n" in name or "\r" in name or name.startswith("#") for name in manifest["files"]):
                    raise RuntimeError("Source names cannot be represented safely by this rsync files-from transport; use the archive fallback.")
                args, destination = ssh
                self.execute(f"mkdir -p {shlex.quote(self.remote_repo)} {shlex.quote(self.state)}", show=False)
                files = Path(tmp) / "source.files"
                files.write_text("\n".join(manifest["files"]) + "\n")
                subprocess.run(
                    [
                        "rsync",
                        "-rltpcR",
                        "--partial",
                        "--files-from=" + str(files),
                        "-e",
                        shlex.join(args),
                        str(self.repo) + "/",
                        destination + ":" + shlex.quote(self.remote_repo + "/"),
                    ],
                    check=True,
                )
                source_record = Path(tmp) / ".gpu-source.json"
                source_record.write_text(json.dumps(manifest, indent=2))
                subprocess.run(
                    [
                        "rsync",
                        "-ltp",
                        "-e",
                        shlex.join(args),
                        str(source_record),
                        destination + ":" + shlex.quote(self.remote_repo + "/.gpu-source.json"),
                    ],
                    check=True,
                )
                print("Incremental rsync source update complete.", flush=True)
                return manifest
            if not bundle.exists():
                manifest = self.pack(bundle)
            remote = "/tmp/vllm-source-" + uuid.uuid4().hex + ".tar.gz"
            self.upload(bundle, remote)
            self.execute(
                f"mkdir -p {shlex.quote(self.remote_repo)} {shlex.quote(self.state)} && tar -xzf {shlex.quote(remote)} -C {shlex.quote(self.remote_repo)}"
            )
            self.execute("unlink " + shlex.quote(remote), show=False)
        return manifest

    def bootstrap(self):
        manifest = self.sync()
        if manifest.get("native_dirty"):
            raise RuntimeError(
                "Native/build inputs differ from the wheel commit; use the vLLM native build workflow before claiming those edits are running."
            )
        self.seed_cache()
        self.stage_wheels()
        script = self.remote_repo + "/lab/skills/vllm-gpu-lab/scripts/bootstrap.sh"
        launch_log = self.state + "/bootstrap-launch-" + uuid.uuid4().hex[:8] + ".log"
        index = self.target.get("pypi_index") or (
            "https://mirrors.aliyun.com/pypi/simple" if self.target["region"].startswith("cn-") else "https://pypi.org/simple"
        )
        command = f"nohup env VLAB_PYPI_INDEX={shlex.quote(index)} bash {shlex.quote(script)} {shlex.quote(self.root)} > {shlex.quote(launch_log)} 2>&1 < /dev/null &"
        self.execute(command)
        print("Bootstrap launched. Run status to inspect its log; the local WebUI stays on the Mac.")

    def stage_wheels(self):
        manifest = self.repo / "lab/skills/vllm-gpu-lab/assets/wheels.json"
        if not manifest.exists():
            return
        data = json.loads(manifest.read_text())
        if data["source_commit"] != shell("git", "-C", str(self.repo), "rev-parse", "HEAD"):
            raise RuntimeError("Frozen wheel manifest belongs to another source commit; refresh the recovery recipe before rebuilding.")
        for wheel in data["wheels"]:
            if self.target.get("wheel_download") == "ecs":
                size = wheel.get("bytes")
                if not isinstance(size, int) or size <= 0:
                    raise RuntimeError("Direct download requires the verified wheel byte size in wheels.json.")
                script = self.remote_repo + "/lab/skills/vllm-gpu-lab/scripts/download-wheel.sh"
                self.execute("bash " + shlex.join([script, self.root + "/wheelhouse", wheel["filename"], wheel["url"], wheel["sha256"], str(size)]), timeout=3600)
                continue
            subprocess.run(
                [
                    sys.executable,
                    str(Path(__file__).with_name("relay_wheel.py")),
                    "--repo",
                    str(self.repo),
                    "--url",
                    wheel["url"],
                    "--sha256",
                    wheel["sha256"],
                ],
                check=True,
            )

    def seed_cache(self):
        cache = Path.home() / ".cache/huggingface/hub"
        count = 0
        with tempfile.TemporaryDirectory(prefix="vllm-hf-seed-") as tmp:
            bundle = Path(tmp) / "hf-configs.tar.gz"
            with tarfile.open(bundle, "w:gz", dereference=True) as archive:
                for model in ["models--facebook--opt-125m", "models--Qwen--Qwen3-0.6B", "models--Qwen--Qwen3-4B", "models--Qwen--Qwen1.5-7B"]:
                    base = cache / model
                    for folder in ["refs", "snapshots"]:
                        if not (base / folder).exists():
                            continue
                        for path in sorted((base / folder).rglob("*")):
                            if not path.is_file():
                                continue
                            if folder == "snapshots" and path.suffix not in {".json", ".txt", ".model", ".jinja", ".tiktoken"}:
                                continue
                            archive.add(path, arcname="hub/" + str(path.relative_to(cache)), recursive=False)
                            count += 1
            if not count:
                print("No local public-model config cache to seed; bootstrap will need online access.")
                return
            remote = "/tmp/vllm-hf-seed-" + uuid.uuid4().hex + ".tar.gz"
            self.upload(bundle, remote)
            self.execute(
                f"mkdir -p {shlex.quote(self.root + '/huggingface')} && tar -xzf {shlex.quote(remote)} -C {shlex.quote(self.root + '/huggingface')}"
            )
            self.execute("unlink " + shlex.quote(remote), show=False)
        print(f"Seeded {count} public config/tokenizer cache files; no weights or authentication tokens uploaded.")

    def status(self):
        lock = shlex.quote(self.state + "/bootstrap.flock")
        self.execute(
            f'if [ -d {shlex.quote(self.state + "/bootstrap.lock")} ] || {{ [ -f {lock} ] && ! flock -n {lock} -c true; }}; then echo BOOTSTRAP_RUNNING; elif [ -f {shlex.quote(self.state + "/bootstrap.exit")} ]; then printf "BOOTSTRAP_EXIT="; cat {shlex.quote(self.state + "/bootstrap.exit")}; fi; tail -n 35 {shlex.quote(self.state + "/bootstrap.log")}; df -h /'
        )

    def check_install(self):
        lock = shlex.quote(self.state + "/bootstrap.flock")
        self.execute(
            f'test "$(cat {shlex.quote(self.state + "/bootstrap.exit")})" = 0 && {{ [ ! -f {lock} ] || flock -n {lock} -c true; }}', show=False
        )
        text = self.execute(f"cat {shlex.quote(self.state + '/installed-source.json')}", show=False)
        installed = json.loads(text)
        source = json.loads(self.execute(f"cat {shlex.quote(self.remote_repo + '/.gpu-source.json')}", show=False))
        if installed["commit"] != source["commit"] or installed["native_sha256"] != source["native_sha256"]:
            raise RuntimeError("Native source/dependencies changed; rebuild before running.")

    def fetch(self, lab_id):
        output = self.repo / "lab/build" / f"lab{lab_id}.json"
        output.parent.mkdir(parents=True, exist_ok=True)
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:6]
        history = output.parent / "ecs" / stamp
        history.mkdir(parents=True)
        temporary = history / output.name
        self.download(f"{self.remote_repo}/lab/build/{output.name}", temporary)
        data = json.loads(temporary.read_text())
        if not isinstance(data, dict):
            raise RuntimeError("Probe result must be a JSON object.")
        source = json.loads(self.execute(f"cat {shlex.quote(self.remote_repo + '/.gpu-source.json')}", show=False))
        data.setdefault("machine", {})["ecs"] = {**self.target, "source_commit": source["commit"], "source_sha256": source["sha256"]}
        gpu_record = self.repo / "lab/build/ecs/gpu-check.json"
        if gpu_record.exists():
            check = json.loads(gpu_record.read_text())
            if (check.get("instance_id") == self.target["instance_id"]
                    and check.get("source_commit") == source["commit"]
                    and check.get("native_sha256") == source["native_sha256"]):
                data["gpu_check"] = check
        temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2))
        if output.exists():
            shutil.copy2(output, history / ("previous-" + output.name))
        shutil.copy2(temporary, output)
        print(f"Local WebUI result: {output}")

    def run(self, lab_id):
        self.sync()
        self.check_install()
        self.execute(
            f"bash -c {shlex.quote('source ' + shlex.quote(self.root + '/env.sh') + '; export VLAB_RUN_TARGET=local; cd ' + shlex.quote(self.remote_repo + '/lab') + '; exec flock -n ' + shlex.quote(self.state + '/lab.flock') + ' ./lab ' + lab_id)}",
            timeout=900,
        )
        self.fetch(lab_id)

    def smoke(self, dummy=False):
        self.check_install()
        model = "facebook/opt-125m" if dummy else self.root + "/models/Qwen3-0.6B"
        offline = "export HF_HUB_OFFLINE=1;" if dummy else ""
        command = f"source {shlex.quote(self.root + '/env.sh')}; export VLAB_SMOKE_OUTPUT={shlex.quote(self.state + '/smoke.json')}; export VLAB_SMOKE_DUMMY={int(dummy)}; {offline} export VLAB_SMOKE_MODEL={shlex.quote(model)}; cd {shlex.quote(self.remote_repo)}; exec flock -n {shlex.quote(self.state + '/lab.flock')} .venv/bin/python lab/skills/vllm-gpu-lab/scripts/smoke.py"
        self.execute("bash -c " + shlex.quote(command), timeout=900)
        out = self.repo / "lab/build/ecs"
        out.mkdir(parents=True, exist_ok=True)
        record = out / ("smoke-" + uuid.uuid4().hex[:8] + ".json")
        self.download(self.state + "/smoke.json", record)
        check = json.loads(record.read_text())
        source = json.loads(self.execute("cat " + shlex.quote(self.remote_repo + "/.gpu-source.json"), show=False))
        check.update(instance_id=self.target["instance_id"], region=self.target["region"],
                     source_commit=source["commit"], native_sha256=source["native_sha256"],
                     verified_at=dt.datetime.now(dt.timezone.utc).isoformat())
        record.write_text(json.dumps(check, indent=2) + "\n")
        (out / "gpu-check.json").write_text(json.dumps(check, indent=2) + "\n")

    def verify(self, real_model=False):
        self.sync()
        self.smoke(dummy=not real_model)
        self.run("03")
        self.records()
        result = {
            "verified_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "target": self.target,
            "gpu_execution": True,
            "pretrained_weights": real_model,
            "scheduler_and_local_result_roundtrip": True,
        }
        output = self.repo / "lab/build/ecs/verification.json"
        output.write_text(json.dumps(result, indent=2))
        print(json.dumps(result, indent=2))

    def model(self):
        remote = "/tmp/vllm-model-" + uuid.uuid4().hex + ".sh"
        self.upload(Path(__file__).with_name("prepare_model.sh"), remote)
        self.execute(
            f"mkdir -p {shlex.quote(self.state)}; nohup bash {shlex.quote(remote)} {shlex.quote(self.root)} > {shlex.quote(self.state + '/model.log')} 2>&1 < /dev/null &"
        )
        print("Official Qwen ModelScope download launched; inspect model-status before smoke.")

    def model_status(self):
        self.execute(
            f'if [ -f {shlex.quote(self.state + "/model.exit")} ]; then printf "MODEL_EXIT="; cat {shlex.quote(self.state + "/model.exit")}; fi; tail -c 1600 {shlex.quote(self.state + "/model.log")}; du -sh {shlex.quote(self.root + "/models")}'
        )

    def records(self):
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:6]
        out = self.repo / "lab/build/ecs" / stamp
        out.mkdir(parents=True)
        for name in ["bootstrap.log", "bootstrap.exit", "wheel.json", "installed-source.json", "requirements.resolved.txt"]:
            self.download(self.state + "/" + name, out / name)
        lock = self.repo / "lab/skills/vllm-gpu-lab/assets/requirements.lock"
        lock.parent.mkdir(parents=True, exist_ok=True)
        code = 'import importlib.metadata as m; print("\\n".join(sorted(d.metadata["Name"]+"=="+d.version for d in m.distributions() if d.metadata["Name"].lower() != "vllm")))'
        pins = self.execute(shlex.quote(self.remote_repo + "/.venv/bin/python") + " -c " + shlex.quote(code), show=False)
        lock.write_text(pins.strip() + "\n")
        versions = dict(line.split("==", 1) for line in pins.splitlines() if "==" in line)
        wheel_meta = json.loads((out / "wheel.json").read_text())
        required = [wheel_meta["filename"], "torch-" + versions["torch"] + "-", "triton-" + versions["triton"] + "-"]
        cache = Path.home() / ".cache/vllm-gpu-lab/wheels"
        receipts = list(cache.glob("*.whl.receipt.json"))
        wheels = []
        for prefix in required:
            matches = [path for path in receipts if path.name.startswith(prefix)]
            if len(matches) == 1:
                receipt = json.loads(matches[0].read_text())
                wheels.append({"filename": matches[0].name.removesuffix(".receipt.json"), "url": receipt["url"], "sha256": receipt["sha256"], "bytes": (cache / matches[0].name.removesuffix(".receipt.json")).stat().st_size})
        if len(wheels) == 3:
            commit = json.loads((out / "installed-source.json").read_text())["commit"]
            (lock.parent / "wheels.json").write_text(json.dumps({"source_commit": commit, "wheels": wheels}, indent=2))
            print("Saved exact wheel sources/checksums; replacement bootstrap will stage them automatically from the Mac cache.")
        print(f"Environment records: {out}\nDependency constraints for replacement: {lock}")

    def diagnostics(self):
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:6]
        out = self.repo / "lab/build/ecs" / ("diagnostics-" + stamp)
        out.mkdir(parents=True)
        lock = shlex.quote(self.state + "/bootstrap.flock")
        running = (
            self.execute(
                f"if [ -d {shlex.quote(self.state + '/bootstrap.lock')} ] || {{ [ -f {lock} ] && ! flock -n {lock} -c true; }}; then echo yes; else echo no; fi",
                show=False,
            ).strip()
            == "yes"
        )
        (out / "capture.json").write_text(
            json.dumps(
                {
                    "captured_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                    "installation_running": running,
                    "note": "Raw exit markers can belong to an earlier attempt while installation is running.",
                },
                indent=2,
            )
        )
        for name in [
            "bootstrap.log",
            "bootstrap.exit",
            "wheel.json",
            "installed-source.json",
            "requirements.resolved.txt",
            "model.exit",
            "model.sha256",
        ]:
            remote = self.state + "/" + name
            exists = self.execute(f"if [ -s {shlex.quote(remote)} ]; then echo yes; else echo no; fi", show=False)
            if exists.strip() == "yes":
                self.download(remote, out / name)
        instance = api(self.target, "DescribeInstances", InstanceIds=json.dumps([self.target["instance_id"]]))["Instances"]["Instance"][0]
        keys = ["InstanceId", "Status", "StoppedMode", "SpotInterruptionBehavior", "InstanceChargeType", "ImageId", "InstanceType"]
        (out / "instance.json").write_text(json.dumps({k: instance.get(k) for k in keys}, indent=2))
        print(f"Available setup evidence saved to {out}; this does not certify completed installation.")

    def inspect(self):
        instance = api(self.target, "DescribeInstances", InstanceIds=json.dumps([self.target["instance_id"]]))["Instances"]["Instance"][0]
        keys = ["InstanceId", "Status", "StoppedMode", "SpotInterruptionBehavior", "InstanceChargeType", "SpotStrategy", "InstanceType", "ImageId"]
        print(json.dumps({k: instance.get(k) for k in keys}, indent=2))
        disks = api(self.target, "DescribeDisks", InstanceId=self.target["instance_id"])
        print(json.dumps([{k: d.get(k) for k in ["DiskId", "Type", "Size", "DeleteWithInstance"]} for d in disks["Disks"]["Disk"]], indent=2))

    def repair(self):
        script = "set -e\ninstall -d -m 0755 /run/sshd\n/usr/sbin/sshd -t\nsystemctl enable --now ssh.service\nsystemctl is-active ssh.service"
        task = api(
            self.target,
            "RunCommand",
            Type="RunShellScript",
            ContentEncoding="Base64",
            **{"InstanceId.1": self.target["instance_id"]},
            CommandContent=base64.b64encode(script.encode()).decode(),
            Timeout="30",
            Name="vllm-lab-enable-existing-ssh",
        )
        for _ in range(15):
            time.sleep(2)
            result = api(self.target, "DescribeInvocationResults", InvokeId=task["InvokeId"], ContentEncoding="PlainText")
            records = result["Invocation"]["InvocationResults"]["InvocationResult"]
            if records and records[0]["InvocationStatus"] in ("Success", "Failed", "Timeout", "Stopped"):
                print(json.dumps(records[0], indent=2))
                if records[0]["InvocationStatus"] != "Success":
                    raise RuntimeError("SSH repair failed; inspect the result instead of retrying.")
                return
        raise RuntimeError("SSH repair status unresolved; inspect Cloud Assistant before retrying.")

    def lifecycle(self, operation, confirmation):
        if confirmation != self.target["instance_id"]:
            raise RuntimeError("--confirm-instance must match the target exactly.")
        if operation == "stop":
            api(self.target, "StopInstance", InstanceId=confirmation, StoppedMode="StopCharging", ForceStop="false")
        else:
            api(self.target, "StartInstance", InstanceId=confirmation)
        for _ in range(30):
            instance = api(self.target, "DescribeInstances", InstanceIds=json.dumps([confirmation]))["Instances"]["Instance"][0]
            status, mode = instance.get("Status"), instance.get("StoppedMode")
            print(json.dumps({"instance_id": confirmation, "status": status, "stopped_mode": mode}), flush=True)
            if operation == "stop" and status == "Stopped":
                if mode != "StopCharging":
                    raise RuntimeError("Instance stopped but economical billing NOT confirmed.")
                receipt = {"verified_at": dt.datetime.now(dt.timezone.utc).isoformat(), "instance_id": confirmation, "region": self.target["region"], "status": status, "stopped_mode": mode}
                receipt_path = self.repo / "lab/build/ecs/stop.json"
                receipt_path.parent.mkdir(parents=True, exist_ok=True)
                receipt_path.write_text(json.dumps(receipt, indent=2) + "\n")
                return
            if operation == "start" and status == "Running":
                return
            time.sleep(5)
        raise RuntimeError("State transition unconfirmed; inspect before retrying.")

    def schedule_stop(self, when, confirmation, role):
        if confirmation != self.target["instance_id"]:
            raise RuntimeError("--confirm-instance must match the target exactly.")
        at = dt.datetime.fromisoformat(when)
        if at.tzinfo is None or at <= dt.datetime.now(dt.timezone.utc):
            raise RuntimeError("--at must be a future ISO timestamp with a timezone.")
        record = self.repo / "lab/build/ecs/scheduled-stop.json"
        if record.exists():
            raise RuntimeError("A schedule record already exists. Inspect it before creating another.")
        instance_query = {"RegionId": self.target["region"], "InstanceIds": [confirmation]}
        template = {
            "FormatVersion": "OOS-2019-06-01",
            "Description": "One-time economical stop of the authorized vLLM GPU lab instance.",
            "RamRole": role,
            "Tasks": [
                {
                    "Name": "waitUntil",
                    "Action": "ACS::TimerTrigger",
                    "Properties": {
                        "Type": "at",
                        "Expression": at.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "EndDate": (at + dt.timedelta(minutes=10)).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "TimeZone": "UTC",
                    },
                },
                {
                    "Name": "economicalStop",
                    "Action": "ACS::ExecuteAPI",
                    "Properties": {
                        "Service": "ECS",
                        "API": "StopInstance",
                        "Parameters": {
                            "RegionId": self.target["region"],
                            "InstanceId": confirmation,
                            "StoppedMode": "StopCharging",
                            "ForceStop": False,
                        },
                    },
                },
                {
                    "Name": "verifyStopped",
                    "Action": "ACS::WaitFor",
                    "Properties": {
                        "Service": "ECS",
                        "API": "DescribeInstances",
                        "Parameters": instance_query,
                        "PropertySelector": ".Instances.Instance[0].Status",
                        "DesiredValues": ["Stopped"],
                    },
                },
                {
                    "Name": "verifyBilling",
                    "Action": "ACS::WaitFor",
                    "Properties": {
                        "Service": "ECS",
                        "API": "DescribeInstances",
                        "Parameters": instance_query,
                        "PropertySelector": ".Instances.Instance[0].StoppedMode",
                        "DesiredValues": ["StopCharging"],
                    },
                },
            ],
        }
        result = api(
            self.target,
            "StartExecution",
            service="oos",
            version="2019-06-01",
            TemplateContent=json.dumps(template),
            Mode="Automatic",
            ClientToken=str(uuid.uuid4()),
        )
        record.parent.mkdir(parents=True, exist_ok=True)
        record.write_text(json.dumps({"target": self.target, "at": when, "result": result}, indent=2))
        print(json.dumps(result, indent=2))
        print("Cloud-side stop scheduled; final Stopped + StopCharging state still needs verification.")

    def schedule_status(self):
        record = json.loads((self.repo / "lab/build/ecs/scheduled-stop.json").read_text())
        result = api(self.target, "ListExecutions", service="oos", version="2019-06-01", ExecutionId=record["result"]["Execution"]["ExecutionId"])
        print(json.dumps(result, indent=2))

    def cancel_schedule(self, confirmation):
        if confirmation != self.target["instance_id"]:
            raise RuntimeError("Confirmation must match the current instance.")
        path = self.repo / "lab/build/ecs/scheduled-stop.json"
        record = json.loads(path.read_text())
        if record["target"]["instance_id"] != confirmation:
            raise RuntimeError("Stored schedule belongs to a different instance.")
        execution = record["result"]["Execution"]["ExecutionId"]
        query = dict(service="oos", version="2019-06-01", ExecutionId=execution)
        status = api(self.target, "ListExecutions", **query)["Executions"][0]["Status"]
        if status not in ("Cancelled", "Success", "Failed"):
            api(self.target, "CancelExecution", **query)
        result = api(self.target, "ListExecutions", **query)["Executions"][0]
        if result["Status"] not in ("Cancelled", "Success", "Failed"):
            raise RuntimeError("Cancellation not yet final; inspect before rescheduling.")
        archive = path.with_name("scheduled-stop-" + execution + ".json")
        path.rename(archive)
        print(f"Archived {execution}: {result['Status']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    commands = parser.add_subparsers(dest="action", required=True)
    target = commands.add_parser("target")
    target.add_argument("instance_id")
    target.add_argument("region")
    target.add_argument("--profile", default="vllm-lab")
    target.add_argument("--remote-root", default="/root/vllm-lab")
    target.add_argument("--wheel-download", choices=["relay", "ecs"], default="relay", help="Use the Mac cache relay or four-range direct ECS download")
    target.add_argument("--pypi-index", help="Override regional default: Alibaba mirror in cn-*; official PyPI elsewhere")
    for action in [
        "inspect",
        "repair-login",
        "bootstrap",
        "sync",
        "status",
        "pack",
        "schedule-status",
        "install-skill",
        "records",
        "diagnostics",
        "seed-cache",
        "model",
        "model-status",
    ]:
        commands.add_parser(action)
    commands.add_parser("smoke").add_argument("--dummy", action="store_true", help="Offline synthetic weights; execution check, not model quality")
    commands.add_parser("verify").add_argument(
        "--real-model", action="store_true", help="Use downloaded pretrained Qwen instead of a fast dummy check"
    )
    for action in ["run", "fetch"]:
        commands.add_parser(action).add_argument("lab_id", choices=[f"{i:02}" for i in range(1, 100)])
    commands.add_parser("retain-disk").add_argument("disk_id")
    for action in ["start", "stop", "cancel-schedule"]:
        commands.add_parser(action).add_argument("--confirm-instance", required=True)
    schedule = commands.add_parser("schedule-stop")
    schedule.add_argument("--at", required=True)
    schedule.add_argument("--confirm-instance", required=True)
    schedule.add_argument("--role", required=True, help="Existing OOS role authorized for this instance")
    ssh = commands.add_parser("ssh-config")
    ssh.add_argument("--identity", type=Path, default=Path.home() / ".ssh/vllm_gpu_lab")
    ssh.add_argument("--user", default="root")
    args = parser.parse_args()
    repo = args.repo.resolve()
    if not (repo / "lab/lab").is_file():
        raise RuntimeError("--repo must name the local vLLM checkout containing lab/.")
    config = repo / "lab/.gpu-target.json"
    if args.action == "install-skill":
        destination = Path.home() / ".codex/skills/vllm-gpu-lab"
        source = repo / "lab/skills/vllm-gpu-lab"
        shutil.copytree(source, destination, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        print(destination)
        return
    if args.action == "target":
        if not args.instance_id.startswith("i-") or not args.remote_root.startswith("/") or ".." in Path(args.remote_root).parts:
            raise RuntimeError("Invalid instance ID or remote root.")
        config.write_text(
            json.dumps(
                {
                    "instance_id": args.instance_id,
                    "region": args.region,
                    "profile": args.profile,
                    "remote_root": args.remote_root,
                    "pypi_index": args.pypi_index,
                    "wheel_download": args.wheel_download,
                },
                indent=2,
            )
        )
        print(config)
        return
    runner = Runner(repo, json.loads(config.read_text()))
    if args.action == "pack":
        with tempfile.TemporaryDirectory() as tmp:
            runner.pack(Path(tmp) / "source.tar.gz")
    elif args.action in ("run", "fetch"):
        getattr(runner, args.action)(args.lab_id)
    elif args.action in ("stop", "start"):
        runner.lifecycle(args.action, args.confirm_instance)
    elif args.action == "cancel-schedule":
        runner.cancel_schedule(args.confirm_instance)
    elif args.action == "ssh-config":
        runner.configure_ssh(args.identity, args.user)
    elif args.action == "schedule-stop":
        runner.schedule_stop(args.at, args.confirm_instance, args.role)
    elif args.action == "schedule-status":
        runner.schedule_status()
    elif args.action == "seed-cache":
        runner.seed_cache()
    elif args.action == "model-status":
        runner.model_status()
    elif args.action == "smoke":
        runner.smoke(args.dummy)
    elif args.action == "verify":
        runner.verify(args.real_model)
    elif args.action == "repair-login":
        runner.repair()
    elif args.action == "retain-disk":
        disks = api(runner.target, "DescribeDisks", InstanceId=runner.target["instance_id"])["Disks"]["Disk"]
        if args.disk_id not in [d["DiskId"] for d in disks]:
            raise RuntimeError("Disk does not belong to the configured instance.")
        api(runner.target, "ModifyDiskAttribute", DiskId=args.disk_id, DeleteWithInstance="false")
        runner.inspect()
    else:
        getattr(runner, args.action)()


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, KeyError, ValueError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        sys.exit(1)
