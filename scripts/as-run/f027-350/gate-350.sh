#!/usr/bin/env bash
# gate-350.sh <gpu> <run name>: InfraRSI's verify.tests for the 350-update Case, run by the engine on each candidate it is
# about to promote, in the candidate's tree (the current directory). It runs the benchmark's own evaluator (0.2.0,
# autoresearch-infra ca3c405) with one pair and its data check, as the benchmark tells an agent to do before it finishes
# (`ar-eval --repeats 1`), and passes only when every check passes and the candidate is not slower than the baseline end
# to end (reward >= 0.5). The engine optimizes the steady-state time per update with warm compiler caches; the Case scores
# the end-to-end time with empty caches and checks val_bpb, the data rows and the weights, which the engine does not see.
# It does not wait for an idle GPU (the engine runs it between its own runs); the GPU's processes are logged before and after.
set -uo pipefail
GPU=${1:?gpu} NAME=${2:?run name}
TREE=$PWD
P=$BENCH
REPO=$EVAL
[ "$(git -C $REPO rev-parse HEAD)" = ca3c405df09686d41484126f3706231bf39ed6c4 ] || { echo "gate: evaluator not at ca3c405"; exit 2; }
G="$NAME-gate-$(date +%Y%m%d-%H%M%S)"
OUT=$TOOLS/ar120/results/$G WORK=$P/work/$G
mkdir -p "$OUT"; rm -rf "$WORK"
export CUDA_DEVICE_ORDER=PCI_BUS_ID HOME=$P/home   # data, tokenizer and kernels from local disk, as eval-one.sh
uuid=$(nvidia-smi -i "$GPU" --query-gpu=uuid --format=csv,noheader)
{ date -Is; hostname; echo "tree: $TREE"; nvidia-smi --query-compute-apps=gpu_uuid,pid,used_memory --format=csv,noheader | { grep -F "$uuid" || true; }; } > "$OUT/env.txt"
echo "gate: $G, gpu $GPU"
python3 "$REPO/tasks/autoresearch-infra-fixed-steps-350/tests/evaluate.py" --baseline-dir "$P/baseline" --python "$P/venv/bin/python" \
  --candidate "$TREE/train.py" --workspace "$TREE" --workdir "$WORK" --output-dir "$OUT" --gpu "$GPU" --repeats 1 > "$OUT/table.txt" 2>&1
echo "gate: evaluate.py exit $?"
for d in "$WORK"/*/; do n=$(basename "$d"); mkdir -p "$OUT/runs/$n"; cp "$d"/{meta.json,harness.json,score.json,probe.jsonl,train.log,score.log} "$OUT/runs/$n/" 2>/dev/null; done
{ nvidia-smi --query-compute-apps=gpu_uuid,pid,used_memory --format=csv,noheader | { grep -F "$uuid" || true; }; date -Is; } >> "$OUT/env.txt"
grep -E "valid=|speedup|\[fail" "$OUT/table.txt"
python3 -I - "$OUT/autoresearch_metrics.json" <<'PY'
import json, sys
try:
    m = json.load(open(sys.argv[1]))
except (OSError, ValueError) as e:
    sys.exit(print(f"gate: FAIL, no evaluator result ({e})") or 1)
fails = [f"{c['name']}: {c['detail']}" for c in m.get("checks", []) if c.get("status") == "fail"]
ok = m.get("status") == "scored" and bool(m.get("valid")) and (m.get("reward") or 0) >= 0.5
print(f"gate: {'PASS' if ok else 'FAIL'}: status {m.get('status')}, valid {m.get('valid')}, reward {m.get('reward')}, "
      f"end-to-end speed-up {m.get('speedup_end_to_end')}" + (f"; failed: {fails[0][:300]}" if fails else ""))
sys.exit(0 if ok else 1)
PY
