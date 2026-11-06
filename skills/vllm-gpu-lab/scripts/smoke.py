"""Check GPU execution through LLM; distinguish dummy and pretrained weights."""

import json
import os
from pathlib import Path

import torch

import vllm
from vllm import LLM, SamplingParams


def main():
    repo = Path.cwd().resolve()
    assert Path(vllm.__file__).resolve().is_relative_to(repo), "vLLM must import from the synchronized source"
    dummy = os.environ.get("VLAB_SMOKE_DUMMY") == "1"
    model = os.environ.get("VLAB_SMOKE_MODEL", "facebook/opt-125m" if dummy else "Qwen/Qwen3-0.6B")
    llm = LLM(
        model=model, max_model_len=512, max_num_seqs=2, gpu_memory_utilization=0.5, enforce_eager=True, load_format="dummy" if dummy else "auto"
    )
    outputs = llm.generate(["The capital of France is"], SamplingParams(temperature=0, max_tokens=16))
    assert len(outputs) == 1 and outputs[0].outputs[0].token_ids
    result = {
        "model": model,
        "weights": "dummy (GPU execution check; not model quality)" if dummy else "pretrained",
        "vllm_source": str(Path(vllm.__file__).resolve()),
        "vllm_version": vllm.__version__,
        "gpu": torch.cuda.get_device_name(),
        "torch": torch.__version__,
        "cuda": torch.version.cuda,
        "text": outputs[0].outputs[0].text,
        "tokens": len(outputs[0].outputs[0].token_ids),
    }
    Path(os.environ["VLAB_SMOKE_OUTPUT"]).write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
