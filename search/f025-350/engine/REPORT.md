# InfraRSI run autoresearch-20261211-161412

Project **autoresearch** (1 GPU(s), 350 updates per run, timed updates 21-350 (the first 20 are warm-up)); loss tolerance **3.0%**.

## Recommendation

Use candidate **c8**: 0.8668 s per update vs 0.8982 s now (screen x1.036; fresh re-run x1.031).

Patched files: train.py (Rotary embedding and the RMSNorm that follows it on q and k as one fused pass: the torch.cat of the two halves and the second read of q/k by F.rms_norm both disappear); `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-20261211-161412` shows the diff (the full text is in result.json).

Its fresh re-run was 1.5 % slower than its screen (0.8796 s vs 0.8668 s; two runs of one configuration agree within 1.4 % on this machine, and the reference repeated within 1.0 %): the configuration ran at two speeds during this run, and x1.031 is the one the slower run gives. Before relying on more than x1.031, run the recommended configuration twice: a repeat near 0.8668 s means the faster speed is available, one near 0.8796 s means it is not.

Apply with `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-20261211-161412`.

Where the time of an update goes in one profiled run of the reference configuration: compute 880 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=64 (x0.990), DEVICE_BATCH_SIZE=32 (x0.981), DEVICE_BATCH_SIZE=256 (oom), review: train.py: The only non-GEMM pass over the whole (B, T, V) logits tensor: GPT.forward does `logits = logits.float()` on the 2.1e9-element head output (8.6 GiB fp32), writes `15 * tanh(logits /  (x1.014), Autotune every GEMM and pointwise/reduction kernel of the compiled step (inductor max-autotune, no CUDA graphs) (dropped), Take the full-causal attention kernel on the layers whose sliding window covers the whole context (pattern 'SSSL' layers 3 and 7, window = 2048 = T) (dropped).

**Shared GPUs**: 7 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c0 (reference): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (profile): node0: 1 GPU(s) in use before the run (0.0 GiB); c13 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c14 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c14 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); .... Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c8 | speed_reproduces | pass | re-run speedup x1.031 vs required > x1.014 (noise margin) |
| c8 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c8 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c8 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |

The fresh re-run must beat the reference by more than its noise margin (x1.014 for c8): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 16 full runs (10 valid, 4 aborted early as slower), 16 short/probe runs; stop: the budget of 16 full runs was used (budget:screens); proposals refused before any run: none.
Between-run noise (measured: 1 pair(s) of runs of one configuration, 11 split halves): sigma_pair 0.285 %; a single run resolves gains above 0.57 %.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.8982 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 64 | aborted (slower) | 0.9073 | - | completes: exit code -15, 235/350 updates |
| c2 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.9153 | - | completes: exit code -15, 26/350 updates |
| c3 | DEVICE_BATCH_SIZE 128 -> 256 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has |
| c4 | patch of train.py | valid | 0.8855 | +0.82 % | - |
| c5 | on c4: patch of train.py | aborted (slower) | 0.9019 | - | completes: exit code -15, 49/350 updates |
| c6 | on c4: patch of train.py | valid | 0.8819 | +0.84 % | - |
| c7 | on c4: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: RuntimeError: Error: accessing tensor output of CUDAGraphs that has been overwritte |
| c8 | on c4: patch of train.py | valid | 0.8668 | +0.84 % | - |
| c9 | on c8: patch of train.py | aborted (slower) | 0.8761 | - | completes: exit code -15, 264/350 updates |
| c10 | on c8: patch of train.py | invalid | 0.8709 | +5.58 % | loss_within_tolerance: window-mean deviation 5.5842% (3.7482 vs 3.54996 over 330 updates; data order not verified); tolerance 3.00% |
| c11 | on c8: patch of train.py | valid | 0.8727 | +0.85 % | - |
| c12 | on c8: patch of train.py | valid | 0.8713 | +0.86 % | - |
| c13 | on c8: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: RuntimeError: Error: accessing tensor output of CUDAGraphs that has been overwritte |
| c14 | on c8: patch of train.py | valid | 0.8758 | +0.83 % | - |
| c15 | on c8: patch of train.py | valid | 0.874 | +0.84 % | - |
| c16 | on c8: patch of train.py | valid | 0.8745 | +0.84 % | - |
| c17 | on c8: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: RuntimeError: one of the variables needed for gradient computation has been modifie |
| c18 | on c8: patch of train.py | valid | 0.8693 | +0.85 % | - |
| c19 | on c8: patch of train.py | valid | 0.8726 | +0.87 % | - |

Proposed but not measured in this search - queued on the final incumbent when the budget ended: Compile the whole forward/backward of the model as one graph: torch.compile(..., fullgraph=True) instead of the default graph-break-tolerant compile, so inductor fuses and schedules the block stack, t (predicted +0.1 %).

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. The reference update is 887.5 ms, of which 880.1 ms (99.2%) is the compute phase, and phase_targets lists no knob for it (and none for any phase), so the only lever left in this job is code. Inside that phase the work is the GEMMs (151 MFLOP/token over 8 blocks), the FA3 attention (63 MFLOP/token) and the lm_head, all running at roughly 45% MFU with shapes that cuBLAS handles well - there is no slow kernel, sync or copy to fix there. The one avoidable pass over a huge tensor is the loss path in GPT.forward: the bf16 logits of the (128, 2048, 8192) = 2.1e9-element head output are cast to fp32 (

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | The only non-GEMM pass over the whole (B, T, V) logits tensor: GPT.forward does `logits = logits.float()` on the 2.1e9-element head output (8.6 GiB fp32), write | code only | queued |
| train.py | MuonAdamW._step_muon copies the matrix parameters and their gradients three times per update before and after the fused kernel: `torch.stack([p.grad for p in pa | code only | - |
| prepare.py | make_dataloader does the BPE encode of a doc batch, the per-row packing loop and the pinned-buffer copies on the main thread, and train.py drives it with `x, y, | DEVICE_BATCH_SIZE | - |
| train.py | The per-layer element-wise work around the matmuls: `apply_rotary_emb` builds q and k with `torch.cat([y1, y2], 3)`, q and k are each re-read by `norm()`, `x =  | code only | - |

LLM: 10 calls, 6,746,558 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was written back as experience: `$RUN/infrarsi-home/experience/runs/autoresearch-20261211-161412.jsonl` (share it with `infrarsi exp export`).

## Cost

GPU-hours: reference 0.0987, search 1.51, promotion 0.2; LLM tokens 6746558, USD 0.

Break-even: the GPU-hours spent here are recovered after about 209,311 training updates (0.03136 s saved per update on 1 GPU(s)).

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
