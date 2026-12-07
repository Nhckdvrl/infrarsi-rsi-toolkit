/**
 * A test Trace as PenguinHarness writes it for an answerer started with `penguin run --workspace <dir>` and the
 * infrarsi-answerer-guard hook package: the session_meta record carries the Workspace, and every tool call is
 * followed by the guard's pre_tool_use hook event and its approval_decision.
 */
export function guarded(text: string, workspace: string, decision: "allow" | "deny" = "allow"): string {
  const out: string[] = [];
  let n = 0;
  let meta = false;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    if (rec.type === "session_meta" && !meta) {
      rec.payload = { workspace, source: "cli", ...rec.payload };
      meta = true;
      out.push(JSON.stringify(rec));
      continue;
    }
    if (rec.payload?.type !== "tool_call") {
      out.push(line);
      continue;
    }
    n += 1;
    rec.payload.tool_call_id ??= `call_${n}`;
    out.push(JSON.stringify(rec));
    const id = rec.payload.tool_call_id;
    out.push(JSON.stringify({ type: "event_msg", payload: { type: "hook", hook: "pre_tool_use", name: "infrarsi-answerer-guard", decision } }));
    out.push(JSON.stringify({ type: "event_msg", payload: { type: "approval_decision", decision, tool_call_id: id } }));
  }
  if (!meta) out.unshift(JSON.stringify({ type: "session_meta", payload: { workspace, source: "cli" } }));
  return out.join("\n");
}
