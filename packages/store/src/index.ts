import { homedir } from "node:os";
import { join, resolve } from "node:path";

export {
  type AppendResult,
  type BoardCard,
  type EventQuery,
  EventStore,
  type RunRow,
} from "./event-store.ts";
export { MIGRATIONS, migrate, PROJECTION_TABLES } from "./migrations.ts";
export { AUTO_TITLE_LIMIT, autoTaskId } from "./projections.ts";
export { type Database, openDatabase } from "./sqlite.ts";

/** Name of the data directory under the user's home when `HAT_HOME` is unset. */
export const DEFAULT_HOME_DIRNAME = ".hat";

/** File name of the SQLite database inside the HAT home. */
export const DATABASE_FILENAME = "hat.db";

/**
 * Resolves the HAT data directory: `HAT_HOME` if set and non-empty, otherwise
 * `~/.hat`. Always returns an absolute path.
 */
export function resolveHatHome(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  const override = env.HAT_HOME?.trim();
  if (override) {
    return resolve(override);
  }
  return join(home, DEFAULT_HOME_DIRNAME);
}
