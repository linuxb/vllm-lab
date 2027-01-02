# Working in vllm-lab

Visual labs for learning vLLM: a probe drives real vLLM code, and an interactive page explains what it recorded. [README.md](README.md) has the
roadmap, the layout and every command.

This is its own git repo, placed inside a vLLM checkout that ignores it. The parent folder's `AGENTS.md` is about changing vLLM itself: follow it
when you edit vLLM, not for work in this repo.

## Where to look

- **Explaining a lab**: start with `labs/labNN_<topic>/README.md`, then its page in `web/src/labs/labNN/`, its `probe.py` and its data in
  `sources/<name>/labNN.json`. Read the vLLM source only for what these leave open, and say which facts come from there.
- **Mastery interviews**: "review Lab NN" or 「验收 Lab NN」 starts the full interview right away; follow the protocol in
  [docs/mastery.md](docs/mastery.md). One question at a time, the learner's own hypothesis first, hints in small steps only when they are
  stuck. Keep the checkpoints and follow-ups hidden until the question is closed.
  For Labs 09, 07, 05, 06 and 10A, the last question is the architecture decision, and the same conversation ends with the full draft of the
  [decision record](docs/report.md#decision-record), without being asked. Write it into the Lab's README only after the learner approves it.
- **Commute cards and diagrams**: [docs/cards.md](docs/cards.md).
- **Quoting a number**: [docs/report.md](docs/report.md) defines the run record and the evidence labels.

## Rules

- **Measuring and reading stay separate.** Only `./lab NN` runs a probe. `./lab serve` and the pages only read; never add a way to run a probe
  from a page.
- **`sources/` and `build/` are generated.** Never commit them or edit the JSON by hand; measure again instead. Both may be missing in a fresh clone.
- **AWS costs money.** Ask before every `./lab aws start` or `stop`, before any run on a source whose runner is `aws`, and before changing disks or
  the network.
- **The repo is public.** No instance IDs, regions, IPs, account IDs or credentials, and no personal plans, dates or progress.
- **Docs describe the current state.** Rewrite the section that changed; no change logs, dated notes or correction sections.
- **Docs use simple English; page text is English with its Chinese reading below.** Headings, explanations, questions, takeaways and reference tables
  carry both: pass `zh` to `Section` / `Card` / `LabShell`, and put `<Zh>…</Zh>` right behind the English text. Everything that belongs to a chart
  or a control stays English only: chart titles, axes, legends, tooltips, readouts, data tables, buttons and navigation. The Chinese is plain
  everyday language and keeps code names and terms such as prefill, decode, token and batch. Card text follows `docs/cards.md`.
- **Work on `main`.** No feature branches.

## Before you commit

- Python is `../.venv/bin/python`, never the system one. `VLAB_PYTHON` and `VLLM_SRC` point the labs at another interpreter or vLLM checkout.
- `./lab fmt --check` must pass; `./lab fmt` fixes it.
- After changing a probe, or syncing the vLLM checkout, run the affected labs with `./lab NN`. Probes use vLLM internals that change often.
- After changing `web/server/` or `web/shared/`, restart `./lab serve`: pages reload by themselves, the server does not.
