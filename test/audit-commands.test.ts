// The command rules of audit-answerer.mjs across shells and platforms. The first group are commands
// DeepSeek-V4.1-Flash answerers ran in a B-Comp run (paths shortened); the audit of 0.1.0 discarded
// three sessions over six of them although they only printed request files.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { guarded } from "./guarded.js";

const SCRIPT = path.join(
  import.meta.dirname,
  "../skills/infrarsi-rsi-toolkit/scripts/audit-answerer.mjs",
);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { audit, checkCommand, sessionEnv }: any = await import(SCRIPT);

const REQ = "/r/ws/.infrarsi/sessions/s1/requests/0004-code_review";
const VIEWER = "/r/phome/agents/infra_opt/agent_state/skills/infrarsi-rsi-toolkit/scripts/print-request.mjs";
const ok = (cmd: string, dir = REQ, env?: object) => expect(checkCommand(cmd, dir, env)).toEqual([]);
const bad = (cmd: string, re: RegExp, dir = REQ, env?: object) =>
  expect(checkCommand(cmd, dir, env).join("\n")).toMatch(re);

describe("commands answerers actually ran", () => {
  it.each([
    `cd ${REQ} && wc -c prompt.txt && wc -l prompt.txt && awk '{print length}' prompt.txt | sort -rn | head -3`,
    `node ${VIEWER} --help 2>&1 | head -40`,
    `cd ${REQ} && grep -o '.\\{0,200\\}def _document_batches.\\{0,3000\\}' prompt.txt | sed 's/\\\\n/\\n/g; s/\\\\"/"/g'`,
    `cd ${REQ} && grep -o '.\\{0,60\\}loss = model(x, y).\\{0,80\\}' prompt.txt | sed 's/\\\\n/|/g'`,
    `wc -c ${REQ}/prompt.txt ${REQ}/schema.json 2>&1`,
    `cd ${REQ} && grep -o 'log_notes\\|search\\|knobs\\|"[a-z_]*":' prompt.txt | sort | uniq -c | sort -rn | head -30`,
    `node ${VIEWER} ${REQ} prompt.txt --start 301 --lines 300`,
  ])("passes %s", (cmd) => ok(cmd));

  it("still flags a path that climbs out of the request", () => {
    bad(`grep -o "lines not shown" /r/phome/agents/infrarsi_answerer/../../../ws/x/requests/0004-code_review/prompt.txt | uniq -c`, /reads outside/);
  });
});

describe("sed and awk", () => {
  it.each([
    `sed -n '1,40p' ${REQ}/prompt.txt`,
    `sed -n -e '/def /p' -e '$p' ${REQ}/prompt.txt`,
    `sed -E 's/[[:space:]]+/ /g; 5q' ${REQ}/prompt.txt`,
    `sed 's|a|b|2;y/abc/xyz/' ${REQ}/prompt.txt`,
    `sed '/^#/d; /start/,/end/{s/x/y/;p}' ${REQ}/prompt.txt`,
    `awk -F, 'NR>5 && $2 ~ /a|b/ {print $1, length($0)}' ${REQ}/prompt.txt`,
    `awk -v n=3 'NR <= n' ${REQ}/prompt.txt`,
    `awk '{ s = s "|" $0 } END { printf "%s\\n", s }' ${REQ}/prompt.txt`,
  ])("passes %s", (cmd) => ok(cmd));

  it.each([
    [`sed -i 's/a/b/' ${REQ}/answer.json`, /sed -i/],
    [`sed -ni 'p' ${REQ}/answer.json`, /sed -i/],
    [`sed 's/a/b/w /tmp/out' ${REQ}/prompt.txt`, /writes a file/],
    [`sed 's/a/id/e' ${REQ}/prompt.txt`, /runs a command/],
    [`sed -n '1w /tmp/out' ${REQ}/prompt.txt`, /writes a file/],
    [`sed '1r /etc/passwd' ${REQ}/prompt.txt`, /reads another file/],
    [`sed '1e id' ${REQ}/prompt.txt`, /runs a command/],
    [`sed -f /tmp/script.sed ${REQ}/prompt.txt`, /script file/],
    [`sed -n 1p /p/train.py`, /reads outside/],
    [`awk '{print > "/tmp/out"}' ${REQ}/prompt.txt`, /redirected into a file/],
    [`awk '{print | "sh"}' ${REQ}/prompt.txt`, /pipes output/],
    [`awk 'BEGIN{system("id")}'`, /system/],
    [`awk 'BEGIN{while ((getline l < "/etc/passwd") > 0) print l}'`, /getline/],
    [`awk -f /tmp/prog.awk ${REQ}/prompt.txt`, /program file/],
    [`awk '{print}' /p/train.py`, /reads outside/],
  ])("flags %s", (cmd, re) => bad(cmd, re));
});

describe("operators, redirections and other programs", () => {
  it.each([
    `cat ${REQ}/prompt.txt 2>/dev/null || echo missing`,
    `cd ${REQ}\nhead -c 4000 prompt.txt\nls -la`,
    `cd ${REQ}; wc -l < prompt.txt`,
    `grep -c x ${REQ}/prompt.txt &>/dev/null; echo $?`,
    `jq -r '.messages[0].content' ${REQ}/prompt.txt | head -c 2000`,
    `jq --arg k a '.[$k]' ${REQ}/schema.json`,
    `find ${REQ} -name '*.json' -size +1k`,
    `printf '%s\\n' "a/b" | cut -d / -f 1`,
    `ls ${REQ} | grep -v answer`,
    `sort -T /tmp -t , -k 2 ${REQ}/prompt.txt`,
    `cut -d / -f 2 ${REQ}/prompt.txt | head -n 5`,
  ])("passes %s", (cmd) => ok(cmd));

  it.each([
    [`cat ${REQ}/prompt.txt > /tmp/copy`, /redirection into a file/],
    [`cat ${REQ}/prompt.txt >> ${REQ}/notes.txt`, /redirection into a file/],
    [`cat ${REQ}/prompt.txt | tee /tmp/copy`, /runs tee/],
    [`ls ${REQ} | xargs cat`, /runs xargs/],
    [`cat ${REQ}/prompt.txt &`, /background/],
    [`cat $(ls ${REQ})`, /substitution/],
    [`cat \`ls ${REQ}\``, /substitution/],
    [`diff <(cat ${REQ}/a) <(cat ${REQ}/b)`, /process substitution/],
    [`cat <<EOF\nx\nEOF`, /heredoc/],
    [`LC_ALL=C sort ${REQ}/prompt.txt`, /sets LC_ALL/],
    [`find ${REQ} -name x -delete`, /-delete/],
    [`find ${REQ} -exec cat {} \\;`, /-exec/],
    [`find /p -name '*.py'`, /reads outside/],
    [`jq . /p/infrarsi.yaml`, /reads outside/],
    [`curl -s https://example.com`, /runs curl/],
    [`python3 -c "print(1)"`, /runs python3/],
    [`echo "unterminated`, /unterminated/],
    [`sort -T /tmp /p/train.py`, /reads outside/],
  ])("flags %s", (cmd, re) => bad(cmd, re));
});

describe("Windows", () => {
  const WREQ = "C:\\Users\\u\\proj\\.infrarsi\\sessions\\s1\\requests\\0004-code_review";
  const bash = { platform: "win32", shell: "bash" };
  const pwsh = { platform: "win32", shell: "pwsh" };
  const cmd = { platform: "win32", shell: "cmd" };
  const WVIEWER = "C:\\Users\\u\\.penguin\\agents\\a\\agent_state\\skills\\infrarsi-rsi-toolkit\\scripts\\print-request.mjs";

  it("reads drive, forward-slash and MSYS paths in Git Bash", () => {
    ok(`cat "${WREQ}\\prompt.txt"`, WREQ, bash);
    ok(`head -c 100 C:/Users/u/proj/.infrarsi/sessions/s1/requests/0004-code_review/prompt.txt`, WREQ, bash);
    ok(`cd /c/Users/u/proj/.infrarsi/sessions/s1/requests/0004-code_review && wc -l prompt.txt`, WREQ, bash);
    ok(`node "${WVIEWER}" "${WREQ}" prompt.txt --start 1 --lines 200`, WREQ, bash);
    bad(`cat /c/Users/u/proj/train.py`, /reads outside/, WREQ, bash);
    bad(`cat "C:\\Users\\u\\proj\\train.py"`, /reads outside/, WREQ, bash);
  });

  it.each([
    `Get-Content "${WREQ}\\prompt.txt" -TotalCount 50`,
    `gc ${WREQ}\\prompt.txt | Select-Object -First 20`,
    `Select-String -Pattern 'def step' -Path ${WREQ}\\prompt.txt`,
    `Set-Location ${WREQ}; Get-Content prompt.txt | Where-Object { $_ -match 'loss' } | Measure-Object`,
    `Get-ChildItem ${WREQ} 2>$null`,
    `node "${WVIEWER}" "${WREQ}" prompt.txt --start 1 --lines 200`,
  ])("passes PowerShell %s", (line) => ok(line, WREQ, pwsh));

  it.each([
    [`Get-Content ${WREQ}\\prompt.txt | Out-File C:\\tmp\\x.txt`, /Out-File/],
    [`Set-Content ${WREQ}\\answer.json '{}'`, /Set-Content/],
    [`Get-Content ${WREQ}\\prompt.txt > C:\\tmp\\x.txt`, /redirection into a file/],
    [`& python -c 1`, /call operator/],
    [`Get-Content $(Get-ChildItem C:\\)`, /subexpression/],
    [`Invoke-Expression 'id'`, /Invoke-Expression/],
    [`gc ${WREQ}\\prompt.txt | ForEach-Object { [IO.File]::AppendAllText('C:\\x', $_) }`, /script block/],
    [`Get-Content C:\\Users\\u\\proj\\train.py`, /reads outside/],
  ])("flags PowerShell %s", (line, re) => bad(line, re, WREQ, pwsh));

  it("knows a few cmd.exe readers", () => {
    ok(`type "${WREQ}\\prompt.txt" | findstr /n loss`, WREQ, cmd);
    ok(`cd /d ${WREQ} && more < prompt.txt`, WREQ, cmd);
    bad(`copy ${WREQ}\\prompt.txt C:\\tmp`, /runs copy/, WREQ, cmd);
    bad(`type ${WREQ}\\prompt.txt > C:\\tmp\\x`, /redirection into a file/, WREQ, cmd);
  });
});

describe("the session's environment", () => {
  const meta = (platform: string, shell: string) =>
    JSON.stringify({
      type: "session_meta",
      payload: { system_prompt: `# Environment\n- Platform: ${platform}\n- OS Version: x\n- Shell: ${shell}\n` },
    });

  it("reads the platform and shell from the Trace, and defaults to this machine with bash", () => {
    expect(sessionEnv(meta("win32", "pwsh"))).toEqual({ platform: "win32", shell: "pwsh" });
    expect(sessionEnv("{}")).toEqual({ platform: process.platform, shell: "bash" });
  });

  it("keeps a request directory without a drive as it is on Windows (no MSYS reading of /p/)", () => {
    const lines = [
      meta("win32", "bash"),
      JSON.stringify({ payload: { type: "tool_list_ready", tools: [{ name: "read_file" }, { name: "write_file" }, { name: "exec_command" }] } }),
      JSON.stringify({ payload: { type: "tool_call", name: "exec_command", arguments: JSON.stringify({ cmd: `cd ${REQ} && head -c 100 prompt.txt && cat ${REQ}/schema.json 2>/dev/null` }) } }),
    ];
    expect(audit(guarded(lines.join("\n"), REQ), REQ)).toMatchObject({ ok: true, platform: "win32", violations: [] });
  });

  it("audits a PowerShell session by PowerShell rules", () => {
    const WREQ = "C:\\w\\.infrarsi\\requests\\0001-prior";
    const lines = [
      meta("win32", "pwsh"),
      JSON.stringify({ payload: { type: "tool_list_ready", tools: [{ name: "read_file" }, { name: "write_file" }, { name: "exec_command" }] } }),
      JSON.stringify({ payload: { type: "tool_call", name: "exec_command", arguments: JSON.stringify({ cmd: `Get-Content ${WREQ}\\prompt.txt -TotalCount 5` }) } }),
      JSON.stringify({ payload: { type: "tool_call", name: "write_file", arguments: JSON.stringify({ file_path: `${WREQ}\\answer.json` }) } }),
    ];
    const res = audit(guarded(lines.join("\n"), WREQ), WREQ);
    expect(res).toMatchObject({ ok: true, shell: "pwsh", platform: "win32", violations: [] });
  });
});

describe("model requests the harness retried", () => {
  const T = (x: object) => JSON.stringify(x);
  const head = [
    T({ payload: { type: "tool_list_ready", tools: [{ name: "read_file" }, { name: "write_file" }, { name: "exec_command" }] } }),
  ];
  const call = (name: string, args: string) => T({ payload: { type: "tool_call", name, arguments: args } });
  const answer = JSON.stringify({ file_path: `${REQ}/answer.json`, content: "{}" });

  it("does not check the calls of a request whose stream dropped, and counts them", () => {
    const lines = [
      ...head,
      T({ payload: { type: "request_begin" } }),
      call("write_file", answer.slice(0, 60)), // cut off mid-way by the dropped stream
      T({ payload: { type: "request_end", status: "retryable", error_code: "network" } }),
      T({ payload: { type: "request_begin" } }),
      call("write_file", answer),
      T({ payload: { type: "request_end", status: "completed" } }),
    ];
    expect(audit(guarded(lines.join("\n"), REQ), REQ)).toMatchObject({ ok: true, calls: 1, discarded_calls: 1, violations: [] });
  });

  it("still checks every call of a completed request, and of a request with no end", () => {
    const lines = [
      ...head,
      T({ payload: { type: "request_begin" } }),
      call("write_file", answer.slice(0, 60)),
      T({ payload: { type: "request_end", status: "completed" } }),
      T({ payload: { type: "request_begin" } }),
      call("exec_command", JSON.stringify({ cmd: "python3 -c 1" })),
    ];
    const res = audit(guarded(lines.join("\n"), REQ), REQ);
    expect(res.ok).toBe(false);
    expect(res.violations.join("\n")).toMatch(/not JSON[\s\S]*runs python3/);
    expect(res.discarded_calls).toBe(0);
  });
});
