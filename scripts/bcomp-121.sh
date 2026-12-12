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
GATE="$(cd "$(dirname "$0")" && pwd)/gate-350.sh"   # the 350-update Case's promotion test (verify.tests)
case $CASE in 60) STEPS=60 UNTIMED=" The Case (benchmark 0.2.0) also requires that the time outside the timed window (start-up and compilation with empty compiler caches, updates 1 to 20, and everything after update 60) stays within 10 % of the baseline's, so a patch that lengthens start-up or compilation (another torch.compile mode, autotuning) does not count: do not search such patches." ;; 350) STEPS=350 UNTIMED=" The Case scores the end-to-end time of each run, start-up and compilation with empty Inductor and Triton caches included (each run is limited to 1200 s), not the steady state. The engine's runs reuse the compiler caches and do not see compilation, so a patch that lengthens start-up or compilation (another torch.compile mode, max-autotune or other autotuning) loses more end to end than it gains per update: do not search such patches. Before it promotes a candidate, the engine must run the benchmark's own evaluator on it: in infrarsi.yaml set verify.tests to [\"bash $GATE $GPU $NAME\"] and launch.timeout_s to 7200. That command runs evaluate.py with one pair and its data check on the candidate's tree (about 15 to 40 minutes) and passes only when every check of the benchmark passes and the candidate is not slower than the baseline end to end." ;; *) echo "case must be 60 or 350" >&2; exit 2 ;; esac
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
# the command policy: PenguinHarness's default rules, each "ask" turned into "deny". An "ask" rule hands the call to a
# person even under allow-all, and nobody answers in this unattended run (stdin is closed): f017-350 and f020-350 waited
# on a scratch `rm -rf` until stopped. Denied, the call returns "forbidden" to the agent, which can do it another way.
[ -z "$(grep -n '^\[command_policy' "$CFG")" ] || { echo "the Project config already has a command policy" >&2; exit 3; }
node --input-type=module - "$CFG" "$AR121_WORK/ph/node_modules/@prismshadow/penguin-core/dist/index.js" <<'JS' >> "$OUT/env.txt"
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const { DEFAULT_COMMAND_POLICY_RULES: R } = await import(pathToFileURL(process.argv[3]).href);
const q = (s) => JSON.stringify(s);
let t = "\n[command_policy]\n";
for (const r of R) t += `\n[[command_policy.rules]]\nname = ${q(r.name)}\npattern = ${q(r.pattern)}\n` +
  (r.description ? `description = ${q(r.description)}\n` : "") + `action = "deny"\n`;
fs.appendFileSync(process.argv[2], t);
console.log(`command policy: the ${R.length} default rules, ask -> deny: ${R.map((r) => r.name).join(" ")}`);
JS
start_server
P config model list | grep -E "^ *penguin-go +deepseek-flash " | sed 's/api_key=[^ ]*/api_key=<set>/' >> "$OUT/env.txt"
P config model default --provider penguin-go --model-id deepseek-flash | tail -1
# the output cap: PenguinHarness gives every Agent max_tokens 32000 by default, and at thinking max the answerer's long
# requests (code review of train.py) spent all of it on thinking: the upstream ended them with finish_reason "length"
# and the gateway reported "Model request failed" (f019-350, f021-350). The gateway also ends any request at 240 s:
# with 131072 the thinking grew past it (f022-350, a request cut at 240.0 s six times in a row). 40000 tokens take
# about 215 s at the ~186 tokens/s of these requests, inside the 240 s. The model entry's cap overrides every Agent's.
P config model add --provider penguin-go --model-id deepseek-flash --max-tokens 40000 | tail -1
echo "max_tokens: 40000 on the model entry (the Agents' default is 32000)" >> "$OUT/env.txt"
P agent create --agent-id infra_opt --name "InfraRSI Optimizer" --plugins infrarsi-rsi-toolkit | tail -1
P config vault set --agent-id infra_opt --key INFRARSI_HOME --value "$ROOT/infrarsi-home" | tail -1

P config model list > "$ROOT/models.txt"   # keys are hidden in this listing
grep -E "^ *penguin-go " "$ROOT/models.txt" | sed -n 1p | sed 's/api_key=[^ ]*/api_key=<hidden>/' >> "$OUT/env.txt"
if [ "$MODE" = "--prepare-only" ]; then echo "prepared (no model request made): $ROOT"; exit 0; fi

GPU_DESC="$(nvidia-smi --query-gpu=name,memory.total --format=csv,noheader -i "$GPU" | sed 's/, / with /')"
cd "$ROOT/ws"
set +e
# the loss tolerance is the benchmark's (contract loss_window_rel 0.0008). Up to f025-350 the request kept the engine's
# default 3 %: f025-350 promoted c8, whose parent keeps the logits softcap in bf16 (+0.8 % loss), and the evaluator
# rejected it (val_bpb 1.140 against 1.082).
# The 350-update request states the Case's end-to-end metric: without it f026-350 promoted exhaustive GEMM autotuning,
# which the evaluator, compiling from empty caches, stopped at its 1200 s run limit.
# It also has the engine run the benchmark's evaluator on each candidate before promotion (verify.tests: gate-350.sh),
# so a candidate the benchmark rejects or scores below the baseline is not promoted.
P run --agent-id infra_opt --workspace "$ROOT/ws" --provider penguin-go --model-id deepseek-flash --thinking max \
  --title "InfraRSI B-Comp on autoresearch-infra-fixed-steps-$CASE" --timeout $TIMEOUT -m \
  "Read infrarsi-rsi-toolkit and make the training job in this Workspace faster with InfraRSI.

The job is karpathy/autoresearch's single-GPU GPT pretraining (train.py; data and tokenizer from prepare.py, already prepared under ~/.cache/autoresearch). It is the workload of the benchmark Case autoresearch-infra-fixed-steps-$CASE: $STEPS optimizer updates. I start it with: AR_STEPS=<n> $PY train.py
AR_STEPS is the number of optimizer updates; the workload is AR_STEPS=$STEPS, so use steps $STEPS with the timed window 21 to $STEPS. Use $PY as the Python for the engine and the job. It runs on one GPU, already selected for you (CUDA_VISIBLE_DEVICES=$GPU on this host, an $GPU_DESC); do not change that. You may fetch and build the pinned engine: I agree.

train.py already writes InfraRSI probe signals when the engine sets INFRARSI_PROBE (global-batch loss, optimizer-step counter, learning rate, model meta): use signals source probe. Do not set INFRARSI_PROBE_DATA: its data checksum is for separate untimed runs and must stay off in timed ones.

The contract I agree to: keep the model (DEPTH, ASPECT_RATIO, HEAD_DIM, WINDOW_PATTERN, vocabulary), TOTAL_BATCH_SIZE, every optimizer hyperparameter and schedule, the data, the tokenizer and the evaluation exactly as they are; prepare.py is frozen. The search may change, alone or in combination: DEVICE_BATCH_SIZE among 32, 64, 128 and 256 (the gradient accumulation follows; the global batch stays 2**19 tokens), and code patches to train.py that change how each update is computed (model forward, optimizer step, compilation, kernels), never what it computes. (train.py already sets PYTORCH_ALLOC_CONF=expandable_segments:True; leave the allocator as it is.) Set the loss tolerance to 0.08 % (verify.tolerance: 0.0008), the benchmark's own bound on the mean loss over the timed window: the engine's default 3 % would accept patches the benchmark rejects. Do not shorten the timed window. The benchmark also checks that the trained weights load strictly into the unmodified model (keep every parameter's name and shape) and that every update consumes exactly the baseline's training rows, with a constant 0 or 1 micro-batch fetched ahead (no deeper prefetch). Use the engine's default B-Comp strategy, and leave search.run_noise unset so the engine measures the run-to-run noise itself. If the contract you draft needs anything beyond this, stop and tell me instead of starting.$UNTIMED

Budget: --screens $SCREENS --wall-hours $WALL. When the run finishes, report from the engine's report, including what an early run measured and what the search tried next because of it. Do not apply any change to the code." \
  > "$ROOT/run.out" 2>&1 < /dev/null &
RUNPID=$!
# watchdog: when the server has ended the task but the CLI still waits (f012-60: a server-side approval prompt that the
# CLI never answers with stdin at EOF), stop the CLI after a grace minute so the run can finish its bookkeeping
MAIN_TRACES="$ROOT/phome/projects/default_project/agents/infra_opt/traces"
GUARDED=
while kill -0 $RUNPID 2>/dev/null; do
  # the guard: when the engine run has started, its manifest must carry the request's tolerance (and, for 350 updates,
  # the promotion test and its timeout); otherwise the run is stopped at once instead of searching under other rules
  # (its verdict goes to guard.out: run.out is written by the CLI at its own offset, which overwrites lines appended there)
  if [ -z "$GUARDED" ] && ls -d "$ROOT"/ws/.infrarsi/runs/*/ > /dev/null 2>&1; then
    GUARDED=1
    if ! $PY -I - "$ROOT/ws/infrarsi.yaml" "$CASE" "$GATE" >> "$ROOT/guard.out" 2>&1 <<'PY'
import sys, yaml
m = yaml.safe_load(open(sys.argv[1])); v = m.get("verify") or {}; bad = []
if v.get("tolerance") != 0.0008: bad.append(f"verify.tolerance is {v.get('tolerance')}, not 0.0008")
if sys.argv[2] == "350":
    if not any(sys.argv[3] in str(t) for t in v.get("tests") or []): bad.append(f"verify.tests is {v.get('tests')}, without the gate")
    if ((m.get("launch") or {}).get("timeout_s") or 0) < 7200: bad.append(f"launch.timeout_s is {(m.get('launch') or {}).get('timeout_s')}")
print("[guard] manifest " + ("as requested" if not bad else "NOT as requested: " + "; ".join(bad)))
sys.exit(1 if bad else 0)
PY
    then echo "[guard] stopped the session: the manifest is not as requested" >> "$ROOT/guard.out"; kill $RUNPID; break; fi
  fi
  last=$(ls -t "$MAIN_TRACES"/*/*.jsonl 2>/dev/null || true); TR=${last%%$'\n'*}
  if [ -n "$TR" ] && tail -n 1 "$TR" | grep -q '"type":"task_end"'; then
    sleep 60
    if kill -0 $RUNPID 2>/dev/null; then echo "[watchdog] the server ended the task; the CLI was still waiting: stopped it" >> "$ROOT/run.out"; kill $RUNPID; fi
    break
  fi
  # an approval prompt the CLI cannot answer (stdin at EOF; f017-350: a cleanup `rm -rf` prompted under allow-all) stops the
  # task for good: after 10 quiet minutes on it, stop the CLI so the run ends and is reported instead of waiting for --timeout
  if tail -n 1 "$ROOT/run.out" | grep -q 'Approve this tool call?' && [ $(( $(date +%s) - $(stat -c %Y "$ROOT/run.out") )) -gt 600 ]; then
    echo "[watchdog] the task waited 10 minutes on an approval prompt the CLI cannot answer: stopped it" >> "$ROOT/run.out"; kill $RUNPID
    break
  fi
  sleep 30
done
wait $RUNPID
echo "exit=$?" >> "$ROOT/run.out"
# the gateway: PenguinHarness 0.2.20 retries a failed model request 5 times, 2 s to 30 s apart, and then ends the task
# (f027-350: HTTP 503 for about two minutes, during promotion; the engine ran on and finished). The same Session is
# resumed 5 minutes later, up to 3 times, and asked to finish the task; the engine is not restarted.
LAST="$ROOT/run.out"
SID=$(ls "$MAIN_TRACES"/*/*.jsonl 2>/dev/null | head -n 1 | sed -nE 's/.*-([0-9a-f]{8})_[0-9]+\.jsonl$/\1/p')
for r in 1 2 3; do
  { [ -n "$SID" ] && tail -n 20 "$LAST" | grep -q '^\[retry\] giving up'; } || break
  sleep ${RESUME_WAIT:-300}
  P run --agent-id infra_opt --session "$SID" --thinking max --timeout $TIMEOUT -m \
    "The model gateway was unavailable and ended your previous turn. The engine was not affected. Continue the task as I asked: if the engine run has not finished, wait for it without starting another, then report from the engine's report. Do not apply any change to the code." \
    > "$ROOT/resume-$r.out" 2>&1 < /dev/null
  echo "exit=$?" >> "$ROOT/resume-$r.out"; LAST="$ROOT/resume-$r.out"
done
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
