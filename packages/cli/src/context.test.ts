import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stableNodePath } from "./context.ts";

describe("stableNodePath", () => {
  let root: string;
  let versioned: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hat-node-"));
    mkdirSync(join(root, "cellar", "24.1.0", "bin"), { recursive: true });
    mkdirSync(join(root, "bin"));
    mkdirSync(join(root, "other"));
    versioned = join(root, "cellar", "24.1.0", "bin", "node");
    writeFileSync(versioned, "");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it.skipIf(process.platform === "win32")(
    "prefers a node on PATH that points to the running binary",
    () => {
      symlinkSync(versioned, join(root, "bin", "node"));
      writeFileSync(join(root, "other", "node"), "");
      const path = [join(root, "other"), join(root, "bin")].join(delimiter);
      expect(stableNodePath(versioned, path, "linux")).toBe(join(root, "bin", "node"));
    },
  );

  it("keeps the running binary when nothing on PATH matches", () => {
    writeFileSync(join(root, "other", "node"), "");
    expect(stableNodePath(versioned, join(root, "other"), "linux")).toBe(versioned);
    expect(stableNodePath(versioned, undefined, "linux")).toBe(versioned);
    expect(stableNodePath(join(root, "missing"), join(root, "bin"), "linux")).toBe(
      join(root, "missing"),
    );
  });
});
