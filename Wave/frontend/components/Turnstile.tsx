/**
 * Cloudflare Turnstile loader.
 *
 * Uses explicit rendering so the widget is mounted only after the React
 * container exists. The backend remains responsible for token verification.
 */
import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: {
        sitekey: string;
        callback: (token: string) => void;
        "error-callback"?: () => void;
        "expired-callback"?: () => void;
        theme?: string;
      }) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
    __turnstileScriptLoading?: Promise<void>;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile?.render) return Promise.resolve();
  if (window.__turnstileScriptLoading) return window.__turnstileScriptLoading;

  window.__turnstileScriptLoading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.dataset.waveTurnstile = "true";
    script.onload = () => {
      if (window.turnstile?.render) resolve();
      else reject(new Error("Turnstile loaded without its render API"));
    };
    script.onerror = () => reject(new Error("Failed to load verification script"));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    window.__turnstileScriptLoading = undefined;
    document.querySelector<HTMLScriptElement>('script[data-wave-turnstile="true"]')?.remove();
    throw error;
  });

  return window.__turnstileScriptLoading;
}

/**
 * Warms the Turnstile script in the background on route transitions or hover
 * so the widget renders without blocking initial paint.
 */
export function preloadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve();
  }
  return loadTurnstileScript().catch(() => undefined);
}

type TurnstileProps = {
  onVerify: (token: string) => void;
  onError?: () => void;
  onLoad?: () => void;
  resetTrigger?: number;
};

export function Turnstile({ onVerify, onError, onLoad, resetTrigger }: TurnstileProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVerify, onError, onLoad });
  const lastResetTriggerRef = useRef<number>(resetTrigger ?? 0);
  const [attempt, setAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [ready, setReady] = useState(false);

  callbacksRef.current = { onVerify, onError, onLoad };

  useEffect(() => {
    if (resetTrigger === undefined || resetTrigger <= 0) {
      lastResetTriggerRef.current = resetTrigger ?? 0;
      return;
    }
    if (resetTrigger <= lastResetTriggerRef.current) return;
    lastResetTriggerRef.current = resetTrigger;

    if (widgetIdRef.current && window.turnstile?.reset) {
      setLoadFailed(false);
      setTimedOut(false);
      try {
        window.turnstile.reset(widgetIdRef.current);
        return;
      } catch {
        // Fall through to re-mount widget if in-place reset throws.
      }
    }
    setAttempt((value) => value + 1);
  }, [resetTrigger]);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: number | undefined;
    const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

    setReady(false);
    setLoadFailed(false);
    setTimedOut(false);

    if (!siteKey) {
      setLoadFailed(true);
      return;
    }

    timeoutId = window.setTimeout(() => {
      if (!cancelled) setTimedOut(true);
    }, 8000);

    const mountWidget = async () => {
      try {
        await loadTurnstileScript();
        if (cancelled) return;

        const container = containerRef.current;
        const turnstile = window.turnstile;
        if (!container || !turnstile?.render) {
          throw new Error("Verification widget is not ready to render");
        }

        const widgetId = turnstile.render(container, {
          sitekey: siteKey,
          callback: (token) => callbacksRef.current.onVerify(token),
          "error-callback": () => callbacksRef.current.onError?.(),
          "expired-callback": () => callbacksRef.current.onError?.(),
          theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
        });

        if (cancelled) {
          turnstile.remove(widgetId);
          return;
        }

        widgetIdRef.current = widgetId;
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        setTimedOut(false);
        setLoadFailed(false);
        setReady(true);
        callbacksRef.current.onLoad?.();
      } catch {
        if (!cancelled) {
          if (timeoutId !== undefined) window.clearTimeout(timeoutId);
          setLoadFailed(true);
          callbacksRef.current.onError?.();
        }
      }
    };

    void mountWidget();

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [attempt]);

  const retry = () => {
    setLoadFailed(false);
    setTimedOut(false);
    if (widgetIdRef.current && window.turnstile?.reset) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        setReady(true);
        return;
      } catch {
        // Fall through to re-mount widget if in-place reset throws.
      }
    }
    setAttempt((value) => value + 1);
  };

  return (
    <div className="turnstile-frame" aria-live="polite">
      {!ready && !loadFailed && !timedOut && (
        <div className="turnstile-skeleton">
          <span className="btn-spinner" />
          Loading verification…
        </div>
      )}
      {(loadFailed || timedOut) && (
        <div className="turnstile-retry" role="alert">
          <span>
            {loadFailed
              ? "Verification could not load. Check your connection and try again."
              : "Verification is taking longer than expected."}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
            Try again
          </button>
        </div>
      )}
      <div
        ref={containerRef}
        className="turnstile-mount"
        style={{ minHeight: 65, visibility: "visible" }}
      />
    </div>
  );
}
