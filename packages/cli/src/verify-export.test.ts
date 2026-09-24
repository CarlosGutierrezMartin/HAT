import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyChain } from "@hat/core/chain";
import { monotonicUlid } from "@hat/core/ulid";
import { EventStore } from "@hat/store";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = join(import.meta.dirname, "..", "scripts", "verify-export.mjs");
const newId = monotonicUlid();

describe("standalone export verifier", () => {
  let dir: string;
  let lines: string[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hat-verify-"));
    const store = EventStore.open(":memory:");
    for (let i = 0; i < 5; i++) {
      store.append({
        id: newId(),
        schemaVersion: 1,
        occurredAt: new Date(Date.UTC(2026, 8, 24, 12, i)).toISOString(),
        source: "claude-code",
        projectId: "p",
        runId: "r",
        type: "tool.started",
        payload: { toolName: "Bash", input: { command: `echo "ñ ${i}"  `, n: i / 3 } },
      });
    }
    lines = [...store.iterate()].map((e) => JSON.stringify(e));
    store.close();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const verify = (content: string) => {
    const file = join(dir, "events.jsonl");
    writeFileSync(file, content);
    return spawnSync(process.execPath, [SCRIPT, file], { encoding: "utf8" });
  };
  const parity = (content: string) =>
    verifyChain(
      content
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>),
    );

  it("accepts an intact export, like verifyChain", () => {
    const content = `${lines.join("\n")}\n`;
    const r = verify(content);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(
      `OK: 5 events, chain intact. Head hash: ${parity(content).headHash}`,
    );
  });

  it("finds the same first break as verifyChain", () => {
    const tampered = lines.map((l, i) => (i === 2 ? l.replace('"Bash"', '"Read"') : l)).join("\n");
    const r = verify(tampered);
    expect(r.status).toBe(1);
    expect(parity(tampered).firstBreak).toEqual({ seq: 3, reason: "hash-mismatch" });
    expect(r.stderr).toContain("BROKEN at event #3 (hash-mismatch). Events verified before it: 2.");

    const gap = lines.filter((_, i) => i !== 1).join("\n");
    expect(parity(gap).firstBreak).toEqual({ seq: 2, reason: "seq-gap" });
    expect(verify(gap).stderr).toContain("BROKEN at event #2 (seq-gap)");
  });

  it("reports malformed lines and usage errors", () => {
    expect(verify(`${lines[0]}\n{not json\n`).stderr).toContain("(malformed)");
    expect(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status).toBe(2);
    expect(
      spawnSync(process.execPath, [SCRIPT, join(dir, "missing.jsonl")], { encoding: "utf8" })
        .status,
    ).toBe(2);
  });
});
