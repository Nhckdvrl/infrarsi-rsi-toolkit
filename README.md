# InfraRSI RSI Toolkit

A [PenguinHarness](https://github.com/Prism-Shadow/penguin-harness) plugin that speeds up an existing training job with [InfraRSI](https://arxiv.org/abs/2611.11558) ([TokenRhythm/InfraRSI](https://github.com/TokenRhythm/InfraRSI)).

The plugin is an adapter, not a reimplementation. Its one Skill, `infrarsi-rsi-toolkit`, has the Agent fetch the upstream engine and its `infrarsi-optimize` Skill at a pinned commit, build them locally, and follow that Skill unchanged. The engine fixes a task contract with the user, measures the reference run and its noise, searches launch settings and code patches with B-Comp, checks every candidate against the reference, and re-runs the winner back to back with the original. The result is one number, the time per optimizer update, and the report lists only changes that held up on the re-run.

## Requirements

- PenguinHarness 0.2.19 or newer.
- A training job that already runs, and the command that starts it today.
- The training environment's Python: 3.11 or newer with PyYAML, or 3.10 with PyYAML and `tomli`.
- `git` and access to GitHub for the first fetch.

## Install

Install it from the PenguinHarness plugin catalogue once it is listed, or with the CLI from the tarball attached to this repository's [GitHub release](https://github.com/Nhckdvrl/infrarsi-rsi-toolkit/releases):

```bash
penguin plugin install https://github.com/Nhckdvrl/infrarsi-rsi-toolkit/releases/download/v0.1.2/infrarsi-rsi-toolkit-0.1.2.tgz
```

From a checkout, build it first (`npm install && npm run build`), then `penguin plugin install ./infrarsi-rsi-toolkit`. The plugin joins the plugin library; install it on an Agent from the **Plugins** page and use its quick start: "Read infrarsi-rsi-toolkit and make the training job in this Workspace faster with InfraRSI."

## What it runs on your machine

PenguinHarness reviews plugins that start processes, use the network or write outside the project. This one does all three:

- **Network: it fetches upstream code.** On first use the Agent clones `https://github.com/TokenRhythm/InfraRSI` at the pinned commit `512f8ea784054f4ca3331d03cc6589267a4cbdf5`. **Upstream has no license file, so no license grants the use of its code.** This package contains no upstream code or text. The Skill tells you this before the first fetch on a machine and fetches only after you agree.
- **Local build outside the project.** The clone and the built Skill live under `${XDG_CACHE_HOME:-~/.cache}/penguin-infrarsi/512f8ea7/`. The build is upstream's own `agent_skill/build_skill.py`, run with your training environment's Python. The Agent checks the built engine's `VERSION.json` against the pinned commit.
- **Training subprocesses.** The engine launches your training command many times: the reference run, a noise calibration, each candidate, and the back-to-back re-run. These runs use the GPUs, on this machine or on the SSH hosts the contract names. Candidate code patches are applied in the engine's own copies, never to your files.
- **Engine state.** The engine writes its runs under the project's `.infrarsi/`, and its experience library, cost ledger and signing key under `$INFRARSI_HOME` (default `~/.infrarsi`). The Agent never writes `$INFRARSI_HOME` itself.
- **Answerer Sessions.** Each engine request is answered by a fresh `penguin run` Session of an `infrarsi_answerer` Agent, with the request directory as its Workspace and the approval mode `deny-all`. The Skill creates that Agent once per Project with only `read_file`, `write_file` and `exec_command`, on the Session's own model. It installs `scripts/guard-answerer.mjs` on it as a `pre_tool_use` hook package.
  - **Before each tool call**, the guard allows the call only when it:
    - reads inside the request directory;
    - writes the answer file and nothing else;
    - runs only print commands, plus the read-only viewer `scripts/print-request.mjs`.

    Under `deny-all`, every call it does not allow is refused, including when the guard itself fails. PenguinHarness runs hook packages only in top-level Sessions, which is why the answerer is not a `run_subagent` child.
  - **Before an answer counts**, `scripts/audit-answerer.mjs` reads the session's Trace. It checks the same rules again, and checks that the guard decided every call and that only the calls it allowed ran. A session that fails the audit is discarded, and a third failure on one request stops the run.
  - **Under the Agent Sandbox** (workspace-write), the answerer's writes and commands are also confined to its request directory by the sandbox.

Nothing is written to your code until you approve the final change; `infrarsi apply` is a dry run by default.

## Verification

The plugin was reviewed in [Prism-Shadow/penguin-harness#1551](https://github.com/Prism-Shadow/penguin-harness/pull/1551) for [penguin-harness-community#71](https://github.com/Prism-Shadow/penguin-harness-community/issues/71). Its description records an end-to-end B-Comp run driven by PenguinHarness on a real A100 training job (karpathy/autoresearch, fixed number of updates), with:

- 4 paired re-measurements against the upstream default configuration, plus data-consistency runs kept separate from timing;
- the full cost, including failed candidates and every model call;
- rerun commands and raw logs.

## Development

```bash
npm install
npm run build   # writes ifaces.json from src/index.ts
npm test        # SKILL.md frontmatter, the answerer guard and audit, and the request viewer
npm pack        # the tarball a release carries
```

## License

Apache-2.0 for this plugin. The upstream InfraRSI engine it fetches at run time is not covered by this license and currently has none of its own.
