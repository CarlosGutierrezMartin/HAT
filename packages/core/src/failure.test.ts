import { describe, expect, it } from "vitest";
import { failurePattern, failureSignature } from "./failure.ts";

describe("failure signatures", () => {
  it("groups the same failure across paths, IDs, numbers and quoted values", () => {
    const a = failureSignature(
      "Bash",
      "Exit code 1\nError: Cannot find module '/Users/ana/app/src/db.ts' imported from /Users/ana/app/src/index.ts:12:3",
    );
    const b = failureSignature(
      "Bash",
      "Exit code 2\nError: Cannot find module 'C:\\work\\api\\lib\\x.ts' imported from C:\\work\\api\\main.ts:7:1",
    );
    expect(a.signature).toBe(b.signature);
    expect(a.pattern).toBe("Error: Cannot find module <str> imported from <path>:<n>:<n>");
  });

  it("masks hashes, UUIDs, URLs and relative paths", () => {
    expect(
      failurePattern(
        "fetch https://api.example.com/v1 failed for run 3f2c1a9e-1b2c-4d5e-8f90-123456789abc at commit 4d98f3a in packages/web/src",
      ),
    ).toBe("fetch <url> failed for run <id> at commit <id> in <path>");
  });

  it("ignores the lines agents wrap around tool output", () => {
    const a = failureSignature(
      "exec_command",
      "Chunk ID: 4b1b2c\nWall time: 0.2 seconds\nProcess exited with code 1\nOutput:\nnpm ERR! missing script: lint",
    );
    const b = failureSignature(
      "exec_command",
      "Chunk ID: 9e0f\nWall time: 1.4 seconds\nProcess exited with code 1\nOutput:\nnpm ERR! missing script: lint",
    );
    expect(a.signature).toBe(b.signature);
    expect(a.pattern).toBe("npm ERR! missing script: lint");
    expect(failurePattern("Process exited with code 1")).toBe("Process exited with code <n>");
    expect(
      failurePattern(
        "Chunk ID: 4b1b2c\nWall time: 0.2 seconds\nProcess exited with code 2\nOutput:",
      ),
    ).toBe("Process exited with code <n>");
  });

  it("keeps different tools and different messages apart", () => {
    const base = failureSignature("Bash", "Permission denied");
    expect(failureSignature("Edit", "Permission denied").signature).not.toBe(base.signature);
    expect(failureSignature("Bash", "No such file or directory").signature).not.toBe(
      base.signature,
    );
  });

  it("is bounded and survives empty or noisy input", () => {
    expect(failurePattern(undefined)).toBe("");
    expect(failurePattern("\u001b[31mred\u001b[0m   text\n\n\n")).toBe("red text");
    expect(failurePattern("x".repeat(1000)).length).toBeLessThanOrEqual(240);
    expect(failureSignature("Bash", undefined).signature).toMatch(/^[0-9a-f]{16}$/);
  });
});
