import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { snapshotHarness } from "./harness.ts";

describe("snapshotHarness", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hat-harness-"));
    writeFileSync(join(root, "AGENTS.md"), "# Rules\n");
    mkdirSync(join(root, ".claude", "skills", "review"), { recursive: true });
    writeFileSync(join(root, ".claude", "skills", "review", "SKILL.md"), "review\n");
    writeFileSync(join(root, ".claude", "skills", "logo.png"), Buffer.from([0x89, 0, 1, 2]));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const patterns = ["AGENTS.md", "CLAUDE.md", ".claude/skills/**"];

  it("hashes existing files with forward-slash relative paths", () => {
    const snap = snapshotHarness(root, patterns, { includeContent: true });
    expect(snap.files.map((f) => f.path)).toEqual([
      ".claude/skills/logo.png",
      ".claude/skills/review/SKILL.md",
      "AGENTS.md",
    ]);
    expect(snap.snapshotId).toMatch(/^[0-9a-f]{64}$/);
    expect(snap.blobs.map((b) => b.content).sort()).toEqual(["# Rules\n", "review\n"]);
  });

  it("changes the snapshot id when a file changes, and only then", () => {
    const a = snapshotHarness(root, patterns, { includeContent: false });
    expect(snapshotHarness(root, patterns, { includeContent: false }).snapshotId).toBe(
      a.snapshotId,
    );
    writeFileSync(join(root, "AGENTS.md"), "# Rules v2\n");
    expect(snapshotHarness(root, patterns, { includeContent: false }).snapshotId).not.toBe(
      a.snapshotId,
    );
  });

  it("omits contents when not requested, redacts when asked, and honours limits", () => {
    expect(snapshotHarness(root, patterns, { includeContent: false }).blobs).toEqual([]);
    const redacted = snapshotHarness(root, patterns, { includeContent: true, redact: () => "[x]" });
    expect(redacted.blobs.every((b) => b.content === "[x]")).toBe(true);
    const limited = snapshotHarness(root, patterns, {
      includeContent: true,
      limits: { maxFiles: 1, maxContentBytes: 1, maxHashBytes: 1024 },
    });
    expect(limited.files).toHaveLength(1);
    expect(limited.blobs).toEqual([]);
  });
});
