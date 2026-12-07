#!/usr/bin/env bash
# eval-one.sh <name> <candidate tree> <gpu> [evaluate.py args]: one run of the benchmark's evaluate.py on <gpu>, after the
# GPU is free of other processes. AR_TASK selects the Case (default autoresearch-infra-fixed-steps-60). Output: results/<name>.
set -uo pipefail
NAME=$1 TREE=$2 GPU=$3; shift 3
source "$(dirname "$0")/common.sh"
OUT=$AR121_RESULTS/$NAME WORK=$AR_PREFIX/work/$NAME
[ -e "$OUT" ] && { echo "refusing: $OUT exists" >&2; exit 2; }
mkdir -p "$OUT"; rm -rf "$WORK"
uuid=$(nvidia-smi -i "$GPU" --query-gpu=uuid --format=csv,noheader)
busy() { local apps; apps=$(nvidia-smi --query-compute-apps=gpu_uuid --format=csv,noheader); [[ "$apps" == *"$uuid"* ]]; }
while busy; do echo "gpu $GPU busy, waiting"; sleep 30; done
{ date -Is; hostname; nvidia-smi -i "$GPU" --query-gpu=name,driver_version,memory.used --format=csv,noheader; } > "$OUT/env.txt"
nvidia-smi --query-compute-apps=gpu_uuid,pid,used_memory --format=csv,noheader | { grep -F "$uuid" || true; } >> "$OUT/env.txt"   # this GPU only
python3 "$AR_REPO/tasks/${AR_TASK:-autoresearch-infra-fixed-steps-60}/tests/evaluate.py" --baseline-dir "$AR_PREFIX/baseline" \
  --python "$AR_PREFIX/venv/bin/python" --candidate "$TREE/train.py" --workspace "$TREE" \
  --workdir "$WORK" --output-dir "$OUT" --gpu "$GPU" "$@" > "$OUT/table.txt" 2>&1
rc=$?
for d in "$WORK"/*/; do n=$(basename "$d"); mkdir -p "$OUT/runs/$n"; cp "$d"/{meta.json,harness.json,score.json,probe.jsonl,train.log,score.log} "$OUT/runs/$n/" 2>/dev/null; done
nvidia-smi --query-compute-apps=gpu_uuid,pid,used_memory --format=csv,noheader | { grep -F "$uuid" || true; } > "$OUT/after-apps.txt"   # this GPU only
date -Is >> "$OUT/env.txt"
echo "rc=$rc"; cat "$OUT/table.txt"
