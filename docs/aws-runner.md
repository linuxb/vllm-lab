# AWS runner

The AWS adapter keeps source editing and the WebUI on the Mac. It sends commands
through Systems Manager to one EC2 GPU instance. Its local target receipt is
`build/aws/target.json`; credentials remain in the local AWS CLI profile. No
inbound security-group rules are required. Source transfer uses a temporary
private encrypted S3 bucket and deletes the object and bucket afterwards.

After provisioning:

```bash
./lab aws start --minutes 115        # reserve time and verify cloud stop before starting
./lab aws bootstrap                 # sync source and launch the shared installer
./lab aws status                    # instance, GPU, watchdog and installer progress
./lab aws verify                    # real CUDA dummy-weight generation + CPU Lab03
./lab 04 --source NAME              # NAME: a data source with runner aws
./lab serve --source NAME           # view the returned results locally
./lab aws stop --confirm-instance INSTANCE_ID
```

`verify` uses dummy weights to check CUDA execution, not model quality. Lab03 is
a CPU scheduler simulation. Source names should describe the hardware actually
provisioned. Results larger than SSM's inline output limit currently require a
separate download; the adapter rejects them instead of saving truncated data.

## Cost plan

The instance, its region and its hourly price live in the ignored target receipt `build/aws/target.json`, never in this repo: the user
names the instance each session. A stopped instance still pays for its EBS volume, and a public IPv4 address costs money while
attached.

The instance uses a systemd watchdog for a two-hour boot limit and six-hour
UTC calendar month limit. The start command also reserves the requested time
in the local receipt and verifies a one-time EventBridge Scheduler stop before
starting EC2. The receipt conservatively counts the full reservation even
after an early stop. Use the start command for each session.

The project has a $20 monthly AWS Budget with advance alerts. Billing data
arrives after usage accrues. The runtime controls provide the primary spending
protection for this instance.

## Known failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| `SendCommand` fails with `InvalidInstanceId … not in a valid state` right after start | the SSM agent is not online yet | wait a minute after `running`, then retry |
| `aws: [ERROR]: Your session has expired` | the `aws login` session ended | `aws login --profile <profile in build/aws/target.json>` |
| Bootstrap ends with `HTTP Error 404` on `wheels.vllm.ai/<commit>/<variant>/vllm/metadata.json` | upstream moved its wheels to another CUDA variant | check which variant folder exists for the commit and set `VLAB_CUDA_VARIANT` (default `cu132`) |
| Lab 04 `bench forward` runs out of CUDA memory at `decode128-256` on the A10G with vLLM e35ab41175 | the process fills all 22 GiB whatever `--gpu-memory-utilization` is (0.84 and 0.80 both fail); not yet diagnosed | Lab 04's reference data stays on vLLM f9db1756e9 until this is fixed |
