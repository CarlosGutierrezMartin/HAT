import { z } from "zod";

/**
 * Body of `POST /api/ingest` and of each spool line. Events are validated one
 * by one by the store, so a single bad event does not reject the batch.
 */
export const harnessBlobSchema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  size: z.number().int().nonnegative(),
  /** UTF-8 text content, already redacted. */
  content: z.string(),
});
export type HarnessBlob = z.infer<typeof harnessBlobSchema>;

export const ingestBatchSchema = z.object({
  events: z.array(z.unknown()).max(1000),
  blobs: z.array(harnessBlobSchema).max(1000).optional(),
  /**
   * `import` marks events read from session files (ADR 0028): the server drops
   * those of runs that hooks already captured. Absent means live capture.
   */
  mode: z.enum(["live", "import"]).optional(),
});
export type IngestBatch = z.infer<typeof ingestBatchSchema>;
