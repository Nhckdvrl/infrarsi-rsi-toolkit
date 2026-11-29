import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const skills = path.join(import.meta.dirname, "../skills");

/** The frontmatter between the leading `---` lines, parsed as YAML, as PenguinHarness reads it. */
function frontmatter(text: string): Record<string, unknown> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) throw new Error("no frontmatter block");
  const data: unknown = parse(match[1] ?? "");
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("frontmatter is not a mapping");
  }
  return data as Record<string, unknown>;
}

describe("every shipped SKILL.md has valid frontmatter", () => {
  for (const name of readdirSync(skills)) {
    it(name, () => {
      const data = frontmatter(readFileSync(path.join(skills, name, "SKILL.md"), "utf8"));
      expect(data.name).toBe(name);
      expect(typeof data.description).toBe("string");
      expect((data.description as string).length).toBeGreaterThan(0);
    });
  }

  it("rejects a SKILL.md without the required fields", () => {
    expect(() => frontmatter("# no frontmatter\n")).toThrow(/no frontmatter/);
    expect(frontmatter("---\nname: x\n---\n").description).toBeUndefined();
  });
});
