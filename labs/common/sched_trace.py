"""Drive the real v1 Scheduler + KVCacheManager step by step and record every decision.

No model runs. After each schedule() we fake the ModelRunnerOutput: one sampled token for every
request whose computed tokens have caught up with its tokens. That is all update_from_output()
needs, so admission, chunking, preemption, prefix-cache hits and block bookkeeping are vLLM's own.
"""

import os
from collections.abc import Callable
from dataclasses import dataclass

from vlab import setup

setup()
os.environ.setdefault("VLLM_ALLOW_LONG_MAX_MODEL_LEN", "1")  # no model runs, so prompts may be longer than the config allows

from tests.v1.core.utils import EOS_TOKEN_ID, create_scheduler  # noqa: E402
from vllm.sampling_params import SamplingParams  # noqa: E402
from vllm.utils.hashing import sha256  # noqa: E402
from vllm.v1.core.kv_cache_utils import get_request_block_hasher, init_none_hash  # noqa: E402
from vllm.v1.outputs import ModelRunnerOutput  # noqa: E402
from vllm.v1.request import Request, RequestStatus  # noqa: E402

init_none_hash(sha256)


def _count_evictions(pool) -> list[int]:
    """Count the blocks that lose their cached prefix when the pool hands them out again."""
    count, evict = [0], pool._maybe_evict_cached_block

    def counted(block) -> bool:
        evicted = evict(block)
        count[0] += evicted
        return evicted

    pool._maybe_evict_cached_block = counted
    return count


@dataclass
class Spec:
    id: str
    prompt: list[int]
    max_tokens: int
    arrive: int = 0  # the step before which the request reaches the scheduler
    outputs: list[int] | None = None  # tokens the fake model samples, in order (default 1000, 1001, ...)
    label: str = ""
    salt: str | None = None  # cache_salt: requests with different salts never share blocks


def _pool_snapshot(pool) -> dict:
    free, b = [], pool.free_block_queue.fake_free_list_head.next_free_block
    while b is not None and b is not pool.free_block_queue.fake_free_list_tail:
        free.append(b.block_id)
        b = b.next_free_block
    return {
        "ref": [blk.ref_cnt for blk in pool.blocks],
        "hashed": [int(blk.block_hash is not None) for blk in pool.blocks],
        "free": free,  # front = evicted first
    }


def run(
    specs: list[Spec],
    *,
    num_blocks: int,
    budget: int,
    max_seqs: int,
    block_size: int = 16,
    prefix_caching: bool = True,
    long_prefill: int = 0,
    max_steps: int = 300,
    hasher: Callable[[Request], list] | None = None,
    before_step: Callable | None = None,
) -> dict:
    """Replay `specs`. `hasher` replaces vLLM's block hasher and `before_step(step, sched)` may change the scheduler: both are for control runs."""
    max_len = max(len(s.prompt) + s.max_tokens for s in specs)
    sched = create_scheduler(
        model="facebook/opt-125m",
        max_num_seqs=max_seqs,
        max_num_batched_tokens=budget,
        enable_prefix_caching=prefix_caching,
        long_prefill_token_threshold=long_prefill,
        num_blocks=num_blocks,
        block_size=block_size,
        max_model_len=max(budget, (max_len // block_size + 2) * block_size),
    )
    pool = sched.kv_cache_manager.block_pool
    evictions = _count_evictions(pool)
    hasher = hasher or get_request_block_hasher(block_size, sha256)
    by_id = {s.id: s for s in specs}
    summary = {
        s.id: {
            "id": s.id,
            "arrive": s.arrive,
            "firstScheduled": None,
            "firstToken": None,
            "finish": None,
            "preemptions": 0,
            "hit": 0,
            "recomputed": 0,
        }
        for s in specs
    }
    reached = dict.fromkeys(summary, 0)  # the furthest token each request has ever computed
    peak = {"usedBlocks": 0, "sharedBlocks": 0, "tailSlots": 0, "waiting": 0}
    steps = []

    def make(s: Spec) -> Request:
        sp = SamplingParams(max_tokens=s.max_tokens, ignore_eos=True)
        sp.update_from_generation_config({}, EOS_TOKEN_ID)
        return Request(
            request_id=s.id,
            prompt_token_ids=list(s.prompt),
            sampling_params=sp,
            pooling_params=None,
            block_hasher=hasher,
            arrival_time=float(s.arrive),
            cache_salt=s.salt,
        )

    for step in range(max_steps):
        if before_step:
            before_step(step, sched)
        arrivals = [s.id for s in specs if s.arrive == step]
        for rid in arrivals:
            sched.add_request(make(by_id[rid]))
        if not sched.has_unfinished_requests():
            if all(s.arrive <= step for s in specs):
                break
            idle = _pool_snapshot(pool)
            steps.append(
                {
                    "step": step,
                    "arrivals": arrivals,
                    "used": 0,
                    "sched": [],
                    "preempted": [],
                    "finished": [],
                    "running": [],
                    "waiting": [],
                    "blocks": {},
                    "pool": idle,
                    "after": idle,
                }
            )
            continue

        before = {rid: (r.status, r.num_tokens, r.num_output_tokens) for rid, r in sched.requests.items()}
        out = sched.schedule()

        sched_rows, sampled = [], {}
        for rid, n in out.num_scheduled_tokens.items():
            req = sched.requests[rid]
            status, ntok, nout = before[rid]
            start = req.num_computed_tokens - n
            done = req.num_computed_tokens >= req.num_tokens
            if status == RequestStatus.PREEMPTED:
                kind = "resume"
            elif nout == 0:
                kind = "prefill"
            else:
                kind = "decode"
            hit = start if status in (RequestStatus.WAITING, RequestStatus.PREEMPTED) else 0
            if status == RequestStatus.WAITING and summary[rid]["hit"] == 0:
                summary[rid]["hit"] = hit
            sched_rows.append({"id": rid, "tokens": n, "kind": kind, "done": done, "hit": hit, "start": start})
            if summary[rid]["firstScheduled"] is None:
                summary[rid]["firstScheduled"] = step
            summary[rid]["recomputed"] += max(0, min(start + n, reached[rid]) - start)
            reached[rid] = max(reached[rid], start + n)
            if done:
                s = by_id[rid]
                sampled[rid] = s.outputs[nout] if s.outputs and nout < len(s.outputs) else 1000 + nout
                if summary[rid]["firstToken"] is None:
                    summary[rid]["firstToken"] = step
        for rid in out.preempted_req_ids or ():
            summary[rid]["preemptions"] += 1

        blocks = {r.request_id: list(sched.kv_cache_manager.get_block_ids(r.request_id)[0]) for r in sched.running}
        pool_now = _pool_snapshot(pool)
        running = [r.request_id for r in sched.running]
        waiting = [r.request_id for r in list(sched.kv_holding_waiting) + list(sched.waiting)]
        now = {
            "usedBlocks": sum(ref > 0 for ref in pool_now["ref"][1:]),  # block 0 is the null block
            "sharedBlocks": sum(ref > 1 for ref in pool_now["ref"][1:]),
            "tailSlots": sum(len(blocks[r.request_id]) * block_size - r.num_computed_tokens for r in sched.running),
            "waiting": len(waiting),
        }
        peak = {k: max(v, now[k]) for k, v in peak.items()}

        req_ids = list(out.num_scheduled_tokens)
        model_out = ModelRunnerOutput(
            req_ids=req_ids,
            sampled_token_ids=[[sampled[rid]] if rid in sampled else [] for rid in req_ids],
            logprobs=None,
            prompt_logprobs_dict={},
            pooler_output=[],
        )
        finished = []
        for eco_list in sched.update_from_output(out, model_out).values():
            for eco in eco_list.outputs:
                if eco.finish_reason is not None:
                    finished.append(eco.request_id)
                    summary[eco.request_id]["finish"] = step

        steps.append(
            {
                "step": step,
                "arrivals": arrivals,
                "used": out.total_num_scheduled_tokens,
                "sched": sched_rows,
                "preempted": sorted(out.preempted_req_ids or []),
                "finished": finished,
                "running": running,
                "waiting": waiting,
                "blocks": blocks,
                "pool": pool_now,
                "after": _pool_snapshot(pool),
            }
        )

    return {
        "config": {
            "numBlocks": num_blocks,
            "blockSize": block_size,
            "budget": budget,
            "maxSeqs": max_seqs,
            "prefixCaching": prefix_caching,
            "longPrefill": long_prefill,
        },
        "requests": [{"id": s.id, "prompt": len(s.prompt), "maxTokens": s.max_tokens, "arrive": s.arrive, "label": s.label} for s in specs],
        "steps": steps,
        "summary": list(summary.values()),
        "metrics": {
            "steps": len(steps),
            "promptTokens": sum(len(s.prompt) for s in specs),
            "hitTokens": sum(s["hit"] for s in summary.values()),
            "scheduledTokens": sum(st["used"] for st in steps),
            "recomputedTokens": sum(s["recomputed"] for s in summary.values()),
            "preemptions": sum(s["preemptions"] for s in summary.values()),
            "evictions": evictions[0],
            "waitSteps": [None if s["firstScheduled"] is None else s["firstScheduled"] - s["arrive"] for s in summary.values()],
            "peak": peak,
        },
    }
