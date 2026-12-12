# InfraRSI run autoresearch-infra-fixed-steps-350-20261212-002206

Project **autoresearch-infra-fixed-steps-350** (1 GPU(s), 350 updates per run, timed updates 21-350 (the first 20 are warm-up)); loss tolerance **0.1%**.

## Recommendation

Use candidate **c16**: 0.8891 s per update vs 0.9063 s now (screen x1.019; fresh re-run x1.017).

Patched files: train.py; `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-infra-fixed-steps-350-20261212-002206` shows the diff (the full text is in result.json).

Apply with `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-infra-fixed-steps-350-20261212-002206`.

Where the time of an update goes in one profiled run of the reference configuration: compute 888 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=256 (oom), DEVICE_BATCH_SIZE=64 (x0.990), DEVICE_BATCH_SIZE=32 (x0.982), review: train.py: GPT.forward builds the loss from fp32 logits for the whole batch: logits.float() on (B=128, T=2048, V=32768) is 8.59e9 elements = 34.4 GB, and F.cross_entropy runs under autocast (cr (x1.002), autotuned GEMM templates for the compiled model (torch.compile mode=max-autotune-no-cudagraphs): Triton/CUTLASS matmuls with a fused epilogue instead of cuBLAS matmuls followed by separate pointwise k (x1.016), attention kernel: run the sm80 attention through torch's SDPA backends (flash for the causal full-window layers, fused efficient attention for the band layers) instead of the kernels-community/flash-a (x0.631).

Accounting (closed-form, +-25 %): about 8 GiB per GPU of 80 for the reference configuration.

**Shared GPUs**: 4 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c5 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c5 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c6 (probe): node0: 1 GPU(s) in use before the run (0.0 GiB); c6 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB). Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

Loss check: the loss varies 0.6% between updates, but runs repeat their draws (a repeat of the reference agrees within tolerance per update, 0.05% off), so the manifest 0.1% holds for the window mean.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c16 | speed_reproduces | pass | re-run speedup x1.017 vs required > x1.005 (noise margin) |
| c16 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c16 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c16 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |

The fresh re-run must beat the reference by more than its noise margin (x1.005 for c16): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 16 full runs (9 valid, 5 aborted early as slower), 15 short/probe runs; stop: the budget of 16 full runs was used (budget:screens); proposals refused before any run: 0 repeated a configuration or patch already proposed (duplicate).
Between-run noise (measured: 1 pair(s) of runs of one configuration, 10 split halves): sigma_pair 0.238 %; a single run resolves gains above 0.48 %.

Incumbent re-run: after c10 and c20 were aborted at the same speed (0.9017 s, 0.9018 s) against c5's screen (0.8921 s), c5 was run again: no result (search stopped: budget:screens).


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.9063 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 256 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has |
| c2 | DEVICE_BATCH_SIZE 128 -> 64 | aborted (slower) | 0.9155 | - | completes: exit code -15, 310/350 updates |
| c3 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.9235 | - | completes: exit code -15, 26/350 updates |
| c4 | patch of train.py | valid | 0.9042 | +0.02 % | - |
| c5 | patch of train.py | valid | 0.8921 | +0.00 % | - |
| c6 | on c5: patch of train.py | aborted (slower) | 1.651 | - | completes: exit code -15, 26/350 updates |
| c7 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch._dynamo.exc.TorchRuntimeError: Dynamo failed to run FX node with fake tensors |
| c8 | on c5: patch of train.py | valid | 0.8908 | +0.00 % | - |
| c9 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: RuntimeError: Error: accessing tensor output of CUDAGraphs that has been overwritte |
| c10 | on c5: patch of train.py | aborted (slower) | 0.9017 | - | completes: exit code -15, 47/350 updates |
| c11 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: RuntimeError: Error: accessing tensor output of CUDAGraphs that has been overwritte |
| c12 | on c5: patch of train.py | invalid | 0.8916 | +0.01 % | no_errors: 1 traceback line(s); the log: ModuleNotFoundError: No module named 'cutlass' |
| c13 | on c5: patch of train.py | valid | 0.8899 | -0.02 % | - |
| c14 | on c5: patch of train.py | valid | 0.8913 | +0.00 % | - |
| c15 | on c5: patch of train.py | valid | 0.8926 | -0.01 % | - |
| c16 | on c5: patch of train.py | valid | 0.8891 | -0.00 % | - |
| c17 | on c5: patch of train.py | valid | 0.8917 | -0.00 % | - |
| c18 | on c2: patch of train.py | valid | 0.8932 | +0.03 % | - |
| c19 | on c1: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/350 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 2.00 GiB. GPU 0 has a |
| c20 | on c3: patch of train.py | aborted (slower) | 0.9018 | - | completes: exit code -15, 46/350 updates |

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. The reference update is 895.2 ms and the phase split leaves no room outside the GPU work: compute 887.8 ms (99.17%), optimizer 4.4 ms (0.49%), comm 0, residual 3.1 ms (the data pipeline is already overlapped, so there is no exposed loader time). Inside the compute phase the GEMMs (8-layer d=512 body plus the 32768-wide lm_head, 2 micro-steps of 128x2048 tokens) already run at roughly 60% of the A100's bf16 peak; the one large code-side cost left is the loss path, which materializes the whole batch's logits in fp32 for the softcap (8.59e9 elements, 34.4 GB) and then pays autocast's fp32 upcast

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | GPT.forward builds the loss from fp32 logits for the whole batch: logits.float() on (B=128, T=2048, V=32768) is 8.59e9 elements = 34.4 GB, and F.cross_entropy r | code only | queued |
| train.py | DEVICE_BATCH_SIZE is the only knob whose mechanism (micro-batch size, hence grad_accum_steps and GEMM shapes) reaches the 99.17% compute phase, but its upper va | DEVICE_BATCH_SIZE | - |
| train.py | apply_rotary_emb rotates q and k by splitting the head dimension in two and joining the halves with torch.cat, so every attention layer allocates a fresh rotate | code only | - |
| train.py | MuonAdamW._step_muon rebuilds torch.stack([p.grad for p in params]) and torch.stack(params) and copies the result back with torch._foreach_copy_ on every update | code only | - |

LLM: 11 calls, 7,509,204 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was written back as experience: `$RUN/infrarsi-home/experience/runs/autoresearch-infra-fixed-steps-350-20261212-002206.jsonl` (share it with `infrarsi exp export`).

## Cost

GPU-hours: reference 0.0994, search 3.23, promotion 0.208; LLM tokens 7509204, USD 0.

Break-even: the GPU-hours spent here are recovered after about 743,583 training updates (0.01717 s saved per update on 1 GPU(s)).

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
