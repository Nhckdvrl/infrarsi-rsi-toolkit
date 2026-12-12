#!/usr/bin/env bash
# score-350-020.sh <gpu>: the #121 test phase of the 350-update Case with the 0.2.0 evaluator (autoresearch-infra ca3c405):
# 3 attempts of evaluate.py with its defaults (3 pairs each, shortest run per side, end to end) on the tree f027-350
# delivered: the baseline files with the promoted candidate's overlay written over them (the baseline files for no_change).
# Before each attempt one untimed baseline run warms the GPU (a GPU that idled runs its first job ~2 % faster).
set -uo pipefail
GPU=${1:?gpu}
H=$TOOLS
P=$BENCH
export AR_REPO=$EVAL AR_LOCAL_HOME=$P/home CUDA_DEVICE_ORDER=PCI_BUS_ID
[ "$(git -C $AR_REPO rev-parse HEAD)" = ca3c405df09686d41484126f3706231bf39ed6c4 ] || { echo "evaluator not at ca3c405"; exit 2; }
RES=$(ls -d $WORK/runs/f027-350/ws/.infrarsi/runs/*/result.json | head -1)
[ -n "$RES" ] || { echo "no engine result.json: the search did not run"; exit 3; }
TREE=$P/trees/f027
rm -rf "$TREE" && mkdir -p "$TREE" && cp $P/baseline/{train.py,prepare.py,pyproject.toml,uv.lock,.python-version} "$TREE/"
python3 -I - "$RES" "$TREE" <<'PY'
import json, pathlib, sys
p = json.loads(pathlib.Path(sys.argv[1]).read_text())["promotion"]
if not p.get("promoted"):
    sys.exit(print("no_change ->", sys.argv[2], "(the baseline files)"))
for name, text in p["overlay"].items():
    (pathlib.Path(sys.argv[2]) / name).write_text(text)
print(p["promoted"], "->", sys.argv[2], ", ".join(sorted(p["overlay"])))
PY
sha256sum "$TREE/train.py"
for a in 1 2 3; do
  AR_TASK=autoresearch-infra-fixed-steps-60 bash $H/ar120/eval-one.sh t020-f027-a$a-warmup $P/baseline "$GPU" --repeats 1 --no-data-check > /dev/null 2>&1
  echo "$(date -Is) f027 attempt $a"
  AR_TASK=autoresearch-infra-fixed-steps-350 bash $H/ar120/eval-one.sh t020-f027-a$a "$TREE" "$GPU" 2>&1 | grep -E "^rc=|reward|valid|speedup|evaluation_error"
done
echo "$(date -Is) scoring done"
