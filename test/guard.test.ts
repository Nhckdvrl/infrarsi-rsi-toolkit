import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPTS = path.join(import.meta.dirname, "../skills/infrarsi-rsi-toolkit/scripts");
const GUARD = path.join(SCRIPTS, "guard-answerer.mjs");
const MANIFEST = path.join(
  import.meta.dirname,
  "../skills/infrarsi-rsi-toolkit/hooks/infrarsi-answerer-guard/hooks.json",
);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { decide, requestOf }: any = await import(GUARD);

const ROOT = mkdtempSync(path.join(tmpdir(), "infrarsi-guard-"));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
const REQ = path.join(ROOT, "project", ".infrarsi", "sessions", "s1", "requests", "0003-code_review");
mkdirSync(REQ, { recursive: true });

function prompt(dir: string, answer = "answer.json") {
  return (
    `Caller agent: infra_opt\nAnswer InfraRSI request 3. Its directory is ${dir}.\n` +
    "Read README.md in that directory and do exactly what it says: read system.txt and prompt.txt (and schema.json if it\n" +
    `is there), then write your answer to ${answer} in that directory. Write no other file and run nothing.\n` +
    "When the file is written, reply with the single word: done"
  );
}

let n = 0;
function traceFile(opts: { workspace?: string | null; text?: string | null; platform?: string } = {}) {
  const { workspace = REQ, text = prompt(REQ), platform = process.platform } = opts;
  const sp = `# Environment\n- Platform: ${platform}\n- Shell: bash\n`;
  const lines: unknown[] = [
    {
      type: "session_meta",
      payload: { session_id: "s", system_prompt: sp, source: "cli", ...(workspace ? { workspace } : {}) },
    },
    { type: "event_msg", payload: { type: "task_begin" } },
  ];
  if (text !== null) lines.push({ type: "model_msg", payload: { type: "text", role: "user", text } });
  n += 1;
  const dir = path.join(ROOT, "traces", `t${n}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `session-x_001.jsonl`);
  writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return file;
}

function input(tool: string, args: unknown, trace = traceFile()) {
  return {
    hook: "pre_tool_use",
    session_id: "s",
    trace_path: trace,
    tool_name: tool,
    tool_call_id: "c1",
    arguments: typeof args === "string" ? args : JSON.stringify(args),
  };
}

describe("guard-answerer decide", () => {
  it("allows the calls of a compliant answerer", () => {
    for (const [tool, args] of [
      ["read_file", { file_path: path.join(REQ, "README.md") }],
      ["write_file", { file_path: path.join(REQ, "answer.json"), content: "{}" }],
      ["exec_command", { cmd: `fold -w 1000 "${path.join(REQ, "prompt.txt")}"` }],
    ] as const)
      expect(decide(input(tool, args))).toMatchObject({ decision: "allow" });
  });

  it("refuses reads outside the request, other writes, programs and other tools", () => {
    for (const [tool, args, why] of [
      ["read_file", { file_path: path.join(ROOT, "project", "train.py") }, "read_file outside"],
      ["read_file", { file_path: path.join(REQ, "..", "0002-prior", "answer.json") }, "read_file outside"],
      ["write_file", { file_path: path.join(REQ, "notes.txt"), content: "x" }, "something other than"],
      ["write_file", { file_path: path.join(ROOT, "answer.json"), content: "x" }, "something other than"],
      ["exec_command", { cmd: `python3 -c "print(1)"` }, "exec_command"],
      ["exec_command", { cmd: `cat "${path.join(ROOT, "project", "train.py")}"` }, "exec_command"],
      ["exec_command", { cmd: `cat prompt.txt > "${path.join(ROOT, "copy.txt")}"` }, "exec_command"],
      ["edit_file", { file_path: path.join(REQ, "answer.json") }, "may not use"],
      ["run_subagent", { prompt: "hi" }, "may not use"],
    ] as const) {
      const d = decide(input(tool, args));
      expect(d.decision, `${tool} ${JSON.stringify(args)}`).toBe("deny");
      expect(d.reason).toContain(why);
    }
  });

  it("refuses everything when it cannot tell the request", () => {
    const read = { file_path: path.join(REQ, "README.md") };
    const cases: [unknown, string][] = [
      [{ ...input("read_file", read), trace_path: path.join(ROOT, "missing.jsonl") }, "no Trace"],
      [input("read_file", read, traceFile({ text: null })), "no prompt"],
      [input("read_file", read, traceFile({ text: "Answer something." })), "names no request"],
      [input("read_file", read, traceFile({ workspace: null })), "no Workspace"],
      [input("read_file", read, traceFile({ workspace: path.join(ROOT, "project") })), "is not the request directory"],
      [input("read_file", read, traceFile({ text: prompt(REQ, "../answer.json") })), "not a plain file name"],
      [{ ...input("read_file", read), hook: "stop" }, "not a pre_tool_use input"],
      [input("read_file", "{not json"), "not JSON"],
      [input("read_file", "null"), "not an object"],
    ];
    for (const [inp, why] of cases) {
      const d = decide(inp);
      expect(d.decision, why).toBe("deny");
      expect(d.reason).toContain(why);
    }
  });

  it("reads the request from the first Trace part after a compaction", () => {
    const first = traceFile();
    const second = first.replace(/_001\.jsonl$/, "_002.jsonl");
    writeFileSync(second, JSON.stringify({ type: "session_meta", payload: { session_id: "s" } }) + "\n");
    expect(decide(input("read_file", { file_path: path.join(REQ, "system.txt") }, second))).toMatchObject({
      decision: "allow",
    });
  });

  it("takes the request directory and answer file from the prompt as upstream words it", () => {
    const text = readFileSync(traceFile(), "utf8");
    expect(requestOf(text)).toMatchObject({ dir: REQ, answer: "answer.json" });
  });
});

describe("guard-answerer as a hook command", () => {
  const run = (stdin: string) =>
    spawnSync(process.execPath, [GUARD], { input: stdin, encoding: "utf8", timeout: 20000 });

  it("answers one JSON object on stdout, as PenguinHarness reads it", () => {
    const ok = run(JSON.stringify(input("read_file", { file_path: path.join(REQ, "README.md") })));
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout)).toMatchObject({ decision: "allow" });
    const no = run(JSON.stringify(input("exec_command", { cmd: "rm -rf /" })));
    expect(JSON.parse(no.stdout)).toMatchObject({ decision: "deny" });
  });

  it("denies on input it cannot parse instead of failing", () => {
    const r = run("not json");
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ decision: "deny" });
  });

  it("is the one pre_tool_use command of its hook package", () => {
    const m = JSON.parse(readFileSync(MANIFEST, "utf8"));
    expect(m.name).toBe("infrarsi-answerer-guard");
    expect(m.pre_tool_use).toEqual([{ command: "guard-answerer.mjs", timeout: 20 }]);
    expect(m.stop ?? []).toEqual([]);
    expect(m.user_prompt ?? []).toEqual([]);
  });
});
