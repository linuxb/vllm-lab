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
export CUDA_HOME=/usr/local/cuda-13.0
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
"$PY" - "$REPO" "$STATE" <<'PY'
import json, sys
from pathlib import Path
from urllib.request import urlopen
repo, state = map(Path, sys.argv[1:])
source = json.loads((repo / '.gpu-source.json').read_text())
url = f"https://wheels.vllm.ai/{source['commit']}/cu130/vllm/metadata.json"
with urlopen(url, timeout=60) as r:
    wheels = json.load(r)
wheel = next(w for w in wheels if 'x86_64' in w['platform_tag'])
(state / 'wheel.json').write_text(json.dumps(wheel, indent=2))
(state / 'version.txt').write_text(wheel['version'])
PY
export VLLM_USE_PRECOMPILED=1
export VLLM_PRECOMPILED_WHEEL_VARIANT=cu130
VLLM_PRECOMPILED_WHEEL_COMMIT="$("$PY" -c 'import json; print(json.load(open(".gpu-source.json"))["commit"])')"
export VLLM_PRECOMPILED_WHEEL_COMMIT
SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VLLM="$(cat "$STATE/version.txt")"
export SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VLLM
constraints=()
wheel_links=()
if [[ -d "$ROOT/wheelhouse" ]]; then wheel_links=(--find-links "$ROOT/wheelhouse"); fi
LOCK="$REPO/lab/skills/vllm-gpu-lab/assets/requirements.lock"
if [[ -f "$LOCK" ]]; then constraints=(--constraint "$LOCK"); fi
echo 'Installing pinned vLLM and PyTorch dependencies...'
TORCH_VERSION="$(sed -n 's/^torch==\([^ ]*\).*$/\1/p' requirements/build/cuda.txt)"
TORCH_WHEEL="$ROOT/wheelhouse/torch-${TORCH_VERSION}+cu130-cp312-cp312-manylinux_2_28_x86_64.whl"
extra_wheels=()
for candidate in "$ROOT/wheelhouse"/triton-*-cp312-cp312-*x86_64.whl; do
    if [[ -f "$candidate" ]]; then extra_wheels+=("$candidate"); fi
done
if [[ -f "$TORCH_WHEEL" ]]; then
    uv pip install --python "$PY" "$TORCH_WHEEL" "${extra_wheels[@]}" --torch-backend=cu130 "${constraints[@]}" "${wheel_links[@]}"
else
    uv pip install --python "$PY" "torch==$TORCH_VERSION" --torch-backend=cu130 "${constraints[@]}" "${wheel_links[@]}"
fi
uv pip install --python "$PY" -r requirements/build/cuda.txt --torch-backend=cu130 "${constraints[@]}" "${wheel_links[@]}"
VLLM_WHEEL="$ROOT/wheelhouse/$("$PY" -c 'import json,sys; print(json.load(open(sys.argv[1]))["filename"])' "$STATE/wheel.json")"
if [[ -f "$VLLM_WHEEL" ]]; then export VLLM_PRECOMPILED_WHEEL_LOCATION="$VLLM_WHEEL"; fi
SETUPTOOLS_SCM_PRETEND_VERSION="$SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VLLM" \
    uv pip install --python "$PY" --no-deps --no-build-isolation -e . "${constraints[@]}" "${wheel_links[@]}"
uv pip install --python "$PY" -r requirements/cuda.txt --torch-backend=cu130 "${constraints[@]}" "${wheel_links[@]}"
uv pip install --python "$PY" -r requirements/lint.txt pytest "${constraints[@]}" "${wheel_links[@]}"
uv pip check --python "$PY"
test -d .git || git init -q
.venv/bin/pre-commit install
"$PY" - <<'PY'
from huggingface_hub import snapshot_download, try_to_load_from_cache
for model in ['facebook/opt-125m', 'Qwen/Qwen3-0.6B', 'Qwen/Qwen1.5-7B']:
    if not isinstance(try_to_load_from_cache(model, 'config.json'), str):
        snapshot_download(model, allow_patterns=['*.json', '*.txt', '*.model', '*.jinja', '*.tiktoken'])
PY
uv pip freeze --python "$PY" > "$STATE/requirements.resolved.txt"
cp .gpu-source.json "$STATE/installed-source.json"
cat > "$ROOT/env.sh" <<EOF
export CUDA_HOME=/usr/local/cuda-13.0
export PATH="$ROOT/tools:/usr/local/cuda-13.0/bin:$REPO/.venv/bin:\$PATH"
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
