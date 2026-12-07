#!/usr/bin/env bash
# run-350.sh <gpu> [name]: a quiet-GPU check on <gpu> (an untimed warm-up run, then the baseline against itself, 4 pairs of the
# 60-update evaluator, no model request), then the 350-update B-Comp search with InfraRSI's default budget (bcomp-121.sh).
set -uo pipefail
GPU=$1 NAME=${2:-f014-350}
source "$(dirname "$0")/common.sh"
AR_TASK=autoresearch-infra-fixed-steps-60 bash "$HERE/eval-one.sh" $NAME-noise-warmup "$AR_PREFIX/baseline" "$GPU" \
  --repeats 1 --no-data-check > /dev/null 2>&1
for i in 1 2 3 4; do
  AR_TASK=autoresearch-infra-fixed-steps-60 bash "$HERE/eval-one.sh" $NAME-noise-$i "$AR_PREFIX/baseline" "$GPU" \
    --repeats 1 --no-data-check > /dev/null 2>&1
done
python3 -I - "$AR121_RESULTS" "$NAME" <<'PY'
import json, math, sys, pathlib
rs = []
for i in range(1, 5):
    try:
        s = json.loads((pathlib.Path(sys.argv[1]) / f"{sys.argv[2]}-noise-{i}" / "autoresearch_metrics.json").read_text()).get("speedup_steady_state")
    except Exception:
        s = None
    if s: rs.append(math.log(s))
print("noise check: sigma_pair %.5f over %d pairs:" % (math.sqrt(sum(x * x for x in rs) / len(rs)), len(rs)) if rs else "noise check: no pairs",
      " ".join(f"{x:+.4f}" for x in rs))
PY
echo "$(date -Is) starting the 350-update search $NAME"
bash "$HERE/bcomp-121.sh" "$NAME" 350 "$GPU"
echo "$(date -Is) $NAME finished"
