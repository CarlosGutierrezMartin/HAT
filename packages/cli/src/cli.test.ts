import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ulid } from "@hat/core";
import { DATABASE_FILENAME, EventStore } from "@hat/store";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

describe("hat verify / rebuild", () => {
  let home: string;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "hat-cli-"));
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const env = () => ({ LANG: "en_US.UTF-8", HAT_HOME: home });

  it("explains when there is no data yet", () => {
    const { code, out } = capture(["verify"], env());
    expect(code).toBe(0);
    expect(out).toContain("No HAT data yet");
  });

  it("verifies and rebuilds an existing log", () => {
    const store = EventStore.open(join(home, DATABASE_FILENAME));
    store.append({
      id: ulid(),
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      source: "codex",
      projectId: "p",
      runId: "r",
      type: "session.started",
      payload: {},
    });
    store.close();
    expect(capture(["verify"], env())).toMatchObject({
      code: 0,
      out: "Event log verified. Events checked: 1. Chain intact.",
    });
    expect(capture(["rebuild"], { ...env(), LANG: "es_ES.UTF-8" })).toMatchObject({
      code: 0,
      out: "Proyecciones reconstruidas. Eventos reproducidos: 1.",
    });
  });
});
