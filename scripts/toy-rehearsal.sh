#!/usr/bin/env bash
# toy-rehearsal.sh <name>: the whole infrarsi-rsi-toolkit 0.1.3 flow on upstream's examples/toy_cpu (a simulated CPU job,
# no GPU): PenguinHarness 0.2.20, the 0.1.3 tarball packed from the toolkit at 57c8558, penguin-go deepseek-flash at
# thinking max, budget --screens 4 --wall-hours 2h. It checks that the Agent sets up the guarded answerer and answers
# every request in a penguin run Session of its own. The key is handled as in bcomp-121.sh.
set -euo pipefail
NAME=$1
export PATH="$HOME/.nvm/versions/node/v24.16.0/bin:$PATH"
T=$WORK; ROOT=$T/runs/$NAME; PY=$BENCH/venv/bin/python   # the Python the #121 searches ran with
OUT=$TOOLS/ar121/results/$NAME
PORT=7629
[ -e "$ROOT" ] && { echo "refusing: $ROOT exists" >&2; exit 2; }
[ -e "$OUT" ] && { echo "refusing: $OUT exists" >&2; exit 2; }
if ss -ltn | grep -q ":$PORT "; then echo "port $PORT in use" >&2; exit 2; fi
P() { $T/ph/node_modules/.bin/penguin "$@"; }
mkdir -p "$ROOT/phome" "$ROOT/infrarsi-home" "$OUT"
{ date -Is; hostname; P --version; } > "$OUT/env.txt"

TGZ=$TOOLS/ar121/toolkit-0.1.3/infrarsi-rsi-toolkit-0.1.3.tgz
WANT=sha512-NPFwstBjT3eXtsGIC7wGSJd0PtkBZhYIl8JpZLz2xf/5Dm5+MV+2MW/8dTRgMU1SVaTbAdjxZidyRjFBL/n76Q==
GOT="sha512-$(openssl dgst -sha512 -binary "$TGZ" | base64 -w0)"
[ "$GOT" = "$WANT" ] || { echo "plugin integrity mismatch: $GOT" >&2; exit 3; }
echo "plugin infrarsi-rsi-toolkit 0.1.3 (packed from 57c8558) $GOT" >> "$OUT/env.txt"
mkdir -p "$ROOT/plugin" && tar xzf "$TGZ" -C "$ROOT/plugin"

# the workload: upstream's examples/toy_cpu at the pinned commit
mkdir -p "$ROOT/ws" && git -C $HOME/SharedRSI/repos/InfraRSI archive 512f8ea784054f4ca3331d03cc6589267a4cbdf5 examples/toy_cpu | tar x -C "$ROOT/ws" --strip-components=2
git -C "$ROOT/ws" init -q && git -C "$ROOT/ws" add -A && git -C "$ROOT/ws" -c user.name=bench -c user.email=bench@localhost commit -qm toy_cpu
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
python3 -I - "$CFG" <<'PY'
import os, re, sys, pathlib
cfg = pathlib.Path(sys.argv[1])
env = dict(l.split("=", 1) for l in (pathlib.Path.home() / ".config/penguin-gateway.env").read_text().split() if "=" in l)
key = env["PENGUIN_GATEWAY_API_KEY"].strip()
s = cfg.read_text()
head = '[providers.penguin-go]\nbase_url = "https://go.penguin.ooo/api/v1"\nclient_type = "mmsp"\n'
assert s.count(head) == 1 and "api_key" not in s.split(head)[1].split("\n[")[0]
cfg.write_text(s.replace(head, head + f'api_key = "{key}"\n'))
os.chmod(cfg, 0o600)
PY
start_server
P config model list | grep -E "^ *penguin-go +deepseek-flash " | sed 's/api_key=[^ ]*/api_key=<set>/' >> "$OUT/env.txt"
P config model default --provider penguin-go --model-id deepseek-flash | tail -1
P agent create --agent-id infra_opt --name "InfraRSI Optimizer" --plugins infrarsi-rsi-toolkit | tail -1
P config vault set --agent-id infra_opt --key INFRARSI_HOME --value "$ROOT/infrarsi-home" | tail -1

P config model list > "$ROOT/models.txt"   # keys are hidden in this listing
grep -E "^ *penguin-go " "$ROOT/models.txt" | sed -n 1p | sed 's/api_key=[^ ]*/api_key=<hidden>/' >> "$OUT/env.txt"

cd "$ROOT/ws"
set +e
P run --agent-id infra_opt --workspace "$ROOT/ws" --provider penguin-go --model-id deepseek-flash --thinking max \
  --title "InfraRSI toolkit 0.1.3 rehearsal on toy_cpu" --timeout 150m -m \
  "Read infrarsi-rsi-toolkit and make the training job in this Workspace faster with InfraRSI.

This Workspace is upstream's examples/toy_cpu, a simulated CPU job, used to check the whole loop end to end. Use its infrarsi.yaml as the contract as it is, $PY as the Python, and the budget --screens 4 --wall-hours 2h. You may fetch and build the pinned engine: I agree. When the run finishes, report from the engine's report, including every answerer audit. Do not apply any change to the code." \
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
stop_server
# the key leaves with the run: remove it from this run's Project config
python3 -I -c "import re,sys,pathlib; p=pathlib.Path(sys.argv[1]); p.write_text(re.sub(r'(?m)^api_key = .*\n', '', p.read_text()))" "$CFG"
grep -q "^api_key" "$CFG" && { echo "key still in $CFG" >&2; exit 4; } || true
date -Is >> "$OUT/env.txt"
echo "done: $ROOT"
