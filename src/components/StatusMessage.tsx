import { describeError, type ApiError } from "../lib/errors";

export function ErrorMessage({ error, onRetry, retryLabel = "Try again" }: { error: ApiError; onRetry?: () => void; retryLabel?: string }) {
  const { title, hint } = describeError(error);
  return (
    <div className="message message-error" role="alert">
      <p className="message-title">{title}</p>
      {hint && <p>{hint}</p>}
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="message">
      <p className="message-title">{title}</p>
      {children}
    </div>
  );
}
