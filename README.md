# InfraRSI on `autoresearch-infra-fixed-steps`: run records

Records of the evaluation of penguin-harness-community#121, run 2026-12-04 to 2026-12-06 on one NVIDIA A100 80GB PCIe
(driver 550.54.14): InfraRSI B-Comp through PenguinHarness 0.2.20 with `infrarsi-rsi-toolkit` 0.1.2 (engine
`TokenRhythm/InfraRSI@512f8ea7`) and `penguin-go/deepseek-flash` (DeepSeek-V4.1-Flash-1017) at thinking `max`, scored
by the benchmark's `evaluate.py` (`Nhckdvrl/autoresearch-infra@d8cd23c`).

| run | Case | search budget | outcome |
|---|---|---|---|
| `search/f015-60` | 60 updates | 16 full runs (the engine's default), 5 h | c14 promoted |
| `search/f014-350` | 350 updates | 16 full runs, 10 h | c5 promoted |
| `test/test60-c14-a1..a3` | 60 updates | | c14, 3 attempts |
| `test/test350-c5-a1..a3` | 350 updates | | c5, 3 attempts |
| `search/f012-60`, `search/f013-60` | 60 updates | 8 full runs, 5 h | `no_change`; earlier searches, not in the RFC records |
| `test/test60-baseline-a1..a3` | 60 updates | | the baseline, 3 attempts |

## Layout

- `search/<run>/engine/`: the InfraRSI run directory. `REPORT.md`; `result.json` (candidates, verifier, promotion and
  the promoted patch, GPU hours); `run.log`; `attempts/` (each run's training log, probe signals and receipt);
  `search/`; `llm_calls/` (every prompt the engine sent and every answer).
- `search/<run>/penguin-traces/`: the PenguinHarness Traces. `infra_opt/` is the session that drove the engine,
  `infrarsi_answerer/` the sessions that answered the engine's model requests.
- `search/<run>/run.out`: the CLI output. `env.txt`: date, GPU, PenguinHarness version, plugin integrity, SHA-256 of
  the workload's `train.py` and `prepare.py`, the model entry. `cost-by-model.json`, `cost-by-session.json`: `penguin cost`.
- `search/f015-60/run-60.log`, `search/f014-350/run-350.log`: the baseline against itself (4 pairs) right before the
  search.
- `test/<attempt>/`: one run of `evaluate.py` with its defaults. `table.txt`, `autoresearch_metrics.json`, `reward.json`,
  and `runs/` (each run's training log, probe, harness record and score).
- `scripts/`: the launchers and scoring wrappers as run. `run-60.sh` and `run-350.sh` check the GPU and start
  the search through `bcomp-121.sh` (`BCOMP_SCREENS=8` for f012 and f013); `score-60.sh` and `score-350.sh` run the 3 attempts, each after one untimed baseline run that warms the GPU.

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
