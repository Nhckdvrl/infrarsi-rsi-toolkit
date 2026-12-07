#!/usr/bin/env node
// The InfraRSI answerer's pre_tool_use guard: a PenguinHarness hook command, installed with
// audit-answerer.mjs beside it as the hook package `infrarsi-answerer-guard` of the
// `infrarsi_answerer` Agent. PenguinHarness runs it before every tool call of the answerer's
// Session, with the call on stdin:
//
//   { "hook": "pre_tool_use", "session_id", "trace_path", "tool_name", "tool_call_id", "arguments" }
//
// and acts on its answer before the call runs. It answers
//   {"decision": "allow"} for a call that keeps to the answerer's rules, which audit-answerer.mjs
//     checks the same way afterwards (checkCall): read_file inside the request directory,
//     write_file of the answer file only, exec_command only to print request files;
//   {"decision": "deny", "reason"} for every other call, and whenever it cannot tell: no Trace,
//     no request in the Session's first prompt, a Workspace other than the request directory,
//     an answer file name that is not a plain file name, or any error of its own.
// The answerer's Session runs with the approval mode deny-all, so a call this guard does not
// allow (its own crash or timeout included) is refused too.
//
// The request comes from the Session itself: the request directory and answer file named in its
// first prompt (the prompt of the answering reference, "Its directory is <dir>." and "write your
// answer to <name> in that directory"), which must equal the Session's Workspace from its
// session_meta record. A Trace rotated by a compaction is read from its first part.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCall, sessionEnv } from "./audit-answerer.mjs";

/** The request of the Session whose first Trace part is `text`: {dir, answer, env} or a reason. */
export function requestOf(text) {
  let workspace = null;
  let prompt = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    const p = rec.payload ?? {};
    if (rec.type === "session_meta" && workspace === null && typeof p.workspace === "string")
      workspace = p.workspace;
    if (p.type === "text" && p.role === "user" && prompt === null) prompt = String(p.text ?? "");
    if (workspace !== null && prompt !== null) break;
  }
  if (prompt === null) return { error: "the Session has no prompt yet" };
  const dir = /Its directory is (.+?)\.\s*\n/.exec(prompt)?.[1]?.trim();
  const answer = /write your answer to\s+(\S+)\s+in that directory/.exec(prompt)?.[1];
  if (!dir || !answer) return { error: "the first prompt names no request directory and answer file" };
  if (!/^[\w.-]+$/.test(answer) || answer === "." || answer === "..")
    return { error: `the answer file ${answer} is not a plain file name` };
  const env = sessionEnv(text);
  const P = env.platform === "win32" ? path.win32 : path.posix;
  if (workspace === null) return { error: "the Session records no Workspace" };
  if (P.resolve(workspace) !== P.resolve(dir))
    return { error: `the Session's Workspace ${workspace} is not the request directory ${dir}` };
  return { dir, answer, env };
}

/** The first part of the Session's Trace: `<session>_001.jsonl` beside the part being written. */
export function firstPart(tracePath) {
  const first = tracePath.replace(/_\d+\.jsonl$/, "_001.jsonl");
  return existsSync(first) ? first : tracePath;
}

/** The guard's answer for one hook input. */
export function decide(input) {
  if (input?.hook !== "pre_tool_use") return deny(`not a pre_tool_use input: ${input?.hook}`);
  if (typeof input.trace_path !== "string" || !existsSync(input.trace_path))
    return deny("the Session has no Trace to read its request from");
  const req = requestOf(readFileSync(firstPart(input.trace_path), "utf8"));
  if (req.error) return deny(req.error);
  const problems = checkCall(input.tool_name, input.arguments, req.dir, req.answer, req.env);
  if (problems.length > 0) return deny(problems.join("; "));
  return { decision: "allow", reason: "within the request directory" };
}

function deny(reason) {
  return { decision: "deny", reason: `infrarsi answerer guard: ${reason}` };
}

async function main() {
  let answer;
  try {
    let text = "";
    for await (const chunk of process.stdin) text += chunk;
    answer = decide(JSON.parse(text));
  } catch (err) {
    answer = deny(`error: ${err instanceof Error ? err.message : String(err)}`);
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
