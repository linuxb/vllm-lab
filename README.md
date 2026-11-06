# vllm-lab

My own lab for learning vLLM: a set of **visual** labs. First build a mental model (how a request becomes tokens, how GPU memory is split,
what the scheduler thinks about in every step), then dig into the scheduler and the KV cache, and finally find good places to contribute upstream.

A lab is not an exercise. It is an interactive page: animations explain the mechanism, and the data comes from **real vLLM code**. A probe drives
the vLLM source one folder up (Scheduler, KVCacheManager, tokenizer, config) without loading weights or needing a GPU, so it runs on a Mac.

> This repo is separate from `vllm-project/vllm`. It only lives inside the vLLM source folder so the two work together; the vLLM repo ignores
> `lab/` locally through `.git/info/exclude`.

## Quick start

```bash
./lab env        # check the vLLM checkout, .venv, HF cache, node/npm
./lab serve      # interactive pages: http://127.0.0.1:8766/
./lab serve --ecs # local pages whose Run button executes probes on the configured ECS
./lab list       # list the labs
./lab 03         # rerun the probe of lab 03 here; the page switches to your data
./lab reference 03               # refresh the reference data of lab 03 that is committed in this repo
./lab reference 03 --ecs         # the same, from a run on the ECS GPU machine (how the committed references are made)
./lab gpu run 03                 # sync source, run on ECS, pull JSON back for the local page
VLLM_SRC=/path/to/vllm ./lab 03  # run against another vLLM checkout (for example the worktree of a PR)
```

Each page first shows the reference run committed in this repo (`labs/labNN_*/reference.json`). After you press **Run on this machine** on the
page, or run `./lab NN`, it shows your own data (`build/labNN.json`). All committed references come from one machine, the ECS A10 box
(`./lab reference NN --ecs`), so every page compares against the same hardware. Labs 01–03 only drive CPU code, so their data is the same on
this Mac; Lab 04 needs the GPU for its measured sections.

## Roadmap

| # | Lab | Runs on | Status |
| --- | --- | --- | --- |
| 01 | Life of a request: text → tokens → engine loop → streamed output; TTFT and TPOT | Mac | ✅ |
| 02 | The HBM ledger: how weights, activations and the KV cache share GPU memory; bandwidth caps decode | Mac | ✅ |
| 03 | One scheduler step: step-by-step replay of the real Scheduler (continuous batching, chunked prefill, preemption, prefix reuse) | Mac | ✅ |
| 04 | Roofline: why batching pays (prefill is limited by compute, decode by bandwidth); real forward steps timed on an A10 | Mac + GPU | ✅ |
| 05 | The TTFT vs TPOT tug of war: max_num_batched_tokens, the long prefill threshold, the prefill cadence | Mac + GPU | planned |
| 06 | CUDA graphs and async scheduling: how CPU scheduling overlaps GPU compute | GPU | planned |
| 07 | Preemption, priority and admission: FCFS vs priority, the watermark, retries when the KV pool is full | Mac | planned |
| 08 | Speculative decoding meets the scheduler: spec tokens, lookahead slots, rolling back KV | Mac | planned |
| 09 | Prefix caching: block hash chains, touch / free / evict, copy-on-write for partial blocks | Mac | planned |
| 10 | Hybrid-model KV, KV offload and the prefill/decode split | Mac + GPU | planned |
| 11 | Contribution map: hot topics, entry points, what merged and rejected PRs look like (draft in Chinese: [docs/contributing.md](docs/contributing.md)) | — | draft |

See [docs/environment.md](docs/environment.md) for the compute plan: Labs 01–03 and 07–09 run on this Mac; for Part 2, get a machine with one
L4 or A10G (24GB) GPU.

The [GPU runner skill](skills/vllm-gpu-lab/SKILL.md) keeps source editing and this WebUI local, and rebuilds a replaceable ECS execution environment.

## What a lab looks like

```
labs/labNN_<topic>/
  README.md         what you will see, why, where to look in the source, questions to think about
  probe.py          drives real vLLM code; --json writes the data the page needs
  reference.json    a reference run committed in this repo
labs/common/        vlab.py (finds vLLM, keeps runs offline, machine info) and sched_trace.py (steps the Scheduler and records it)
web/                the interactive pages (TypeScript + React + Vite) and the local service (Express, run with tsx)
  src/components/   charts, tooltips, cards, the run panel, scheduler views (Gantt, budget bar, block pool)
  src/labs/labNN/   one folder per lab page
docs/               environment and compute plan, contribution map
```

The page frame comes from [jeppock-lab](https://github.com/linuxb/jeppock-lab): the same design tokens, light/dark theme, components and local
service.

## Code style

4-space indents, 150 columns. TypeScript/CSS/HTML use Prettier (`web/.prettierrc.json`), Python uses ruff. `./lab fmt` formats everything;
`./lab fmt --check` only checks.
