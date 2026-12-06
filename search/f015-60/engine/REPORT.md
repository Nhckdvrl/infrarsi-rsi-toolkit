# InfraRSI run autoresearch-infra-fixed-steps-60-20261206-094834

Project **autoresearch-infra-fixed-steps-60** (1 GPU(s), 60 updates per run, timed updates 21-60 (the first 20 are warm-up)); loss tolerance **3.0%**.

## Recommendation

Use candidate **c14**: 0.852 s per update vs 0.8843 s now (screen x1.038; fresh re-run x1.038).

Patched files: train.py (One fused QKV projection GEMM per layer: compute q, k and v with a single matmul on the concatenated c_q/c_k/c_v weight (N=1536) instead of three separate N=512 GEMMs, then split the output by head gr); `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-infra-fixed-steps-60-20261206-094834` shows the diff (the full text is in result.json).

Apply with `infrarsi apply $RUN/ws/.infrarsi/runs/autoresearch-infra-fixed-steps-60-20261206-094834`.

Where the time of an update goes in one profiled run of the reference configuration: compute 874 ms (99 %), optimizer 4 ms (0 %), comm 0 ms (0 %); not covered by the top-level phases: 3 ms.
Tried on each phase class: unmapped: DEVICE_BATCH_SIZE=256 (oom), DEVICE_BATCH_SIZE=64 (x0.992), DEVICE_BATCH_SIZE=32 (x0.977), review: train.py: GPT.forward computes the whole micro-batch's logits in fp32: logits = self.lm_head(x); logits = logits.float(); logits = softcap * torch.tanh(logits / softcap); then F.cross_entropy  (crash), inductor max-autotune: let torch.compile choose autotuned Triton GEMM configurations and fuse the ReLU^2/square epilogue after c_fc into the GEMM, instead of cuBLAS GEMMs plus separate elementwise lau (x1.016), Keep the vocab head's softcapped logits in bf16 instead of casting the whole 128*2048*8192 tensor to fp32 before cross_entropy, so the fp32 logits, fp32 tanh output and fp32 log-softmax (8.0 GiB each  (x1.000).

Accounting (closed-form, +-25 %): about 8 GiB per GPU of 77.6 for the reference configuration.

**Shared GPUs**: 7 run(s) found another process on their GPUs before or after them, so their step times may include another job's load: c0 (reference): node0: 1 GPU(s) in use before the run (0.0 GiB); c0 (profile): node0: 1 GPU(s) in use before the run (0.0 GiB); c3 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c15 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c16 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); c17 (screen): node0: 1 GPU(s) in use before the run (0.0 GiB); .... Re-run on free GPUs before trusting small differences.

Interconnect (node 0): intra nvlink.

## Verifier

Speed is the only objective; every candidate is checked against the reference run.

| candidate | promotion item | status | detail |
|---|---|---|---|
| c14 | speed_reproduces | pass | re-run speedup x1.038 vs required > x1.007 (noise margin) |
| c14 | resume_continues | unchecked | no checkpoint commands configured (set checkpoint.save, checkpoint.resume and checkpoint.save_at in infrarsi.yaml) |
| c14 | eval_matches | unchecked | no eval command (or no checkpoint commands) configured (set verify.eval; it needs the checkpoint commands too) |
| c14 | user_tests | unchecked | no test commands in the manifest (set verify.tests) |

The fresh re-run must beat the reference by more than its noise margin (x1.007 for c14): twice the run-to-run noise (sigma_pair, measured or search.run_noise), else the spread of the reference's own updates.

Checklist items the signals could not check: memory_cap, same_data, grad_norm_within_tolerance. Expose them for a stronger verification: log them on each update's line, or call infrarsi.project.probe.Probe from the training loop.

## Search

Strategy `bcomp`: 15 full runs (9 valid, 5 aborted early as slower), 12 short/probe runs; stop: the strategy had nothing left to test (strategy_done); proposals refused before any run: 0 repeated a configuration or patch already proposed (duplicate).
Between-run noise (measured: 1 pair(s) of runs of one configuration, 10 split halves): sigma_pair 0.471 %; a single run resolves gains above 0.94 %.


| candidate | change | result | step time (s) | loss vs ref | failed checks |
|---|---|---|---|---|---|
| c0 | (the reference) | valid | 0.8843 | - | - |
| c1 | DEVICE_BATCH_SIZE 128 -> 256 | invalid | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 512.00 MiB. GPU 0 has  |
| c2 | DEVICE_BATCH_SIZE 128 -> 64 | valid | 0.8914 | -0.02 % | - |
| c3 | DEVICE_BATCH_SIZE 128 -> 32 | aborted (slower) | 0.9052 | - | completes: exit code -15, 26/60 updates |
| c4 | patch of train.py | infeasible (probe) | - | - | completes, timing_consistent: exit code 1, 0/60 updates |
| c5 | patch of train.py | valid | 0.8702 | -0.00 % | - |
| c6 | on c5: patch of train.py | valid | 0.8707 | -0.02 % | - |
| c7 | on c5: patch of train.py | valid | 0.8717 | -0.02 % | - |
| c8 | on c5: patch of train.py | infeasible (probe) | - | - | completes, no_errors, timing_consistent: exit code 1, 0/60 updates; the log: RuntimeError: Error: accessing tensor output of CUDAGraphs that has been overwritten |
| c9 | on c5: patch of train.py | valid | 0.8709 | -0.04 % | - |
| c10 | on c5: patch of train.py | aborted (slower) | 0.8824 | - | completes: exit code -15, 26/60 updates |
| c11 | on c5: patch of train.py | valid | 0.8681 | -0.03 % | - |
| c12 | on c5: patch of train.py | valid | 0.8557 | -0.01 % | - |
| c13 | on c12: patch of train.py | aborted (slower) | 0.8978 | - | completes: exit code -15, 26/60 updates |
| c14 | on c12: patch of train.py | valid | 0.852 | -0.02 % | - |
| c15 | on c12: patch of train.py | valid | 0.8584 | -0.03 % | - |
| c16 | on c2: patch of train.py | aborted (slower) | 0.8655 | - | completes: exit code -15, 28/60 updates |
| c17 | on c3: patch of train.py | aborted (slower) | 0.8786 | - | completes: exit code -15, 26/60 updates |

Proposed but not measured in this search - queued on the final incumbent when the budget ended: Capture the compiled model in CUDA graphs with inductor's cudagraph trees disabled: mode="max-autotune" (graph capture on) together with torch._inductor.config.triton.cudagraph_trees = False, instead  (predicted +0.4 %).

## Code review

Before the search the model reviewed the mutable code: code changes worth a test run. The update is 881 ms of which compute is 874 ms (99.2%), the optimizer 4.3 ms and the residual 2.8 ms, so only work inside the compiled forward/backward can matter and every non-compute cost found (dataloader, optimizer, logging) is capped by a phase under 1% of the step. Inside compute the matmuls run at roughly 46% of the A100 bf16 peak, the attention is a flash-attn local-window call and the per-layer q/k RMSNorm and rotary chain is already fused by torch.compile, so the one large removable cost is the vocab head: GPT.forward materializes the softcapped logits of the whole micro-batch as a

| file | finding | knob that reaches it | patch |
|---|---|---|---|
| train.py | GPT.forward computes the whole micro-batch's logits in fp32: logits = self.lm_head(x); logits = logits.float(); logits = softcap * torch.tanh(logits / softcap); | code only | queued |
| train.py | model = torch.compile(model, dynamic=False) runs in the default inductor mode, so cuBLAS GEMMs get no epilogue fusion and no autotuned Triton GEMM configs for t | code only | - |
| prepare.py | make_dataloader packs each row with a Python document loop and one torch.tensor(doc) per document (hundreds of host-side allocations per batch), then stages thr | DEVICE_BATCH_SIZE | - |
| train.py | MuonAdamW._step_muon does torch.stack([p.grad for p in params]) and torch.stack(params), then torch._foreach_copy_(params, list(stacked_params.unbind(0))) after | code only | - |
| train.py | The attention path is a code choice: on this sm80 A100 the cap check routes to kernels.get_kernel('kernels-community/flash-attn3') rather than the Hopper FA3 bu | code only | - |

LLM: 8 calls, 3,484,732 tokens; every prompt and answer is in llm_calls/ of the run directory.

## Experience

Store: 11 packs; knobs covered 0, null 0, partial 0, none 1.
This run was written back as experience: `$RUN/infrarsi-home/experience/runs/autoresearch-infra-fixed-steps-60-20261206-094834.jsonl` (share it with `infrarsi exp export`).

## Cost

GPU-hours: reference 0.0239, search 1.23, promotion 0.0562; LLM tokens 3484732, USD 0.

Break-even: the GPU-hours spent here are recovered after about 147,339 training updates (0.03228 s saved per update on 1 GPU(s)).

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
