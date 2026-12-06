# InfraRSI run autoresearch-fixed-steps-350-20261205-185838

Project **autoresearch-fixed-steps-350** (1 GPU(s), 350 updates per run, timed updates 21-350 (the first 20 are warm-up)); loss tolerance **3.0%**.

## Recommendation

Use candidate **c5**: 0.8659 s per update vs 0.879 s now (screen x1.015; fresh re-run x1.015).

Patched files: train.py; `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-fixed-steps-350-20261205-185838` shows the diff (the full text is in result.json).

Apply with `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-fixed-steps-350-20261205-185838`.

Where the time of an update goes in one profiled run of the reference configuration: compute 870 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=256 (oom), DEVICE_BATCH_SIZE=64 (x0.990), DEVICE_BATCH_SIZE=32 (x0.976), review: train.py: GPT.forward upcasts the full (B*T, vocab) = (262144, 8192) logits tensor to float32 before the 15*tanh softcap: `logits = logits.float()` materialises an 8 GiB fp32 temporary per mic (x0.997), inductor max-autotune kernel selection for the compiled model (x1.015), full-window (L) attention layers through PyTorch SDPA's flash backend instead of the kernels-community FA3 build (thrash at its probe).

Accounting (closed-form, +-25 %): about 8 GiB per GPU of 80 for the reference configuration; MFU 67 % (ideal update 0.592 s at the GPUs' bf16 peak matrix throughput).

**Shared GPUs**: 7 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c20 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c21 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c24 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c26 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c27 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c29 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); .... Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Requirements

You asked for 4 thing(s) in your own words: 0 enforced by the search space, 2 already guaranteed by the manifest, 2 guidance to the model only, 0 could not be honoured.

| # | requirement | status | what it meant for this run |
|---|---|---|---|
| 1 | The only launch setting that may change is DEVICE_BATCH_SIZE, from 32, 64, 128 or 256, with the gradient accumulation following so that every update still consumes 2**19 tokens. | already guaranteed | only DEVICE_BATCH_SIZE can change already |
| 2 | The only launch setting that may change is DEVICE_BATCH_SIZE, from 32, 64, 128 or 256, with the gradient accumulation following so that every update still consumes 2**19 tokens. | already guaranteed | knob DEVICE_BATCH_SIZE takes only those values already |
| 3 | Leave the allocator exactly as it is: train.py's PYTORCH_ALLOC_CONF=expandable_segments:True stays, and no other allocator setting may be introduced. | guidance only | the model is told "Do not touch the allocator configuration: keep PYTORCH_ALLOC_CONF=expandable_segments:True in train.py and introduce no other allocator setting."; the verifier does NOT check it |
| 4 | A patch to train.py may only change how one update is computed, never what it computes: the model (DEPTH, ASPECT_RATIO, HEAD_DIM, WINDOW_PATTERN, vocabulary), the loss, the optimizer's arithmetic and hyperparameters, the learning-rate, momentum and weight-decay schedules, the data loading, the probe output and the logging must stay exactly as they are. | guidance only | the model is told "Patch only how one update is computed, never what it computes: keep the model configuration, the loss, the optimizer's arithmetic and hyperparameters, the learning-rate, momentum and weight-decay schedules, the data loading, the probe output and the logging exactly as they are."; the verifier does NOT check it |

Enforced items were refused before any run (knob values, constraints, frozen files) or required of every run (checks); guidance was shown to the model with every call and is **not** checked by the verifier; an item that could not be honoured changed nothing about the search.
Compiled by deepseek-flash (48840 tokens, 0 USD, outside the search budget).

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c5 | speed_reproduces | pass | re-run speedup x1.015 vs required > x1.007 (noise margin) |
| c5 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c5 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c5 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |

The fresh re-run must beat the reference by more than its noise margin (x1.007 for c5): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 16 full runs (7 valid, 7 aborted early as slower), 29 short/probe runs; stop: the budget of 16 full runs was used (budget:screens); proposals refused before any run: 0 repeated a configuration or patch already proposed (duplicate).
Between-run noise (measured: 1 pair(s) of runs of one configuration, 8 split halves): sigma_pair 0.069 %; a single run resolves gains above 0.14 %.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.879 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 256 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has |
| c2 | DEVICE_BATCH_SIZE 128 -> 64 | aborted (slower) | 0.8883 | - | completes: exit code -15, 62/350 updates |
| c3 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.9006 | - | completes: exit code -15, 26/350 updates |
| c4 | patch of train.py | valid | 0.8819 | +0.01 % | - |
| c5 | patch of train.py | valid | 0.8659 | -0.00 % | - |
| c6 | on c5: patch of train.py | probed (runs) | - | - | - |
| c7 | on c5: patch of train.py | aborted (slower) | 0.8748 | - | completes: exit code -15, 103/350 updates |
| c8 | on c5: patch of train.py | valid | 0.8731 | -0.00 % | - |
| c9 | on c5: patch of train.py | aborted (slower) | 0.8879 | - | completes: exit code -15, 26/350 updates |
| c10 | on c5: patch of train.py | valid | 0.8662 | +0.01 % | - |
| c11 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: RuntimeError: Error: accessing tensor output of CUDAGraphs that has been overwritte |
| c12 | on c5: patch of train.py | aborted (slower) | 0.9518 | - | completes: exit code -15, 26/350 updates |
| c13 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c14 | on c5: patch of train.py | probed (runs) | - | - | - |
| c15 | on c5: patch of train.py | valid | 0.8692 | +0.01 % | - |
| c16 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c17 | on c5: patch of train.py | aborted (slower) | 0.8854 | - | completes: exit code -15, 26/350 updates |
| c18 | on c5: patch of train.py | infeasible (probe) | 1.05 | - | completes, no_errors: exit code 1, 2/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 256.00 MiB. GPU 0 has |
| c19 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c20 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c21 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: RuntimeError: Error: accessing tensor output of CUDAGraphs that has been overwritte |
| c22 | on c5: patch of train.py | probed (runs) | - | - | - |
| c23 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: triton.compiler.errors.CompilationError: at 10:23: |
| c24 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c25 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c26 | on c5: patch of train.py | probed (runs) | - | - | - |
| c27 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c28 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c29 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 8.00 GiB. GPU 0 has a |
| c30 | on c5: patch of train.py | invalid | 0.8698 | +0.03 % | no_errors: 1 traceback line(s); the log: ModuleNotFoundError: No module named 'cutlass' |
| c31 | on c5: patch of train.py | valid | 0.8707 | +0.05 % | - |
| c32 | on c5: patch of train.py | valid | 0.8701 | +0.02 % | - |
| c33 | on c2: patch of train.py | aborted (slower) | 0.8752 | - | completes: exit code -15, 39/350 updates |

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. The update is 99.16% 'compute' (870.1 of 877.5 ms) and that phase is the model's own math: 8 layers of d=512 GEMMs, sliding-window attention and the 8192-wide lm_head, ~120 TFLOP per update (~136 TFLOPS, ~44% of A100 bf16 peak), and phase_targets names no knob that shortens it - DEVICE_BATCH_SIZE only reshapes the GEMMs/accumulation split (128 -> 2 micro-steps), so knob-only moves have nothing to act on here. The one removable cost inside that phase is the logits path in GPT.forward: every micro-step upcasts the (128*2048, 8192) = 2.1e9-element logits to fp32 (8 GiB) before 15*tanh and cross_e

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | GPT.forward upcasts the full (B*T, vocab) = (262144, 8192) logits tensor to float32 before the 15*tanh softcap: `logits = logits.float()` materialises an 8 GiB  | code only | queued |
| prepare.py | Data work on the critical path: make_dataloader builds each batch on the caller's thread (per-document Python loops over doc_buffer, one torch.tensor(doc) alloc | code only | - |
| train.py | Per-step allocations in the optimizer: _step_muon does torch.stack([p.grad for p in params]) and torch.stack(params) on every step, runs the fused Muon update o | code only | - |
| train.py | Kernel selection for the 99% compute phase is left at inductor's default: model = torch.compile(model, dynamic=False) runs without mode='max-autotune', so the b | DEVICE_BATCH_SIZE | - |

LLM: 13 calls, 8,237,460 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was written back as experience: `$RUN/infrarsi-home/experience/runs/autoresearch-fixed-steps-350-20261205-185838.jsonl` (share it with `infrarsi exp export`).

## Cost

GPU-hours: reference 0.0989, search 1.4, promotion 0.196; LLM tokens 8237460, USD 0; requirements compile 48,840 tokens ($0), outside the search budget.

Break-even: the GPU-hours spent here are recovered after about 471,948 training updates (0.01306 s saved per update on 1 GPU(s)).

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
