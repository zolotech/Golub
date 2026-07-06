"use client";

import { useEffect } from "react";

type UserErrorReport = {
  kind: "runtime" | "promise" | "api" | "boundary" | "network";
  message: string;
  path?: string;
  source?: string;
  stack?: string;
  status?: number;
  method?: string;
};

const ignoredResponses = new Set(["401:/api/me"]);

function errorDetails(value: unknown) {
  if (value instanceof Error) return { message: value.message || "Unknown browser error", stack: value.stack };
  if (typeof value === "string") return { message: value };
  return { message: "Unknown browser error" };
}

export function reportUserError(report: UserErrorReport) {
  void fetch("/api/errors", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    keepalive: true,
    body: JSON.stringify({ ...report, path: report.path ?? window.location.pathname })
  }).catch(() => undefined);
}

export function ErrorMonitor() {
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    const monitoredFetch: typeof window.fetch = async (input, init) => {
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      let requestUrl: URL | null = null;
      try {
        requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url, window.location.origin);
        const response = await originalFetch(input, init);
        if (
          requestUrl.origin === window.location.origin &&
          requestUrl.pathname.startsWith("/api/") &&
          requestUrl.pathname !== "/api/errors" &&
          response.status >= 400 &&
          !ignoredResponses.has(`${response.status}:${requestUrl.pathname}`)
        ) {
          void (async () => {
            const payload = (await response.clone().json().catch(() => null)) as { error?: unknown; reason?: unknown } | null;
            const responseMessage = typeof payload?.error === "string"
              ? payload.error
              : typeof payload?.reason === "string"
                ? payload.reason
                : `${method} request failed with HTTP ${response.status}`;
            await originalFetch("/api/errors", {
              method: "POST",
              headers: { "content-type": "application/json" },
              credentials: "include",
              keepalive: true,
              body: JSON.stringify({
                kind: "api",
                message: responseMessage.slice(0, 500),
                path: requestUrl?.pathname,
                status: response.status,
                method
              })
            }).catch(() => undefined);
          })();
        }
        return response;
      } catch (error) {
        if (requestUrl?.origin === window.location.origin && requestUrl.pathname !== "/api/errors") {
          const details = errorDetails(error);
          void originalFetch("/api/errors", {
            method: "POST",
            headers: { "content-type": "application/json" },
            credentials: "include",
            keepalive: true,
            body: JSON.stringify({ kind: "network", ...details, path: requestUrl.pathname, method })
          }).catch(() => undefined);
        }
        throw error;
      }
    };
    window.fetch = monitoredFetch;

    const onWindowError = (event: ErrorEvent) => {
      const details = errorDetails(event.error ?? event.message);
      reportUserError({ kind: "runtime", ...details, source: event.filename || undefined });
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      reportUserError({ kind: "promise", ...errorDetails(event.reason) });
    };
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      if (window.fetch === monitoredFetch) window.fetch = originalFetch;
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  return null;
}
