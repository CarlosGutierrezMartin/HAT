import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homePath } from "@hat/core/home";

/** Default network budget for delivering a batch (brief §11). */
export const DEFAULT_TIMEOUT_MS = 300;

/**
 * POSTs a serialized batch to the local server. Resolves to true only on a 2xx
 * response; never rejects. Uses `node:http` rather than `fetch` because it
 * loads faster in a short-lived process, and loads it lazily so the spool path
 * never pays for it (~9 ms).
 */
export function postBatch(
  port: number,
  token: string,
  body: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    const req = process.getBuiltinModule("node:http").request(
      {
        host: "127.0.0.1",
        port,
        method: "POST",
        path: "/api/ingest",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
          "x-hat-token": token,
        },
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        done((res.statusCode ?? 500) >= 200 && (res.statusCode ?? 500) < 300);
      },
    );
    req.on("timeout", () => {
      req.destroy();
      done(false);
    });
    req.on("error", () => done(false));
    req.end(body);
  });
}

/**
 * Writes a batch to the spool as one JSONL file. Names sort by time so the
 * server ingests in capture order; `wx` never overwrites.
 */
export function spoolBatch(home: string, body: string, now = Date.now()): string {
  const dir = homePath(home, "spool");
  mkdirSync(dir, { recursive: true });
  const name = `${String(now).padStart(15, "0")}-${process.pid}-${Math.random().toString(16).slice(2, 10)}.jsonl`;
  const path = join(dir, name);
  writeFileSync(path, `${body}\n`, { flag: "wx" });
  return path;
}
