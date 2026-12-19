# Environment and compute plan

## Now: an Apple M2 Max (64 GB) is enough

The probes in this lab do not load model weights. They only drive the plain-Python parts of vLLM: `Scheduler`, `KVCacheManager` / `BlockPool`,
the tokenizer, the config classes and the KV planning functions. These always do the same thing for the same input, and on a CPU one step
takes a few milliseconds, so you can set breakpoints anywhere. That makes them even easier to watch than on a GPU.

What you need (`./lab env` checks each item):

- the vLLM source one folder up, with vLLM installed in editable mode in its `.venv` (Python 3.12, set up with `uv` as `../AGENTS.md` says);
- these models in the HF cache: `facebook/opt-125m` (config + tokenizer), `Qwen/Qwen3-0.6B`, `Qwen/Qwen3-4B` (Lab 04) and `Qwen/Qwen1.5-7B` (config only). The probes
  run with `HF_HUB_OFFLINE=1`;
- Node.js 20 or newer (for the interactive pages).

Known limit: the native libraries in the source tree (`vllm/_C.abi3.so` and others) were built earlier inside a Linux VM, so macOS cannot load
them. The Python code and unit tests of the scheduler and KV cache work fine, but this Mac cannot run a real model server (`vllm serve`).

| Part | What this Mac can do |
| --- | --- |
| Part 1, mental model (Labs 01–03) | everything |
| Part 3, scheduler deep dive (Labs 07–08) | everything: preemption, priority, admission and the scheduling side of spec decoding are all Python on the CPU |
| Part 4, KV cache deep dive (Labs 09–10) | most of it: hash chains, eviction and the KV groups of hybrid models all run on the CPU; the real bandwidth of KV offload needs a GPU |
| Part 2, throughput and latency (Labs 04–06) | only models and estimates; real TTFT / TPOT / throughput, CUDA graphs and FlashAttention need an NVIDIA GPU |

## For Part 2: get a machine with one GPU

**Suggestion: 1 × NVIDIA L4 24GB (or A10G 24GB), Ubuntu 22.04 or newer, a CUDA Toolkit matching the pinned vLLM build (upstream publishes precompiled wheels for CUDA 13.2, `cu132`; the driver must support it), at least 100 GB of disk.**

- It can run Qwen3-0.6B up to 8B (the bf16 weights of an 8B model take about 15 GiB; the rest goes to the KV cache). Use `vllm serve` plus
  `vllm bench serve` to measure real TTFT / TPOT / throughput curves, and `--profile` to see CUDA graphs and how scheduling overlaps with compute.
- Install with the precompiled wheel (`VLLM_USE_PRECOMPILED=1 uv pip install -e .`), so you do not have to build CUDA kernels yourself.
- Use the same probes as on the Mac: clone vLLM and this repo on the GPU machine, and copy the JSON that `./lab NN` writes back to the Mac to
  compare it on the pages.

**Optional: rent 1 × H100 80GB by the hour**, only when you want to see the turning points with high bandwidth and compute, an fp8 KV cache, or
FlashAttention 3.

**No multi-GPU yet.** Tensor parallelism, pipeline parallelism and splitting prefill and decode across machines come last; ask for a 2–4 GPU
machine when you get there.

## Local editing and WebUI, remote GPU execution

Keep this checkout and the WebUI on the Mac. ECS is an execution mirror, not the source of truth. Runs on ECS go into a data source whose runner
is `ecs` (see [Data sources](../README.md#data-sources)): `./lab 03 --source a10` syncs code, runs the probe remotely and saves the returned
JSON into `sources/a10/`; `./lab serve --source a10` only reads it. A source with runner `local` runs on the Mac.

```bash
./lab gpu target INSTANCE_ID REGION        # the instance and region you were given; does not create/start it
./lab gpu inspect                         # check status and disk retention
./lab gpu ssh-config                      # after binding the dedicated key: pin host key, enable SSH/rsync transport
./lab gpu bootstrap                       # upload local source and install the exact commit's precompiled GPU build
./lab gpu status                          # installation log; repeat until BOOTSTRAP_EXIT=0
./lab gpu verify                          # offline GPU/dummy-weight execution, real Lab03, JSON return, dependency records
./lab gpu model                           # optional: download pretrained Qwen3-0.6B from official ModelScope
./lab gpu model-status                    # wait for MODEL_EXIT=0
./lab gpu verify --real-model             # optional pretrained inference validation
./lab source new a10 --runner ecs --about "ECS, 1 x A10 24 GB"   # once per GPU source
./lab 03 --source a10                     # sync, run on ECS, save lab03.json into sources/a10/
./lab serve --source a10                  # local WebUI reading a10; it runs nothing
./lab gpu install-skill                   # install/update the discoverable Codex skill
```

ECS downloads its own packages, the vLLM wheel and the model configs; the Mac only sends source. Inspect public bandwidth before a large download: below 10Mbps of public output bandwidth also caps downloads, and raising it is a billed change that needs approval. Network settings are never changed by bootstrap.

Authentication is the local Workbench profile `vllm-lab`; credentials are never copied to ECS or committed. Target settings live in ignored
`.gpu-target.json`. The helper includes uncommitted, nonignored source changes and the nested Lab repo, and excludes local virtualenvs, native
libraries, models and caches. Remote environments live under `/root/vllm-lab` by default. Python changes can be synced; C++/CUDA changes still
need a native rebuild. If source files are deleted, choose a fresh `--remote-root` and bootstrap, so stale Python modules cannot survive.

Installation writes a source manifest, wheel metadata, resolved requirements and logs on ECS. Copy the resolved environment record and completed
results back to the Mac before stopping. For a reclaimed instance, change the target and bootstrap again; a surviving disk can also be reattached
or used to make a recovery image. The helper never creates a billed ECS automatically.

Use `./lab gpu stop --confirm-instance INSTANCE_ID` only when ready to stop: it calls ECS **StopCharging**, then checks both `Stopped` and
`StopCharging`. Cloud disks, snapshots and retained EIPs can still cost money. Stop/start preserves disk-installed environments when disks survive,
but a Terminate-mode spot instance can still be reclaimed later. Turn off **Delete with instance** for disks you want to retain, accepting continued
disk charges. Restarting also requires available GPU inventory.

The [GPU runner skill](../skills/vllm-gpu-lab/SKILL.md) documents replacement recovery and cloud-side one-time economical stops.

## Two common problems

- Python crashes on `import vllm` (a macOS crash dialog): run `uv pip list | grep -E "tvm|xgrammar"`; `apache-tvm-ffi` must match the version
  in `requirements/cuda.txt`.
- A probe is slow or hangs: make sure `HF_HUB_OFFLINE=1` is set (the probes set it by default). Without it, every config build calls the HF Hub.
