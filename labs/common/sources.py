"""Data sources: named folders of lab data, one folder per machine you measure on.

    sources/<name>/source.json   what the source is: where its runs execute, a description, when each lab was measured
    sources/<name>/labNN.json    the data one lab's probe returned there, from its latest run
    sources/<name>/runs/<id>.json  every run, by run id: baselines stay available after a rerun

sources/ is generated data, ignored by git: ./lab NN --source NAME fills it.
At most one source has "reference": true: ./lab serve shows it when no --source is given, and pages fall back to it for any
lab or section the served source does not have. The first source you create gets the flag.

    ./lab source                                         list the sources
    ./lab source new NAME --runner local|aws [--about T]   create one (runner: this machine, or the AWS GPU box)
"""

import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "sources"
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
RUNNERS = ("local", "aws")


class SourceError(Exception):
    pass


def folder(name: str) -> Path:
    if not NAME.match(name):
        raise SourceError(f"Bad data source name {name!r}: use letters, digits, '.', '_' and '-' (up to 64).")
    return ROOT / name


def names() -> list[str]:
    return sorted(p.parent.name for p in ROOT.glob("*/source.json"))


def load(name: str) -> dict:
    meta = folder(name) / "source.json"
    if not meta.exists():
        have = ", ".join(names()) or "none"
        raise SourceError(f"No data source {name!r} (have: {have}). Create it first: ./lab source new {name} --runner local|aws")
    return json.loads(meta.read_text())


def reference() -> str | None:
    marked = [n for n in names() if load(n).get("reference")]
    if len(marked) > 1:
        raise SourceError(f'At most one data source may have "reference": true in its source.json; found {marked}.')
    return marked[0] if marked else None


def _now() -> str:
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def _write_meta(name: str, meta: dict) -> None:
    (folder(name) / "source.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n")


def create(name: str, runner: str, about: str = "") -> None:
    if (folder(name) / "source.json").exists():
        raise SourceError(f"Data source {name!r} already exists.")
    first = reference() is None
    folder(name).mkdir(parents=True, exist_ok=True)
    _write_meta(name, {"description": about, "runner": runner, **({"reference": True} if first else {}), "created": _now(), "labs": {}})
    print(f"Created data source {name} (runner: {runner}): sources/{name}/source.json")
    if first:
        print(f"{name} is the reference: ./lab serve shows it by default, and pages fall back to it.")


def _strip_instance(data: dict) -> None:
    # Which instance ran it is not part of the result; the full download stays in build/aws/.
    if isinstance(data.get("gpu_check"), dict):
        for key in ("instance_id", "region"):
            data["gpu_check"].pop(key, None)


def _archive(name: str, data: dict) -> None:
    runs = folder(name) / "runs"
    runs.mkdir(exist_ok=True)
    (runs / f"{data['run']['id']}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))


def save(name: str, lab_id: str, result: Path) -> Path:
    """Store one lab's probe output in a source, keep it in runs/, and record the run in its source.json."""
    meta = load(name)
    data = json.loads(result.read_text())
    if not isinstance(data, dict):
        raise SourceError(f"{result} is not a JSON object.")
    _strip_instance(data)
    target = folder(name) / f"lab{lab_id}.json"
    if target.exists():
        previous = json.loads(target.read_text())
        if "run" not in previous:  # a result without a run record is not in runs/ yet
            taken = re.sub(r"[^0-9T]", "", meta.get("labs", {}).get(lab_id, {}).get("measuredAt", "")[:19]) or "undated"
            _archive(name, {**previous, "run": {"id": f"lab{lab_id}-{taken}-norecord"}})
    data.setdefault("run", {"id": f"lab{lab_id}-{dt.datetime.now(dt.timezone.utc):%Y%m%dT%H%M%SZ}"})
    _archive(name, data)
    target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    machine = data.get("machine")
    summary = machine.get("summary", "") if isinstance(machine, dict) else ""
    meta.setdefault("labs", {})[lab_id] = {"measuredAt": _now(), "machine": summary, "run": data["run"]["id"]}
    meta["labs"] = dict(sorted(meta["labs"].items()))
    _write_meta(name, meta)
    print(f"Saved lab {lab_id} into data source {name}: sources/{name}/{target.name} (run {data['run']['id']})")
    return target


def show() -> None:
    all_names = names()
    if not all_names:
        print("No data sources yet. Create one, then measure into it: ./lab source new mac --runner local; ./lab 01 --source mac")
        return
    width = max(len(n) for n in all_names)
    for n in all_names:
        meta = load(n)
        labs = " ".join(meta.get("labs", {})) or "-"
        mark = "reference" if meta.get("reference") else ""
        print(f"  {n:{width}s}  {meta.get('runner', '?'):5s}  {mark:9s}  labs {labs:12s}  {meta.get('description', '')}")


def main() -> None:
    p = argparse.ArgumentParser(prog="./lab source", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cmd = p.add_subparsers(dest="cmd")
    cmd.add_parser("list", help="list the data sources")
    new = cmd.add_parser("new", help="create a data source")
    new.add_argument("name")
    new.add_argument("--runner", choices=RUNNERS, required=True, help="where its runs execute: this machine, or the AWS GPU box")
    new.add_argument("--about", default="", help="a description, e.g. the machine")
    # Used by ./lab, not by hand.
    cmd.add_parser("runner").add_argument("name")
    save_p = cmd.add_parser("save")
    save_p.add_argument("name")
    save_p.add_argument("lab_id")
    save_p.add_argument("result", type=Path)
    args = p.parse_args()
    try:
        if args.cmd in (None, "list"):
            show()
        elif args.cmd == "new":
            create(args.name, args.runner, args.about)
        elif args.cmd == "runner":
            print(load(args.name)["runner"])
        elif args.cmd == "save":
            save(args.name, args.lab_id, args.result)
    except SourceError as e:
        print(e, file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
