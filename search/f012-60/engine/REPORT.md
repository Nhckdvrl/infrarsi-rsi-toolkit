# InfraRSI run autoresearch-infra-fixed-steps-60-20261204-124005

Project **autoresearch-infra-fixed-steps-60** (1 GPU(s), 60 updates per run, timed updates 21-60 (the first 20 are warm-up)); loss tolerance **3.0%**.

## Recommendation

Keep the current configuration: no candidate passed promotion.

c4's screen did not reproduce: its fresh re-run was 2.5 % slower than its screen (0.9068 s vs 0.8844 s; two runs of one configuration agree within 1.9 % on this machine, and the reference repeated within 0.6 %), so the gain that could be verified is the re-run's. The configuration ran at two speeds during this run; if you want to pursue it, run it twice by hand.

Where the time of an update goes in one profiled run of the reference configuration: compute 891 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=256 (oom), DEVICE_BATCH_SIZE=64 (x1.001), DEVICE_BATCH_SIZE=32 (x0.985), LM-head softcap and cross-entropy in the head's bf16 instead of upcasting the whole (B*T, vocab) logits tensor to fp32 (x1.018), Serve the full-window (L) layers' attention with PyTorch SDPA instead of the hub FA3 kernel that is picked for this sm80 GPU (dropped), Write the rotary embedding's two halves into one preallocated buffer instead of torch.cat (dropped).

Accounting (closed-form, +-25 %): about 8 GiB per GPU of 77.6 for the reference configuration; MFU 66 % (ideal update 0.592 s at the GPUs' bf16 peak matrix throughput).

**Shared GPUs**: 7 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c0 (reference): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (profile): node0: 1 GPU(s) in use before the run (0.0 GiB); c5 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); c6 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (rescore): node0: 1 GPU(s) in use before the run (0.0 GiB); .... Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c5 | speed_reproduces | fail | re-run speedup x1.007 vs required > x1.024 (noise margin) |
| c5 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c5 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c5 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |
| c6 | speed_reproduces | fail | re-run speedup x1.013 vs required > x1.020 (noise margin) |
| c6 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c6 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c6 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |
| c4 | speed_reproduces | fail | re-run speedup x0.999 vs required > x1.019 (noise margin) |
| c4 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c4 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c4 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |

The fresh re-run must beat the reference by more than its noise margin (x1.024 for c5, x1.020 for c6, x1.019 for c4): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 8 full runs (6 valid, 1 aborted early as slower), 12 short/probe runs; stop: the budget of 8 full runs was used (budget:screens); proposals refused before any run: 0 repeated a configuration or patch already proposed (duplicate).
Between-run noise (measured: 1 pair(s) of runs of one configuration, 7 split halves): sigma_pair 1.638 %; a single run resolves gains above 3.28 %.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.8998 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 256 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has  |
| c2 | DEVICE_BATCH_SIZE 128 -> 64 | valid | 0.8991 | -0.03 % | - |
| c3 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.914 | - | completes: exit code -15, 26/60 updates |
| c4 | patch of train.py | valid | 0.8844 | -0.00 % | - |
| c5 | patch of train.py | valid | 0.8788 | -0.01 % | - |
| c6 | patch of train.py | valid | 0.8839 | -0.01 % | - |
| c7 | patch of train.py | infeasible (probe) | - | - | completes, timing_consistent: killed at the timeout after 0/60 updates |
| c8 | patch of train.py | probed (runs) | - | - | - |
| c9 | patch of train.py | infeasible (probe) | - | - | completes, timing_consistent: killed at the timeout after 0/60 updates |
| c10 | patch of train.py | probed (runs) | - | - | - |
| c11 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: torch._dynamo.exc.TorchRuntimeError: Dynamo failed to run FX node with fake tensors: |
| c12 | patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: AttributeError: module 'torch' has no attribute '_foreach_square' |
| c13 | patch of train.py | probed (runs) | - | - | - |
| c14 | patch of train.py | probed (runs) | - | - | - |
| c15 | patch of train.py | probed (runs) | - | - | - |
| c16 | on c2: patch of train.py | valid | 0.8928 | -0.04 % | - |
| c17 | on c3: patch of train.py | valid | 0.9072 | +0.04 % | - |

## Code review

Before the search the model reviewed the mutable code: nothing that only code can remove, so the search changed knobs only. The reference update is 898.4 ms and 891.1 ms of it (share 0.9918) is the measured compute phase; optimizer is 4.4 ms (0.0049), comm 0, residual 3.0 ms. The GPU is therefore busy essentially the whole update, so a cost worth removing must sit inside those 891 ms of GEMM/attention work, and a change aimed at the optimizer or the loop can gain at most 0.5% and 0.3%. Per update the job runs 524288 tokens in 2 micro-steps of 128x2048 tokens, i.e. 6*(50.4M-21.0M)+62.9M = 239.5 MFLOP/token = 125.6 TFLOP, which at 0.891 s is ~141 TFLOPS, ~45% of this A100 80GB's 312 TFLOPS bf16 dense peak: the time i

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | GPT.forward(): the LM head materialises the full fp32 soft-capped logits - `logits = logits.float()` then `logits = softcap * torch.tanh(logits / softcap)` - fo | code only | - |
| train.py | CausalSelfAttention.forward(): the attention implementation is picked in code at import time - `cap[0] <= 9` is true on this sm80 A100, so every call goes to th | code only | - |
| train.py | apply_rotary_emb() and the attention exit: rotary returns `torch.cat([y1, y2], 3)`, materialising q and k (128x2048x4x128 bf16 = 256 MiB each) per layer through | code only | - |
| train.py | MuonAdamW._step_adamw()/_step_muon(): Python loops over params calling one compiled kernel per parameter, plus `torch.stack([p.grad for p in params])`, `torch.s | code only | - |
| prepare.py | make_dataloader(): the data work on the training path is a pure-Python packing loop - per row, a scan of doc_buffer, `doc_buffer.pop(best_idx)` and `torch.tenso | code only | - |
| train.py | Outer loop: the only host-device synchronisations are the two `torch.cuda.synchronize()` calls and `train_loss.item()` that define the measured region, plus `pr | code only | - |

LLM: 9 calls, 3,828,752 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was written back as experience: `$RUN/infrarsi-home/experience/runs/autoresearch-infra-fixed-steps-60-20261204-124005.jsonl` (share it with `infrarsi exp export`).

## Cost

GPU-hours: reference 0.0245, search 0.456, promotion 0.163; LLM tokens 3828752, USD 0.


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
