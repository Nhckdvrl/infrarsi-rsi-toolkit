#!/usr/bin/env bash
# score-350.sh <gpu> <candidate tree> <name>: the #121 test phase of the 350-update Case with the published evaluator
# (autoresearch-infra d8cd23c): 3 attempts of evaluate.py with its defaults (3 pairs each, shortest run per side).
# Before each attempt one untimed baseline run warms the GPU (a GPU that idled runs its first job ~2 % faster).
set -uo pipefail
GPU=$1 TREE=$2 NAME=$3
H=$TOOLS
export AR_REPO=$EVAL
for a in 1 2 3; do
  AR_TASK=autoresearch-infra-fixed-steps-60 bash $H/ar120/eval-one.sh $NAME-a$a-warmup $BENCH/baseline "$GPU" \
    --repeats 1 --no-data-check > /dev/null 2>&1
  echo "$(date -Is) attempt $a"
  AR_TASK=autoresearch-infra-fixed-steps-350 bash $H/ar120/eval-one.sh $NAME-a$a "$TREE" "$GPU" 2>&1 | tail -25
done
echo "$(date -Is) scoring done"
