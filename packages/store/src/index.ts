export { DEFAULT_HOME_DIRNAME, resolveHatHome } from "@hat/core/home";
export {
  type AppendResult,
  type BoardCard,
  type DeliveryAudit,
  type EventQuery,
  EventStore,
  type ProjectSummary,
  type RunMetrics,
  type RunRow,
} from "./event-store.ts";
export { MIGRATIONS, migrate, PROJECTION_TABLES } from "./migrations.ts";
export { AUTO_TITLE_LIMIT, autoTaskId } from "./projections.ts";
export { type Database, openDatabase } from "./sqlite.ts";

/** File name of the SQLite database inside the HAT home. */
export const DATABASE_FILENAME = "hat.db";
