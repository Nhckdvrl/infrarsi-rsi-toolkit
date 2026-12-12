# InfraRSI on `autoresearch-infra-fixed-steps`: run records

Records of the evaluation of penguin-harness-community#121, run 2026-12-04 to 2026-12-13 on one NVIDIA A100 80GB PCIe
(driver 550.54.14): InfraRSI B-Comp through PenguinHarness 0.2.20 with `infrarsi-rsi-toolkit` (engine
`TokenRhythm/InfraRSI@512f8ea7`) and `penguin-go/deepseek-flash` (DeepSeek-V4.1-Flash-1017) at thinking `max`, scored
by the benchmark's `evaluate.py`.

- Benchmark 0.2.0 (`Nhckdvrl/autoresearch-infra@ca3c405`) adds a rule to the 60-update Case: the time outside the timed
  window (start-up and compilation with empty compiler caches, updates 1–20, everything after update 60) must stay within
  10 % of the baseline's. f016-60 is the 60-update search under this rule, with toolkit 0.1.3; `test/t020-*` are scored
  by the 0.2.0 evaluator.
- f012-60 to f015-60 and f014-350 ran with toolkit 0.1.2 and were scored by the 0.1.0 evaluator (`d8cd23c`). The 350-update
  Case scores the same under 0.2.0. Under 0.2.0, c14 of f015-60 fails the new rule (`test/t020-c14-*`).
- f025-350 to f027-350 are the 350-update searches with toolkit 0.1.3, scored by the 0.2.0 evaluator. f027-350 is the
  one in the RFC records; f025-350 and f026-350 promoted candidates the evaluator rejected (Notes).

| run | Case | search budget | outcome |
|---|---|---|---|
| `search/f016-60` | 60 updates, 0.2.0 | 16 full runs (the engine's default), 5 h | `no_change` |
| `test/t020-f016-a1..a3` | 60 updates, 0.2.0 | | the tree f016-60 delivered (the baseline, unchanged), 3 attempts: valid, rewards 0.4999, 0.4997, 0.4997 |
| `test/t020-c14-a1..a3` | 60 updates, 0.2.0 | | c14 of f015-60, 3 attempts: steady-state ×1.037 to ×1.042, `untimed_time` fails (about 215 s against 75 s), reward 0 |
| `search/f027-350` | 350 updates, 0.2.0 | 16 full runs, 10 h | `no_change`: c13, c19 and c12 fail the promotion test (`gate/`) |
| `test/t020-f027-a1..a3` | 350 updates, 0.2.0 | | the tree f027-350 delivered (the baseline, unchanged), 3 attempts: valid, rewards 0.5000, 0.4999, 0.5003 |
| `search/f026-350` | 350 updates, 0.2.0 | 16 full runs, 10 h | c16 promoted (`max-autotune-no-cudagraphs`, exhaustive GEMM autotuning) |
| `test/t020-f026-a1..a3` | 350 updates, 0.2.0 | | c16, 3 attempts: stopped at the 1200 s run limit, invalid |
| `search/f025-350` | 350 updates, 0.2.0 | 16 full runs, 10 h | c8 promoted (logits softcap in bf16 below it) |
| `test/t020-f025-a1..a3` | 350 updates, 0.2.0 | | c8, 3 attempts: loss +0.80 to +0.86 %, `val_bpb` 1.1397 against 1.0823, invalid |
| `search/f014-350` | 350 updates | 16 full runs, 10 h | c5 promoted (toolkit 0.1.2) |
| `test/test350-c5-a1..a3` | 350 updates | | c5, 3 attempts |
| `search/f015-60` | 60 updates, 0.1.0 | 16 full runs, 5 h | c14 promoted |
| `test/test60-c14-a1..a3` | 60 updates, 0.1.0 | | c14, 3 attempts |
| `search/f012-60`, `search/f013-60` | 60 updates, 0.1.0 | 8 full runs, 5 h | `no_change`; earlier searches, not in the RFC records |
| `test/test60-baseline-a1..a3` | 60 updates, 0.1.0 | | the baseline, 3 attempts |

## Layout

- `search/<run>/engine/`: the InfraRSI run directory. `REPORT.md`; `result.json` (candidates, verifier, promotion and
  the promoted patch, GPU hours); `run.log`; `attempts/` (each run's training log, probe signals and receipt);
  `search/`; `llm_calls/` (every prompt the engine sent and every answer).
- `search/<run>/penguin-traces/`: the PenguinHarness Traces. `infra_opt/` is the session that drove the engine,
  `infrarsi_answerer/` the sessions that answered the engine's model requests.
- `search/<run>/run.out`: the CLI output. `env.txt`: date, GPU, PenguinHarness version, plugin integrity, SHA-256 of
  the workload's `train.py` and `prepare.py`, the model entry. `cost-by-model.json`, `cost-by-session.json`: `penguin cost`.
- `search/<run>/run-60.log`, `search/<run>/run-350.log`: the baseline against itself (4 pairs) right before the search.
- `search/<run>/gate/` (f027-350): the promotion test, one run of `evaluate.py` (1 pair and the data check) on each
  candidate the engine was about to promote, in the same layout as `test/`.
- `search/f027-350/resume.out`: the resumed session's output (Notes). `cost-by-*-after-resume.json`: `penguin cost` with it.
- `test/<attempt>/`: one run of `evaluate.py` with its defaults. `table.txt`, `autoresearch_metrics.json`, `reward.json`,
  and `runs/` (each run's training log, probe, harness record and score).
- `scripts/`: the scripts to reproduce these records from a clean checkout (below). `scripts/as-run/`: the scripts
  as they were run, with this machine's paths (`scripts/as-run/<run>/`: that search and its 0.2.0 scoring). The clean-checkout scripts differ from them in where they find things,
  in the names of the noise-check results (`<name>-noise-<i>`), in `bcomp-121.sh --prepare-only`, which no longer
  writes the key, in the added `setup.sh`, `common.sh` and `candidate-tree.sh`, in the guard's verdict going to
  `guard.out`, and in `bcomp-121.sh` resuming the session when the gateway ends it (Notes).

## Reproduce from a clean checkout

Linux x86-64 with an NVIDIA GPU of at least 48 GB and nothing else running on it, git, curl, openssl, python3,
[uv](https://docs.astral.sh/uv/) and Node.js 24 with npm. `setup.sh` has uv install its own CPython 3.10.20, the Python the records ran on: a system Python without its C headers cannot build what Triton compiles for `max-autotune`.

```bash
git clone -b results/autoresearch-infra-fixed-steps https://github.com/Nhckdvrl/infrarsi-rsi-toolkit.git records
cd records
bash scripts/setup.sh
```

`setup.sh` puts everything under `work/`: the benchmark's data repository at `ca3c405` (0.2.0) with `evaluate.py`, its
baseline tree and Python environment (built by its own `scripts/ar-native-setup.sh`, which also prepares the data and
tokenizer in `~/.cache/autoresearch` and checks them against its manifests), and PenguinHarness 0.2.20 from npm.
`AR121_WORK`, `AR_REPO`, `AR_PREFIX` and `AR121_RESULTS` move any of them (`scripts/common.sh`).

Score the recorded candidates (no model request; results in `work/results/`):

```bash
bash scripts/candidate-tree.sh search/f016-60/engine/result.json work/f016   # no_change: the baseline files
bash scripts/score-60.sh 0 work/f016 t020-f016       # GPU 0
bash scripts/candidate-tree.sh search/f015-60/engine/result.json work/c14
bash scripts/score-60.sh 0 work/c14 t020-c14
bash scripts/candidate-tree.sh search/f027-350/engine/result.json work/f027   # no_change: the baseline files
bash scripts/score-350.sh 0 work/f027 t020-f027
bash scripts/candidate-tree.sh search/f014-350/engine/result.json work/c5
bash scripts/score-350.sh 0 work/c5 test350-c5
```

Run the searches again (model requests: the key goes in `~/.config/penguin-gateway.env` as
`PENGUIN_GATEWAY_API_KEY=<key>`, or in the file `PENGUIN_GATEWAY_ENV` names):

```bash
bash scripts/bcomp-121.sh check 60 0 --prepare-only   # everything up to the session; no key, no model request
bash scripts/run-60.sh 0 f016-60     # the baseline against itself (4 pairs), then the 60-update search
bash scripts/run-350.sh 0 f027-350   # the same for 350 updates
```

`bcomp-121.sh` installs toolkit 0.1.3 unless `PLUGIN=0.1.2`. It tells the 60-update session the 0.2.0 rule; it tells
the 350-update session the Case's end-to-end metric and has the engine run `gate-350.sh` on each candidate before
promotion. Both get the benchmark's loss tolerance (0.08 %).

`clean-check/clean-check.log`: these steps from an empty HOME on an A100 80GB PCIe (driver 550.54.14), evaluator at
`ca3c405`: `setup.sh`, `bcomp-121.sh check-60 60 0 --prepare-only` (its config has no `api_key`), `candidate-tree.sh` on
f016-60 (`no_change`: the baseline files, `train.py` SHA-256 `a912b8b4…`) and on f015-60, and 3 attempts of
`score-60.sh` on the rebuilt c14: steady-state ×1.041, ×1.040, ×1.041, `untimed_time` fails each time (217, 208 and
210 s against 76 s), reward 0. `bcomp-121.sh` waited 6.5 h for another job to leave the GPU (`gpu 0 busy, waiting`).
Its paths are shortened to `<clean>`.

A search writes its engine run under `work/runs/<name>/ws/.infrarsi/runs/` and its cost to `work/results/<name>/`;
`candidate-tree.sh` takes that run's `result.json`.

## Edits to the records

- Local paths, user and host names are replaced: `$RUN` (the run's root), `$WORK`, `$BENCH` (the benchmark's
  baseline tree and Python environment), `$EVAL` (the evaluator checkout), `$TOOLS` (the scripts), `$HOME`, `$NODE`,
  `user`, `node`.
- One line of a `ps` listing in f014-350 (in `run.out` and in the `infra_opt` Trace) showed another user's process. It
  reads `[line removed: a process of another user]`.
- JSON and JSONL files parse after these edits; the ones with the removed line were written again from the parsed data.

## Notes

- f012-60 and f014-350: after the session's last step the CLI waited at an approval prompt with its input closed and
  was stopped (`exit=143` in `run.out`). The engine run had finished. In f014-350 the prompt was for deleting
  `__pycache__`, before the agent's closing summary; the recommendation is in `engine/REPORT.md`. Durations count to
  the session's last completed step.
- The search costs are estimated at the MMSP OpenRouter list price of DeepSeek-V4.1-Flash-1017 (USD per million
  tokens: 0.15 uncached input, 0.003 cached input, 0.6 output). `penguin cost` reports PenguinHarness's own catalog price.
- 350 updates with toolkit 0.1.3 and the 0.2.0 evaluator. The model entry's output cap is 40000 tokens (the Agents'
  default 32000 ended long answerer requests at the cap, and the gateway ends any request at 240 s), and PenguinHarness's
  default command rules that ask a person are turned into deny (nobody answers a prompt in an unattended run).
  - f025-350: the request kept the engine's default loss tolerance of 3 %. The promoted c8 builds on a patch that keeps
    the logits softcap in bf16 (+0.82 % loss); the evaluator rejected it on loss and `val_bpb`. Since then the request
    sets the benchmark's 0.08 %.
  - f026-350: the request did not state the Case's end-to-end metric. The promoted c16 adds exhaustive GEMM autotuning,
    which the engine's warm-cache runs do not pay; the evaluator, compiling from empty caches, stopped c16's run at its
    1200 s limit in each attempt. Since then the request states the metric and has the engine run the benchmark's evaluator on each
    candidate before promotion (`verify.tests: gate-350.sh`: 1 pair and the data check; passes when every check passes
    and the reward is at least 0.5), and `bcomp-121.sh` checks the manifest for both settings before the search.
  - f027-350: no candidate passed: c13, c19 and c12 re-ran at ×1.000 to ×1.003 against noise margins of ×1.011 to
    ×1.015, and end to end at ×0.998, ×0.958, ×0.998 in the promotion test, every check valid. During promotion the
    gateway answered HTTP 503 for about two minutes; PenguinHarness 0.2.20 retries a request 5 times, 2 s to 30 s apart,
    and ended the session. The engine ran on and finished; one message to the same session resumed it for its final
    report (`resume.out`). The clean-checkout `bcomp-121.sh` now does this itself, up to 3 times.
  - Eight more 350-update searches (f017 to f024) were stopped without a usable result: another job on the GPU, an
    approval prompt nobody answers, answerer requests ending at the output cap or at the gateway's 240 s limit. They
    are not in these records; their cost is in the total of the PR.
- The engine's pickled resume state (`engine/search/state/*.pkl`, for `infrarsi run --resume`) is not in the records:
  it holds local paths and host names. `checkpoint.json` beside it is its summary; `result.json` and `attempts/` hold
  the search's results.
