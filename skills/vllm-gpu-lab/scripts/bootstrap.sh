#!/usr/bin/env bash
set -euo pipefail
ROOT="$1"
REPO="$ROOT/vllm"
STATE="$ROOT/state"
mkdir -p "$STATE" "$ROOT/tools"
exec 9>"$STATE/bootstrap.flock"
if ! flock -n 9; then
    echo 'Bootstrap already running; inspect status before retrying.'
    exit 1
fi
exec > "$STATE/bootstrap.log" 2>&1
finish() { code=$?; printf '%s\n' "$code" > "$STATE/bootstrap.exit"; }
trap finish EXIT
# The CUDA variant of the precompiled vLLM wheel: wheels.vllm.ai/<commit>/<variant>/ (upstream main builds cu132).
VARIANT="${VLAB_CUDA_VARIANT:-cu132}"
export CUDA_HOME="${VLAB_CUDA_HOME:-/usr/local/cuda-13.2}"
test -x "$CUDA_HOME/bin/nvcc"
gpu_capability="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader | head -n 1)"
gpu_major="${gpu_capability%.*}"
gpu_minor="${gpu_capability#*.}"
if (( gpu_major < 7 || (gpu_major == 7 && gpu_minor < 5) )); then
    echo "Unsupported GPU compute capability $gpu_capability for this vLLM/CUDA13 environment."
    exit 1
fi
export PATH="$ROOT/tools:$CUDA_HOME/bin:$PATH"
export HF_HOME="$ROOT/huggingface"
export UV_CACHE_DIR="$ROOT/uv-cache"
export UV_LINK_MODE=copy
export UV_HTTP_TIMEOUT=120
export UV_CONCURRENT_DOWNLOADS=4
export UV_CONCURRENT_BUILDS=2
export UV_DEFAULT_INDEX="${VLAB_PYPI_INDEX:-https://mirrors.aliyun.com/pypi/simple}"
if ! command -v uv >/dev/null; then
    curl -fLsS --retry 2 https://astral.sh/uv/0.12.0/install.sh -o "$STATE/install-uv.sh"
    UV_UNMANAGED_INSTALL="$ROOT/tools" sh "$STATE/install-uv.sh"
fi
cd "$REPO"
test -x .venv/bin/python || uv venv --python 3.12 .venv
PY="$REPO/.venv/bin/python"
"$PY" - "$REPO" "$STATE" "$VARIANT" <<'PY'
import json, sys
from pathlib import Path
from urllib.request import urlopen
repo, state = map(Path, sys.argv[1:3])
variant = sys.argv[3]
source = json.loads((repo / '.gpu-source.json').read_text())
url = f"https://wheels.vllm.ai/{source['commit']}/{variant}/vllm/metadata.json"
with urlopen(url, timeout=60) as r:
    wheels = json.load(r)
wheel = next(w for w in wheels if 'x86_64' in w['platform_tag'])
(state / 'wheel.json').write_text(json.dumps(wheel, indent=2))
(state / 'version.txt').write_text(wheel['version'])
PY
export VLLM_USE_PRECOMPILED=1
export VLLM_PRECOMPILED_WHEEL_VARIANT="$VARIANT"
VLLM_PRECOMPILED_WHEEL_COMMIT="$("$PY" -c 'import json; print(json.load(open(".gpu-source.json"))["commit"])')"
export VLLM_PRECOMPILED_WHEEL_COMMIT
SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VLLM="$(cat "$STATE/version.txt")"
export SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VLLM
constraints=()
LOCK="$REPO/lab/skills/vllm-gpu-lab/assets/requirements.lock"
# The lock pins one CUDA variant's builds; skip it when the wheel variant has moved on.
if grep -q "^torch==.*+$VARIANT\$" "$LOCK" 2>/dev/null; then constraints=(--constraint "$LOCK"); fi
echo 'Installing pinned vLLM and PyTorch dependencies...'
TORCH_VERSION="$(sed -n 's/^torch==\([^ ]*\).*$/\1/p' requirements/build/cuda.txt)"
uv pip install --python "$PY" "torch==$TORCH_VERSION" --torch-backend="$VARIANT" "${constraints[@]}"
uv pip install --python "$PY" -r requirements/build/cuda.txt --torch-backend="$VARIANT" "${constraints[@]}"
# setup.py downloads the precompiled wheel of VLLM_PRECOMPILED_WHEEL_COMMIT itself.
SETUPTOOLS_SCM_PRETEND_VERSION="$SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VLLM" \
    uv pip install --python "$PY" --no-deps --no-build-isolation -e . "${constraints[@]}"
uv pip install --python "$PY" -r requirements/cuda.txt --torch-backend="$VARIANT" "${constraints[@]}"
uv pip install --python "$PY" -r requirements/lint.txt pytest "${constraints[@]}"
uv pip check --python "$PY"
test -d .git || git init -q
.venv/bin/pre-commit install
"$PY" - <<'PY'
from huggingface_hub import snapshot_download, try_to_load_from_cache
# Configs and tokenizers only: the probes run offline and never load weights.
for model in ['facebook/opt-125m', 'Qwen/Qwen3-0.6B', 'Qwen/Qwen3-4B', 'Qwen/Qwen1.5-7B']:
    if not isinstance(try_to_load_from_cache(model, 'config.json'), str):
        snapshot_download(model, allow_patterns=['*.json', '*.txt', '*.model', '*.jinja', '*.tiktoken'])
PY
uv pip freeze --python "$PY" > "$STATE/requirements.resolved.txt"
cp .gpu-source.json "$STATE/installed-source.json"
cat > "$ROOT/env.sh" <<EOF
export CUDA_HOME="$CUDA_HOME"
export PATH="$ROOT/tools:$CUDA_HOME/bin:$REPO/.venv/bin:\$PATH"
export HF_HOME="$HF_HOME"
export UV_CACHE_DIR="$UV_CACHE_DIR"
export VLLM_SRC="$REPO"
export VLAB_PYTHON="$PY"
EOF
"$PY" - <<'PY'
import torch, vllm
assert torch.cuda.is_available(), 'CUDA unavailable'
print('vLLM:', vllm.__version__, vllm.__file__)
print('PyTorch:', torch.__version__, 'CUDA:', torch.version.cuda)
print('GPU:', torch.cuda.get_device_name())
print('BOOTSTRAP_OK')
PY
