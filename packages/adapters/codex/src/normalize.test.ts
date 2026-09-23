import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hatEventDraftSchema, monotonicUlid } from "@hat/core";
import type { CaptureContext } from "@hat/core/adapter";
import { describe, expect, it } from "vitest";
import { HOOK_EVENTS, normalize } from "./normalize.ts";

const ROOT = join(import.meta.dirname, "../../../../fixtures/codex");
const kebab = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

type Schema = {
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  $ref?: string;
  properties?: Record<string, Schema | boolean>;
  required?: string[];
  additionalProperties?: boolean;
  definitions?: Record<string, Schema>;
};

/** Minimal JSON Schema (draft-07 subset) check, enough for Codex's generated schemas. */
function validate(value: unknown, schema: Schema, root: Schema, path = "$"): string[] {
  if (schema.$ref) {
    const name = schema.$ref.replace("#/definitions/", "");
    return validate(value, root.definitions?.[name] ?? {}, root, path);
  }
  const errors: string[] = [];
  if (schema.const !== undefined && value !== schema.const) errors.push(`${path}: expected const`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: not in enum`);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    const ok = types.some((t) => t === actual || (t === "integer" && Number.isInteger(value)));
    if (!ok) errors.push(`${path}: expected ${types.join("|")}, got ${actual}`);
  }
  if (schema.properties && value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? [])
      if (!(key in obj)) errors.push(`${path}.${key}: required`);
    for (const [key, v] of Object.entries(obj)) {
      const sub = schema.properties[key];
      if (sub === undefined) {
        if (schema.additionalProperties === false) errors.push(`${path}.${key}: not allowed`);
      } else if (typeof sub === "object") {
        errors.push(...validate(v, sub, root, `${path}.${key}`));
      }
    }
  }
  return errors;
}

const ctx: CaptureContext = {
  occurredAt: "2026-09-23T12:00:00.000Z",
  projectId: "p_test",
  captureLevel: "metadata",
  newId: monotonicUlid(),
};

describe("Codex normalization (schema-conformant synthetic fixtures)", () => {
  it.each(HOOK_EVENTS)("%s fixture matches the official input schema", (event) => {
    const schema = read(join(ROOT, "schema", `${kebab(event)}.command.input.schema.json`));
    const fixture = read(join(ROOT, "synthetic", `${event}.json`));
    expect(validate(fixture, schema, schema)).toEqual([]);
  });

  it.each(HOOK_EVENTS)("normalizes %s into a valid draft", (event) => {
    const drafts = normalize(event, read(join(ROOT, "synthetic", `${event}.json`)), ctx);
    expect(drafts).toHaveLength(1);
    expect(hatEventDraftSchema.safeParse(drafts[0]).error).toBeUndefined();
    expect(drafts[0]?.source).toBe("codex");
  });

  it("maps Interrupt and turn ids", () => {
    const [draft] = normalize("Interrupt", read(join(ROOT, "synthetic", "Interrupt.json")), ctx);
    expect(draft).toMatchObject({
      type: "turn.interrupted",
      payload: { turnId: "turn-fixture-1" },
    });
  });

  it("rejects fixtures that break the schema (validator sanity check)", () => {
    const schema = read(join(ROOT, "schema", "stop.command.input.schema.json"));
    expect(validate({ hook_event_name: "Stop", extra: 1 }, schema, schema).length).toBeGreaterThan(
      0,
    );
  });
});
