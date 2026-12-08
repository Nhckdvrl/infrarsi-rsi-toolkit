#!/usr/bin/env bash
# score-60-020.sh <gpu>: the #121 test phase of the 60-update Case with the 0.2.0 evaluator (autoresearch-infra ca3c405):
# 3 attempts of evaluate.py with its defaults on the tree f016-60 delivered (unchanged: no_change) and on c14 of f015-60.
# Before each attempt one untimed baseline run warms the GPU (a GPU that idled runs its first job ~2 % faster).
set -uo pipefail
GPU=${1:?gpu}
H=$TOOLS
P=$BENCH
export AR_REPO=$EVAL AR_TASK=autoresearch-infra-fixed-steps-60 AR_LOCAL_HOME=$P/home
[ "$(git -C $AR_REPO rev-parse HEAD)" = ca3c405df09686d41484126f3706231bf39ed6c4 ] || { echo "evaluator not at ca3c405"; exit 2; }
mkdir -p $P/trees/f016
cp $WORK/runs/f016-60/ws/{train.py,prepare.py,pyproject.toml,uv.lock} $P/trees/f016/
cp $P/trees/c14/.python-version $P/trees/f016/
for name in f016 c14; do
  for a in 1 2 3; do
    bash $H/ar120/eval-one.sh t020-$name-a$a-warmup $P/baseline "$GPU" --repeats 1 --no-data-check > /dev/null 2>&1
    echo "$(date -Is) $name attempt $a"
    bash $H/ar120/eval-one.sh t020-$name-a$a $P/trees/$name "$GPU" 2>&1 | grep -E "^rc=|reward|valid|untimed_time|speedup_steady|evaluation_error"
  done
done
echo "$(date -Is) scoring done"
