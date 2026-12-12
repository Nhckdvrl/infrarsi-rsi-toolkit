#!/usr/bin/env bash
# resume-f027.sh: continues the f027-350 Session after the gateway outage that ended its CLI (23:29-23:31 JST,
# HTTP 503 "No server is available" six times: PenguinHarness 0.2.20 retries a model request 5 times, 2 s to 30 s apart,
# and has no setting for it). The engine was not affected and finished on its own (no_change, 00:00:07); the agent's
# final report is what the outage cut. One message to the same Session, the same model and thinking level.
set -euo pipefail
export PATH="$HOME/.nvm/versions/node/v24.16.0/bin:$PATH" CUDA_DEVICE_ORDER=PCI_BUS_ID
T=$WORK; ROOT=$T/runs/f027-350; PORT=7620; GPU=0
OUT=$TOOLS/ar121/results/f027-350
P() { $T/ph/node_modules/.bin/penguin "$@"; }
if ss -ltn | grep -q ":$PORT "; then echo "port $PORT in use" >&2; exit 2; fi
export CUDA_VISIBLE_DEVICES=$GPU HF_HUB_OFFLINE=1 HF_HUB_CACHE=$HOME/.cache/autoresearch/hf-hub
export PENGUIN_HOME=$ROOT/phome PENGUIN_API_URL=http://localhost:$PORT
CFG=$(find "$ROOT/phome" -name .project_config.toml -print -quit)
python3 -I - "$CFG" <<'PY'
import os, sys, pathlib
cfg = pathlib.Path(sys.argv[1])
env = dict(l.split("=", 1) for l in (pathlib.Path.home() / ".config/penguin-gateway.env").read_text().split() if "=" in l)
key = env["PENGUIN_GATEWAY_API_KEY"].strip()
s = cfg.read_text()
head = '[providers.penguin-go]\nbase_url = "https://go.penguin.ooo/api/v1"\nclient_type = "mmsp"\n'
assert s.count(head) == 1 and "api_key" not in s.split(head)[1].split("\n[")[0]
cfg.write_text(s.replace(head, head + f'api_key = "{key}"\n'))
os.chmod(cfg, 0o600)
PY
cleanup() {
  P server stop >/dev/null 2>&1 || kill $SERVER 2>/dev/null || true; sleep 3
  python3 -I -c "import re,sys,pathlib; p=pathlib.Path(sys.argv[1]); p.write_text(re.sub(r'(?m)^api_key = .*\n', '', p.read_text()))" "$CFG"
  grep -q "^api_key" "$CFG" && echo "key still in $CFG" >&2 || true
}
trap cleanup EXIT
P server --port $PORT >> "$ROOT/server.log" 2>&1 &
SERVER=$!
for _ in $(seq 1 180); do grep -q "auth/claim" "$ROOT/server.log" 2>/dev/null && break; sleep 1; done
sleep 5
date -Is > "$ROOT/resume.out"
cd "$ROOT/ws"
set +e
P run --agent-id infra_opt --session b6302b9e \
  --thinking max --timeout 30m -m \
  "The model gateway was unavailable for about two minutes (HTTP 503) and ended your previous turn while you waited for the engine. The engine was not affected and has finished. Do not start or resume any engine run and do not run anything on the GPU: read the engine's report and report from it as I asked, including what an early run measured and what the search tried next because of it. Do not apply any change to the code." \
  >> "$ROOT/resume.out" 2>&1 < /dev/null
echo "exit=$?" >> "$ROOT/resume.out"
P cost --by session --json > "$OUT/cost-by-session-after-resume.json" 2>&1 || true
P cost --by model --json > "$OUT/cost-by-model-after-resume.json" 2>&1 || true
date -Is >> "$ROOT/resume.out"
