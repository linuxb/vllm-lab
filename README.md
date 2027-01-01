# vllm-lab

My own lab for learning vLLM: a set of **visual** labs. First build a mental model (how a request becomes tokens, how GPU memory is split,
what the scheduler thinks about in every step), then dig into the scheduler and the KV cache, and finally find good places to contribute upstream.

A lab is not an exercise. It is an interactive page: animations explain the mechanism, and the data comes from **real vLLM code**. A probe drives
the vLLM source one folder up (Scheduler, KVCacheManager, tokenizer, config) without loading weights or needing a GPU, so it runs on a Mac.

> This repo is separate from `vllm-project/vllm`. It only lives inside the vLLM source folder so the two work together; the vLLM repo ignores
> `lab/` locally through `.git/info/exclude`.

## Quick start

```bash
./lab env                    # check the vLLM checkout, .venv, HF cache, node/npm
./lab list                   # list the labs
./lab source new mac --runner local --about "M2 Max"   # create a data source (the first one becomes the reference)
for n in 01 02 03 04 09; do ./lab $n --source mac; done   # measure: run each lab here and save it into mac
./lab serve                  # read: interactive pages on http://127.0.0.1:8766/, showing the reference source
./lab serve --source mac     # read a named source (reload a page after a run)
./lab source                 # list the data sources
./lab source new a10g --runner aws --about "AWS, 1 x A10G 24 GB"
./lab 04 --source a10g       # a10g's runner is aws: runs on the AWS GPU box, saves into a10g (docs/aws-runner.md)
./lab 03                     # scratch run: build/lab03.json only, not in any data source
VLLM_SRC=/path/to/vllm ./lab 03 --source pr-123   # run against another vLLM checkout (for example the worktree of a PR)
```

## Data sources

A data source is one named folder of measurements, usually one per machine. Names are free: letters, digits, `.`, `_` and `-`.
`sources/` is generated data and git ignores it: a fresh clone has no data until you measure, and you can delete a source folder and measure
it again at any time.

```
sources/<name>/
  source.json     what the source is (below)
  labNN.json      what lab NN's probe returned on that machine, from the latest run
  runs/<id>.json  every run, by run id: the baseline of a comparison stays available after a rerun
```

```json
{
  "description": "AWS, 1 x NVIDIA A10G 24 GB",
  "runner": "aws",
  "reference": true,
  "created": "2026-11-21T18:00:29+08:00",
  "labs": { "04": { "measuredAt": "2026-12-19T23:22:15+08:00", "machine": "AMD EPYC 7R32 · NVIDIA A10G · vLLM e35ab41175", "run": "lab04-…" } }
}
```

- **runner** says where the source's runs execute: `local` (this machine) or `aws` (the GPU box, see [AWS runner](docs/aws-runner.md)).
  It is fixed when you create the source, so one source never mixes machines.
- **reference** marks at most one source. `./lab serve` without `--source` shows it, and every page falls back to it: a lab the served source
  never ran, or a section it could not produce (a Mac run of Lab 04 has no GPU timings), comes from the reference source, and its badge says
  so. The first source you create gets the flag. To move it, set it in another `source.json` and remove it from this one.
- **labs** is written by each run: when, on which machine and vLLM commit, and the run id.

Every result carries a `run` section: id, command, start time, commits, how it was measured, and whether each section is measured, simulated or
computed. [docs/report.md](docs/report.md) explains the fields and how to turn a run into a report.

Reading and measuring are separate commands, and both take `--source`. `./lab NN --source NAME` measures and saves into NAME.
`./lab serve --source NAME` only reads NAME: the pages never run a probe, and a name that does not exist stops the server with the list of
sources. The server rereads the files on every request, so after a run, reload the page (or press **Reload data** on it).
AWS runs record the source commit they ran; the instance ID and region stay out of the source (the full download is kept in `build/aws/`).
Labs 01–03 and 09 only drive CPU code, so their data is the same on any machine; Lab 04 needs a GPU source for its timings.

| Symptom | Fix |
| --- | --- |
| `No data source 'x'` when serving or running | Check the name with `./lab source`, or create it: `./lab source new x --runner local` |
| `No data sources yet` from `./lab serve` | A fresh clone: create a source and measure into it (Quick start) |
| `No reference data source, so name one` | Pass `--source NAME`, or set `"reference": true` in one `sources/*/source.json` |
| `At most one data source may have "reference": true` | Remove the flag from all but one `source.json` |
| A page says `data source x has no data for lab NN yet` | Measure it: `./lab NN --source x` (or serve a source that has it) |
| `AWS runs do not accept extra probe arguments` | Run an `aws` source without extra probe arguments |
| A page goes blank, the console says `Cannot read properties of undefined` | `web/server/` or `web/shared/` changed: pages hot-reload, the server does not. Restart `./lab serve` |

## Roadmap

The order follows how modern distributed inference grew: one engine's KV cache and scheduler, then several instances behind a KV-aware router,
then prefill/decode disaggregation and a shared KV pool. Lab numbers stay as they were, so links keep working; the order you work in is the
order of the tracks. Probes, pages and collectors are prepared with AI help (a new page reuses `web/src/components/`); the time goes into
the design behind each Lab, the vLLM source and PRs. A Lab is done when its [mastery questions](docs/mastery.md) pass a Socratic interview
and the later review rounds. Each core Lab (09, 07, 05, 06, 10A) also ends in one
[architecture decision](docs/mastery.md#architecture-decision) argued from the same evidence.
Every track except Track 2 runs on this Mac.

| Track | # | Lab | Runs on | Status |
| --- | --- | --- | --- | --- |
| Baseline | 01 | Life of a request: text → tokens → engine loop → streamed output; TTFT and TPOT | Mac | ✅ |
| Baseline | 02 | The HBM ledger: how weights, activations and the KV cache share GPU memory; bandwidth caps decode | Mac | ✅ |
| Baseline | 03 | One scheduler step: step-by-step replay of the real Scheduler (continuous batching, chunked prefill, preemption, prefix reuse) | Mac | ✅ |
| Baseline | 04 | Roofline: why batching pays (prefill is limited by compute, decode by bandwidth); real forward steps timed on an A10G | Mac + GPU | ✅ |
| 1 | 09 | Prefix caching: block hash chains, sharing, touch / free / evict, the hit-rate cliff. **Cluster Ext A** (optional): 3–4 weight-free `KVCacheManager` / `Scheduler` instances behind a small Python router; round robin vs least loaded vs prefix-aware sticky routing on agent traffic, global hit rate vs hotspot skew (the problem AIBrix, vLLM Production Stack and SGLang Router solve) | Mac | ✅ (Cluster Ext A planned) |
| 1 | 07 | Preemption, priority and admission: FCFS vs priority, the watermark, retries when the KV pool is full ([#64460](https://github.com/vllm-project/vllm/issues/64460)), recompute vs swap, preemption storms; and how a storm on one engine maps up to early rejection and backpressure in a cluster scheduler (for example Mooncake's Conductor) | Mac | planned |
| 2 | 05 | The TTFT vs TPOT tug of war: max_num_batched_tokens, the long prefill threshold, the prefill cadence; measured turning points show how compute-bound prefill and bandwidth-bound decode hurt each other's goodput when they share a GPU (the question DistServe asks), which leads to prefill/decode disaggregation | Mac + A10G | planned |
| 2 | 06 | Async scheduling: how the CPU scheduling loop overlaps GPU compute, and what the scheduler's hot path costs on the CPU (`py-spy`, `cProfile`); CUDA graph capture only as far as it affects that overlap | Mac + A10G | planned |
| 3 | 10A | KV connectors and the prefill/decode split (core): the `KVConnectorBase_V1` interface, multi-tier KV offload (CPU DRAM / NVMe), the async transfer state machine between prefill and decode. **Cluster Ext B** (optional): mock prefill and decode nodes as two processes (or coroutines) on the Mac, with injected network delay, timeouts and aborts, to reproduce leaked block references, orphan block cleanup and backpressure limits behind a transfer layer like NIXL, Mooncake Store or LMCache | Mac (+ GPU optional) | planned |
| 3 | 10B | Hybrid-model KV (optional, does not block 10A): SSM / Mamba layers next to attention, and the KV cache group abstraction (`KVCacheGroupSpec`), copy-on-write for partial hits | Mac | planned |
| 3 | 08 | Speculative decoding meets the scheduler: spec tokens, lookahead slots, rolling back KV; an extra if there is time left | Mac | planned |
| Alongside | 11 | Contribution map: after each of 09, 07 and 10A, scan the last 30 days of issues and reproduce candidates with `VLLM_SRC=... ./lab NN --source pr-xxx` as evidence for a PR (draft: [docs/contributing.md](docs/contributing.md)) | — | draft |

### Cluster Reading & Modeling

The other half of modern distributed inference gets no heavy multi-GPU lab: MoE expert parallelism (EP) with data-parallel attention, the
all-to-all exchange and dual micro-batch overlap (as in DeepSeek-V3/R1), and the communication ledger of tensor and pipeline parallelism.
These come as reading cards plus light roofline and communication models in the spirit of Lab 04, so the early stages need no multi-GPU
machine and no Kubernetes to run.

See [docs/environment.md](docs/environment.md) for the compute plan: Tracks 1 and 3 run on this Mac; for Track 2, get a machine with one
L4 or A10G (24GB) GPU.

The [AWS runner](docs/aws-runner.md) keeps source editing and this WebUI on the Mac and uses one EC2 GPU instance only to execute.

## What a lab looks like

```
labs/labNN_<topic>/
  README.md         what you will see, why, where to look in the source, questions to think about
  probe.py          drives real vLLM code; --json writes the data the page needs
  diagrams/         the single source for every diagram of this topic, used by both the commute cards and the lab page:
                    cardNN<x>_<name>.html (the source, in the lab fonts) and the .png rendered from it; see docs/cards.md
labs/common/        vlab.py (finds vLLM, keeps runs offline, machine info), sched_trace.py (steps the Scheduler and records it),
                    sources.py (data sources: list, create, save a run)
sources/<name>/     one data source: source.json, one labNN.json per lab, and runs/ with every run
scripts/            the AWS runner; gpu/ has what it sends to the box (source packing, installer, GPU check)
web/                the interactive pages (TypeScript + React + Vite) and the local service (Express, run with tsx)
  src/components/   charts, tooltips, cards, the run panel, scheduler views (Gantt, budget bar, block pool)
  src/labs/labNN/   one folder per lab page
docs/               report and decision templates, field dictionary, environment and compute plan, AWS runner, contribution map, card spec,
                    mastery questions
```

The page frame comes from [jeppock-lab](https://github.com/linuxb/jeppock-lab): the same design tokens, light/dark theme, components and local
service.

## Code style

4-space indents, 150 columns. TypeScript/CSS/HTML use Prettier (`web/.prettierrc.json`), Python uses ruff. `./lab fmt` formats everything;
`./lab fmt --check` only checks.
