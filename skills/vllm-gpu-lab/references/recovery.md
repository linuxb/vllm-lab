# GPU runner runbook

Read this when you build a new ECS runner, bring a stopped one back, or a step fails. It answers three questions: which commands to
run, how to tell the runner works, and how to fix the failures already understood. It is not a history: run evidence lives in the ignored
`lab/build/ecs/`, and what changed lives in git. When you understand a new failure, add or update one row of the table below.

Run every command on the Mac, from `lab/`. The Mac keeps the source and the WebUI; ECS only executes.

## Known-good baseline

- Alibaba Cloud Ubuntu 24.04 GPU image with the NVIDIA driver (580.126.09) and CUDA Toolkit 13.0 preinstalled; one full A10 24GB; x86_64;
  a cloud system disk of at least 100 GB.
- Python environment: Torch 2.14.0 for the wheel's CUDA variant (`VLAB_CUDA_VARIANT`, default `cu132`), the precompiled vLLM wheel of the local commit, the resolved dependencies in
  `assets/requirements.lock`. ECS downloads all of them itself. Remote paths are absolute under `/root/vllm-lab`.
- The user gives the instance ID and region for each session, and they can change. `./lab gpu target ID REGION` stores them in ignored
  `lab/.gpu-target.json` (the pinned SSH route goes to `.gpu-ssh.json` and `.gpu-known-hosts`). Never write a concrete instance ID or
  region into docs, code, committed data or notes; a region you did not query proves nothing about an instance.

## Bring back a stopped runner

```bash
./lab gpu target ID REGION              # when the user names an instance other than the stored one
./lab gpu inspect                       # the right instance, and its status
./lab gpu start --confirm-instance ID   # billed: needs the user's go-ahead every time
./lab gpu verify                        # reuses the installed environment; no bootstrap
./lab NN --source a10                   # any data source with runner ecs; saves into lab/sources/a10/
./lab gpu stop --confirm-instance ID    # pull results first; verifies Stopped + StopCharging
```

A different instance also needs `ssh-config`, and `bootstrap` unless its disk already holds the environment; `verify` tells you which.

## Build a new or replacement runner

```bash
./lab gpu target ID REGION             # the ones the user gave; local config only, creates nothing
./lab gpu inspect                       # also shows disk DeleteWithInstance
./lab gpu ssh-config                    # the dedicated key must already be bound to the instance
./lab gpu repair-login                  # only for the Workbench login failure in the table
./lab gpu bootstrap                     # detached on ECS; survives a dropped connection
./lab gpu status                        # poll with pauses until BOOTSTRAP_EXIT=0
./lab gpu verify
./lab 03 --source a10                   # a first ECS run into a10; ./lab serve --source a10 reads it
```

`bootstrap` uploads the local source (uncommitted edits included); ECS then downloads the packages, the vLLM wheel of the local commit,
and the model configs and tokenizers the probes read (the list is in `scripts/bootstrap.sh`). It is safe to rerun after an interruption: the venv and the uv cache stay on the disk, so never delete the cache to
retry. `sync` refuses deleted source files; after a deletion, pick a fresh `--remote-root` and bootstrap again. C++/CUDA edits need a
native build; the precompiled wheel does not contain them.

## Acceptance levels

A higher level never passes just because a lower one did.

1. **Cloud:** the right instance and region, Running, a Workbench or SSH command succeeds.
2. **Hardware:** `nvidia-smi` sees the A10. Its "CUDA Version" is what the driver supports, not proof that `nvcc` is on PATH.
3. **Packages:** bootstrap exit 0, source and wheel at the same commit, `torch.cuda.is_available()`, native vLLM imports.
4. **GPU execution:** `verify` generates tokens through the public `LLM` with OPT-125m dummy weights. This says nothing about model quality.
5. **Lab round trip:** a lab runs on ECS and its JSON comes back to `lab/build/` with instance and source provenance.
6. **Pretrained model (optional):** `model` finishes, hashes match, `verify --real-model` passes.
7. **Cost:** after `stop`, both `Status=Stopped` and `StoppedMode=StopCharging`. A scheduled stop that is still waiting is not a stop.

## Known failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| Workbench login fails with `Neither ssh.service nor sshd.service found` | socket activation left `ssh.service` disabled; `/run/sshd` missing | `./lab gpu repair-login` (creates `/run/sshd`, enables and starts the existing service) |
| Workbench `upload`/`download` prints plain text despite `--output json` | Workbench 1.0.4 behaviour | accept the transfer, check the SHA256 yourself; `exec` JSON uses `stdout`/`stderr`/`exit_code` |
| Parallel Workbench calls close the connection, or time out with exit 0 | Workbench limits | use the pinned SSH route; never retry a billed or mutating command automatically |
| `ssh` exits 255 "server not responding" mid-run; the cloud API fails at the same moment | the Mac's network dropped; a remote command tied to the SSH session does not outlive it | check the remote first; for long runs start the lab detached on ECS (`setsid nohup … ./lab NN`), wait for its exit file, then `./lab gpu fetch NN` |
| A probe on ECS fails offline: a model's `config.json` is not in the cache | the model is not in bootstrap's config list | add it to the list in `scripts/bootstrap.sh`, then rerun `./lab gpu bootstrap` |
| Bootstrap fails downloading model configs from Hugging Face | ECS has no working route to huggingface.co | check from ECS with `curl -I https://huggingface.co`; fix the route, then rerun `bootstrap` |
| ModelScope download resets (curl 56) | CDN drops long transfers | keep the `.part` files, retry within the script's bound; pretrained acceptance stays open until it completes |
| Downloads on ECS crawl | public output bandwidth below 10 Mbps also caps input (2 Mbps once gave ~1.3 MB/s, 100 Mbps ~12.8 MB/s) | inspect bandwidth before blaming the region; raising it is billed and needs the user's approval |
| Torch cu132 lands in the build environment | pip build isolation picks the newest Torch | already fixed in `bootstrap.sh`: Torch of the chosen CUDA variant and build deps first, then editable vLLM with `--no-deps --no-build-isolation` |
| Bootstrap fails on missing `requirements/build/` | an old exclusion rule dropped every `build` directory | fixed; the source snapshot asserts the build inputs are present |
| `nvcc` not found although toolkits exist | `/usr/local/cuda-13.0/bin` not on PATH | `env.sh` (written by bootstrap) sets PATH; source it in remote commands |
| `./lab serve` fails in Vite | the shell picked Node 18 | the launcher picks a supported Node; set `VLAB_NODE_BIN` if none is found |
| First sampling run pauses about 75 s | FlashInfer JIT compiles its sampling kernels once | expected; later runs are fast |

## Disks and reclaimed instances

- `inspect` shows `DeleteWithInstance` for each disk. `true` means releasing the instance also deletes the installed environment;
  `./lab gpu retain-disk DISK_ID` keeps it, and the disk keeps costing money even while the instance is stopped.
- A retained disk from a reclaimed instance: inspect its partitions before attaching or mounting, never format it, and mount it so the
  environment is back at `/root/vllm-lab` (the venv uses absolute paths). Then check the driver and run acceptance again. Let the user
  choose the disk and the replacement first.
- The helper never creates an instance, an image or a snapshot, and never widens RAM permissions; each of those needs the user's
  explicit authorization.
