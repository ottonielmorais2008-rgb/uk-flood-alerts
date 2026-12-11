import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./errors";

export interface RemoteState<T> {
  status: "loading" | "refreshing" | "success" | "error";
  key: string;
  /** Kept while refreshing and after a failed refresh, so the screen never goes blank. */
  data: T | null;
  error: ApiError | null;
  updatedAt: Date | null;
}

/**
 * Loads data with an AbortController. A new key or a refresh cancels the request in flight.
 * Old data stays visible while refreshing and after a failed refresh (stale-while-revalidate).
 */
export function useRemote<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string,
): RemoteState<T> & { reload: () => void } {
  const [state, setState] = useState<RemoteState<T>>({ status: "loading", key, data: null, error: null, updatedAt: null });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) =>
      prev.key === key && prev.data !== null
        ? { ...prev, status: "refreshing", error: null }
        : { status: "loading", key, data: null, error: null, updatedAt: null },
    );
    loadRef
      .current(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ status: "success", key, data, error: null, updatedAt: new Date() });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const apiError = error instanceof ApiError ? error : new ApiError("network", "Unexpected error.");
        setState((prev) => ({ ...prev, status: "error", key, error: apiError, data: prev.key === key ? prev.data : null }));
      });
    return () => controller.abort();
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
