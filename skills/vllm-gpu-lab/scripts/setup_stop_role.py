"""Create a stop-only OOS role after explicit user authorization for IAM changes."""

import argparse
import json
from pathlib import Path

from gpu_lab import api

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--repo", type=Path, required=True)
parser.add_argument("--confirm-instance", required=True)
args = parser.parse_args()
target = json.loads((args.repo / "lab/.gpu-target.json").read_text())
if args.confirm_instance != target["instance_id"]:
    raise SystemExit("Confirmation does not match the configured ECS.")
identity = api(target, "GetCallerIdentity", service="sts", version="2015-04-01")
account = identity["AccountId"]
role = "VllmGpuLabStop-" + target["instance_id"][2:]
trust = {"Version": "1", "Statement": [{"Effect": "Allow", "Principal": {"Service": ["oos.aliyuncs.com"]}, "Action": "sts:AssumeRole"}]}
policy = {
    "Version": "1",
    "Statement": [
        {"Effect": "Allow", "Action": ["ecs:StopInstance"], "Resource": [f"acs:ecs:{target['region']}:{account}:instance/{target['instance_id']}"]},
        {"Effect": "Allow", "Action": ["ecs:DescribeInstances"], "Resource": ["*"]},
    ],
}
api(
    target,
    "CreateRole",
    service="ram",
    version="2015-05-01",
    RoleName=role,
    AssumeRolePolicyDocument=json.dumps(trust),
    Description="OOS may stop only the authorized vLLM GPU lab instance and query instance status.",
)
api(
    target,
    "CreatePolicy",
    service="ram",
    version="2015-05-01",
    PolicyName=role,
    PolicyDocument=json.dumps(policy),
    Description="Stop one vLLM lab ECS; no start, delete, disk, or instance-creation permissions.",
)
api(target, "AttachPolicyToRole", service="ram", version="2015-05-01", RoleName=role, PolicyName=role, PolicyType="Custom")
record = args.repo / "lab/build/ecs/stop-role.json"
record.parent.mkdir(parents=True, exist_ok=True)
record.write_text(json.dumps({"role": role, "trust": trust, "policy": policy}, indent=2))
print(json.dumps({"role": role, "policy": policy}, indent=2))
