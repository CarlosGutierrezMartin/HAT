import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyChanges, formatJsonLike, lineDiff, parseJsonObject } from "./files.ts";

describe("formatJsonLike", () => {
  it("keeps 4-space indentation, CRLF and a missing trailing newline", () => {
    const original = '{\r\n    "a": 1\r\n}';
    expect(formatJsonLike({ a: 1, b: 2 }, original)).toBe('{\r\n    "a": 1,\r\n    "b": 2\r\n}');
  });

  it("defaults to 2 spaces and a trailing newline for new files", () => {
    expect(formatJsonLike({ a: 1 }, null)).toBe('{\n  "a": 1\n}\n');
  });

  it("round-trips an untouched object byte for byte", () => {
    const original = '{\n\t"hooks": {\n\t\t"Stop": []\n\t}\n}\n';
    expect(formatJsonLike(parseJsonObject(original), original)).toBe(original);
  });
});

describe("applyChanges", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hat-files-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("backs up existing files, writes new ones and deletes", () => {
    const existing = join(dir, "a.json");
    const created = join(dir, "sub", "b.json");
    const removed = join(dir, "c.json");
    writeFileSync(existing, "old");
    writeFileSync(removed, "bye");
    const backup = join(dir, "backup");
    applyChanges(
      [
        { path: existing, before: "old", after: "new" },
        { path: created, before: null, after: "hi" },
        { path: removed, before: "bye", after: null },
      ],
      backup,
    );
    expect(readFileSync(existing, "utf8")).toBe("new");
    expect(readFileSync(created, "utf8")).toBe("hi");
    expect(existsSync(removed)).toBe(false);
    expect(
      readFileSync(
        join(backup, existing.replace(/^([A-Za-z]):/, "$1").replace(/^[\\/]/, "")),
        "utf8",
      ),
    ).toBe("old");
  });
});

describe("lineDiff", () => {
  it("marks added and removed lines", () => {
    expect(lineDiff("a\nb\n", "a\nc\n")).toBe("  a\n- b\n+ c");
    expect(lineDiff(null, "x")).toBe("+ x");
  });
});
