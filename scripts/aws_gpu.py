"""AWS GPU lab mirror: source/UI stay on the Mac, execution uses SSM."""

import argparse
import base64
import datetime as dt
import fcntl
import gzip
import importlib.util
import json
import shlex
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
REPO = LAB.parent
STATE = LAB / "build/aws"


def aws(service, operation, params=None, region=None):
    target = json.loads((STATE / "target.json").read_text())
    cmd = [
        "aws",
        service,
        operation,
        "--profile",
        target["profile"],
        "--region",
        region or target["region"],
        "--output",
        "json",
        "--no-cli-pager",
    ]
    if params:
        cmd += ["--cli-input-json", json.dumps(params)]
    if service == "s3api":
        s3_region = region or target["region"]
        cmd += ["--endpoint-url", f"https://s3.{s3_region}.amazonaws.com"]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stderr.strip())
    return json.loads(result.stdout or "{}")


def target():
    config = json.loads((STATE / "target.json").read_text())
    if not config.get("instance_id"):
        raise RuntimeError("No AWS instance has been provisioned yet.")
    return config


def execute(command, timeout=600):
    t = target()
    sent = aws(
        "ssm",
        "send-command",
        {
            "InstanceIds": [t["instance_id"]],
            "DocumentName": "AWS-RunShellScript",
            "Parameters": {"commands": [command], "executionTimeout": [str(timeout)]},
            "TimeoutSeconds": 60,
        },
    )
    command_id = sent["Command"]["CommandId"]
    deadline = time.monotonic() + timeout + 60
    while time.monotonic() < deadline:
        time.sleep(3)
        try:
            result = aws(
                "ssm",
                "get-command-invocation",
                {"CommandId": command_id, "InstanceId": t["instance_id"]},
            )
        except RuntimeError as error:
            if any(
                message in str(error)
                for message in (
                    "InvocationDoesNotExist",
                    "UNEXPECTED_EOF_WHILE_READING",
                    "Read timeout on endpoint URL",
                )
            ):
                continue
            raise
        if result["Status"] in {"Pending", "InProgress", "Delayed"}:
            continue
        if result["Status"] != "Success":
            raise RuntimeError(
                result.get("StandardOutputContent", "")
                + result.get("StandardErrorContent", "")
                + "\n"
                + result["Status"]
            )
        return result.get("StandardOutputContent", "")
    raise TimeoutError("SSM command still running: " + command_id)


def fetch(remote, local):
    encoded = execute("gzip -c " + shlex.quote(remote) + " | base64 -w0")
    if len(encoded) >= 23000:
        raise RuntimeError(
            "Result exceeds SSM inline output; fetch a smaller artifact "
            "to avoid truncation."
        )
    data = gzip.decompress(base64.b64decode(encoded.strip()))
    local.parent.mkdir(parents=True, exist_ok=True)
    local.write_bytes(data)


def sync():
    spec = importlib.util.spec_from_file_location(
        "ecs_pack", LAB / "skills/vllm-gpu-lab/scripts/gpu_lab.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    t = target()
    root = t["root"]
    endpoint = f"https://s3.{t['region']}.amazonaws.com"
    with tempfile.TemporaryDirectory() as temp:
        archive = Path(temp) / "source.tar.gz"
        manifest = module.Runner(REPO, {"remote_root": root}).pack(archive)
        bucket = "vllm-lab-transfer-" + t["account"] + "-" + uuid.uuid4().hex[:8]
        created = False
        uploaded = False
        try:
            aws(
                "s3api",
                "create-bucket",
                {
                    "Bucket": bucket,
                    "CreateBucketConfiguration": {"LocationConstraint": t["region"]},
                },
            )
            created = True
            aws(
                "s3api",
                "put-public-access-block",
                {
                    "Bucket": bucket,
                    "PublicAccessBlockConfiguration": {
                        "BlockPublicAcls": True,
                        "IgnorePublicAcls": True,
                        "BlockPublicPolicy": True,
                        "RestrictPublicBuckets": True,
                    },
                },
            )
            aws(
                "s3api",
                "put-bucket-encryption",
                {
                    "Bucket": bucket,
                    "ServerSideEncryptionConfiguration": {
                        "Rules": [
                            {
                                "ApplyServerSideEncryptionByDefault": {
                                    "SSEAlgorithm": "AES256"
                                }
                            }
                        ]
                    },
                },
            )
            cmd = [
                "aws",
                "s3",
                "cp",
                str(archive),
                f"s3://{bucket}/source.tar.gz",
                "--only-show-errors",
                "--profile",
                t["profile"],
                "--region",
                t["region"],
                "--endpoint-url",
                endpoint,
                "--cli-connect-timeout",
                "10",
                "--cli-read-timeout",
                "25",
                "--no-cli-pager",
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
            uploaded = True
            url = subprocess.check_output(
                [
                    "aws",
                    "s3",
                    "presign",
                    "s3://" + bucket + "/source.tar.gz",
                    "--expires-in",
                    "900",
                    "--profile",
                    t["profile"],
                    "--region",
                    t["region"],
                    "--endpoint-url",
                    endpoint,
                ],
                text=True,
            ).strip()
            command = (
                "set -eu; mkdir -p "
                + shlex.quote(root + "/vllm")
                + "; curl -fsSL --retry 2 "
                + shlex.quote(url)
            )
            command += (
                " -o /tmp/vllm-source.tar.gz; tar -xzf /tmp/vllm-source.tar.gz -C "
                + shlex.quote(root + "/vllm")
            )
            command += "; rm /tmp/vllm-source.tar.gz; printf SOURCE_SYNC_OK"
            print(execute(command))
            (STATE / "source.json").write_text(json.dumps(manifest, indent=2) + "\n")
        finally:
            if uploaded:
                aws(
                    "s3api", "delete-object", {"Bucket": bucket, "Key": "source.tar.gz"}
                )
            if created:
                aws("s3api", "delete-bucket", {"Bucket": bucket})


def bootstrap():
    sync()
    root = target()["root"]
    # The shared installer uses the official PyPI index outside mainland China.
    cmd = (
        "mkdir -p "
        + shlex.quote(root + "/state")
        + "; nohup env VLAB_PYPI_INDEX=https://pypi.org/simple "
        "VLAB_CUDA_HOME=/usr/local/cuda bash "
    )
    cmd += (
        shlex.quote(root + "/vllm/lab/skills/vllm-gpu-lab/scripts/bootstrap.sh")
        + " "
        + shlex.quote(root)
    )
    cmd += " >/root/vllm-lab/state/launch.log 2>&1 </dev/null &"
    print(execute(cmd))
    print("Installation launched; ./lab aws status shows progress.")


def status():
    t = target()
    instances = aws("ec2", "describe-instances", {"InstanceIds": [t["instance_id"]]})
    instance = instances["Reservations"][0]["Instances"][0]
    print(
        json.dumps(
            {
                "instance_id": t["instance_id"],
                "state": instance["State"]["Name"],
                "scheduled_stop_utc": t.get("scheduled_stop_utc"),
            },
            indent=2,
        )
    )
    if instance["State"]["Name"] == "running":
        print(
            execute(
                "nvidia-smi --query-gpu=name,memory.total,driver_version "
                "--format=csv,noheader; "
                "cat /var/lib/vllm-lab/runtime.json; "
                "systemctl is-active vllm-lab-watchdog.timer; "
                "if test -f /root/vllm-lab/state/bootstrap.exit; "
                "then printf '\\nBOOTSTRAP_EXIT='; "
                "cat /root/vllm-lab/state/bootstrap.exit; fi; "
                "tail -c 2400 /root/vllm-lab/state/bootstrap.log 2>/dev/null || true"
            )
        )


def run(lab_id, source=None):
    if not lab_id.isdigit() or len(lab_id) != 2:
        raise ValueError("Lab ID must contain two digits")
    if source:
        import sys

        sys.path.insert(0, str(LAB / "labs/common"))
        import sources

        if sources.load(source)["runner"] != "aws":
            raise ValueError("Source must use runner aws")
    root = target()["root"]
    command = (
        "set -euo pipefail; source "
        + shlex.quote(root + "/env.sh")
        + "; cd "
        + shlex.quote(root + "/vllm/lab")
    )
    command += (
        "; exec flock -n " + shlex.quote(root + "/state/lab.flock") + " ./lab " + lab_id
    )
    print(execute("bash -c " + shlex.quote(command), timeout=1800))
    output = STATE / ("lab" + lab_id + ".json")
    fetch(root + "/vllm/lab/build/lab" + lab_id + ".json", output)
    provenance = json.loads((STATE / "source.json").read_text())
    data = json.loads(output.read_text())
    data.setdefault("machine", {})["aws"] = {
        "source_commit": provenance["commit"],
        "source_sha256": provenance["sha256"],
    }
    record = STATE / "gpu-check.json"
    if record.exists():
        check = json.loads(record.read_text())
        if (
            check.get("instance_id") == target()["instance_id"]
            and check.get("source_commit") == provenance["commit"]
            and check.get("native_sha256") == provenance["native_sha256"]
        ):
            data["gpu_check"] = check
    output.write_text(json.dumps(data, indent=2) + "\n")
    if source:
        sources.save(source, lab_id, output)
    print(output)


def verify():
    root = target()["root"]
    command = (
        "set -euo pipefail; source "
        + shlex.quote(root + "/env.sh")
        + "; cd "
        + shlex.quote(root + "/vllm")
    )
    command += (
        "; export HF_HUB_OFFLINE=1 VLAB_SMOKE_DUMMY=1 VLAB_SMOKE_OUTPUT="
        + shlex.quote(root + "/state/smoke.json")
    )
    command += "; .venv/bin/python lab/skills/vllm-gpu-lab/scripts/smoke.py"
    print(execute("bash -c " + shlex.quote(command), timeout=900))
    fetch(root + "/state/smoke.json", STATE / "gpu-check.json")
    check = json.loads((STATE / "gpu-check.json").read_text())
    source = json.loads((STATE / "source.json").read_text())
    check.update(
        instance_id=target()["instance_id"],
        region=target()["region"],
        source_commit=source["commit"],
        native_sha256=source["native_sha256"],
        verified_at=dt.datetime.now(dt.UTC).isoformat(),
    )
    (STATE / "gpu-check.json").write_text(json.dumps(check, indent=2) + "\n")
    run("03", target()["source"])
    fetch(
        root + "/state/requirements.resolved.txt", STATE / "requirements.resolved.txt"
    )


def stop(confirm):
    t = target()
    if confirm != t["instance_id"]:
        raise ValueError("Confirm the exact instance ID")
    print(
        json.dumps(aws("ec2", "stop-instances", {"InstanceIds": [confirm]}), indent=2)
    )


def start(minutes):
    if not 3 <= minutes <= 115:
        raise ValueError("Choose a session length from 3 to 115 minutes")
    with (STATE / "runtime.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        t = target()
        instance_id = t["instance_id"]
        role = t["stop_role"]
        instances = aws("ec2", "describe-instances", {"InstanceIds": [instance_id]})
        instance = instances["Reservations"][0]["Instances"][0]
        if instance["State"]["Name"] != "stopped":
            raise RuntimeError("Instance must be stopped before starting a session")
        if previous := t.get("schedule"):
            try:
                pending = aws("scheduler", "get-schedule", {"Name": previous})
            except RuntimeError as error:
                if "ResourceNotFoundException" not in str(error):
                    raise
            else:
                if json.loads(pending["Target"]["Input"]) != {
                    "InstanceIds": [instance_id]
                }:
                    raise RuntimeError("Previous stop schedule has a different target")
                aws("scheduler", "delete-schedule", {"Name": previous})
        now = dt.datetime.now(dt.UTC)
        month = now.strftime("%Y-%m")
        ledger = t.setdefault("reserved_runtime_minutes", {})
        remaining = t["monthly_hours"] * 60 - ledger.get(month, 0)
        # Reserve up to the next minute for Scheduler's invocation precision.
        if minutes + 1 > remaining:
            raise RuntimeError(f"Only {remaining} minutes remain this month")
        when = now + dt.timedelta(minutes=minutes)
        if when.strftime("%Y-%m") != month:
            raise RuntimeError("Run this session within one UTC billing month")
        name = f"vllm-lab-stop-{instance_id}-{uuid.uuid4().hex[:8]}"
        schedule = {
            "Name": name,
            "GroupName": "default",
            "ScheduleExpression": f"at({when:%Y-%m-%dT%H:%M:%S})",
            "ScheduleExpressionTimezone": "UTC",
            "FlexibleTimeWindow": {"Mode": "OFF"},
            "ActionAfterCompletion": "DELETE",
            "Target": {
                "Arn": "arn:aws:scheduler:::aws-sdk:ec2:stopInstances",
                "RoleArn": f"arn:aws:iam::{t['account']}:role/{role}",
                "Input": json.dumps({"InstanceIds": [instance_id]}),
                "RetryPolicy": {
                    "MaximumEventAgeInSeconds": 600,
                    "MaximumRetryAttempts": 5,
                },
            },
        }
        aws("scheduler", "create-schedule", schedule)
        armed = aws("scheduler", "get-schedule", {"Name": name})
        if (
            armed["State"] != "ENABLED"
            or armed["ScheduleExpression"] != schedule["ScheduleExpression"]
            or armed["Target"]["Arn"] != schedule["Target"]["Arn"]
            or json.loads(armed["Target"]["Input"]) != {"InstanceIds": [instance_id]}
            or dt.datetime.now(dt.UTC) + dt.timedelta(minutes=1) >= when
        ):
            raise RuntimeError("Could not verify a future cloud stop. Start canceled.")
        ledger[month] = ledger.get(month, 0) + minutes + 1
        t.update(schedule=name, scheduled_stop_utc=when.isoformat())
        staging = STATE / "target.json.tmp"
        staging.write_text(json.dumps(t, indent=2) + "\n")
        staging.replace(STATE / "target.json")
        print(f"Cloud stop armed at {when.isoformat()}", flush=True)
        print(json.dumps(aws("ec2", "start-instances", {"InstanceIds": [instance_id]})))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("sync", "bootstrap", "status", "verify"):
        commands.add_parser(name)
    p = commands.add_parser("run")
    p.add_argument("lab_id")
    p.add_argument("--source")
    p = commands.add_parser("exec")
    p.add_argument("shell")
    p = commands.add_parser("stop")
    p.add_argument("--confirm-instance", required=True)
    p = commands.add_parser("start")
    p.add_argument("--minutes", type=int, default=115)
    args = parser.parse_args()
    if args.command == "run":
        run(args.lab_id, args.source)
    elif args.command == "exec":
        print(execute(args.shell))
    elif args.command == "stop":
        stop(args.confirm_instance)
    elif args.command == "start":
        start(args.minutes)
    else:
        globals()[args.command]()


if __name__ == "__main__":
    main()
