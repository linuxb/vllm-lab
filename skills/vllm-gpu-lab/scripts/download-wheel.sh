#!/usr/bin/env bash
set -euo pipefail
# Usage: download-wheel.sh WHEELHOUSE FILENAME URL SHA256 BYTES
root="$1" name="$2" url="$3" sha="$4" size="$5"
[[ "$name" != */* && "$name" == *.whl && "$sha" =~ ^[0-9a-f]{64}$ && "$size" =~ ^[0-9]+$ ]]
case "$url" in
    https://wheels.vllm.ai/*|https://download-r2.pytorch.org/*|https://download.pytorch.org/*|https://files.pythonhosted.org/*) ;;
    *) echo 'Only official wheel sources are accepted.' >&2; exit 1 ;;
esac
mkdir -p "$root"
exec 9>"$root/$name.download.lock"
flock -n 9 || { echo 'Download already running.' >&2; exit 1; }
check_hash() { printf '%s  %s\n' "$sha" "$1" | sha256sum -c -; }
if [[ -f "$root/$name" ]]; then check_hash "$root/$name"; exit; fi
parts="$root/$name.parts"
mkdir -p "$parts"
chunk=$((64 * 1024 * 1024))
count=$(((size + chunk - 1) / chunk))
fetch_part() {
    local i="$1" start end expected actual code
    start=$((i * chunk)); end=$((start + chunk - 1))
    if ((end >= size)); then end=$((size - 1)); fi
    expected=$((end - start + 1))
    if [[ -f "$parts/$i.bin" ]] && [[ "$(stat -c %s "$parts/$i.bin")" == "$expected" ]]; then return; fi
    code="$(curl -fLsS --retry 2 --retry-all-errors --connect-timeout 15 --max-time 600 \
        --range "$start-$end" -o "$parts/$i.pending" -w '%{http_code}' "$url")"
    [[ "$code" == 206 ]]
    actual="$(stat -c %s "$parts/$i.pending")"
    [[ "$actual" == "$expected" ]]
    mv "$parts/$i.pending" "$parts/$i.bin"
    echo "$name: part $((i + 1))/$count complete"
}
export root name url sha size chunk count parts
export -f fetch_part
seq 0 "$((count - 1))" | xargs -P 4 -n 1 bash -c 'set -euo pipefail; fetch_part "$1"' _
: > "$root/$name.pending"
for ((i=0; i<count; i++)); do cat "$parts/$i.bin" >> "$root/$name.pending"; done
check_hash "$root/$name.pending"
mv "$root/$name.pending" "$root/$name"
# Remove only verified transfer chunks; retain them on any failure.
for ((i=0; i<count; i++)); do unlink "$parts/$i.bin"; done
rmdir "$parts"
echo "DIRECT_DOWNLOAD_OK $name"
