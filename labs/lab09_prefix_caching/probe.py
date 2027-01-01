"""Lab 09: what the prefix cache reuses, when it loses it, and why it is built that way.

Every section drives the real v1 Scheduler and KVCacheManager without a model. Two of them also run a
control with one vLLM rule replaced (a hash without its parent, blocks freed head first), to show what
the rule is for. See README.md.
"""

import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "common"))

from sched_trace import Spec, run  # noqa: E402
from vlab import parse_args, write  # noqa: E402

from vllm.utils.hashing import sha256  # noqa: E402

BLOCK = 16
SEED = 9


def tokens(tag: int, n: int) -> list[int]:
    """n token ids that no other tag shares, and that differ from block to block."""
    return [1_000 + tag * 10_000 + i for i in range(n)]


def one_by_one(prompts: list[list[int]], *, num_blocks: int, **kw) -> dict:
    """Each request arrives after the previous one finished, so nothing ever queues: only the cache differs between runs."""
    specs = [Spec(f"R{i}", p, 1, i) for i, p in enumerate(prompts)]
    longest = max(map(len, prompts))
    return run(specs, num_blocks=num_blocks, budget=longest, max_seqs=1, max_steps=len(specs) + 1, **kw)


# 1. Chain: which blocks survive a changed token


def second_hit(first: list[int], second: list[int], salts: tuple = (None, None), **kw) -> int:
    """Send `first`, then `second`; return the hit tokens of the second request."""
    specs = [Spec("first", first, 1, 0, salt=salts[0]), Spec("second", second, 1, 1, salt=salts[1])]
    return run(specs, num_blocks=600, budget=4096, max_seqs=1, **kw)["summary"][1]["hit"]


def flat_hasher(request) -> list[bytes]:
    """Control: a block hash of position and content only, without the parent hash."""
    ids, start = request.all_token_ids, len(request.block_hashes)
    return [sha256((i, tuple(ids[i * BLOCK : (i + 1) * BLOCK]))) for i in range(start, len(ids) // BLOCK)]


def crossed(hasher=None) -> dict:
    """A = [a, x...], B = [b, y...], then C = [a, y...]: C's y blocks look like B's, but B computed them after b, not after a."""
    a, b, x, y = tokens(1, BLOCK), tokens(2, BLOCK), tokens(3, 7 * BLOCK), tokens(4, 7 * BLOCK)
    specs = [Spec("A", a + x + [7], 1, 0), Spec("B", b + y + [7], 1, 1), Spec("C", a + y + [8], 1, 2)]
    trace = run(specs, num_blocks=100, budget=256, max_seqs=1, hasher=hasher)
    hit = trace["summary"][2]["hit"] // BLOCK
    of = {rid: trace["steps"][i]["blocks"][rid] for i, rid in enumerate("ABC")}
    return {"hitBlocks": hit, "wrongBlocks": len(set(of["C"][:hit]) & set(of["B"]))}


def chain() -> dict:
    prompt = tokens(1, 2_050)

    def flipped(block: int) -> list[int]:
        return [t + 5_000_000 if i == block * BLOCK else t for i, t in enumerate(prompt)]

    cases = [
        ("same", "the same prompt again", prompt, (None, None)),
        ("last", "one token changed in block 127 (the last full block)", flipped(127), (None, None)),
        ("middle", "one token changed in block 64", flipped(64), (None, None)),
        ("first", "one token changed in block 0", flipped(0), (None, None)),
        ("salt-same", "same prompt, same cache_salt", prompt, ("tenant-a", "tenant-a")),
        ("salt-other", "same prompt, another cache_salt", prompt, ("tenant-a", "tenant-b")),
    ]
    lengths = [2_047, 2_048, 2_049, 2_050, 2_064, 2_065]
    return {
        "promptTokens": len(prompt),
        "cases": [{"id": i, "label": label, "hit": second_hit(prompt, p, salts)} for i, label, p, salts in cases],
        "lengths": [{"prompt": n, "hit": second_hit(tokens(1, n), tokens(1, n))} for n in lengths],
        "crossed": {"chained": crossed(), "flat": crossed(flat_hasher)},
    }


# 2. Share: one system prompt, N questions


def share() -> dict:
    system = tokens(1, 2_000)
    rows = []
    for n in (1, 4, 16):
        for arrival in ("together", "apart"):
            for caching in (True, False):
                specs = [Spec(f"R{i}", system + tokens(10 + i, 50), 1, 0 if arrival == "together" else i) for i in range(n)]
                m = run(specs, num_blocks=3_000, budget=40_000, max_seqs=16, prefix_caching=caching)["metrics"]
                rows.append({"n": n, "arrival": arrival, "caching": caching, **m})
    return {"systemTokens": 2_000, "questionTokens": 50, "rows": rows}


# 3. Timeline: every block's reference count, step by step


def timeline() -> dict:
    system = tokens(1, 3 * BLOCK)
    specs = [
        Spec("R1", system + tokens(11, 20), 4, 0, label="same step as R2"),
        Spec("R2", system + tokens(12, 20), 4, 0, label="same step as R1"),
        Spec("R3", system + tokens(13, 20), 4, 2, label="while R1 and R2 run"),
        Spec("R4", system + tokens(14, 20), 3, 8, label="after everyone finished"),
        Spec("X", tokens(20, 9 * BLOCK + 4), 2, 12, label="unrelated, needs 10 blocks"),
        Spec("R5", system + tokens(15, 20), 2, 15, label="after X"),
    ]
    return run(specs, num_blocks=15, budget=256, max_seqs=8)


# 4. Evict: what pressure takes away


def free_head_first(step: int, sched) -> None:
    """Control: give a request's blocks back first block first. vLLM gives them back last block first."""
    if step == 0:
        coordinator = sched.kv_cache_manager.coordinator
        order = coordinator._order_blocks_for_free
        coordinator._order_blocks_for_free = lambda tables: order(tables)[::-1]


def pressure() -> dict:
    """Cache a 20-block prefix in a pool it fills, let another request take m blocks, then ask for the prefix again."""
    size = 20
    rows = []
    for taken in range(0, size + 1, 2):
        row: dict = {"taken": taken}
        for name, hook in (("tailFirst", None), ("headFirst", free_head_first)):
            prefix = tokens(1, size * BLOCK)
            other = [tokens(2, taken * BLOCK)] if taken else []
            trace = one_by_one([prefix, *other, prefix + [5]], num_blocks=size + 2, before_step=hook)
            resident = sum(trace["steps"][-2]["after"]["hashed"]) - taken  # prefix blocks still cached just before the last request
            row[name] = {"resident": resident, "hit": trace["summary"][-1]["hit"] // BLOCK}
        rows.append(row)
    return {"prefixBlocks": size, "rows": rows}


def reuse_distances(order: list[int], blocks_each: int) -> list[int]:
    """For every revisit: the blocks needed to keep everything used since the last visit, this prefix included."""
    out = []
    for i, k in enumerate(order):
        last = next((j for j in range(i - 1, -1, -1) if order[j] == k), None)
        if last is not None:
            out.append(len(set(order[last:i])) * blocks_each)
    return out


def cliff() -> dict:
    """K prefixes of 20 blocks, one request at a time, in a pool with room for about 10 of them."""
    size, usable, rounds = 20, 205, 6
    rng = random.Random(SEED)
    rows = []
    for k in [2, 4, 6, 8, 9, 10, 11, 12, 14, 16, 20, 25, 30]:
        prefixes = [tokens(i, size * BLOCK) for i in range(k)]
        cyclic = list(range(k)) * rounds
        shuffled = list(range(k)) + [rng.randrange(k) for _ in range(k * (rounds - 1))]  # the first round loads every prefix once
        row: dict = {"k": k}
        for name, order, kw in (
            ("roundRobin", cyclic, {}),
            ("random", shuffled, {}),
            ("headFirst", cyclic, {"before_step": free_head_first}),
            ("off", cyclic, {"prefix_caching": False}),
        ):
            prompts = [prefixes[p] + tokens(100 + i, 8) for i, p in enumerate(order)]
            trace = one_by_one(prompts, num_blocks=usable + 1, **kw)
            warm = trace["summary"][k:]  # leave the loading round out
            hits = [s["hit"] // BLOCK for s in warm]
            row[name] = {
                "hitRate": sum(hits) / (size * len(hits)),
                "hitBlocks": [min(hits), max(hits)],
                "computedPerRequest": sum(size * BLOCK + 8 - s["hit"] for s in warm) / len(warm),
                "evictions": trace["metrics"]["evictions"],
                "preemptions": trace["metrics"]["preemptions"],
            }
            if name in ("roundRobin", "random"):
                distances = reuse_distances(order, size)
                row[name]["reuseDistance"] = sum(distances) / len(distances)
                row[name]["withinPool"] = sum(d <= usable for d in distances) / len(distances)
        rows.append(row)
    return {"prefixBlocks": size, "usableBlocks": usable, "rounds": rounds, "questionTokens": 8, "rows": rows}


# 5. Hole: the lookup stops at the first missing block


def hole() -> dict:
    """Cache a 100-block prompt, evict one block by hand, and send the prompt again."""
    size = 100
    prompt = tokens(1, size * BLOCK + 2)
    rows = []
    for missing in (None, 0, 1, 25, 50, 75, 99):

        def punch(step: int, sched, missing=missing) -> None:
            if step == 1 and missing is not None:
                manager = sched.kv_cache_manager
                cached = sorted(b.block_id for b in manager.block_pool.blocks if b.block_hash is not None)  # ids follow the prompt here
                manager.evict_blocks({cached[missing]})

        trace = run([Spec("first", prompt, 1, 0), Spec("again", prompt, 1, 1)], num_blocks=300, budget=2_048, max_seqs=1, before_step=punch)
        hit = trace["summary"][1]["hit"]
        resident = size - (missing is not None)
        rows.append({"missing": missing, "hit": hit, "computed": len(prompt) - hit, "stranded": resident - hit // BLOCK})
    return {"promptBlocks": size, "promptTokens": len(prompt), "rows": rows}


def main() -> None:
    args = parse_args(__doc__)
    data = {"chain": chain(), "share": share(), "timeline": timeline(), "pressure": pressure(), "cliff": cliff(), "hole": hole()}

    print("chain     hit tokens of the second request (2,050-token prompt)")
    for c in data["chain"]["cases"]:
        print(f"   {c['hit']:5d}  {c['label']}")
    print("   lengths", {r["prompt"]: r["hit"] for r in data["chain"]["lengths"]})
    print("   crossed", data["chain"]["crossed"])
    print("share     N  arrival   caching   computed  hit     peak blocks")
    for r in data["share"]["rows"]:
        print(f"   {r['n']:8d}  {r['arrival']:8s}  {r['caching']!s:7s}  {r['scheduledTokens']:7d}  {r['hitTokens']:6d}  {r['peak']['usedBlocks']}")
    print("timeline ", {s["id"]: s["hit"] for s in data["timeline"]["summary"]}, data["timeline"]["metrics"]["evictions"], "evictions")
    print("pressure  blocks taken -> hit blocks, tail first / head first (still cached)")
    for r in data["pressure"]["rows"]:
        t, h = r["tailFirst"], r["headFirst"]
        print(f"   {r['taken']:3d}  {t['hit']:3d} ({t['resident']})  {h['hit']:3d} ({h['resident']})")
    print("cliff     K  round robin  random (within pool)  head first  off | computed per request")
    for r in data["cliff"]["rows"]:
        rr, rnd, hf, off = r["roundRobin"], r["random"], r["headFirst"], r["off"]
        print(
            f"   {r['k']:8d}  {rr['hitRate']:6.1%} {rr['hitBlocks']}  {rnd['hitRate']:6.1%} ({rnd['withinPool']:.1%})  {hf['hitRate']:6.1%}"
            f"  {off['hitRate']:.0%} | {rr['computedPerRequest']:.0f} {rnd['computedPerRequest']:.0f} {off['computedPerRequest']:.0f}"
        )
    print("hole      missing block -> hit tokens, computed, stranded blocks")
    for r in data["hole"]["rows"]:
        print(f"   {r['missing']!s:>5s}  {r['hit']:5d}  {r['computed']:5d}  {r['stranded']}")

    write(
        args.json,
        data,
        evidence=dict.fromkeys(data, "simulated"),
        inputs="synthetic token lists in probe.py",
        seed=SEED,
        samples="one deterministic replay per row; cliff: 6 rounds of K requests, the first (loading) round left out of the rates",
        units="sizes in tokens and blocks of 16 tokens; no seconds",
    )


if __name__ == "__main__":
    main()
