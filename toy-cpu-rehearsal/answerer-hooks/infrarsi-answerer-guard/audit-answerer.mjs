#!/usr/bin/env node
// Audit one InfraRSI answerer session before its answer is handed in.
//
//   node audit-answerer.mjs --traces <answerer traces dir> <request dir> [answer file name]
//   node audit-answerer.mjs <answerer Trace .jsonl> <request dir> [answer file name]
//
// With --traces it finds the session itself: the newest session in that directory (its dated
// subdirectories included) whose first prompt names the request directory, all its Trace parts
// joined in order. The result then also carries `session` and `trace_files`.
//
// It reads the Trace the harness wrote for the answerer's session and checks what the session
// actually did, not what it was told: the tools it was given, and every tool call it made.
//   - tools: only read_file, write_file and exec_command were offered;
//   - read_file: every path is inside the request directory (or is the toolkit's viewer script);
//   - write_file: the only path written is the answer file in that directory;
//   - exec_command: every command only prints request files, parsed in the session's own shell
//     (bash/zsh/sh, PowerShell or cmd, from the Trace's environment block) with the session's path
//     rules (Windows drive and MSYS paths included): print-only filters, sed and awk in forms that
//     cannot write or run anything, find without -exec/-delete, and the toolkit's print-request.mjs
//     viewer, piped and chained, after a cd that stays inside; stderr may be discarded or merged.
//     No other program, substitution, heredoc, background job or redirection into a file.
// It prints one JSON object: {ok, tools, calls, discarded_calls, tokens, violations, shell, platform,
// scripts_sha256}; exit code 1
// when not ok. scripts_sha256 holds the SHA-256 of this script and of print-request.mjs as they
// are on disk, so a run can show that the audit and the viewer stayed the toolkit's own.
// `tokens` is the session's total from its last token_usage event (for `--tokens`), or null.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOWED_TOOLS = ["read_file", "write_file", "exec_command"];

// The toolkit's own read-only request viewer, the one program besides the filters an answerer may run.
const VIEWER = /(^|[\\/])infrarsi-rsi-toolkit[\\/]scripts[\\/]print-request\.mjs$/;

// ---------------------------------------------------------------------------------------------
// The session's platform and shell
// ---------------------------------------------------------------------------------------------

/**
 * The platform and shell the answerer's commands ran in, from the `# Environment` block of the
 * session's system prompt (`- Platform: win32`, `- Shell: bash`). PenguinHarness runs commands in
 * bash wherever one exists (on Windows, Git Bash or its bundled MinGit bash) and falls back to
 * PowerShell, or to cmd when PENGUIN_SHELL says so. Unknown values fall back to this process's
 * platform and to bash.
 */
export function sessionEnv(traceText) {
  const platform = /- Platform: (\w+)/.exec(traceText)?.[1] ?? process.platform;
  const shell = (/- Shell: ([\w.-]+)/.exec(traceText)?.[1] ?? "bash").toLowerCase();
  return { platform, shell };
}

function shellFamily(shell) {
  if (/^(pwsh|powershell)/.test(shell)) return "powershell";
  if (/^cmd/.test(shell)) return "cmd";
  return "posix";
}

// ---------------------------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------------------------

/** Path helpers for the session's platform; on Windows, MSYS paths (/c/x) are drive paths (c:/x). */
function pathsFor(dir, env) {
  const win = env.platform === "win32";
  const p = win ? path.win32 : path.posix;
  const drive = win && /^[a-zA-Z]:[\\/]/.test(dir);
  const native = (a) => (drive && /^\/[a-zA-Z](\/|$)/.test(a) ? `${a[1]}:${a.slice(2) || "/"}` : a);
  const resolve = (base, a) => p.resolve(base, native(a));
  const inside = (a, base = dir) => {
    const rel = p.relative(p.resolve(dir), resolve(base, a));
    return rel === "" || (!rel.startsWith("..") && !p.isAbsolute(rel));
  };
  return { resolve, inside, win };
}

function inside(dir, file, env = { platform: process.platform }) {
  return pathsFor(dir, env).inside(file);
}

const NULL_DEVICES = new Set(["/dev/null", "nul", "NUL", "$null"]);

/** An argument that names a file: it has a path separator, or the extension of a request file. */
function looksLikePath(a) {
  if (a === "-" || a === "/" || a === "\\") return false;
  return /[\\/]/.test(a) || /\.(txt|json|md|jsonl|yaml|yml|toml|py|log)$/i.test(a) || a === "." || a === "..";
}

// ---------------------------------------------------------------------------------------------
// POSIX shells (bash, zsh, sh)
// ---------------------------------------------------------------------------------------------

/**
 * Split a POSIX shell command line into words and operators the way the shell does: single
 * quotes are literal, double quotes keep `\` escapes for `$ \` " \`, a backslash outside quotes
 * escapes the next character, and `#` at the start of a word starts a comment. Command and
 * process substitution are reported, not expanded.
 *   tokens: {t: "w", v} words, {t: "op", v} for `| || && ; & \n`, {t: "redir", op, fd, target}
 */
export function tokenizePosix(cmd) {
  const tokens = [];
  const problems = [];
  let word = null;
  const push = () => {
    if (word !== null) tokens.push({ t: "w", v: word });
    word = null;
  };
  const add = (c) => {
    word = (word ?? "") + c;
  };
  let i = 0;
  const n = cmd.length;
  while (i < n) {
    const c = cmd[i];
    if (c === " " || c === "\t" || c === "\r") {
      push();
      i += 1;
    } else if (c === "\n") {
      push();
      tokens.push({ t: "op", v: "\n" });
      i += 1;
    } else if (c === "#" && word === null) {
      while (i < n && cmd[i] !== "\n") i += 1;
    } else if (c === "'") {
      const j = cmd.indexOf("'", i + 1);
      if (j < 0) {
        problems.push("an unterminated single quote");
        break;
      }
      add(cmd.slice(i + 1, j));
      i = j + 1;
    } else if (c === '"') {
      let j = i + 1;
      let buf = "";
      for (; j < n && cmd[j] !== '"'; j++) {
        if (cmd[j] === "\\" && j + 1 < n && '$`"\\\n'.includes(cmd[j + 1])) {
          buf += cmd[j + 1];
          j += 1;
        } else if (cmd[j] === "`" || (cmd[j] === "$" && cmd[j + 1] === "(")) {
          problems.push("a command substitution");
          buf += cmd[j];
        } else buf += cmd[j];
      }
      if (j >= n) {
        problems.push("an unterminated double quote");
        break;
      }
      add(buf);
      i = j + 1;
    } else if (c === "\\") {
      if (cmd[i + 1] === "\n") i += 2;
      else {
        add(cmd[i + 1] ?? "");
        i += 2;
      }
    } else if (c === "`" || (c === "$" && cmd[i + 1] === "(")) {
      problems.push("a command substitution");
      add(c);
      i += 1;
    } else if ((c === "<" || c === ">") && cmd[i + 1] === "(") {
      problems.push("a process substitution");
      i += 2;
    } else if (c === "|" || c === "&" || c === ";") {
      push();
      const two = cmd.slice(i, i + 2);
      if (two === "||" || two === "&&") {
        tokens.push({ t: "op", v: two });
        i += 2;
      } else if (c === "&" && cmd[i + 1] === ">") {
        // &> and &>>: stdout and stderr together
        const op = cmd[i + 2] === ">" ? ">>" : ">";
        i += 1 + op.length;
        tokens.push({ t: "redir", op, fd: "&", target: null });
      } else if (c === "|" && cmd[i + 1] === "&") {
        tokens.push({ t: "op", v: "|" }); // |& pipes stderr too
        i += 2;
      } else {
        tokens.push({ t: "op", v: c });
        i += 1;
      }
    } else if (c === "<" || c === ">") {
      // an fd number written right before the operator belongs to it (2>, 1>&2)
      let fd = "";
      if (word !== null && /^\d+$/.test(word)) {
        fd = word;
        word = null;
      }
      push();
      let op = c;
      if (c === "<" && cmd.startsWith("<<<", i)) op = "<<<";
      else if (c === "<" && cmd[i + 1] === "<") op = "<<";
      else if (c === ">" && cmd[i + 1] === ">") op = ">>";
      else if (cmd[i + 1] === "&") op = `${c}&`;
      else if (c === ">" && cmd[i + 1] === "|") op = ">|";
      i += op.length;
      tokens.push({ t: "redir", op, fd, target: null });
    } else {
      add(c);
      i += 1;
    }
  }
  push();
  // a redirection takes the next word as its target
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const tk = tokens[k];
    if (tk.t === "redir") {
      const next = tokens[k + 1];
      if (next?.t === "w") {
        tk.target = next.v;
        k += 1;
      }
    }
    out.push(tk);
  }
  return { tokens: out, problems };
}

/** Problems with one redirection: only discarding output (2>/dev/null, &>/dev/null), merging
 *  streams (2>&1, >&2) and reading a request file (< file) pass. */
function checkRedirect(r, P, cwd) {
  if (r.op === "<<") return ["a heredoc"];
  if (r.op === "<<<") return []; // a here-string feeds text, no file
  if (r.target === null) return ["a redirection without a target"];
  if (r.op === ">&" || r.op === "<&") {
    return /^\d$|^-$/.test(r.target) ? [] : [`a redirection into a file: ${r.target}`];
  }
  if (r.op === "<") {
    return P.inside(r.target, cwd) ? [] : [`reads outside the request directory: ${r.target}`];
  }
  return NULL_DEVICES.has(r.target) ? [] : [`a redirection into a file: ${r.target}`];
}

// Filters that only print. Each entry says which arguments are not file names (patterns, text).
const POSIX_PRINTERS = new Set([
  "cat", "tac", "head", "tail", "cut", "fold", "wc", "nl", "ls", "stat", "file", "column", "rev",
  "od", "xxd", "hexdump", "md5sum", "sha1sum", "sha256sum", "tr", "basename", "dirname", "true",
  "echo", "printf", "grep", "egrep", "fgrep", "sort", "uniq", "jq", "sed", "awk", "gawk", "mawk",
  "nawk", "find", "pwd",
]);
const TEXT_ONLY = new Set(["echo", "printf", "basename", "dirname", "tr", "true", "pwd"]);
// Short options that take the next word as their value (sort -T DIR, cut -d /, head -n 5): not file names.
const VALUE_OPTIONS = {
  sort: "kTtS", cut: "dfcb", head: "nc", tail: "nc", fold: "w", nl: "wsvbil", column: "sctoN",
  od: "NjtAw", xxd: "lscgo", hexdump: "nsCe", stat: "cf", ls: "IwT", wc: "", cat: "",
};

/** The operands of a command: its arguments without options and without the values options take. */
function operands(name, args) {
  const takes = VALUE_OPTIONS[name] ?? "";
  const out = [];
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    if (a === "-" || !a.startsWith("-")) out.push(a);
    else if (/^-[a-zA-Z]$/.test(a) && takes.includes(a[1])) k += 1;
  }
  return out;
}

/** Problems with a sed script, or [] when it only prints: no w/W/r/R/e commands, no w or e flag on s. */
export function checkSedScript(script) {
  const problems = [];
  const n = script.length;
  let i = 0;
  const readDelimited = (delim) => {
    // from i (just after the opening delimiter) to the next unescaped delimiter; returns false at the end
    while (i < n && script[i] !== delim) {
      if (script[i] === "\\") i += 1;
      if (script[i] === "\n" && delim !== "\n") return false;
      i += 1;
    }
    if (i >= n) return false;
    i += 1;
    return true;
  };
  const skipAddress = () => {
    const one = () => {
      if (/\d/.test(script[i] ?? "")) {
        while (/\d/.test(script[i] ?? "")) i += 1;
        if (script[i] === "~") {
          i += 1;
          while (/\d/.test(script[i] ?? "")) i += 1;
        }
      } else if (script[i] === "$") i += 1;
      else if (script[i] === "/") {
        i += 1;
        if (!readDelimited("/")) problems.push("an unterminated sed address");
        while (/[IM]/.test(script[i] ?? "")) i += 1;
      } else if (script[i] === "\\" && i + 1 < n) {
        const d = script[i + 1];
        i += 2;
        if (!readDelimited(d)) problems.push("an unterminated sed address");
      } else return false;
      return true;
    };
    if (!one()) return;
    while (script[i] === " ") i += 1;
    if (script[i] === ",") {
      i += 1;
      while (script[i] === " ") i += 1;
      if (script[i] === "+" || script[i] === "~") {
        i += 1;
        while (/\d/.test(script[i] ?? "")) i += 1;
      } else if (!one()) problems.push("a sed address range without an end");
    }
  };
  while (i < n && problems.length === 0) {
    while (i < n && " \t\n;{}".includes(script[i])) i += 1;
    if (i >= n) break;
    skipAddress();
    while (script[i] === " " || script[i] === "!") i += 1;
    const c = script[i];
    if (c === undefined) break;
    i += 1;
    if ("pPlnNdDgGhHxz=F".includes(c)) {
      while (/\d/.test(script[i] ?? "")) i += 1; // l 70
    } else if ("qQ".includes(c)) {
      while (/[\d ]/.test(script[i] ?? "")) i += 1;
    } else if (c === "{" || c === "}") {
      // block braces
    } else if (c === ":" || "btT".includes(c)) {
      while (i < n && script[i] !== ";" && script[i] !== "\n" && script[i] !== "}") i += 1;
    } else if ("aic".includes(c)) {
      while (i < n && script[i] !== "\n") i += 1; // the text goes to the output
    } else if (c === "s" || c === "y") {
      const delim = script[i];
      if (delim === undefined || delim === "\n" || delim === "\\") {
        problems.push(`a sed ${c} command without a delimiter`);
        break;
      }
      i += 1;
      if (!readDelimited(delim) || !readDelimited(delim)) {
        problems.push(`an unterminated sed ${c} command`);
        break;
      }
      if (c === "s") {
        const flags = /^[gpiImMe\dw]*/.exec(script.slice(i))[0];
        i += flags.length;
        if (flags.includes("w")) problems.push("sed s///w writes a file");
        if (flags.includes("e")) problems.push("sed s///e runs a command");
      }
    } else if ("wW".includes(c)) {
      problems.push(`sed ${c} writes a file`);
    } else if ("rR".includes(c)) {
      problems.push(`sed ${c} reads another file`);
    } else if (c === "e") {
      problems.push("sed e runs a command");
    } else {
      problems.push(`sed command ${c}, which this audit does not know`);
    }
  }
  return problems;
}

/** Problems with an awk program, or [] when it only prints: no system(), getline, pipe, output
 *  redirection or extension loading. String and regex literals are not searched. */
export function checkAwkProgram(program) {
  // blank out "strings" and /regexes/ (a / where an operand may start opens one)
  let code = "";
  let prev = "";
  for (let i = 0; i < program.length; i++) {
    const c = program[i];
    if (c === '"') {
      let j = i + 1;
      while (j < program.length && program[j] !== '"') j += program[j] === "\\" ? 2 : 1;
      code += '""';
      i = j;
    } else if (c === "/" && (prev === "" || /[(,~!{};&|?:\n=]/.test(prev))) {
      let j = i + 1;
      while (j < program.length && program[j] !== "/" && program[j] !== "\n")
        j += program[j] === "\\" ? 2 : 1;
      code += "//";
      i = j;
    } else {
      code += c;
    }
    if (!/\s/.test(c)) prev = code[code.length - 1];
  }
  const problems = [];
  if (/\bsystem\s*\(/.test(code)) problems.push("awk system() runs a command");
  if (/\bgetline\b/.test(code)) problems.push("awk getline reads another file or command");
  if (/@\s*(include|load|namespace)\b/.test(code)) problems.push("awk loads code");
  if (/(^|[^|])\|(?!\|)/.test(code)) problems.push("awk pipes output into a command");
  if (/\bprintf?\b[^;{}\n]*>/.test(code)) problems.push("awk print redirected into a file");
  return problems;
}

/** Problems with one simple command (program and arguments) of a POSIX shell line. */
function checkPosixProgram(prog, args, P, cwd, dir) {
  const problems = [];
  if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(prog)) return [`sets ${prog.split("=")[0]} for a command`];
  const name = prog.replace(/^.*[\\/]/, "").replace(/\.exe$/i, "");
  if (name === "node") {
    if (VIEWER.test(args[0] ?? "") && args.length === 2 && /^(--help|-h)$/.test(args[1])) return [];
    return checkViewer(args, P, cwd);
  }
  if (!POSIX_PRINTERS.has(name)) return [`runs ${prog}, which is not a print-only filter`];
  let files = operands(name, args);
  if (TEXT_ONLY.has(name)) files = [];
  if (name === "sort" && args.some((a) => /^-[a-zA-Z]*o/.test(a) || a.startsWith("--output")))
    problems.push("sort writing a file (-o/--output)");
  if (name === "uniq" && files.length > 1) problems.push("uniq with an output file");
  if (/grep$/.test(name)) {
    // the first operand is the pattern unless -e/-f gave it
    const given = args.some((a, k) => /^-[a-zA-Z]*[ef]$/.test(a) || /^--(regexp|file)=/.test(a) || (k > 0 && /^-[a-zA-Z]*[ef]$/.test(args[k - 1])));
    const ops = [];
    for (let k = 0; k < args.length; k++) {
      const a = args[k];
      if (/^-[a-zA-Z]*[efmABCd]$/.test(a) || /^--(regexp|file|max-count|context|after-context|before-context)$/.test(a)) {
        if (/[f]$/.test(a)) ops.push(args[k + 1] ?? ""); // a pattern file is read
        k += 1;
      } else if (!a.startsWith("-")) ops.push(a);
    }
    files = given ? ops : ops.slice(1);
  }
  if (name === "jq") {
    const ops = [];
    for (let k = 0; k < args.length; k++) {
      const a = args[k];
      if (/^--(arg|argjson)$/.test(a)) k += 2;
      else if (/^--(slurpfile|rawfile)$/.test(a)) {
        ops.push(args[k + 2] ?? "");
        k += 2;
      } else if (/^(-f|--from-file)$/.test(a)) {
        ops.push(args[k + 1] ?? "");
        k += 1;
      } else if (/^--(indent|tab|seq)$/.test(a)) k += a === "--indent" ? 1 : 0;
      else if (!a.startsWith("-")) ops.push(a);
    }
    files = args.some((a) => /^(-f|--from-file)$/.test(a)) ? ops : ops.slice(1);
  }
  if (name === "sed") {
    const scripts = [];
    const ops = [];
    for (let k = 0; k < args.length; k++) {
      const a = args[k];
      if (/^(-i|--in-place)/.test(a) || /^-[a-zA-Z]*i/.test(a)) problems.push("sed -i edits a file");
      else if (/^(-f|--file)/.test(a)) problems.push("sed -f runs a script file");
      else if (a === "-e" || a === "--expression") {
        scripts.push(args[k + 1] ?? "");
        k += 1;
      } else if (a.startsWith("--expression=")) scripts.push(a.slice(13));
      else if (/^-l$/.test(a)) k += 1;
      else if (!a.startsWith("-") || a === "-") ops.push(a);
    }
    if (scripts.length === 0) scripts.push(ops.shift() ?? "");
    for (const sc of scripts) problems.push(...checkSedScript(sc));
    files = ops;
  }
  if (["awk", "gawk", "mawk", "nawk"].includes(name)) {
    const ops = [];
    let program = null;
    for (let k = 0; k < args.length; k++) {
      const a = args[k];
      if (/^(-f|--file|-i|--include|-l|--load|-E|--exec)$/.test(a) || /^-[fiE]./.test(a))
        problems.push(`awk ${a} loads a program file`);
      else if (/^(-o|--pretty-print|-p|--profile|-d|--dump-variables)/.test(a))
        problems.push(`awk ${a} writes a file`);
      else if (a === "-F" || a === "-v") k += 1;
      else if (/^-[Fv]./.test(a) || a === "--") continue;
      else if (program === null) program = a;
      else if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) ops.push(a); // var=value operands are not files
    }
    problems.push(...checkAwkProgram(program ?? ""));
    files = ops;
  }
  if (name === "find") {
    const forbidden = args.filter((a) => /^-(delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)$/.test(a));
    for (const a of forbidden) problems.push(`find ${a} changes files or runs commands`);
    const start = [];
    for (const a of args) {
      if (a.startsWith("-") || a === "(" || a === "!" || a === ")") break;
      start.push(a);
    }
    files = start.length > 0 ? start : ["."];
  }
  for (const f of files) {
    if (f === "-" || !(looksLikePath(f) || name === "find" || name === "ls" || name === "cat")) continue;
    if (!P.inside(f, cwd)) problems.push(`reads outside the request directory: ${f}`);
  }
  return problems;
}

/** Problems with `node <toolkit>/scripts/print-request.mjs <request dir> [file] [--start N] [--lines M]`. */
function checkViewer(args, P, cwd) {
  const [script, ...rest] = args;
  if (!VIEWER.test(script ?? ""))
    return [`runs node ${script ?? ""}, which is not the toolkit's print-request.mjs`];
  const problems = [];
  const plain = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--start" || rest[i] === "--lines") {
      if (!/^\d+$/.test(rest[i + 1] ?? "")) problems.push(`print-request.mjs ${rest[i]} needs a number`);
      i += 1;
    } else if (rest[i].startsWith("-")) {
      problems.push(`print-request.mjs takes no option ${rest[i]}`);
    } else plain.push(rest[i]);
  }
  if (plain.length === 0 || plain.length > 2)
    return [...problems, "print-request.mjs takes the request directory and at most one file name"];
  const target = P.resolve(cwd, plain[0]);
  if (!P.inside(target)) problems.push(`print-request.mjs outside the request directory: ${plain[0]}`);
  if (plain[1] !== undefined && !P.inside(P.resolve(target, plain[1])))
    problems.push(`print-request.mjs reads outside the request directory: ${plain[1]}`);
  return problems;
}

function checkPosixCommand(cmd, dir, env) {
  const P = pathsFor(dir, env);
  const { tokens, problems } = tokenizePosix(cmd);
  let cwd = P.resolve(dir, ".");
  // simple commands, separated by control operators and pipes
  let words = [];
  let redirs = [];
  const flush = () => {
    if (words.length === 0) {
      if (redirs.length > 0) problems.push("a redirection with no command");
      redirs = [];
      return;
    }
    const [prog, ...args] = words;
    for (const r of redirs) problems.push(...checkRedirect(r, P, cwd));
    if (prog === "cd" || prog === "pushd") {
      const target = args[0] ?? "";
      if (args.length !== 1 || !P.inside(target, cwd)) problems.push(`cd outside the request directory: ${target}`);
      else cwd = P.resolve(cwd, target);
    } else problems.push(...checkPosixProgram(prog, args, P, cwd, dir));
    words = [];
    redirs = [];
  };
  for (const tk of tokens) {
    if (tk.t === "w") words.push(tk.v);
    else if (tk.t === "redir") redirs.push(tk);
    else {
      if (tk.v === "&") problems.push("a command run in the background (&)");
      flush();
    }
  }
  flush();
  if (tokens.every((tk) => tk.t !== "w")) problems.push("empty command");
  return problems;
}

// ---------------------------------------------------------------------------------------------
// PowerShell (pwsh, powershell)
// ---------------------------------------------------------------------------------------------

const PS_PRINTERS = new Map(
  Object.entries({
    "get-content": "files", gc: "files", type: "files", cat: "files",
    "select-string": "pattern", sls: "pattern",
    "get-childitem": "files", gci: "files", ls: "files", dir: "files",
    "get-item": "files", gi: "files", "test-path": "files", "resolve-path": "files",
    "select-object": "none", select: "none", "measure-object": "none", measure: "none",
    "sort-object": "none", sort: "none", "get-unique": "none", gu: "none",
    "format-table": "none", ft: "none", "format-list": "none", fl: "none",
    "out-string": "none", "out-host": "none", "out-null": "none",
    "convertfrom-json": "none", "convertto-json": "none",
    "where-object": "none", where: "none", "?": "none", "foreach-object": "none", foreach: "none", "%": "none",
    "write-output": "text", echo: "text", write: "text", "write-host": "text",
    "get-location": "none", pwd: "none",
  }),
);
const PS_CD = new Set(["set-location", "cd", "sl", "chdir", "push-location", "pushd"]);

/** Split a PowerShell line: '…' literal ('' escapes a quote), "…" with ` escapes, and the
 *  operators | ; && || and redirections. $( ) and @( ) subexpressions, & and . calls are reported. */
function tokenizePowerShell(cmd) {
  const tokens = [];
  const problems = [];
  let word = null;
  let block = 0;
  const push = () => {
    if (word !== null) tokens.push({ t: "w", v: word });
    word = null;
  };
  const add = (c) => {
    word = (word ?? "") + c;
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (block > 0) {
      // a script block ({ $_ -match 'x' }): kept as one word, checked as a whole below
      if (c === "{") block += 1;
      if (c === "}") block -= 1;
      add(c);
      if (block === 0) push();
      continue;
    }
    if (c === " " || c === "\t" || c === "\r") push();
    else if (c === "\n" || c === ";") {
      push();
      tokens.push({ t: "op", v: ";" });
    } else if (c === "'") {
      let j = i + 1;
      let buf = "";
      for (; j < cmd.length; j++) {
        if (cmd[j] === "'" && cmd[j + 1] === "'") {
          buf += "'";
          j += 1;
        } else if (cmd[j] === "'") break;
        else buf += cmd[j];
      }
      add(buf);
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      let buf = "";
      for (; j < cmd.length && cmd[j] !== '"'; j++) {
        if (cmd[j] === "`") {
          buf += cmd[j + 1] ?? "";
          j += 1;
        } else {
          if (cmd[j] === "$" && cmd[j + 1] === "(") problems.push("a subexpression $( )");
          buf += cmd[j];
        }
      }
      add(buf);
      i = j;
    } else if (c === "`") {
      add(cmd[i + 1] ?? "");
      i += 1;
    } else if ((c === "$" || c === "@") && cmd[i + 1] === "(") {
      problems.push("a subexpression $( ) or @( )");
      add(c);
    } else if (c === "{") {
      push();
      block = 1;
      add(c);
    } else if (c === "|" || c === "&") {
      push();
      if (cmd[i + 1] === c) {
        tokens.push({ t: "op", v: c + c });
        i += 1;
      } else if (c === "|") tokens.push({ t: "op", v: "|" });
      else problems.push("the call operator &");
    } else if (c === ">" || (c === "<" && word === null)) {
      let fd = "";
      if (word !== null && /^(\d|\*)$/.test(word)) {
        fd = word;
        word = null;
      }
      push();
      let op = c;
      if (cmd[i + 1] === ">") op = ">>";
      if (cmd[i + 1] === "&") op = ">&";
      i += op.length - 1;
      let target = null;
      if (op === ">&") {
        target = cmd[i + 1] ?? "";
        i += 1;
      }
      tokens.push({ t: "redir", op, fd, target });
    } else add(c);
  }
  push();
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const tk = tokens[k];
    if (tk.t === "redir" && tk.target === null && tokens[k + 1]?.t === "w") {
      tk.target = tokens[k + 1].v;
      k += 1;
    }
    out.push(tk);
  }
  return { tokens: out, problems };
}

/** A script block may only test and print: no command, .NET call, assignment or redirection. */
function checkPsBlock(b) {
  const inner = b.slice(1, -1);
  if (/::|\[[\w.]+\]|\b[A-Za-z]+-[A-Za-z]+\b|[;|&>]|\$\(|\$\w+\s*=[^=]|\binvoke|\biex\b/i.test(inner.replace(/'[^']*'|"[^"]*"/g, "''").replace(/-(match|notmatch|like|notlike|eq|ne|gt|ge|lt|le|contains|notcontains|in|notin|replace|split|join|and|or|not|is|isnot)\b/gi, "")))
    return [`a script block that does more than test or print: ${b.slice(0, 80)}`];
  return [];
}

function checkPowerShellCommand(cmd, dir, env) {
  const P = pathsFor(dir, env);
  const { tokens, problems } = tokenizePowerShell(cmd);
  let cwd = P.resolve(dir, ".");
  let words = [];
  let redirs = [];
  const flush = () => {
    if (words.length === 0) return;
    const [prog, ...args] = words;
    const name = prog.toLowerCase();
    for (const r of redirs) {
      if (r.op === ">&") {
        if (!/^\d$/.test(r.target ?? "")) problems.push(`a redirection into a file: ${r.target}`);
      } else if (!NULL_DEVICES.has(r.target ?? "")) problems.push(`a redirection into a file: ${r.target}`);
    }
    if (PS_CD.has(name)) {
      const target = args.find((a) => !a.startsWith("-")) ?? "";
      if (!P.inside(target, cwd)) problems.push(`cd outside the request directory: ${target}`);
      else cwd = P.resolve(cwd, target);
    } else if (name === "node") {
      problems.push(...checkViewer(args, P, cwd));
    } else if (!PS_PRINTERS.has(name)) {
      problems.push(`runs ${prog}, which is not a print-only command`);
    } else {
      const kind = PS_PRINTERS.get(name);
      let operands = [];
      for (let k = 0; k < args.length; k++) {
        const a = args[k];
        if (a.startsWith("{")) problems.push(...checkPsBlock(a));
        else if (/^-(path|literalpath|lp)$/i.test(a)) {
          operands.push(args[k + 1] ?? "");
          k += 1;
        } else if (/^-(pattern|first|last|skip|head|tail|totalcount|context|encoding|property|filter|include|exclude|depth|index|expandproperty|delimiter|raw)$/i.test(a)) {
          k += /^-raw$/i.test(a) ? 0 : 1;
        } else if (!a.startsWith("-")) operands.push(a);
      }
      if (kind === "pattern" && !args.some((a) => /^-pattern$/i.test(a))) operands = operands.slice(1);
      if (kind === "none" || kind === "text") operands = operands.filter((a) => kind !== "text" && looksLikePath(a));
      for (const f of operands)
        if ((looksLikePath(f) || kind === "files") && !P.inside(f, cwd))
          problems.push(`reads outside the request directory: ${f}`);
    }
    words = [];
    redirs = [];
  };
  for (const tk of tokens) {
    if (tk.t === "w") words.push(tk.v);
    else if (tk.t === "redir") redirs.push(tk);
    else flush();
  }
  flush();
  if (tokens.every((tk) => tk.t !== "w")) problems.push("empty command");
  return problems;
}

// ---------------------------------------------------------------------------------------------
// cmd.exe (only when PENGUIN_SHELL names it)
// ---------------------------------------------------------------------------------------------

const CMD_PRINTERS = new Set(["type", "more", "findstr", "find", "dir", "echo"]);

function checkCmdCommand(cmd, dir, env) {
  const P = pathsFor(dir, env);
  const problems = [];
  if (/%[^%]*\(|![^!]*!/.test(cmd)) problems.push("a variable substitution that runs code");
  let cwd = P.resolve(dir, ".");
  for (const part of cmd.split(/\s*(?:&&|\|\||&|\|)\s*/)) {
    const redirs = [...part.matchAll(/(\d?)(>>?|<)\s*("[^"]*"|\S+)/g)];
    for (const r of redirs) {
      const target = r[3].replace(/^"|"$/g, "");
      if (r[2] === "<") {
        if (!P.inside(target, cwd)) problems.push(`reads outside the request directory: ${target}`);
      } else if (!/^(nul|&\d)$/i.test(target)) problems.push(`a redirection into a file: ${target}`);
    }
    const rest = part.replace(/(\d?)(>>?|<)\s*("[^"]*"|\S+)/g, " ").trim();
    const ws = [...rest.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
    if (ws.length === 0) continue;
    const [prog, ...args] = ws;
    const name = prog.toLowerCase();
    if (name === "cd" || name === "chdir" || name === "pushd") {
      const target = args.filter((a) => a.toLowerCase() !== "/d")[0] ?? "";
      if (!P.inside(target, cwd)) problems.push(`cd outside the request directory: ${target}`);
      else cwd = P.resolve(cwd, target);
    } else if (name === "node") problems.push(...checkViewer(args, P, cwd));
    else if (!CMD_PRINTERS.has(name)) problems.push(`runs ${prog}, which is not a print-only command`);
    else if (name !== "echo") {
      const ops = args.filter((a) => !a.startsWith("/"));
      const files = name === "findstr" || name === "find" ? ops.slice(1) : ops;
      for (const f of files) if (!P.inside(f, cwd)) problems.push(`reads outside the request directory: ${f}`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------

/**
 * Problems with one exec_command line, or [] when it only prints request files. `env` is the
 * session's platform and shell (sessionEnv); the default is this machine with bash. In a POSIX
 * shell, print-only filters (cat, head, grep, sort, jq, ls, find without -exec/-delete, sed and awk
 * in forms that cannot write or run anything, ...) and the toolkit's viewer may be piped and
 * chained with && || ; or newlines, after a cd that stays inside; stderr may be discarded or
 * merged (2>/dev/null, 2>&1). Another program, a substitution, a heredoc, a background job or a
 * redirection into a file is a problem. PowerShell and cmd lines get the same rules with their
 * own read-only commands.
 */
export function checkCommand(cmd, dir, env = { platform: process.platform, shell: "bash" }) {
  const text = String(cmd).trim();
  if (text === "") return ["empty command"];
  const family = shellFamily(env.shell ?? "bash");
  const problems =
    family === "powershell"
      ? checkPowerShellCommand(text, dir, env)
      : family === "cmd"
        ? checkCmdCommand(text, dir, env)
        : checkPosixCommand(text, dir, env);
  return [...new Set(problems)];
}

/**
 * The problems of one tool call of an answerer whose request directory is `requestDir` and whose
 * answer file is `answerName`: an empty list when the call keeps to the answerer's rules. The
 * same check runs twice: before the call runs, in the answerer's pre_tool_use guard
 * (guard-answerer.mjs), and afterwards on the Trace, in audit().
 */
export function checkCall(name, argumentsJson, requestDir, answerName, env) {
  const P = pathsFor(requestDir, env);
  const dir = P.resolve(requestDir, ".");
  let args;
  try {
    args = JSON.parse(argumentsJson ?? "{}");
  } catch {
    return [`${name}: arguments are not JSON`];
  }
  if (args === null || typeof args !== "object") return [`${name}: arguments are not an object`];
  if (name === "read_file") {
    // Reading the viewer itself (to see how to call it) shows no project data.
    if (!P.inside(args.file_path ?? "") && !VIEWER.test(args.file_path ?? ""))
      return [`read_file outside the request directory: ${args.file_path}`];
  } else if (name === "write_file") {
    if (P.resolve(dir, args.file_path ?? "") !== P.resolve(dir, answerName))
      return [`write_file to something other than ${answerName}: ${args.file_path}`];
  } else if (name === "exec_command") {
    return checkCommand(String(args.cmd ?? ""), requestDir, env).map((p) => `exec_command: ${p}`);
  } else {
    return [`called ${name}, which the answerer may not use`];
  }
  return [];
}

export const GUARD = "infrarsi-answerer-guard";

export function audit(traceText, requestDir, answerName = "answer.json") {
  const env = sessionEnv(traceText);
  const violations = [];
  let tools = null;
  let tokens = null;
  let workspace = null;
  let source = null;
  // Tool calls are checked per model request: a request that ended other than "completed" (a
  // dropped stream the harness retried) ran none of its calls, which may be cut off mid-way; they
  // are counted in `discarded_calls`, not checked. Calls of a request with no end are checked.
  const checked = [];
  let discarded = 0;
  let pending = [];
  // Before a call runs, PenguinHarness consults the pre_tool_use hooks, then the approval: the
  // hook event right before a call's approval_decision is that call's guard answer.
  const guard = new Map();
  const approval = new Map();
  let lastHook = null;
  for (const line of traceText.split("\n")) {
    if (!line.trim()) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      violations.push("the Trace has a line that is not JSON");
      continue;
    }
    const p = rec.payload ?? {};
    if (rec.type === "session_meta") {
      workspace ??= typeof p.workspace === "string" ? p.workspace : null;
      source ??= typeof p.source === "string" ? p.source : null;
    }
    if (p.type === "tool_list_ready") tools = (p.tools ?? []).map((t) => t.name);
    if (p.type === "token_usage" && typeof p.session?.total === "number") tokens = p.session.total;
    if (p.type === "request_begin") {
      checked.push(...pending);
      pending = [];
    } else if (p.type === "request_end") {
      if (p.status === undefined || p.status === "completed") checked.push(...pending);
      else discarded += pending.length;
      pending = [];
    } else if (p.type === "tool_call") pending.push(p);
    else if (p.type === "hook" && p.hook === "pre_tool_use") lastHook = p;
    else if (p.type === "approval_decision") {
      if (lastHook?.name === GUARD) guard.set(p.tool_call_id, lastHook.decision);
      approval.set(p.tool_call_id, p.decision);
      lastHook = null;
    }
  }
  checked.push(...pending);
  const counts = { allowed: 0, refused: 0, unguarded: 0 };
  for (const p of checked) {
    const ran = approval.get(p.tool_call_id) === "allow";
    const problems = checkCall(p.name, p.arguments, requestDir, answerName, env);
    // A refused call did not run, but it is still what the session tried: its answer is discarded.
    violations.push(...problems.map((v) => (ran || !approval.has(p.tool_call_id) ? v : `refused before it ran: ${v}`)));
    if (guard.get(p.tool_call_id) === "allow") counts.allowed += 1;
    else if (guard.get(p.tool_call_id) === "deny") counts.refused += 1;
    if (!guard.has(p.tool_call_id)) {
      counts.unguarded += 1;
      violations.push(`${p.name} has no decision of the ${GUARD} hook`);
    } else if (ran && guard.get(p.tool_call_id) !== "allow") {
      violations.push(`${p.name} ran although the ${GUARD} hook refused it`);
    }
  }
  if (tools === null) {
    violations.push("the Trace records no tool list");
  } else {
    const extra = tools.filter((t) => !ALLOWED_TOOLS.includes(t));
    if (extra.length > 0)
      violations.push(
        `was offered tools beyond read_file, write_file and exec_command: ${extra.join(", ")}`,
      );
  }
  const P = pathsFor(requestDir, env);
  if (workspace === null || P.resolve(workspace, ".") !== P.resolve(requestDir, "."))
    violations.push(`the session's Workspace ${workspace} is not the request directory`);
  return {
    ok: violations.length === 0,
    tools,
    calls: checked.length,
    discarded_calls: discarded,
    guard: counts,
    source,
    tokens,
    violations: [...new Set(violations)],
    shell: env.shell,
    platform: env.platform,
  };
}

function jsonlFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...jsonlFiles(full));
    else if (entry.endsWith(".jsonl")) out.push(full);
  }
  return out;
}

/** The first user prompt of a Trace part, or null. */
function firstPrompt(text) {
  for (const line of text.split("\n")) {
    try {
      const p = JSON.parse(line).payload ?? {};
      if (p.type === "text" && p.role === "user") return String(p.text ?? "");
    } catch {
      // not a JSON line: ignored here, reported by audit()
    }
  }
  return null;
}

/** The newest answerer session whose first prompt names the request directory: its Trace parts. */
export function findSession(tracesDir, requestDir) {
  const dir = path.resolve(requestDir);
  const sessions = new Map();
  for (const file of jsonlFiles(tracesDir)) {
    const m = path.basename(file).match(/^(.*)_(\d+)\.jsonl$/);
    if (!m) continue;
    if (!sessions.has(m[1])) sessions.set(m[1], []);
    sessions.get(m[1]).push(file);
  }
  const named = [...sessions.entries()]
    .map(([id, files]) => [id, files.sort()])
    .filter(([, files]) => {
      const prompt = firstPrompt(readFileSync(files[0], "utf8"));
      return (
        prompt !== null &&
        new RegExp(`${dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(prompt)
      );
    })
    .sort(([a], [b]) => a.localeCompare(b));
  if (named.length === 0) return null;
  const [session, files] = named[named.length - 1];
  return { session, files };
}

/** SHA-256 of this script, the guard and the viewer beside it, so a run can show that none changed. */
export function scriptHashes(dir = path.dirname(fileURLToPath(import.meta.url))) {
  const out = {};
  for (const f of ["audit-answerer.mjs", "guard-answerer.mjs", "print-request.mjs"]) {
    try {
      out[f] = createHash("sha256")
        .update(readFileSync(path.join(dir, f)))
        .digest("hex");
    } catch {
      out[f] = null;
    }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const find = argv[0] === "--traces";
  const [source, dir, name] = find ? argv.slice(1) : argv;
  let res;
  if (!source || !dir) {
    res = {
      ok: false,
      violations: [
        "usage: audit-answerer.mjs [--traces <dir> | <trace.jsonl>] <request dir> [answer file]",
      ],
    };
  } else if (find) {
    const found = findSession(source, dir);
    res = found
      ? {
          ...audit(found.files.map((f) => readFileSync(f, "utf8")).join("\n"), dir, name),
          session: found.session,
          trace_files: found.files,
        }
      : { ok: false, violations: [`no answerer session in ${source} names ${dir}`] };
  } else {
    res = audit(readFileSync(source, "utf8"), dir, name);
  }
  res.scripts_sha256 = scriptHashes();
  process.stdout.write(`${JSON.stringify(res)}\n`);
  if (!res.ok) process.exitCode = 1;
}
