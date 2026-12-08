#!/usr/bin/env bash
# candidate-tree.sh <engine result.json> <tree>: the tree a promoted candidate is scored on: the benchmark's baseline
# files with the files of result.json's promotion.overlay written over them; with no promoted candidate (no_change),
# the baseline files unchanged.
set -euo pipefail
source "$(dirname "$0")/common.sh"
RES=$1 TREE=$2
[ -e "$TREE" ] && { echo "refusing: $TREE exists" >&2; exit 2; }
mkdir -p "$TREE" && cp "$AR_PREFIX"/baseline/{train.py,prepare.py,pyproject.toml,uv.lock,.python-version} "$TREE/"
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
