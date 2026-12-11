import { useId, useMemo, useState } from "react";
import type { FloodApi } from "../lib/api";
import { countBySeverity, filterWarnings, latestChange, SEVERITIES, severityInfo } from "../lib/severity";
import { formatUkDateTime, formatUkTime } from "../lib/time";
import type { FloodWarning, SeverityLevel } from "../lib/types";
import { useRemote } from "../lib/useRemote";
import { SeverityIcon } from "./Icons";
import { ErrorMessage, Notice } from "./StatusMessage";

export function SeverityBadge({ level }: { level: SeverityLevel }) {
  const info = severityInfo(level);
  return (
    <span className={`badge badge-sev-${level}`}>
      <SeverityIcon level={level} />
      <span>{info.label}</span>
    </span>
  );
}

function WarningCard({ warning, onFindStations }: { warning: FloodWarning; onFindStations: (w: FloodWarning) => void }) {
  const changed = latestChange(warning);
  const place = [warning.county, warning.riverOrSea].filter(Boolean);
  return (
    <li className="card">
      <article aria-labelledby={`warning-${warning.id}`}>
        <div className="card-head">
          <h3 id={`warning-${warning.id}`}>{warning.area}</h3>
          <SeverityBadge level={warning.severityLevel} />
        </div>
        <p className="meaning">{severityInfo(warning.severityLevel).meaning}</p>
        {place.length > 0 && (
          <p className="meta">
            <span className="meta-label">Where:</span> {place.join(" · ")}
          </p>
        )}
        <p className="meta">
          {warning.timeRaised && (
            <>
              <span className="meta-label">Raised:</span> <time dateTime={warning.timeRaised}>{formatUkDateTime(warning.timeRaised)}</time>
              {changed && changed !== warning.timeRaised ? " · " : ""}
            </>
          )}
          {changed && changed !== warning.timeRaised && (
            <>
              <span className="meta-label">Last changed:</span> <time dateTime={changed}>{formatUkDateTime(changed)}</time>
            </>
          )}
          {!warning.timeRaised && !changed && "No time published."}
        </p>
        {warning.message ? (
          <details className="message-details">
            <summary>Read the full message</summary>
            <p className="message-body">{warning.message}</p>
          </details>
        ) : (
          <p className="meta">No message text was published for this area.</p>
        )}
        <button
          type="button"
          className="button button-secondary"
          aria-label={`Find river stations near this area: ${warning.area}`}
          onClick={() => onFindStations(warning)}
        >
          Find river stations near this area
        </button>
      </article>
    </li>
  );
}

interface Props {
  api: FloodApi;
  onFindStations: (warning: FloodWarning) => void;
}

export function WarningsPanel({ api, onFindStations }: Props) {
  const { status, data, error, updatedAt, reload } = useRemote((signal) => api.getWarnings({ signal }), "warnings");
  const [levels, setLevels] = useState<ReadonlySet<SeverityLevel>>(new Set<SeverityLevel>([1, 2, 3, 4]));
  const [query, setQuery] = useState("");
  const headingId = useId();

  const warnings = useMemo(() => data ?? [], [data]);
  const counts = useMemo(() => countBySeverity(warnings), [warnings]);
  const visible = useMemo(() => filterWarnings(warnings, levels, query), [warnings, levels, query]);
  const filtering = query.trim() !== "" || levels.size < 4;

  function toggle(level: SeverityLevel) {
    setLevels((prev) => {
      const next = new Set(prev);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });
  }

  let announcement = "";
  if (status === "loading") announcement = "Loading flood warnings.";
  else if (status === "refreshing") announcement = "Refreshing flood warnings.";
  else if (data && data.length === 0) announcement = "No flood warnings or alerts are in force.";
  else if (data) announcement = `Showing ${visible.length} of ${data.length} warnings and alerts.`;
  else if (status === "error") announcement = "Flood warnings could not be loaded.";

  return (
    <section className="panel" aria-labelledby={headingId}>
      <div className="panel-head">
        <h2 id={headingId}>Flood warnings and alerts</h2>
        <div className="refresh">
          <span className="updated">
            {updatedAt ? (
              <>
                Last updated <time dateTime={updatedAt.toISOString()}>{formatUkTime(updatedAt)}</time> (UK time)
              </>
            ) : (
              "Not updated yet"
            )}
          </span>
          <button
            type="button"
            className="button button-secondary"
            aria-label="Refresh flood warnings"
            onClick={reload}
            disabled={status === "loading" || status === "refreshing"}
          >
            Refresh
          </button>
        </div>
      </div>

      <p className="count" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      {error && data && (
        <div className="message message-error" role="alert">
          <p className="message-title">Could not refresh. The warnings below may be out of date.</p>
          <button type="button" className="button" onClick={reload}>
            Try again
          </button>
        </div>
      )}

      {status === "loading" && (
        <p className="loading" aria-hidden="true">
          <span className="spinner" /> Loading…
        </p>
      )}
      {error && !data && <ErrorMessage error={error} onRetry={reload} />}

      {data && data.length === 0 && (
        <Notice title="No warnings or alerts are in force in England right now.">
          <p>This list updates when the Environment Agency issues a new warning. Use Refresh to check again.</p>
        </Notice>
      )}

      {data && data.length > 0 && (
        <>
          <form className="filters" role="search" aria-label="Filter warnings" onSubmit={(e) => e.preventDefault()}>
            <div className="field">
              <label htmlFor="warning-search">Search by area or county</label>
              <input
                id="warning-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="For example Durham or Thames"
                autoComplete="off"
              />
            </div>
            <fieldset className="severity-filter">
              <legend>Severity</legend>
              {SEVERITIES.map((s) => (
                <label key={s.level} className="check">
                  <input type="checkbox" checked={levels.has(s.level)} onChange={() => toggle(s.level)} />
                  <span>
                    {s.label} <span className="muted">({counts[s.level]})</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {filtering && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setQuery("");
                  setLevels(new Set<SeverityLevel>([1, 2, 3, 4]));
                }}
              >
                Clear filters
              </button>
            )}
          </form>

          {visible.length === 0 ? (
            <Notice title="No warnings match your filters.">
              <p>Try a different area name or tick more severity levels.</p>
            </Notice>
          ) : (
            <ul className="cards" aria-label="Flood warnings and alerts">
              {visible.map((w) => (
                <WarningCard key={w.id} warning={w} onFindStations={onFindStations} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
