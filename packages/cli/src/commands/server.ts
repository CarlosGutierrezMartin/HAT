import { spawn } from "node:child_process";
import {
  closeSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { homePath } from "@hat/core/home";
import { startServer } from "@hat/server";
import { EventStore } from "@hat/store";
import { type CliContext, flag, type Io, type ParsedArgs } from "../context.ts";

export interface ServerFile {
  port: number;
  pid: number;
  startedAt: string;
  version?: string;
}

export function readServerFile(home: string): ServerFile | null {
  try {
    return JSON.parse(readFileSync(homePath(home, "server"), "utf8")) as ServerFile;
  } catch {
    return null;
  }
}

export function readTokenFile(home: string): string | null {
  try {
    return readFileSync(homePath(home, "token"), "utf8").trim() || null;
  } catch {
    return null;
  }
}

/** GET /api/health on the recorded server; null when unreachable. */
export async function health(home: string): Promise<{ version: string; events: number } | null> {
  const server = readServerFile(home);
  const token = readTokenFile(home);
  if (!server || !token) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/health`, {
      headers: { "x-hat-token": token },
      signal: AbortSignal.timeout(1000),
    });
    return res.ok ? ((await res.json()) as { version: string; events: number }) : null;
  } catch {
    return null;
  }
}

export function spoolCount(home: string): number {
  try {
    return readdirSync(homePath(home, "spool")).filter((n) => n.endsWith(".jsonl")).length;
  } catch {
    return 0;
  }
}

export function openBrowser(ctx: CliContext, url: string): void {
  const [cmd, args] =
    ctx.platform === "darwin"
      ? ["open", [url]]
      : ctx.platform === "win32"
        ? ["cmd", ["/c", "start", '""', url]]
        : ["xdg-open", [url]];
  try {
    spawn(cmd, args as string[], { detached: true, stdio: "ignore" })
      .on("error", () => {})
      .unref();
  } catch {
    // The URL is printed anyway.
  }
}

const BACKGROUND_WAIT_MS = 10_000;
const STOP_WAIT_MS = 5_000;

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function waitFor(check: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await delay(100);
  }
  return check();
}

export const dashboardUrl = (home: string) =>
  `http://127.0.0.1:${readServerFile(home)?.port}/#token=${readTokenFile(home)}`;

/**
 * `hat start --background` (ADR 0021): runs `hat start --foreground` as a
 * detached process that outlives the terminal, logging to ~/.hat/logs/server.log.
 */
export async function startBackground(
  ctx: CliContext,
  args: ParsedArgs,
  io: Io = ctx.io,
): Promise<number> {
  const bin = join(ctx.distDir, "bin.js");
  const logs = homePath(ctx.home, "logs");
  mkdirSync(logs, { recursive: true });
  const logFile = join(logs, "server.log");
  const port = flag(args, "port");
  const fd = openSync(logFile, "a");
  try {
    spawn(
      ctx.nodePath,
      [bin, "start", "--foreground", "--no-open", ...(port ? ["--port", port] : [])],
      { detached: true, stdio: ["ignore", fd, fd], windowsHide: true, env: ctx.env },
    ).unref();
  } finally {
    closeSync(fd);
  }
  if (!(await waitFor(async () => (await health(ctx.home)) !== null, BACKGROUND_WAIT_MS))) {
    io.err(ctx.t("cli.start.backgroundFailed", { path: logFile }));
    return 1;
  }
  const url = dashboardUrl(ctx.home);
  io.out(ctx.t("cli.start.background", { url, path: logFile }));
  if (args.flags["no-open"] !== true) openBrowser(ctx, url);
  return 0;
}

/** `hat stop` (ADR 0021): asks the running server to shut down, then falls back to its PID. */
export async function stop(ctx: CliContext): Promise<number> {
  const server = readServerFile(ctx.home);
  const token = readTokenFile(ctx.home);
  if (!server || !token || !(await health(ctx.home))) {
    ctx.io.out(ctx.t("cli.stop.notRunning"));
    return 0;
  }
  try {
    await fetch(`http://127.0.0.1:${server.port}/api/shutdown`, {
      method: "POST",
      headers: { "x-hat-token": token },
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Fall back to the PID below.
  }
  let stopped = await waitFor(async () => (await health(ctx.home)) === null, STOP_WAIT_MS);
  if (!stopped) {
    try {
      process.kill(server.pid);
    } catch {
      // Already gone, or not ours to signal.
    }
    stopped = await waitFor(async () => (await health(ctx.home)) === null, STOP_WAIT_MS);
  }
  if (!stopped) {
    ctx.io.err(ctx.t("cli.stop.failed", { pid: server.pid }));
    return 1;
  }
  ctx.io.out(ctx.t("cli.stop.done"));
  return 0;
}

/**
 * `hat start`: run the local server and open the dashboard. In the foreground
 * by default; `--background` detaches it (ADR 0021).
 */
export async function start(ctx: CliContext, args: ParsedArgs): Promise<number> {
  if (await health(ctx.home)) {
    const server = readServerFile(ctx.home);
    ctx.io.out(
      ctx.t("cli.start.already", {
        url: `http://127.0.0.1:${server?.port}/#token=${readTokenFile(ctx.home)}`,
      }),
    );
    return 0;
  }
  if (args.flags.background === true) return startBackground(ctx, args);
  const port = flag(args, "port");
  const webRoot = join(ctx.distDir, "web");
  const server = await startServer({
    home: ctx.home,
    version: ctx.version,
    ...(port !== undefined ? { port: Number(port) } : {}),
    ...(existsSync(webRoot) ? { webRoot } : {}),
  });
  const url = `${server.url}/#token=${server.token}`;
  ctx.io.out(ctx.t("cli.start.listening", { url }));
  if (server.spool.batches > 0 || server.spool.failed > 0) {
    ctx.io.out(
      ctx.t("cli.start.spool", { batches: server.spool.batches, failed: server.spool.failed }),
    );
  }
  if (args.flags["no-open"] !== true) openBrowser(ctx, url);
  ctx.io.out(ctx.t("cli.start.stop"));
  await new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
    void server.closed.then(resolve);
  });
  await server.close();
  return 0;
}

/** `hat status`: server, capture and installation state. */
export async function status(ctx: CliContext): Promise<number> {
  const h = await health(ctx.home);
  const server = readServerFile(ctx.home);
  ctx.io.out(
    h && server
      ? ctx.t("cli.status.running", { port: server.port, events: h.events })
      : ctx.t("cli.status.stopped"),
  );
  ctx.io.out(ctx.t("cli.status.spool", { count: spoolCount(ctx.home) }));
  const { readManifest } = await import("./install.ts");
  const records = readManifest(ctx.home).records;
  if (records.length === 0) ctx.io.out(ctx.t("cli.status.notInstalled"));
  for (const r of records) {
    ctx.io.out(
      ctx.t("cli.status.installed", {
        agent: ctx.t(`web.agents.${r.agent}`),
        mode: r.mode,
        scope: r.scope,
      }),
    );
  }
  ctx.io.out(ctx.t("cli.status.home", { path: ctx.home }));
  return 0;
}

function openExisting(ctx: CliContext): EventStore | null {
  const path = homePath(ctx.home, "database");
  if (!existsSync(path)) {
    ctx.io.out(ctx.t("cli.noData", { path }));
    return null;
  }
  return EventStore.open(path);
}

/** `hat verify`: walk the hash chain and report the first break. */
export function verify(ctx: CliContext): number {
  const store = openExisting(ctx);
  if (!store) return 0;
  try {
    const result = store.verify();
    if (result.ok) {
      ctx.io.out(ctx.t("cli.verifyOk", { count: result.count }));
      return 0;
    }
    const reason = result.firstBreak?.reason ?? "malformed";
    ctx.io.err(
      ctx.t("cli.verifyBroken", {
        seq: result.firstBreak?.seq ?? 0,
        reason: ctx.t(`cli.reasons.${reason}`),
        count: result.count,
      }),
    );
    return 1;
  } finally {
    store.close();
  }
}

/** `hat rebuild` (internal): drop projections and replay the log. */
export function rebuild(ctx: CliContext): number {
  const store = openExisting(ctx);
  if (!store) return 0;
  try {
    ctx.io.out(ctx.t("cli.rebuildDone", { count: store.rebuild().events }));
    return 0;
  } finally {
    store.close();
  }
}

/** `hat export`: every event with its hashes as JSONL, verifiable outside HAT. */
export async function exportEvents(ctx: CliContext, args: ParsedArgs): Promise<number> {
  const store = openExisting(ctx);
  if (!store) return 0;
  const output = flag(args, "output");
  let count = 0;
  try {
    if (output) {
      const stream = createWriteStream(resolve(ctx.cwd, output));
      for (const event of store.iterate()) {
        if (!stream.write(`${JSON.stringify(event)}\n`))
          await new Promise<void>((r) => stream.once("drain", () => r()));
        count++;
      }
      await new Promise<void>((resolve, reject) =>
        stream.end((error?: Error | null) => (error ? reject(error) : resolve())),
      );
      ctx.io.err(ctx.t("cli.export.done", { count, path: output }));
    } else {
      for (const event of store.iterate()) {
        ctx.io.out(JSON.stringify(event));
        count++;
      }
    }
    return 0;
  } finally {
    store.close();
  }
}
