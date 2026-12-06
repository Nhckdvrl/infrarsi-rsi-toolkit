# InfraRSI run autoresearch-infra-fixed-steps-60-20261204-192203

Project **autoresearch-infra-fixed-steps-60** (1 GPU(s), 60 updates per run, timed updates 21-60 (the first 20 are warm-up)); loss tolerance **3.0%**.

## Recommendation

Keep the current configuration: no candidate passed promotion.

c4's screen did not reproduce: its fresh re-run was 1.3 % slower than its screen (0.9158 s vs 0.904 s; two runs of one configuration agree within 1.3 % on this machine, and the reference repeated within 0.0 %), so the gain that could be verified is the re-run's. The configuration ran at two speeds during this run; if you want to pursue it, run it twice by hand.

Where the time of an update goes in one profiled run of the reference configuration: compute 902 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=256 (oom), DEVICE_BATCH_SIZE=64 (x0.995), DEVICE_BATCH_SIZE=32 (x0.979), review: train.py: GPT.forward computes the lm_head output for all 262144 tokens x 8192 vocab (2.15e9 elements) and then does logits = logits.float() before the tanh softcap, so an 8.59 GiB fp32 copy o (x1.013), Attention backend: serve the 8 attention calls with PyTorch flex_attention over pre-built causal / causal+window block masks instead of the flash-attn3 (sm_90) wheel that train.py loads on this A100 (thrash at its probe), Compile the update with inductor's Triton GEMM templates instead of plain cuBLAS: pointwise epilogues (relu(x).square() after c_fc, the residual adds after c_proj) fold into the GEMM that produces the (inert_at_start).

**Shared GPUs**: 7 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c5 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c6 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c8 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); c10 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); .... Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c8 | speed_reproduces | fail | re-run speedup x1.014 vs required > x1.018 (noise margin) |
| c8 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c8 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c8 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |
| c10 | speed_reproduces | fail | re-run speedup x1.012 vs required > x1.015 (noise margin) |
| c10 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c10 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c10 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |
| c4 | speed_reproduces | fail | re-run speedup x0.999 vs required > x1.013 (noise margin) |
| c4 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c4 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c4 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |

The fresh re-run must beat the reference by more than its noise margin (x1.018 for c8, x1.015 for c10, x1.013 for c4): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 8 full runs (5 valid, 2 aborted early as slower), 7 short/probe runs; stop: the budget of 8 full runs was used (budget:screens); proposals refused before any run: 0 repeated a configuration or patch already proposed (duplicate).
Between-run noise (measured: 1 pair(s) of runs of one configuration, 6 split halves): sigma_pair 1.282 %; a single run resolves gains above 2.56 %.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.9157 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 256 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has  |
| c2 | DEVICE_BATCH_SIZE 128 -> 64 | valid | 0.9204 | -0.02 % | - |
| c3 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.9358 | - | completes: exit code -15, 26/60 updates |
| c4 | patch of train.py | valid | 0.904 | +0.01 % | - |
| c5 | patch of train.py | probed (runs) | - | - | - |
| c6 | patch of train.py | probed (runs) | - | - | - |
| c7 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 1/60 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a  |
| c8 | patch of train.py | valid | 0.8982 | -0.01 % | - |
| c9 | patch of train.py | aborted (slower) | 1.262 | - | completes: exit code -15, 26/60 updates |
| c10 | patch of train.py | valid | 0.903 | -0.04 % | - |
| c11 | on c2: patch of train.py | valid | 0.9128 | -0.02 % | - |

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. The incumbent update is 909 ms of which compute is 901.7 ms (99.19%): ~232 MFLOP per token x 524288 tokens = 121.5 TFLOP per update, i.e. ~135 TFLOP/s or ~43% of the A100 80GB PCIe bf16 peak, so the update is dense bf16 GEMM/attention bound and no knob reaches that phase (phase_targets gives compute knobs: [] and any_phase: []). Optimizer is 4.4 ms (0.49%), comm 0 ms, residual 2.9 ms (0.32%), so the Python/data path is not exposed: prepare.py's per-document packing loop is already hidden behind the double-buffered pinned copies, and the per-step host syncs are the timers and logs, which must n

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | GPT.forward computes the lm_head output for all 262144 tokens x 8192 vocab (2.15e9 elements) and then does logits = logits.float() before the tanh softcap, so a | code only | queued |
| train.py | MuonAdamW._step_muon allocates and copies every matrix parameter each step: torch.stack of the grads and of the params (about 100 MB each) plus torch._foreach_c | code only | - |
| train.py | The MLP writes relu(x) and then squares it (two passes over the 2048-wide hidden state, 1.07 GiB per micro-step), the per-layer residual mix does two multiplies | code only | - |
| prepare.py | make_dataloader builds every batch on the CPU in Python: a per-row loop over B=128 sequences, a linear scan over doc_buffer to find the largest fitting document | code only | - |
| train.py | Per-step host-device syncs: train_loss.item() after the optimizer step and the torch.cuda.synchronize() pair that brackets it feed the NaN fast-fail, the probe  | code only | - |
| train.py | Knob-only lever on the compute phase: DEVICE_BATCH_SIZE 128 gives grad_accum_steps = 2, so each update runs two forward/backward pairs with two Python-level mic | DEVICE_BATCH_SIZE | - |

LLM: 6 calls, 1,730,387 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was written back as experience: `$RUN/infrarsi-home/experience/runs/autoresearch-infra-fixed-steps-60-20261204-192203.jsonl` (share it with `infrarsi exp export`).

## Cost

GPU-hours: reference 0.0245, search 0.234, promotion 0.16; LLM tokens 1730387, USD 0.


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
