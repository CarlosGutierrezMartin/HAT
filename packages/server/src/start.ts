import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homePath } from "@hat/core/home";
import { EventStore } from "@hat/store";
import { createApp, type HatApp } from "./app.ts";
import { ensureToken } from "./security.ts";
import { drainSpool, type SpoolResult } from "./spool.ts";

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 4777;
const PORT_ATTEMPTS = 20;

export interface StartOptions {
  home: string;
  version: string;
  port?: number;
  webRoot?: string;
}

export interface RunningServer extends HatApp {
  port: number;
  token: string;
  url: string;
  spool: SpoolResult;
  store: EventStore;
  close: () => Promise<void>;
  /** Resolves once the server has closed, including through `POST /api/shutdown`. */
  closed: Promise<void>;
}

/**
 * Starts the server on 127.0.0.1 (next free port if busy), records it in
 * `server.json`, then ingests the pending spool (brief §12).
 */
export async function startServer(options: StartOptions): Promise<RunningServer> {
  mkdirSync(options.home, { recursive: true });
  const token = ensureToken(homePath(options.home, "token"));
  const store = EventStore.open(homePath(options.home, "database"));
  let shutdown = () => {};
  const hat = createApp({
    onShutdown: () => shutdown(),
    store,
    home: options.home,
    token,
    version: options.version,
    ...(options.webRoot ? { webRoot: options.webRoot } : {}),
  });
  const first = options.port ?? DEFAULT_PORT;
  let port = 0;
  for (let attempt = 0; attempt < PORT_ATTEMPTS; attempt++) {
    const candidate = first === 0 ? 0 : first + attempt;
    try {
      await hat.app.listen({ host: DEFAULT_HOST, port: candidate });
      const address = hat.app.server.address();
      port = typeof address === "object" && address ? address.port : candidate;
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE" || attempt === PORT_ATTEMPTS - 1) {
        store.close();
        throw error;
      }
    }
  }
  hat.state.port = port;
  const serverFile = homePath(options.home, "server");
  writeFileSync(
    serverFile,
    `${JSON.stringify({ port, pid: process.pid, startedAt: new Date().toISOString(), version: options.version }, null, 2)}\n`,
  );
  const spool = drainSpool(options.home, (batch) => hat.ingest(batch));
  let closing: Promise<void> | undefined;
  let markClosed = () => {};
  const closed = new Promise<void>((resolve) => {
    markClosed = resolve;
  });
  const close = () => {
    closing ??= (async () => {
      await hat.app.close();
      store.close();
      rmSync(serverFile, { force: true });
      markClosed();
    })();
    return closing;
  };
  shutdown = () => void close();
  return {
    ...hat,
    port,
    token,
    url: `http://127.0.0.1:${port}`,
    spool,
    store,
    close,
    closed,
  };
}
