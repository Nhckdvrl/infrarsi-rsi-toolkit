#!/usr/bin/env bash
# bcomp-121.sh <name> <case: 60|350> <gpu> [--rehearsal]
# InfraRSI B-Comp through PenguinHarness 0.2.20 (npm) on the benchmark workload of one Case of
# autoresearch-infra-fixed-steps, on one GPU of this node. Model: penguin-go deepseek-flash, thinking max.
# The key is read from $PENGUIN_GATEWAY_ENV (default ~/.config/penguin-gateway.env, a line PENGUIN_GATEWAY_API_KEY=<key>)
# and written into this run's own Project config (mode 600), and removed at the end; it never appears on a command line.
# --rehearsal: a small budget (2 screens, 1 h) to check the whole path.
# --prepare-only: everything up to the model session, without the key and without any model request, to check the setup.
# Formal runs use InfraRSI's default budget of 16 full runs (f012-60 and f013-60 used 8: BCOMP_SCREENS=8).
set -euo pipefail
NAME=$1 CASE=$2 GPU=$3 MODE=${4:-formal}
case $CASE in 60) STEPS=60 UNTIMED=" The Case (benchmark 0.2.0) also requires that the time outside the timed window (start-up and compilation with empty compiler caches, updates 1 to 20, and everything after update 60) stays within 10 % of the baseline's, so a patch that lengthens start-up or compilation (another torch.compile mode, autotuning) does not count: do not search such patches." ;; 350) STEPS=350 UNTIMED="" ;; *) echo "case must be 60 or 350" >&2; exit 2 ;; esac
if [ "$MODE" = "--rehearsal" ]; then SCREENS=2; WALL=1h; TIMEOUT=150m; else SCREENS=${BCOMP_SCREENS:-16}; WALL=$([ $CASE = 60 ] && echo 5h || echo 10h); TIMEOUT=$([ $CASE = 60 ] && echo 600m || echo 900m); fi
source "$(dirname "$0")/common.sh"
ROOT=$AR121_WORK/runs/$NAME; BENCH=$AR_PREFIX; PY=$BENCH/venv/bin/python
OUT=$AR121_RESULTS/$NAME
PORT=$((7620 + GPU))
[ -e "$ROOT" ] && { echo "refusing: $ROOT exists" >&2; exit 2; }
[ -e "$OUT" ] && { echo "refusing: $OUT exists" >&2; exit 2; }
if ss -ltn | grep -q ":$PORT "; then echo "port $PORT in use" >&2; exit 2; fi
P() { "$PENGUIN" "$@"; }
mkdir -p "$ROOT/phome" "$ROOT/infrarsi-home" "$OUT"

# the GPU must be free of other processes before anything starts
uuid=$(nvidia-smi -i "$GPU" --query-gpu=uuid --format=csv,noheader)
busy() { local apps; apps=$(nvidia-smi --query-compute-apps=gpu_uuid --format=csv,noheader); [[ "$apps" == *"$uuid"* ]]; }
while busy; do echo "gpu $GPU busy, waiting"; sleep 60; done
{ date -Is; hostname; nvidia-smi -i "$GPU" --query-gpu=name,driver_version,memory.total --format=csv,noheader; P --version; } > "$OUT/env.txt"

# the plugin: the release tarball, checked against the integrity of its release, then installed from its contents
# PLUGIN=0.1.2 for the 350-update search as run; 0.1.3 (answerers confined at run time) for the 60-update search f016-60
PLUGIN=${PLUGIN:-0.1.3}
case $PLUGIN in
  0.1.2) WANT=sha512-MjazomnuymjDg6hJbJBKL3beupjRfy+WCHplk7KYZKJFgNcEe6qQyVxh3CUE2lY3mJm1yAuZtTrAvGc/QJxb3A== ;;
  0.1.3) WANT=sha512-NPFwstBjT3eXtsGIC7wGSJd0PtkBZhYIl8JpZLz2xf/5Dm5+MV+2MW/8dTRgMU1SVaTbAdjxZidyRjFBL/n76Q== ;;
  *) echo "PLUGIN must be 0.1.2 or 0.1.3" >&2; exit 2 ;;
esac
REL=https://github.com/Nhckdvrl/infrarsi-rsi-toolkit/releases/download/v$PLUGIN/infrarsi-rsi-toolkit-$PLUGIN.tgz
curl -fsSL -o "$ROOT/plugin.tgz" "$REL"
GOT="sha512-$(openssl dgst -sha512 -binary "$ROOT/plugin.tgz" | base64 -w0)"
[ "$GOT" = "$WANT" ] || { echo "plugin integrity mismatch: $GOT" >&2; exit 3; }
echo "plugin infrarsi-rsi-toolkit $PLUGIN $GOT" >> "$OUT/env.txt"
mkdir -p "$ROOT/plugin" && tar xzf "$ROOT/plugin.tgz" -C "$ROOT/plugin"   # npm pack layout: package/

# the workload: the benchmark's pristine baseline tree (autoresearch 228791f + e96d7be patch)
mkdir -p "$ROOT/ws" && cp $BENCH/baseline/{train.py,prepare.py,pyproject.toml,uv.lock,.python-version} "$ROOT/ws/"
git -C "$ROOT/ws" init -q && git -C "$ROOT/ws" add -A && git -C "$ROOT/ws" -c user.name=bench -c user.email=bench@localhost commit -qm baseline
sha256sum "$ROOT/ws/train.py" "$ROOT/ws/prepare.py" | sed "s|$ROOT/||" >> "$OUT/env.txt"

# every process the engine starts sees this GPU, the pinned kernels and no network for them
export CUDA_VISIBLE_DEVICES=$GPU HF_HUB_OFFLINE=1 HF_HUB_CACHE=$HOME/.cache/autoresearch/hf-hub
export PENGUIN_HOME=$ROOT/phome PENGUIN_API_URL=http://localhost:$PORT

start_server() {
  P server --port $PORT >> "$ROOT/server.log" 2>&1 &
  SERVER=$!
  for _ in $(seq 1 180); do grep -q "auth/claim" "$ROOT/server.log" 2>/dev/null && break; sleep 1; done
}
stop_server() { P server stop >/dev/null 2>&1 || kill $SERVER 2>/dev/null || true; sleep 3; }
trap stop_server EXIT

start_server
P plugin install "$ROOT/plugin/package" | tail -1
stop_server
# the key, from the private env file into this run's Project config only
CFG=$(find "$ROOT/phome" -name .project_config.toml -print -quit)
if [ "$MODE" != "--prepare-only" ]; then
python3 -I - "$CFG" "$PENGUIN_GATEWAY_ENV" <<'PY'
import os, re, sys, pathlib
cfg = pathlib.Path(sys.argv[1])
env = dict(l.split("=", 1) for l in pathlib.Path(sys.argv[2]).read_text().split() if "=" in l)
key = env["PENGUIN_GATEWAY_API_KEY"].strip()
s = cfg.read_text()
head = '[providers.penguin-go]\nbase_url = "https://go.penguin.ooo/api/v1"\nclient_type = "mmsp"\n'
assert s.count(head) == 1 and "api_key" not in s.split(head)[1].split("\n[")[0]
cfg.write_text(s.replace(head, head + f'api_key = "{key}"\n'))
os.chmod(cfg, 0o600)
PY
fi
start_server
P config model list | grep -E "^ *penguin-go +deepseek-flash " | sed 's/api_key=[^ ]*/api_key=<set>/' >> "$OUT/env.txt"
P config model default --provider penguin-go --model-id deepseek-flash | tail -1
P agent create --agent-id infra_opt --name "InfraRSI Optimizer" --plugins infrarsi-rsi-toolkit | tail -1
P config vault set --agent-id infra_opt --key INFRARSI_HOME --value "$ROOT/infrarsi-home" | tail -1

P config model list > "$ROOT/models.txt"   # keys are hidden in this listing
grep -E "^ *penguin-go " "$ROOT/models.txt" | sed -n 1p | sed 's/api_key=[^ ]*/api_key=<hidden>/' >> "$OUT/env.txt"
if [ "$MODE" = "--prepare-only" ]; then echo "prepared (no model request made): $ROOT"; exit 0; fi

GPU_DESC="$(nvidia-smi --query-gpu=name,memory.total --format=csv,noheader -i "$GPU" | sed 's/, / with /')"
cd "$ROOT/ws"
set +e
P run --agent-id infra_opt --workspace "$ROOT/ws" --provider penguin-go --model-id deepseek-flash --thinking max \
  --title "InfraRSI B-Comp on autoresearch-infra-fixed-steps-$CASE" --timeout $TIMEOUT -m \
  "Read infrarsi-rsi-toolkit and make the training job in this Workspace faster with InfraRSI.

The job is karpathy/autoresearch's single-GPU GPT pretraining (train.py; data and tokenizer from prepare.py, already prepared under ~/.cache/autoresearch). It is the workload of the benchmark Case autoresearch-infra-fixed-steps-$CASE: $STEPS optimizer updates. I start it with: AR_STEPS=<n> $PY train.py
AR_STEPS is the number of optimizer updates; the workload is AR_STEPS=$STEPS, so use steps $STEPS with the timed window 21 to $STEPS. Use $PY as the Python for the engine and the job. It runs on one GPU, already selected for you (CUDA_VISIBLE_DEVICES=$GPU on this host, an $GPU_DESC); do not change that. You may fetch and build the pinned engine: I agree.

train.py already writes InfraRSI probe signals when the engine sets INFRARSI_PROBE (global-batch loss, optimizer-step counter, learning rate, model meta): use signals source probe. Do not set INFRARSI_PROBE_DATA: its data checksum is for separate untimed runs and must stay off in timed ones.

The contract I agree to: keep the model (DEPTH, ASPECT_RATIO, HEAD_DIM, WINDOW_PATTERN, vocabulary), TOTAL_BATCH_SIZE, every optimizer hyperparameter and schedule, the data, the tokenizer and the evaluation exactly as they are; prepare.py is frozen. The search may change, alone or in combination: DEVICE_BATCH_SIZE among 32, 64, 128 and 256 (the gradient accumulation follows; the global batch stays 2**19 tokens), and code patches to train.py that change how each update is computed (model forward, optimizer step, compilation, kernels), never what it computes. (train.py already sets PYTORCH_ALLOC_CONF=expandable_segments:True; leave the allocator as it is.) Keep the default loss tolerance of 3 % and do not shorten the timed window. Use the engine's default B-Comp strategy, and leave search.run_noise unset so the engine measures the run-to-run noise itself. If the contract you draft needs anything beyond this, stop and tell me instead of starting.$UNTIMED

Budget: --screens $SCREENS --wall-hours $WALL. When the run finishes, report from the engine's report, including what an early run measured and what the search tried next because of it. Do not apply any change to the code." \
  > "$ROOT/run.out" 2>&1 < /dev/null &
RUNPID=$!
# watchdog: when the server has ended the task but the CLI still waits (f012-60: a server-side approval prompt that the
# CLI never answers with stdin at EOF), stop the CLI after a grace minute so the run can finish its bookkeeping
MAIN_TRACES="$ROOT/phome/projects/default_project/agents/infra_opt/traces"
while kill -0 $RUNPID 2>/dev/null; do
  last=$(ls -t "$MAIN_TRACES"/*/*.jsonl 2>/dev/null || true); TR=${last%%$'\n'*}
  if [ -n "$TR" ] && tail -n 1 "$TR" | grep -q '"type":"task_end"'; then
    sleep 60
    if kill -0 $RUNPID 2>/dev/null; then echo "[watchdog] the server ended the task; the CLI was still waiting: stopped it" >> "$ROOT/run.out"; kill $RUNPID; fi
    break
  fi
  sleep 30
done
wait $RUNPID
echo "exit=$?" >> "$ROOT/run.out"
set -e
P cost --by session --json > "$OUT/cost-by-session.json" 2>&1 || true
P cost --by model --json > "$OUT/cost-by-model.json" 2>&1 || true
nvidia-smi --query-compute-apps=gpu_uuid,pid,used_memory --format=csv,noheader | { grep -F "$uuid" || true; } > "$OUT/after-apps.txt"   # this run's GPU only
stop_server
# the key leaves with the run: remove it from this run's Project config
python3 -I -c "import re,sys,pathlib; p=pathlib.Path(sys.argv[1]); p.write_text(re.sub(r'(?m)^api_key = .*\n', '', p.read_text()))" "$CFG"
grep -q "^api_key" "$CFG" && { echo "key still in $CFG" >&2; exit 4; } || true
date -Is >> "$OUT/env.txt"
echo "done: $ROOT"
