import { ApiError } from "./errors";

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * GET a JSON document. Every failure becomes an ApiError with a kind the UI can describe:
 * network, timeout, http, parse or aborted (the caller cancelled it).
 * Timeout and caller cancellation both use AbortController.
 */
export async function getJson(url: string, options: RequestOptions = {}): Promise<unknown> {
  const { signal, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  if (signal?.aborted) throw new ApiError("aborted", "Request cancelled.");

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onCallerAbort = () => controller.abort();
  signal?.addEventListener("abort", onCallerAbort, { once: true });

  try {
    let response: Response;
    try {
      response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    } catch (error) {
      if (signal?.aborted) throw new ApiError("aborted", "Request cancelled.");
      if (timedOut) throw new ApiError("timeout", `No response within ${Math.round(timeoutMs / 1000)} seconds.`);
      if (error instanceof DOMException && error.name === "AbortError") throw new ApiError("aborted", "Request cancelled.");
      throw new ApiError("network", "The network request failed.");
    }
    if (!response.ok) throw new ApiError("http", `HTTP ${response.status}`, response.status);
    try {
      return await response.json();
    } catch {
      if (signal?.aborted) throw new ApiError("aborted", "Request cancelled.");
      if (timedOut) throw new ApiError("timeout", `No response within ${Math.round(timeoutMs / 1000)} seconds.`);
      throw new ApiError("parse", "The response was not valid JSON.");
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onCallerAbort);
  }
}
