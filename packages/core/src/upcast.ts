import { EVENT_SCHEMA_VERSION } from "./enums.ts";

/**
 * Upcasters read old events in the current shape without rewriting the log
 * (brief §9). `upcasters[n]` converts a version-n event to version n+1.
 */
export type Upcaster = (event: Record<string, unknown>) => Record<string, unknown>;

/** Registry for the real schema. Empty while the schema is at version 1. */
export const UPCASTERS: Readonly<Record<number, Upcaster>> = {};

export class UpcastError extends Error {
  override readonly name = "UpcastError";
}

export function upcast(
  event: Record<string, unknown>,
  upcasters: Readonly<Record<number, Upcaster>> = UPCASTERS,
  target: number = EVENT_SCHEMA_VERSION,
): Record<string, unknown> {
  let current = event;
  let version = current.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new UpcastError(`Invalid schemaVersion: ${String(version)}`);
  }
  if (version > target) {
    throw new UpcastError(`Event schema ${version} is newer than supported ${target}`);
  }
  while (version < target) {
    const step = upcasters[version];
    if (!step) {
      throw new UpcastError(`No upcaster from schema ${version}`);
    }
    current = { ...step(current), schemaVersion: version + 1 };
    version++;
  }
  return current;
}
