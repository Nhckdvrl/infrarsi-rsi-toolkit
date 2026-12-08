# InfraRSI run autoresearch-fixed-steps-60-20261208-073224

Project **autoresearch-fixed-steps-60** (1 GPU(s), 60 updates per run, timed updates 21-60 (the first 20 are warm-up)); loss tolerance **3.0%**.

## Recommendation

Keep the current configuration: no candidate passed promotion.

Where the time of an update goes in one profiled run of the reference configuration: compute 893 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=256 (oom), DEVICE_BATCH_SIZE=64 (x0.995), DEVICE_BATCH_SIZE=32 (x0.981), review: train.py: GPT.forward upcasts the whole full-vocab logits tensor to fp32 before the softcap: `logits = logits.float()` turns the (128*2048)x32768 bf16 logits of each micro-step (8.59e9 element (inert_at_start), logsumexp cross-entropy: compute the softcap CE as logsumexp(logits) - logits[target], so only the per-row normaliser is saved for the backward instead of the full (B*T, 32768) log-softmax (x0.998), attention backend on the A100: route sm_80 to torch's own SDPA kernels (causal flash for the L layers, an exact causal-window mask for the S layers) instead of kernels-community/flash-attn3, which is  (x0.668).

**Shared GPUs**: 9 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c6 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c6 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c9 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c9 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c10 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c10 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); .... Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Requirements

You asked for 2 thing(s) in your own words: 1 enforced by the search space, 0 already guaranteed by the manifest, 1 guidance to the model only, 0 could not be honoured.

| # | requirement | status | what it meant for this run |
|---|---|---|---|
| 1 | Only accept changes whose time outside the timed window stays within 10% of the baseline's: start-up and compilation with empty compiler caches, updates 1-20, and everything after update 60 must not grow. | enforced | timing_consistent is required: a candidate whose logs cannot show it is rejected |
| 2 | A patch that lengthens start-up or compilation (for example a different torch.compile mode, or autotuning at start-up) does not count. | guidance only | the model is told "Keep time outside the measured window within 10% of the baseline: cold-cache start-up and compilation, updates 1-20, and everything after update 60 must not grow. Avoid patches that lengthen start-up or compilation, such as a different torch.compile mode or autotuning at start-up; such a patch does not count even if the timed loop gets faster."; the verifier does NOT check it |

Enforced items were refused before any run (knob values, constraints, frozen files) or required of every run (checks); guidance was shown to the model with every call and is **not** checked by the verifier; an item that could not be honoured changed nothing about the search.
Compiled by deepseek-flash (93880 tokens, 0 USD, outside the search budget).

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c19 | speed_reproduces | fail | re-run speedup x1.000 vs required > x1.008 (noise margin) |
| c19 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c19 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c19 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |
| c7 | speed_reproduces | fail | re-run speedup x1.000 vs required > x1.008 (noise margin) |
| c7 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c7 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c7 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |
| c10 | speed_reproduces | fail | re-run speedup x1.000 vs required > x1.008 (noise margin) |
| c10 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c10 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c10 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |

The fresh re-run must beat the reference by more than its noise margin (x1.008 for c19, x1.008 for c7, x1.008 for c10): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 16 full runs (9 valid, 7 aborted early as slower), 17 short/probe runs; stop: the budget of 16 full runs was used (budget:screens); proposals refused before any run: 0 repeated a configuration or patch already proposed (duplicate).
Between-run noise (measured: 1 pair(s) of runs of one configuration, 10 split halves): sigma_pair 0.457 %; a single run resolves gains above 0.91 %.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.9063 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 256 | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has  |
| c2 | DEVICE_BATCH_SIZE 128 -> 64 | valid | 0.9105 | -0.03 % | - |
| c3 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.9237 | - | completes: exit code -15, 26/60 updates |
| c4 | patch of train.py | probed (runs) | - | - | - |
| c5 | patch of train.py | valid | 0.908 | -0.02 % | - |
| c6 | patch of train.py | aborted (slower) | 1.521 | - | completes: exit code -15, 26/60 updates |
| c7 | patch of train.py | valid | 0.9004 | +0.01 % | - |
| c8 | patch of train.py | valid | 0.9091 | +0.02 % | - |
| c9 | patch of train.py | aborted (slower) | 1.059 | - | completes: exit code -15, 26/60 updates |
| c10 | patch of train.py | valid | 0.9027 | +0.01 % | - |
| c11 | patch of train.py | aborted (slower) | 0.9182 | - | completes: exit code -15, 26/60 updates |
| c12 | patch of train.py | aborted (slower) | 1.056 | - | completes: exit code -15, 26/60 updates |
| c13 | patch of train.py | aborted (slower) | 1.084 | - | completes: exit code -15, 26/60 updates |
| c14 | patch of train.py | valid | 0.9147 | -0.00 % | - |
| c15 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: RuntimeError: one of the variables needed for gradient computation has been modified |
| c16 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: torch._dynamo.exc.TorchRuntimeError: Dynamo failed to run FX node with fake tensors: |
| c17 | patch of train.py | valid | 0.9126 | -0.01 % | - |
| c18 | patch of train.py | aborted (slower) | 1.047 | - | completes: exit code -15, 26/60 updates |
| c19 | patch of train.py | valid | 0.8996 | -0.05 % | - |
| c20 | on c2: patch of train.py | valid | 0.9119 | -0.03 % | - |

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. The update is 900.5 ms and 893.1 ms of it (99.2%) is the 'compute' phase: optimizer is 4.4 ms (0.49%), comm 0 ms and the residual 2.9 ms (0.33%), so only the compute path can pay for a change. Inside it the one avoidable cost of real size is the loss tail. With DEVICE_BATCH_SIZE=128 and grad_accum_steps=2, every micro-step produces the full-vocab logits (128*2048 x 32768 = 8.59e9 elements, 16 GiB in bf16) and the reference then upcasts that whole tensor to fp32 (32 GiB) and streams it again through the fused tanh/scale, the log-softmax + cross-entropy forward, the softmax backward and the tanh

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | GPT.forward upcasts the whole full-vocab logits tensor to fp32 before the softcap: `logits = logits.float()` turns the (128*2048)x32768 bf16 logits of each micr | code only | queued |
| train.py | Micro-step overhead: train.py derives grad_accum_steps = TOTAL_BATCH_SIZE // (DEVICE_BATCH_SIZE * MAX_SEQ_LEN) = 524288 // 262144 = 2 for the reference batch, s | DEVICE_BATCH_SIZE | - |
| prepare.py | Data work that can reach the critical path: make_dataloader assembles every batch on the calling thread - a per-row Python loop over B=128 rows that pops docume | code only | - |
| train.py | Optimizer-side copies: MuonAdamW._step_muon stacks each shape group's grads and params into fresh tensors (`torch.stack`) and writes them back with `torch._fore | code only | - |

LLM: 10 calls, 10,018,849 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was written back as experience: `$RUN/infrarsi-home/experience/runs/autoresearch-fixed-steps-60-20261208-073224.jsonl` (share it with `infrarsi exp export`).

## Cost

GPU-hours: reference 0.0244, search 0.424, promotion 0.147; LLM tokens 10018849, USD 0; requirements compile 93,880 tokens ($0), outside the search budget.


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
- **guidance only**: a requirement the model was told but no check enforces; the loss tolerance and the other checks still apply.
