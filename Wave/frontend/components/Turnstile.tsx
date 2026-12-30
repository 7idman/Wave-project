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
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback: (token: string) => void;
          "error-callback"?: (errorCode?: string) => boolean | void;
          "expired-callback"?: () => void;
          "timeout-callback"?: () => void;
          theme?: "light" | "dark" | "auto";
          size?: "normal" | "compact" | "flexible";
          appearance?: "always" | "execute" | "interaction-only";
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
    __turnstileScriptLoading?: Promise<void>;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const DEFAULT_TURNSTILE_SITE_KEY = "0x4AAAAAAEKB6tjawOsoo4ov";

function getSiteKey(): string {
  return (import.meta.env.VITE_TURNSTILE_SITE_KEY || DEFAULT_TURNSTILE_SITE_KEY).trim();
}

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve();
  }
  if (window.turnstile?.render) return Promise.resolve();
  if (window.__turnstileScriptLoading) return window.__turnstileScriptLoading;

  window.__turnstileScriptLoading = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-wave-turnstile="true"], script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]'
    );
    if (existing) {
      if (window.turnstile?.render) {
        resolve();
        return;
      }
      const onLoad = () => {
        cleanup();
        if (window.turnstile?.render) resolve();
        else reject(new Error("Turnstile loaded without its render API"));
      };
      const onErr = () => {
        cleanup();
        reject(new Error("Failed to load verification script"));
      };
      const cleanup = () => {
        existing.removeEventListener("load", onLoad);
        existing.removeEventListener("error", onErr);
      };
      existing.addEventListener("load", onLoad);
      existing.addEventListener("error", onErr);
      return;
    }

    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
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
  if (!getSiteKey()) {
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

function getCurrentTheme(): "dark" | "light" {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function pickWidgetSize(container: HTMLElement): "compact" | "flexible" {
  const width = container.getBoundingClientRect().width || container.parentElement?.getBoundingClientRect().width || 320;
  return width > 0 && width < 300 ? "compact" : "flexible";
}

export function Turnstile({ onVerify, onError, onLoad, resetTrigger }: TurnstileProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVerify, onError, onLoad });
  const lastResetTriggerRef = useRef<number>(resetTrigger ?? 0);
  const [attempt, setAttempt] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">(getCurrentTheme);
  const [missingKey, setMissingKey] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadFailReason, setLoadFailReason] = useState<"offline" | "script" | "render">("script");
  const [challengeError, setChallengeError] = useState(false);
  const [challengeErrorCode, setChallengeErrorCode] = useState<string>("");
  const [timedOut, setTimedOut] = useState(false);
  const [ready, setReady] = useState(false);

  callbacksRef.current = { onVerify, onError, onLoad };

  // Keep widget theme in sync when the user switches Dark/Light mode
  useEffect(() => {
    if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
    const observer = new MutationObserver(() => {
      const next = getCurrentTheme();
      setTheme((prev) => (prev === next ? prev : next));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (resetTrigger === undefined || resetTrigger <= 0) {
      lastResetTriggerRef.current = resetTrigger ?? 0;
      return;
    }
    if (resetTrigger <= lastResetTriggerRef.current) return;
    lastResetTriggerRef.current = resetTrigger;

    setLoadFailed(false);
    setChallengeError(false);
    setChallengeErrorCode("");
    setTimedOut(false);
    if (widgetIdRef.current && window.turnstile?.reset) {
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
    const siteKey = getSiteKey();

    setReady(false);
    setMissingKey(false);
    setLoadFailed(false);
    setChallengeError(false);
    setChallengeErrorCode("");
    setTimedOut(false);

    if (!siteKey) {
      setMissingKey(true);
      return;
    }

    timeoutId = window.setTimeout(() => {
      if (!cancelled) setTimedOut(true);
    }, 10000);

    const mountWidget = async () => {
      let scriptLoaded = false;
      try {
        await loadTurnstileScript();
        scriptLoaded = true;
        if (cancelled) return;

        const container = containerRef.current;
        const turnstile = window.turnstile;
        if (!container || !turnstile?.render) {
          throw new Error("Verification widget is not ready to render");
        }

        // Ensure container is empty before explicit render to avoid double iframes.
        container.innerHTML = "";
        const widgetSize = pickWidgetSize(container);

        const widgetId = turnstile.render(container, {
          sitekey: siteKey,
          theme,
          size: widgetSize,
          callback: (token) => {
            if (cancelled) return;
            setTimedOut(false);
            setChallengeError(false);
            setChallengeErrorCode("");
            setLoadFailed(false);
            callbacksRef.current.onVerify(token);
          },
          "error-callback": (errorCode) => {
            if (cancelled) return;
            const code = typeof errorCode === "string" || typeof errorCode === "number" ? String(errorCode) : "";
            console.warn("[Turnstile] Challenge error-callback:", code || "unknown");
            setChallengeErrorCode(code);
            setChallengeError(true);
            callbacksRef.current.onError?.();
            return true;
          },
          "expired-callback": () => {
            if (cancelled) return;
            callbacksRef.current.onError?.();
          },
          "timeout-callback": () => {
            if (cancelled) return;
            setTimedOut(true);
            callbacksRef.current.onError?.();
          },
        });

        if (cancelled) {
          try {
            turnstile.remove(widgetId);
          } catch {
            // ignore cleanup errors
          }
          return;
        }

        widgetIdRef.current = widgetId;
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        setTimedOut(false);
        setLoadFailed(false);
        setChallengeError(false);
        setChallengeErrorCode("");
        setReady(true);
        callbacksRef.current.onLoad?.();
      } catch (error) {
        console.error("[Turnstile] Widget initialization failed:", error);
        if (!cancelled) {
          if (timeoutId !== undefined) window.clearTimeout(timeoutId);
          const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
          setLoadFailReason(isOffline ? "offline" : scriptLoaded ? "render" : "script");
          setLoadFailed(true);
          callbacksRef.current.onError?.();
        }
      }
    };

    void mountWidget();

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (widgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [attempt, theme]);

  const retry = () => {
    setLoadFailed(false);
    setChallengeError(false);
    setChallengeErrorCode("");
    setTimedOut(false);
    callbacksRef.current.onError?.();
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

  const showAlert = missingKey || loadFailed || challengeError || timedOut;

  return (
    <div className="turnstile-frame" aria-live="polite">
      {!ready && !showAlert && (
        <div className="turnstile-skeleton">
          <span className="btn-spinner" aria-hidden="true" />
          <span>Loading security check…</span>
        </div>
      )}
      {showAlert && (
        <div className="turnstile-retry" role="alert">
          <span>
            {missingKey
              ? "Security verification is not configured on this environment yet (VITE_TURNSTILE_SITE_KEY)."
              : loadFailed
                ? loadFailReason === "offline"
                  ? "You appear to be offline. Reconnect and retry the security check."
                  : loadFailReason === "render"
                    ? "Security check failed to initialize. Please retry."
                    : "Security check script could not load. An ad blocker, firewall, or browser extension may be blocking Cloudflare Turnstile."
                : challengeError
                  ? `Security check encountered an error${challengeErrorCode ? ` (code ${challengeErrorCode})` : ""}. Please retry verification.`
                  : "Security check is taking longer than expected."}
          </span>
          {!missingKey && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
              Try again
            </button>
          )}
        </div>
      )}
      <div
        ref={containerRef}
        className="turnstile-mount"
        hidden={missingKey || loadFailed}
      />
    </div>
  );
}
