import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";

/**
 * Polite aria-live region (brief §14). Messages are throttled and deduplicated
 * so bursts of live updates do not flood screen readers.
 */
const AnnounceContext = createContext<(message: string) => void>(() => {});

export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const queue = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    const next = queue.current.shift();
    if (next === undefined) {
      timer.current = null;
      return;
    }
    setMessage(next);
    timer.current = setTimeout(flush, 1500);
  }, []);
  const announce = useCallback(
    (text: string) => {
      if (queue.current.includes(text) || queue.current.length > 3) return;
      queue.current.push(text);
      if (!timer.current) flush();
    },
    [flush],
  );
  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {message}
      </div>
    </AnnounceContext.Provider>
  );
}

export const useAnnounce = () => useContext(AnnounceContext);
