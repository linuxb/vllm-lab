"""Lab 03: replay the real v1 Scheduler on four small scenarios and record every step.

Each scenario turns one knob that the scheduler reacts to: arrivals (continuous batching),
the token budget (chunked prefill), the KV block pool size (preemption), and shared prompt
prefixes (prefix caching). See README.md.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "common"))

from sched_trace import Spec, run  # noqa: E402
from vlab import parse_args, write  # noqa: E402


def distinct(i: int, n: int) -> list[int]:
    return [100 + i * 37 + (j % 7) for j in range(n)]


def continuous() -> dict:
    reqs = [("A", 40, 6, 0), ("B", 24, 10, 0), ("C", 70, 5, 1), ("D", 30, 8, 3), ("E", 50, 4, 5), ("F", 20, 6, 6)]
    specs = [Spec(rid, distinct(i, n), out, arrive) for i, (rid, n, out, arrive) in enumerate(reqs)]
    return run(specs, num_blocks=33, budget=96, max_seqs=4)


def chunked() -> dict:
    specs = [Spec(rid, distinct(i, 8), 14, 0) for i, rid in enumerate("ABC")]
    specs.append(Spec("L", distinct(9, 120), 4, 2, label="long prompt"))
    return run(specs, num_blocks=40, budget=32, max_seqs=8)


def preempt() -> dict:
    specs = [Spec(rid, distinct(i, 30), 12, 0) for i, rid in enumerate("ABCD")]
    return run(specs, num_blocks=9, budget=64, max_seqs=8)


def prefix() -> dict:
    system = list(range(1, 49))  # 48 tokens = 3 full blocks shared by R1..R4 and R6

    def with_system(i: int, n: int) -> list[int]:
        return system + [600 + i * 40 + j for j in range(n)]

    specs = [
        Spec("R1", with_system(1, 12), 4, 0, label="system + q1"),
        Spec("R2", with_system(2, 20), 4, 1, label="system + q2"),
        Spec("R3", with_system(3, 8), 4, 2, label="system + q3"),
        Spec("R4", with_system(4, 10), 4, 9, label="system + q4, after R1-R3 finished"),
        Spec("X", distinct(7, 120), 4, 11, label="unrelated long prompt"),
        Spec("R6", with_system(6, 10), 4, 18, label="system + q6, after X"),
    ]
    return run(specs, num_blocks=13, budget=64, max_seqs=4)


SCENARIOS = {"continuous": continuous, "chunked": chunked, "preempt": preempt, "prefix": prefix}


def main() -> None:
    args = parse_args(__doc__)
    data = {}
    for name, fn in SCENARIOS.items():
        trace = fn()
        data[name] = trace
        m = trace["metrics"]
        print(
            f"{name:10s} {m['steps']:3d} steps, hit {m['hitTokens']}/{m['promptTokens']} prompt tokens, recomputed {m['recomputedTokens']},"
            f" preemptions {m['preemptions']}, evictions {m['evictions']}, peak {m['peak']}"
        )
        for st in trace["steps"]:
            sched = " ".join(f"{r['id']}:{r['kind'][0]}{r['tokens']}{'+' + str(r['hit']) if r['hit'] else ''}" for r in st["sched"])
            extra = (f" preempt={st['preempted']}" if st["preempted"] else "") + (f" done={st['finished']}" if st["finished"] else "")
            print(
                f"   step {st['step']:2d} used={st['used']:3d} | {sched}{extra} | wait={st['waiting']} free={len(st.get('pool', {}).get('free', []))}"
            )
    write(
        args.json,
        data,
        evidence=dict.fromkeys(SCENARIOS, "simulated"),
        inputs="fixed synthetic token lists in probe.py",
        seed=None,
        samples="one deterministic replay per scenario",
        units="time in scheduler steps, sizes in tokens and blocks",
    )


if __name__ == "__main__":
    main()
