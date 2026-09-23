/** The server only ever binds to loopback (see ADR 0007). */
export const DEFAULT_HOST = "127.0.0.1";

/** Preferred port; if busy, the server tries the next free one and records it in `server.json`. */
export const DEFAULT_PORT = 4777;
