#!/usr/bin/env bash
set -euo pipefail
ROOT="$1"
MODEL="$ROOT/models/Qwen3-0.6B"
mkdir -p "$MODEL" "$ROOT/state"
exec 9>"$ROOT/state/model.flock"
flock -n 9 || { echo 'Model download already running'; exit 1; }
finish() { printf '%s\n' "$?" > "$ROOT/state/model.exit"; }
trap finish EXIT
BASE=https://modelscope.cn/models/Qwen/Qwen3-0.6B/resolve/master
for name in config.json generation_config.json tokenizer_config.json tokenizer.json merges.txt vocab.json model.safetensors; do
    if [[ ! -s "$MODEL/$name" ]]; then
        curl -fL --retry 2 --connect-timeout 15 --max-time 1200 -C - "$BASE/$name" -o "$MODEL/$name.part"
        mv "$MODEL/$name.part" "$MODEL/$name"
    fi
done
cd "$MODEL"
sha256sum config.json generation_config.json tokenizer_config.json tokenizer.json merges.txt vocab.json model.safetensors > "$ROOT/state/model.sha256"
EXPECTED="$ROOT/vllm/lab/skills/vllm-gpu-lab/assets/model.sha256"
if [[ -f "$EXPECTED" ]]; then sha256sum -c "$EXPECTED"; fi
echo MODEL_READY
