"use client";

import { BookmarkPlus } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/* -------------------------------------------------------------------------- */
/* Toast context — one polite live region, bottom-right, single message        */
/* -------------------------------------------------------------------------- */

interface ToastContextValue {
  toast: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within <ToastProvider>");
  }
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ id: number; text: string } | null>(
    null,
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(0);

  const toast = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    nextId.current += 1;
    setMessage({ id: nextId.current, text });
    timer.current = setTimeout(() => setMessage(null), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-6 z-50 flex justify-end sm:right-6"
      >
        {message && (
          <div
            key={message.id}
            className="sx-toast flex max-w-[85vw] items-center gap-2.5 rounded-full border border-gold/40 bg-ink px-4 py-2.5 shadow-[0_18px_40px_-12px_rgba(42,38,34,0.55)]"
          >
            <BookmarkPlus
              aria-hidden="true"
              className="h-[18px] w-[18px] shrink-0 text-gold"
            />
            <span className="text-xs font-medium text-surface">
              {message.text}
            </span>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
