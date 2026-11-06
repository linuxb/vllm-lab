# Fresh ECS and acceptance

Run commands on the Mac from the local `lab/` directory. Do not move the source of truth or serve the WebUI on ECS.

```bash
./lab gpu target NEW_INSTANCE_ID ap-northeast-2
./lab gpu inspect
./lab gpu ssh-config                 # preferred for commands and bulk files; dedicated key must already be bound
# Only for the known Workbench SSH-service detection failure:
./lab gpu repair-login
./lab gpu bootstrap
./lab gpu status
# Wait for BOOTSTRAP_EXIT=0 before acceptance:
./lab gpu verify
./lab serve --ecs
./lab gpu install-skill
```

`bootstrap` is detached from the Mac connection. Poll status with bounded waits and inspect errors before retrying. Its Linux `flock` releases on process death/reboot; it must not require deletion of stale locks after reclamation. Compatibility handling archives a legacy lock directory only after verifying the corresponding bootstrap process is absent. Source sync is refused while installation is running to avoid overwriting an executing shell script. Source deletion requires a fresh remote root; C++/CUDA edits require an actual native build, not the original precompiled wheel.

After a normal economical stop and subsequent start, `inspect`, `status`, and `verify` should reuse disk-installed packages/caches. If bootstrap was interrupted, rerun it; the Python venv and uv cache survive on the disk. Do not remove the uv cache to retry. For a replacement without the disk, bootstrap downloads packages again; fast acceptance itself needs only small cached configs/tokenizer and dummy weights. Network download time is not a guarantee of fast provisioning. A custom image or reusing a retained disk can reduce future downloads, but creating snapshots/images or billed ECS needs its own authorization.

For a reclaimed instance with a retained disk, inspect the disk and its existing partitions before attaching/mounting it; do not format it. The venv and editable install use absolute paths under `/root/vllm-lab`. Reusing its environment on another compatible Ubuntu x86_64 instance requires preserving that path (for example through a correctly placed bind mount), not merely copying the directory elsewhere. Re-check driver/CUDA compatibility and run acceptance again. Let the user select/authorize the actual disk and replacement before performing disk operations.

## Acceptance levels

1. **Cloud/login:** right instance/region, Running, cloud-assistant heartbeat, Workbench command succeeds.
2. **Hardware:** `nvidia-smi`, driver, CUDA Toolkit path and available disk are checked. `nvidia-smi`'s CUDA version is the driver's supported version, not proof that `nvcc` is on PATH.
3. **Packages:** bootstrap exit 0, matching source/wheel commit, `torch.cuda.is_available()`, native vLLM imports, versions and resolved dependency record.
4. **Fast GPU execution:** `LLM` generates token IDs using OPT-125m dummy weights on CUDA, eager execution. No language-quality claim.
5. **Lab round-trip:** Lab03 drives the actual Scheduler, returned JSON contains instance/source provenance and is written to local `lab/build/lab03.json`. The local WebUI reads it; starting `./lab serve --ecs` shows Run on ECS and routes the local run request remotely. Plain serve keeps Mac execution.
6. **Optional pretrained inference:** completed ModelScope download, model hashes, Qwen3-0.6B pretrained generation. This is additional to environment acceptance.
7. **Cost control:** economical stop accepted and subsequently verified as BOTH Stopped and StopCharging. A scheduled job in Waiting is not a stopped instance.

Do not report a higher level as passed because a lower level passed. Keep raw logs under ignored `lab/build/ecs/`; use `records` to retain them locally. Dependencies are frozen only after successful installation. Never manufacture a lockfile from an incomplete environment.

`diagnostics` can save available evidence even during an incomplete setup. Its capture.json states whether installation was running; an old bootstrap.exit file alone does not describe the current attempt. Do not overwrite an executing bootstrap script by syncing source. After a hard interruption, the current flock-based script is restartable; legacy lock directories are archived only after the old process is confirmed absent.

## Observed on 2026-11-04–05

- Local vLLM commit: `f9db1756e9e6809b209bb906c950ac577fdef90f`; exact cu130 x86_64 wheel metadata exists, version `0.33.0rc1.dev499+gf9db1756e`.
- First GPU: gn7i-c32g1.8xlarge, A10 23028 MiB, Ubuntu 24.04.4, NVIDIA driver 580.126.09; Toolkit 12.8 and 13.0 exist under `/usr/local`, but PATH initially lacked nvcc. Git/GCC/CMake existed; uv did not.
- Workbench 1.0.4 `upload`/`download` can return plain text despite `--output json`. Accept successful transfers and independently verify uploaded archives using SHA256. `exec` JSON used `stdout`, `stderr`, `exit_code`; older docs use `output`.
- Workbench login failed in ACS-ECS-EnableSshPublicKey-linux.sh with `Neither ssh.service nor sshd.service found`. OpenSSH was installed, but socket activation left ssh.service disabled; `/run/sshd` was absent. Creating that runtime directory and enabling/starting ssh.service fixed login. No SSH restart or password-authentication change was needed.
- PyPI official torch index took over 12 seconds and timed out mid-response; the Alibaba PyPI mirror responded in about 0.1 seconds. Initial dependency downloads were still slow and large after switching; keep cache and logs, and do not promise a fixed completion time.
- The isolated build environment actually selected Torch **2.14.0+cu132** even though the intended runtime/wheel is cu130. Two Torch temporary directories included an earlier interrupted attempt; their presence alone was not proof of simultaneous duplicate download. The corrected recipe installs explicit cu130 Torch and build dependencies first, then editable vLLM with no build isolation. Runtime cu130 libraries can still need fresh downloads even when cu132 variants were cached.
- Mac range download of the official Linux cu130 Torch measured about 3.2MB/s. Torch wheel (529MiB) was downloaded, matched publisher SHA256 `9c5693d3ca91743202034094ad3b3df20b5eb1373d5e0bc8a5d976be12c35302`, and reached ECS with the same hash. Exact vLLM wheel (330MiB) was also relayed and reassembled with SHA256 `eaacf57c43edbe800a69b317bb690c963c98ffe55e085cd62252d5958d016e72`. The latter is a measured transfer hash, not a separate publisher signature.
- The initial source exclusion rule incorrectly dropped every directory named build, including `requirements/build/`. It was corrected to exclude generated build paths only, and source snapshots now assert that required build inputs are included before upload.
- Direct SSH key login and rsync transfer succeeded after pinning the Ed25519 host key read through Workbench. Prefer SSH for commands and rsync for bulk transfer when a public SSH route is available. Parallel Workbench checks later returned connection-closed errors and one timed out despite exit_code=0; the final SSH execution route passed. Keep Workbench for initial host-key verification and hosts without public SSH. Do not automatically retry mutating operations.
- Local Lab-directory shells selected Node18 while the parent-directory shell selected Node26. The launcher now uses a supported existing Node binary for this process, avoiding npx's legacy runtime. Local WebUI API tests passed in ECS mode; TypeScript and Vite build passed. No global Node setting was changed.
- Hugging Face TCP connection timed out. Seeding 10 public config/tokenizer cache files from the Mac succeeded. Qwen's official ModelScope config endpoint was reachable, but a later merges.txt download reset mid-transfer (curl 56); keep `.part` files and classify pretrained validation as incomplete until a successful retry.
- The first instance was Terminate-on-reclamation and its system disk initially had DeleteWithInstance=true. User authorized retaining the disk; that flag was set false. Disk storage continues billing even after economical stop or reclamation.
- User initially authorized a one-time 23:00 UTC+8 stop, then extended to 23:30, then explicitly cancelled all automatic shutdown scheduling to finish the task first. Both OOS schedules were confirmed Cancelled, and the Codex automation was deleted. Do not recreate a timer from historical instructions. The previous instruction to stop economically after completing validation remains active unless superseded. A same-role read-only WaitFor execution succeeded and StopCharging DryRun passed; actual stop must still be verified when executed.

## Completed acceptance

- Installation finished with exit 0 and dependency consistency passed. Resolved versions of 218 packages are in `assets/requirements.lock`, without local file URLs. PyTorch is 2.14.0+cu130, Triton 3.8.0; vLLM and its native wheel match the source commit above.
- A10 CUDA matrix multiplication passed. Public `LLM` generated 16 token IDs with OPT-125m dummy weights using FlashAttention2. The first FlashInfer sampling JIT took about 74 seconds; a subsequent smoke test through the final SSH route also exited 0. This validates GPU execution, not pretrained answer quality.
- Lab03 ran the real Scheduler: continuous 12 steps, chunked 14, preempt 22, prefix 22. CLI results returned to the Mac with source/instance provenance.
- The local WebUI at port 8769 reported runner=ecs. Its actual SSE run route completed with exit 0, returning the same four scenarios to local JSON. TypeScript, Vite build, script checks and source-snapshot regression checks passed.
- Automatic staging of all three manifest wheels passed with matching hashes and reused existing cache. Incremental source sync uses rsync and avoids rebuilding a source archive for each edit.
- Evidence lives in ignored local `lab/build/ecs/verification.json`, `webui-verification.json`, GPU smoke JSON and bootstrap records. Optional Qwen pretrained weights remain incomplete; no claim is made that unimplemented Lab04+ ran.
- Both former cloud stop schedules were cancelled and the local automation removed. No new automatic stop was created. After acceptance, the authorized manual stop was verified as Status=Stopped and StoppedMode=StopCharging. Its timestamp and target are recorded in local `lab/build/ecs/stop.json`. Cloud disk storage continues billing.


## Seoul replacement, 2026-11-06 (UTC+8)

- Target `i-mj72i3o8el589836bueh`, region `ap-northeast-2`, zone a; ordinary on-demand `SpotStrategy=NoSpot` was explicitly confirmed by the user. It is not a spot instance. A10 23028 MiB, 8 vCPUs, 29 GiB RAM, driver 580.126.09, Toolkit 13.0, 100 GiB disk. Workbench needed the same existing-SSH-service repair; pinned SSH/rsync then passed.
- User requested direct ECS downloads. Single-connection 25-second samples from the exact pinned vLLM/Torch/Triton URLs measured approximately 0.98/0.47/0.38 MB/s. All returned HTTP 206 but reached the bounded timeout before the requested 32MiB completed. These partial samples are not installed wheels.
- Initially API reported PayByTraffic, InternetMaxBandwidthOut=2 Mbps, InternetMaxBandwidthIn=16000 Mbps. Measured total RX was 1,292,781 bytes/s, consistent with the documented 10Mbps input ceiling when output bandwidth is below 10Mbps. The user explicitly approved 100Mbps; ModifyInstanceNetworkSpec preserved PayByTraffic and the confirmed input/output fields both became 100. Total RX over another 10-second interval rose to 12,822,045 bytes/s, about 10x. These RX intervals include concurrent transfer traffic and are not an isolated link benchmark. Record: local `lab/build/ecs/seoul-network.json`. Do not treat the old 16000 API field as actual public capacity.
- `download-wheel.sh WHEELHOUSE FILENAME OFFICIAL_URL SHA256 BYTES` downloads four 64MiB ranges concurrently, validates HTTP 206 and each exact range size, concatenates in order, and checks the full SHA256 before publishing the wheel. Only completed chunks are reused; failed pending files are not accepted. A per-wheel flock prevents overlapping downloads. `target --wheel-download ecs` makes bootstrap use this script; default relay remains available.
- Initial rsync of 8876 individual source files was slow and one connection closed; first sync now uses a 46.8MiB compressed snapshot and subsequent syncs use incremental rsync. SSH keepalives apply to transfers too.
- Fresh-instance acceptance passed on Seoul: bootstrap exit 0, 218 installed packages compatible; exact vLLM source/wheel commit and Torch 2.14.0+cu130. The public LLM entry point generated 16 tokens on A10 using dummy weights, including a cold FlashInfer sampling JIT of about 75 seconds. A subsequent warm smoke check passed too.
- The real Lab03 Scheduler returned continuous=12, chunked=14, preempt=22, prefix=22 steps. The local WebUI SSE route was exercised and exited 0; its data API returned the Seoul instance, A10, 16 GPU tokens and all four scenarios. Receipt: `lab/build/ecs/seoul-webui-verification.json`; source data: `lab/build/lab03.json`. TypeScript and Vite build passed with installed Node 26 (Node 18 fails Vite; the launcher already selects a supported installed runtime).
- Lab03 now presents the ECS trace and an independent CUDA-generation card. The scheduling probe itself uses synthetic model output on CPU; do not describe it as GPU-forward scheduling measurements. Only attach GPU records with matching instance ID, commit and native-input hash. OPT dummy output is not pretrained quality verification.
- Browser preview tooling failed with an IAB session ownership error and a native capture failure. Page API/SSE, TypeScript and production build were verified; no visual screenshot inspection is claimed.
- The user explicitly requested economical stop after this run and permanent release of yesterday's Guangzhou disk. Read-only checks found the former Guangzhou instance absent and disk `d-7xvgwoyhe7o7j4mdyw3w` converted to an Available standalone 100GiB data disk. After WebUI acceptance, Seoul was verified Stopped + StopCharging and the exact Guangzhou disk was deleted and confirmed absent by DescribeDisks. Receipts: local `lab/build/ecs/stop.json` and `guangzhou-disk-release.json`. The Seoul 100GiB system disk remains retained and billable. No automatic stop task was created.


## Lab04 and ECS references, 2026-11-07 (UTC+8)

- Lab04 needs the `Qwen/Qwen3-4B` config and tokenizer. `seed-cache` now includes it; run `./lab gpu seed-cache` after adding a model to that list.
- `vllm bench forward` with `--gpu-memory-utilization 0.92` ran out of memory capturing the 8192-token prefill: the extensible KV cache caps torch at the weights plus the profiled activation peak (0.6 GiB, "Torch may reserve up to 9.3 GiB"). The probe uses 0.84: 4672 KV blocks (74,752 tokens), still enough for 32 decodes at 2048 tokens. A full Lab04 run (two models, 64 step shapes, roof measurements) takes about 4.5 minutes.
- A Mac-side network failure dropped the SSH session of `./lab gpu run 04` (exit 255, "server not responding") before the probe started; DescribeInstances failed at the same moment. The remote had nothing running. For long runs, start the lab detached on ECS (`setsid nohup bash -c "flock -n $ROOT/state/lab.flock ./lab NN > log; echo \$? > exit"`), wait for the exit file, then `./lab gpu fetch NN`. Two detached Lab04 runs matched the attached one within 0.5%.
- Measured A10 behaviour: during an 8192³ bf16 matmul the card sat at its 150 W limit with the software power-cap slowdown active in every sample, SM clock about 1040–1080 MHz of 1695, 73–76 TFLOP/s (about 96% of the clock-adjusted peak); no thermal or hardware slowdown at 55 °C. ECC is enabled (23,028 MiB visible, about 15/16 of 24 GiB). Memory clock stays at 6251 MHz; reading alone reaches about 516 GB/s, a copy about 484 GB/s, against 600 GB/s on the datasheet.
- At the user's request, every committed reference (Labs 01–04) now comes from this ECS machine through `./lab reference NN --ecs`. Labs 01–03 only drive CPU code: their ECS data was identical to the Mac references apart from the machine block. `vlab.machine()` reads the Linux CPU model, the GPU name and, without git, the commit from `.gpu-source.json`.
- Both starts were followed by verified stops (Stopped + StopCharging), the last at 2026-11-06T16:53Z; receipt `lab/build/ecs/stop.json`.
