# InfraRSI run autoresearch-fixed-steps-350-20261212-092127

Project **autoresearch-fixed-steps-350** (1 GPU(s), 350 updates per run, timed updates 21-350 (the first 20 are warm-up)); loss tolerance **0.1%**.

## Recommendation

Keep the current configuration: no candidate passed promotion.

c13's screen did not reproduce: its fresh re-run was 1.2 % slower than its screen (0.9031 s vs 0.892 s; two runs of one configuration agree within 1.2 % on this machine, and the reference repeated within 0.5 %), so the gain that could be verified is the re-run's. The configuration ran at two speeds during this run; if you want to pursue it, run it twice by hand.

Where the time of an update goes in one profiled run of the reference configuration: compute 879 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=256 (oom), DEVICE_BATCH_SIZE=64 (x0.990), DEVICE_BATCH_SIZE=32 (x0.978), review: train.py: GPT.forward upcasts the whole [B, T, 8192] lm_head output to float32 and applies the 15*tanh(z/15) softcap to it before F.cross_entropy: at DEVICE_BATCH_SIZE=128 a micro-step is 128* (x1.003), One fused QKV input projection GEMM (weights concatenated per call, the same three parameter tensors) instead of three separate c_q/c_k/c_v nn.Linear GEMMs per layer. (x0.992), Serve the two full-window ('L') attention layers from torch SDPA's FA2/cuDNN kernel instead of the kernels-hub flash-attn3 build the file loads for this sm_80 A100. (x1.001).

**Shared GPUs**: 16 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c7 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c7 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); c11 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c12 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c12 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); .... Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Requirements

You asked for 1 thing(s) in your own words: 0 enforced by the search space, 0 already guaranteed by the manifest, 1 guidance to the model only, 0 could not be honoured.

| # | requirement | status | what it meant for this run |
|---|---|---|---|
| 1 | Do not search code patches that lengthen start-up or compilation, such as another torch.compile mode, max-autotune or other autotuning. | guidance only | the model is told "Do not search or keep code patches that lengthen start-up or compilation time, such as switching to another torch.compile mode, enabling max-autotune, or adding other autotuning. Prefer patches that keep compilation and warm-up overhead at or below the reference run's."; the verifier does NOT check it |

Enforced items were refused before any run (knob values, constraints, frozen files) or required of every run (checks); guidance was shown to the model with every call and is **not** checked by the verifier; an item that could not be honoured changed nothing about the search.
Compiled by deepseek-flash (67229 tokens, 0 USD, outside the search budget).

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

Loss check: the loss varies 0.6% between updates, but runs repeat their draws (a repeat of the reference agrees within tolerance per update, 0.04% off), so the manifest 0.1% holds for the window mean.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c13 | speed_reproduces | fail | re-run speedup x1.000 vs required > x1.012 (noise margin) |
| c13 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c13 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c13 | user_tests | fail | 0/1 test commands passed; failed: bash $TOOLS/ar121/gate-350.sh 0 f027-350 -> gate: f027-350-gate-20261212-221423, gpu 0
gate: e |
| c19 | speed_reproduces | fail | re-run speedup x1.003 vs required > x1.011 (noise margin) |
| c19 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c19 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c19 | user_tests | fail | 0/1 test commands passed; failed: bash $TOOLS/ar121/gate-350.sh 0 f027-350 -> gate: f027-350-gate-20261212-225352, gpu 0
gate: e |
| c12 | speed_reproduces | fail | re-run speedup x1.000 vs required > x1.015 (noise margin) |
| c12 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c12 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c12 | user_tests | fail | 0/1 test commands passed; failed: bash $TOOLS/ar121/gate-350.sh 0 f027-350 -> gate: f027-350-gate-20261212-233315, gpu 0
gate: e |

The fresh re-run must beat the reference by more than its noise margin (x1.012 for c13, x1.011 for c19, x1.015 for c12): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 16 full runs (11 valid, 4 aborted early as slower), 17 short/probe runs; stop: the budget of 16 full runs was used (budget:screens); proposals refused before any run: 0 repeated a configuration or patch already proposed (duplicate).
Between-run noise (measured: 1 pair(s) of runs of one configuration, 13 split halves): sigma_pair 0.653 %; a single run resolves gains above 1.31 %.

Incumbent re-run: after c3 and c7 were aborted at the same speed (0.9192 s, 0.9229 s) against c0's screen (0.8984 s), c0 was run again: 0.9004 s (+0.2 %, within the noise), so its screen stands.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.8984 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 256 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has |
| c2 | DEVICE_BATCH_SIZE 128 -> 64 | aborted (slower) | 0.9079 | - | completes: exit code -15, 169/350 updates |
| c3 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.9192 | - | completes: exit code -15, 26/350 updates |
| c4 | patch of train.py | valid | 0.8957 | -0.00 % | - |
| c5 | patch of train.py | valid | 0.9054 | -0.00 % | - |
| c6 | patch of train.py | valid | 0.8974 | -0.01 % | - |
| c7 | patch of train.py | aborted (slower) | 0.9229 | - | completes: exit code -15, 26/350 updates |
| c8 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c9 | patch of train.py | aborted (slower) | 0.9263 | - | completes: exit code -15, 26/350 updates |
| c10 | patch of train.py | valid | 0.9083 | -0.01 % | - |
| c11 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c12 | patch of train.py | valid | 0.8941 | +0.00 % | - |
| c13 | patch of train.py | valid | 0.892 | -0.00 % | - |
| c14 | patch of train.py | valid | 0.8954 | -0.01 % | - |
| c15 | patch of train.py | valid | 0.9002 | +0.01 % | - |
| c16 | patch of train.py | valid | 0.9015 | +0.01 % | - |
| c17 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c18 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c19 | patch of train.py | valid | 0.894 | +0.00 % | - |
| c20 | on c2: patch of train.py | valid | 0.9082 | +0.07 % | - |

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. The update is 99.16% compute (878.8 ms of 886.2 ms) and phase_targets gives compute no knob at all (compute.knobs = [], any_phase = []), so the only lever left is code: the knob DEVICE_BATCH_SIZE only re-splits the fixed 524288-token update into micro-batches. The job itself is lean: no host-device sync on the update path except the .item()/synchronize that time the step (measurement code, left alone), the dataloader in the read-only prepare.py already double-buffers pinned host memory and copies non-blocking, and its Python batch build runs after backward(), overlapped with ~440 ms of GPU wor

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | GPT.forward upcasts the whole [B, T, 8192] lm_head output to float32 and applies the 15*tanh(z/15) softcap to it before F.cross_entropy: at DEVICE_BATCH_SIZE=12 | code only | queued |
| train.py | apply_rotary_emb builds the rotated q and k with torch.cat([y1, y2], 3), which allocates a fresh [B, T, H, D] bf16 tensor on every call: 2 calls (q, k) x 8 laye | code only | - |
| prepare.py | make_dataloader assembles each batch with a Python loop over rows and documents (per-doc torch.tensor allocations, pop from doc_buffer, row_buffer copies) and t | code only | - |
| train.py | MuonAdamW._step_muon re-stacks every matrix gradient (torch.stack([p.grad for p in params])) and copies all matrix parameters back (torch._foreach_copy_(params, | code only | - |
| train.py | The update is split by DEVICE_BATCH_SIZE into TOTAL_BATCH_SIZE // (DEVICE_BATCH_SIZE * MAX_SEQ_LEN) micro-steps: 2 micro-steps of 262144 tokens at the reference | DEVICE_BATCH_SIZE | - |

LLM: 11 calls, 8,757,277 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was not written back as experience: the manifest has no model.params_b.

## Cost

GPU-hours: reference 0.099, search 1.42, promotion 0.598; LLM tokens 8757277, USD 0; requirements compile 67,229 tokens ($0), outside the search budget.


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
