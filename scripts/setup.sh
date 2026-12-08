#!/usr/bin/env bash
# setup.sh: everything the searches and the scoring need, from a clean checkout of this branch.
# Needs Linux x86-64 with an NVIDIA GPU of at least 48 GB, git, curl, openssl, python3, uv and Node.js 24 with npm.
# Builds, under work/ (or $AR121_WORK):
#   autoresearch-infra/  the benchmark's data repository at ca3c405 (benchmark 0.2.0), with evaluate.py
#   bench/               its baseline tree and Python environment, by its own scripts/ar-native-setup.sh; the data and
#                        tokenizer go to ~/.cache/autoresearch, checked against its manifests
#   ph/                  PenguinHarness 0.2.20 from npm
set -euo pipefail
source "$(dirname "$0")/common.sh"
for c in git curl openssl python3 uv node npm nvidia-smi; do
  command -v $c >/dev/null || { echo "setup: $c is required" >&2; exit 2; }
done
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 24 ] || { echo "setup: Node.js 24 or later is required" >&2; exit 2; }
[ -d "$AR_REPO/.git" ] || git clone -q https://github.com/Nhckdvrl/autoresearch-infra.git "$AR_REPO"
git -C "$AR_REPO" checkout -q ca3c405df09686d41484126f3706231bf39ed6c4
# The records ran on uv's own CPython 3.10.20. A system Python may lack its C headers, and Triton needs them to build
# its helpers when torch.compile autotunes (max-autotune): pin uv's interpreter, and check the headers.
export UV_PYTHON_PREFERENCE=only-managed UV_PYTHON=3.10.20
# torch's CUDA wheels are large: uv's default read timeout of 30 s fails on a slow or stalling link.
export UV_HTTP_TIMEOUT=${UV_HTTP_TIMEOUT:-300}
bash "$AR_REPO/scripts/ar-native-setup.sh" "$AR_PREFIX"
"$AR_PREFIX/venv/bin/python" - <<'PY'
import os, sys, sysconfig
v, h = sys.version.split()[0], os.path.join(sysconfig.get_paths()["include"], "Python.h")
if v != "3.10.20":
    sys.exit(f"setup: the environment's Python is {v}, not 3.10.20")
if not os.path.exists(h):
    sys.exit(f"setup: the environment's Python has no C headers ({h})")
PY
npm install --prefix "$AR121_WORK/ph" --no-audit --no-fund --save-exact @prismshadow/penguin-cli@0.2.20 > "$AR121_WORK/ph-install.log" 2>&1
echo "setup: PenguinHarness $("$PENGUIN" --version), Python $("$AR_PREFIX/venv/bin/python" -c "import sys; print(sys.version.split()[0])"), evaluator $(git -C "$AR_REPO" rev-parse --short HEAD), baseline $AR_PREFIX/baseline"
