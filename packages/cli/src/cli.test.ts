import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { COMMANDS, run } from "./cli.ts";

function capture(argv: string[], env: NodeJS.ProcessEnv = { LANG: "en_US.UTF-8" }) {
  const out: string[] = [];
  const err: string[] = [];
  const code = run(argv, { out: (l) => out.push(l), err: (l) => err.push(l) }, env);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

describe("hat CLI", () => {
  it("prints the version", () => {
    expect(capture(["--version"])).toEqual({ code: 0, out: pkg.version, err: "" });
  });

  it("lists every v0.1 command in help", () => {
    const { code, out } = capture([]);
    expect(code).toBe(0);
    for (const command of COMMANDS) {
      expect(out).toContain(command);
    }
  });

  it("localizes help to Spanish", () => {
    expect(capture(["--help"], { LANG: "es_ES.UTF-8" }).out).toContain("Uso: hat");
  });

  it("rejects unknown commands with exit code 2", () => {
    const { code, err } = capture(["nope"]);
    expect(code).toBe(2);
    expect(err).toContain('"nope"');
  });
});
