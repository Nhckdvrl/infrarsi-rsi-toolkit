# InfraRSI run toy-cpu-20261207-092200

Project **toy-cpu** (1 GPU(s), 24 updates per run, timed updates 9-24 (the first 8 are warm-up)); loss tolerance **3.0%**.

## Recommendation

Use candidate **c3**: 0.0144 s per update vs 0.0201 s now (screen x1.396; fresh re-run x1.391).

| knob | now | recommended |
|---|---|---|
| micro_batch_size | 1 | 4 |
| grad_accum | 8 | 2 |
| compile | False | True |

Patched files: kernels.py (review: kernels.py: attention_cost() selects the naive quadratic attention: chunks = max(1, seq_len // 128) and cost = 0.02 * chunks * chunks / 4. At the frozen seq_len=512 (chunks=4) every sample is ); `infrarsi apply $RUN/ws/.infrarsi/runs/toy-cpu-20261207-092200` shows the diff (the full text is in result.json).

Apply with `infrarsi apply $RUN/ws/.infrarsi/runs/toy-cpu-20261207-092200`.

Interconnect (node 0): intra nvlink.

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c3 | speed_reproduces | pass | re-run speedup x1.391 vs required > x1.007 (noise margin) |
| c3 | resume_continues | pass | resumed loss vs uninterrupted: max deviation 0.0000% over updates 13..24 |
| c3 | eval_matches | pass | eval loss 1.9639 vs reference 1.9639 (0.0000%); tolerance 3.00% |
| c3 | user_tests | pass | 1/1 test commands passed |

The fresh re-run must beat the reference by more than its noise margin (x1.007 for c3): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: same_data, optimizer_steps, same_model, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 4 full runs (2 valid, 0 aborted early as slower), 2 short/probe runs; stop: the budget of 4 full runs was used (budget:screens); proposals refused before any run: none.
Between-run noise (measured: 1 pair(s) of runs of one configuration, 3 split halves): sigma_pair 0.324 %; a single run resolves gains above 0.65 %.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.0201 | - | - |
| c1 | compile False -> True, grad_accum 8 -> 1, micro_batch_size 1 -> 8 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/24 updates; the log: RuntimeError: CUDA out of memory. Tried to allocate 23.0 GiB (toy model) |
| c2 | compile False -> True, grad_accum 8 -> 2, micro_batch_size 1 -> 4 | valid | 0.0166 | +0.00 % | - |
| c3 | on c2: patch of kernels.py | valid | 0.0144 | +0.00 % | - |
| c4 | compile False -> True, fused_optimizer False -> True, precision fp32 -> fp8, workers 1 -> 4 | not run | - | - | - |
| c5 | on c4: patch of kernels.py | infeasible (probe) | 0.003698 | - | loss_within_tolerance: window-mean deviation 3.5000% (2.48575 vs 2.40169 over 3 updates; data order not verified); tolerance 3.00% |
| c6 | compile False -> True, precision fp32 -> fp8 | not run | - | - | - |
| c7 | on c6: patch of kernels.py | invalid | 0.01424 | +3.50 % | loss_within_tolerance: window-mean deviation 3.5000% (1.86801 vs 1.80484 over 16 updates; data order not verified); tolerance 3.00% |

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. One cost is code-only: kernels.attention_cost models the attention kernel as naive quadratic chunk pairs (0.02 * chunks * chunks / 4, chunks = 4 at the frozen seq_len=512), so every sample is charged 0.08 time units and every update pays 0.286 of its 1.636 units at the reference run's config c2 - 17.5% of its 16.6 ms step - and no knob reaches it. A fused chunk-scan cost 4x cheaper (0.02 per sample) cuts that step to about 14.4 ms, roughly 13%. The other costs are already knob-reachable: fused_optimizer takes the 0.9 optimizer term to 0.3 (the largest term, 55% of the step), workers takes the

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| kernels.py | attention_cost() selects the naive quadratic attention: chunks = max(1, seq_len // 128) and cost = 0.02 * chunks * chunks / 4. At the frozen seq_len=512 (chunks | code only | queued |
| train.py | Unfused optimizer on the critical path: optim = 0.3 if t.get('fused_optimizer') else 0.9 adds 0.9 time units per update with the reference default (fused_optimi | fused_optimizer | - |
| train.py | Data loading on the critical path: data = max(0.0, 0.6 - 0.15 * workers) costs 0.45 time units per update at workers=1 (0.45/1.636 = 27% of the reference step)  | workers | - |
| train.py | Lossy-precision per-sample factor: per_sample = {'fp32': 1.0, 'bf16': 0.6, 'fp8': 0.45}[prec] * kernels.attention_cost(seq) * ... multiplies the attention term  | precision | - |
| train.py | compile=false leaves 15% on the per-sample term: per_sample = ... * (0.85 if compile_ else 1.0), so the attention term is 0.08 instead of 0.068 per sample and t | compile | - |
| train.py | Micro-batch inefficiency in the compute denominator: compute = per_sample * mbs * ga / (0.7 + 0.3 * min(mbs, 4)); with micro_batch_size=1 and grad_accum=8 the d | micro_batch_size | - |

LLM: 4 calls, 1,151,289 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 6.
This run was not written back as experience: the manifest has no model.params_b and no workload.seq_len.

## Cost

GPU-hours: reference 0.000162, search 0.00102, promotion 0.000666; LLM tokens 1151289, USD 0.

Break-even: the GPU-hours spent here are recovered after about 1,591 training updates (0.005699 s saved per update on 1 GPU(s)).

## How to read this report

- **c0** is the reference run (your current configuration); c1, c2, ... are the changes the search proposed (the result column says which ran), "on c4" = applied on top of candidate c4.
- **screen**: one full-length run of a candidate during the search; **fresh re-run**: the back-to-back re-run of the winner and of the reference at promotion (a rescore in run.log, which also names a confirmation repeat during the search).
- **timed updates**: the updates whose time is measured; the ones before are warm-up (compilation, caches, allocator).
- **promotion items**: speed_reproduces (the fresh re-run keeps the speed-up beyond the noise margin), resume_continues (a save and resume continues the loss), eval_matches (verify.eval agrees on the two checkpoints), user_tests (verify.tests pass); an item whose manifest keys are not set stays unchecked.
- **loss vs ref**: how far the candidate's loss was from the reference's on its full-length run (+: above it), as the loss check measured it - the window mean, or the worst update when the data order is proven - and compared it with the tolerance; "-": not measured (the reference itself, a candidate that did not run all its updates, a loss the check could not compare).
- **checks**: completes (every update ran and the job exited 0, or stopped where the run planned), no_errors (no NaN/Inf, OOM or traceback in the log; a collective error only after the last update is let through), memory_cap, same_workload (tokens / samples per update), same_data (the same batches: needs a data digest), optimizer_steps (the optimizer-step counter the job logs agrees with the reference's; unchecked without one), same_model (parameter count or digest), frozen_files, loss_within_tolerance, grad_norm_within_tolerance, timing_consistent (InfraRSI's clock agrees with the logged step time).
- **sigma_pair**: how much the step times of two runs of one configuration differ (from repeats and the two halves of runs); a single run resolves gains above twice that.
- **covered / null / partial / none**: what earlier measurements (experience packs) say about a knob: measured in an environment like this one / measured there, effect within the noise / measured elsewhere, only together with other changes or with conflicting results (a sign only) / nothing. Experience only orders the search.
- **GPU-hours**: the job's GPUs times the wall time of its runs (also for a job that runs on CPUs).
