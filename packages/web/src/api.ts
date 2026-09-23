import type { ApiStreamEvent } from "@hat/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/**
 * The local token arrives in the URL fragment (`#token=…`) from `hat start`,
 * is kept in memory and in sessionStorage (this tab only), and is removed from
 * the address bar immediately (brief §13).
 */
const STORAGE_KEY = "hat.token";

function readToken(): string | null {
  const match = /(?:^|[#&])token=([0-9a-f]{32,})/.exec(window.location.hash);
  if (match?.[1]) {
    sessionStorage.setItem(STORAGE_KEY, match[1]);
    history.replaceState(null, "", window.location.pathname + window.location.search);
    return match[1];
  }
  return sessionStorage.getItem(STORAGE_KEY);
}

export const token = readToken();

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("x-hat-token", token);
  if (init.body) headers.set("content-type", "application/json");
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, body.error ?? res.statusText);
  }
  return (await res.json()) as T;
}

export const send = <T>(path: string, method: string, body: unknown) =>
  api<T>(path, { method, body: JSON.stringify(body) });

export type LiveState = "connecting" | "live" | "offline";

/**
 * Subscribes to `/api/stream` and invalidates cached queries on every event.
 * Uses fetch streaming (not EventSource) so the token travels in a header,
 * and resumes with Last-Event-ID after a disconnect.
 */
export function useLiveUpdates(onEvent?: (event: ApiStreamEvent) => void): LiveState {
  const client = useQueryClient();
  const [state, setState] = useState<LiveState>("connecting");
  useEffect(() => {
    if (!token) {
      setState("offline");
      return;
    }
    const controller = new AbortController();
    let lastId: number | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const scheduleInvalidate = () => {
      // Coalesce bursts of events into one refetch.
      clearTimeout(pending);
      pending = setTimeout(() => client.invalidateQueries(), 150);
    };
    const connect = async () => {
      try {
        const headers: Record<string, string> = { "x-hat-token": token as string };
        if (lastId !== null) headers["last-event-id"] = String(lastId);
        const res = await fetch("/api/stream", { headers, signal: controller.signal });
        if (!res.ok || !res.body) throw new Error(String(res.status));
        setState("live");
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let index = buffer.indexOf("\n\n");
          while (index >= 0) {
            const block = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            const data = /^data: (.*)$/m.exec(block)?.[1];
            if (data) {
              const event = JSON.parse(data) as ApiStreamEvent;
              lastId = event.seq;
              onEvent?.(event);
              scheduleInvalidate();
            }
            index = buffer.indexOf("\n\n");
          }
        }
        throw new Error("stream closed");
      } catch {
        if (controller.signal.aborted) return;
        setState("offline");
        retry = setTimeout(connect, 2000);
      }
    };
    void connect();
    return () => {
      controller.abort();
      clearTimeout(retry);
      clearTimeout(pending);
    };
  }, [client, onEvent]);
  return state;
}
