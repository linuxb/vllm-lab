"""Lab 01: one request's life, measured on the real vLLM pieces that run without a GPU.

1. The tokenizer vLLM loads for facebook/opt-125m turns text into token ids.
2. The real v1 Scheduler steps our request next to two busy neighbours.
3. The same tokenizer decodes the sampled ids back into the streamed text.
The forward pass is the only thing faked: it "samples" a scripted continuation.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "common"))

from sched_trace import Spec, run  # noqa: E402
from vlab import parse_args, write  # noqa: E402

from vllm.tokenizers import get_tokenizer  # noqa: E402

MODEL = "facebook/opt-125m"
PROMPT = "The capital of France is"
CONTINUATION = " Paris. It is famous for the Eiffel Tower, the Louvre and its cafés."
EXTRA = ["你好，世界", "tokenization", "vLLM"]


def _byte_decoder() -> dict[str, int]:
    """GPT-2 byte-level BPE stores every byte as a printable character; invert that table."""
    bs = [*range(ord("!"), ord("~") + 1), *range(ord("¡"), ord("¬") + 1), *range(ord("®"), ord("ÿ") + 1)]
    cs = bs[:]
    n = 0
    for b in range(256):
        if b not in bs:
            bs.append(b)
            cs.append(256 + n)
            n += 1
    return {chr(c): b for b, c in zip(bs, cs)}


BYTES = _byte_decoder()


def pieces(tok, ids: list[int]) -> list[dict]:
    out = []
    for i, p in zip(ids, tok.convert_ids_to_tokens(ids)):
        raw = [BYTES[ch] for ch in p] if all(ch in BYTES for ch in p) else list(p.encode())
        out.append({"id": i, "piece": p, "text": tok.decode([i]), "bytes": raw})
    return out


def main() -> None:
    args = parse_args(__doc__)
    tok = get_tokenizer(MODEL)
    prompt_ids = tok.encode(PROMPT)
    out_ids = tok.encode(CONTINUATION, add_special_tokens=False)

    specs = [
        Spec("N1", [7 + (j % 11) for j in range(700)], 6, 0, label="neighbour: long document"),
        Spec("Q", prompt_ids, len(out_ids), 1, outputs=out_ids, label="our request"),
        Spec("N2", [300 + (j % 13) for j in range(40)], 8, 3, label="neighbour: short chat"),
    ]
    trace = run(specs, num_blocks=80, budget=256, max_seqs=8)
    first = next(s for s in trace["summary"] if s["id"] == "Q")["firstToken"]
    stream = [{"step": first + i, "id": t, "delta": tok.decode([t]), "text": tok.decode(out_ids[: i + 1])} for i, t in enumerate(out_ids)]

    for st in trace["steps"]:
        print(f"step {st['step']:2d} used={st['used']:3d} | " + " ".join(f"{r['id']}:{r['kind'][0]}{r['tokens']}" for r in st["sched"]))
    print(f"prompt {prompt_ids} -> first token at step {first}: {stream[0]['text']!r}")

    write(
        args.json,
        {
            "tokenize": {
                "model": MODEL,
                "tokenizer": type(tok).__name__,
                "prompt": PROMPT,
                "ids": prompt_ids,
                "pieces": pieces(tok, prompt_ids),
                "bos": tok.bos_token_id,
                "vocab": len(tok),
                "extra": [{"text": t, "pieces": pieces(tok, tok.encode(t, add_special_tokens=False))} for t in EXTRA],
            },
            "trace": trace,
            "stream": stream,
        },
        evidence={"tokenize": "measured", "trace": "simulated", "stream": "simulated"},
        inputs="one fixed prompt, a scripted continuation and two synthetic neighbours in probe.py",
        seed=None,
        samples="one deterministic replay",
        units="time in scheduler steps, sizes in tokens and blocks",
    )


if __name__ == "__main__":
    main()
