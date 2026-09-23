import type { ServerResponse } from "node:http";
import type { ApiStreamEvent } from "@hat/core";

/**
 * Server-Sent Events hub (brief §12). Each message id is the event `seq`, so a
 * reconnecting client resumes with `Last-Event-ID` and misses nothing.
 */
export class SseHub {
  readonly #clients = new Set<ServerResponse>();
  #heartbeat: NodeJS.Timeout | undefined;

  constructor(heartbeatMs = 20_000) {
    this.#heartbeat = setInterval(() => this.#write(": ping\n\n"), heartbeatMs);
    this.#heartbeat.unref();
  }

  get size(): number {
    return this.#clients.size;
  }

  add(res: ServerResponse, backlog: ApiStreamEvent[]): void {
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.write("retry: 2000\n\n");
    for (const event of backlog) res.write(format(event));
    this.#clients.add(res);
    res.on("close", () => this.#clients.delete(res));
  }

  publish(event: ApiStreamEvent): void {
    this.#write(format(event));
  }

  close(): void {
    clearInterval(this.#heartbeat);
    for (const res of this.#clients) res.end();
    this.#clients.clear();
  }

  #write(chunk: string): void {
    for (const res of this.#clients) res.write(chunk);
  }
}

function format(event: ApiStreamEvent): string {
  return `id: ${event.seq}\nevent: hat\ndata: ${JSON.stringify(event)}\n\n`;
}
