import type { FloodApi } from "../lib/api";
import { compareToRange, formatValue, isStale, latestReading, type RangeStatus } from "../lib/readings";
import { ageText, formatUkDateTime, formatUkTime } from "../lib/time";
import type { StationDetail } from "../lib/types";
import { useRemote } from "../lib/useRemote";
import { StatusIcon, type RangeIconKind } from "./Icons";
import { ReadingsChart } from "./ReadingsChart";
import { ErrorMessage } from "./StatusMessage";

const RANGE_TEXT: Record<RangeStatus, string> = {
  below: "Below the typical range",
  within: "Within the typical range",
  above: "Above the typical range",
  "no-range": "Typical range not available",
};

const STATUS_TEXT = {
  active: "Station active",
  suspended: "Station suspended",
  closed: "Station closed",
  unknown: "Station status not reported",
} as const;

function RangeBar({ value, low, high }: { value: number; low: number; high: number }) {
  const lo = Math.min(value, low);
  const hi = Math.max(value, high);
  const pad = (hi - lo) * 0.15 || 0.5;
  const from = lo - pad;
  const to = hi + pad;
  const pct = (v: number) => `${(((v - from) / (to - from)) * 100).toFixed(1)}%`;
  return (
    <div className="range-bar" aria-hidden="true">
      <div className="range-band" style={{ left: pct(low), width: `${(((high - low) / (to - from)) * 100).toFixed(1)}%` }} />
      <div className="range-marker" style={{ left: pct(value) }} />
    </div>
  );
}

function Body({ detail, now }: { detail: StationDetail; now: Date }) {
  const { station, measure, typicalRange, readings } = detail;
  const latest = latestReading(readings, measure?.latest ?? null);
  const unit = measure?.unitName ?? "";
  // The typical range describes the main river level, not the downstream gauge.
  const range = measure?.qualifier === "Downstream Stage" ? null : typicalRange;
  const rangeStatus = latest ? compareToRange(latest.value, range) : "no-range";
  const stale = latest ? isStale(latest, now) : false;
  const offline = station.status === "suspended" || station.status === "closed";
  const place = [station.riverName, station.town, station.catchmentName].filter(Boolean);
  const tableRows = [...readings].reverse().slice(0, 24);

  return (
    <>
      <div className="card-head">
        <h3 id="station-heading" tabIndex={-1}>
          {station.label}
        </h3>
        <span className={`badge ${offline ? "badge-warn" : "badge-neutral"}`}>
          <StatusIcon kind={offline ? "offline" : station.status === "active" ? "within" : "no-range"} />
          <span>{STATUS_TEXT[station.status]}</span>
        </span>
      </div>
      {place.length > 0 && <p className="meta">{place.join(" · ")}</p>}

      {!measure && (
        <div className="message">
          <p className="message-title">This station does not report a water level.</p>
        </div>
      )}

      {measure && !latest && (
        <div className="message message-warn">
          <p className="message-title">No recent reading is available for this station.</p>
          <p>
            {offline
              ? `The station is ${station.status}, so no new readings are being published.`
              : "It may be offline or waiting for its next reading. Try again later or pick a nearby station."}
          </p>
        </div>
      )}

      {measure && latest && (
        <div className="reading">
          <p className="reading-value">
            <span className="sr-only">Latest reading: </span>
            {formatValue(latest.value)} <span className="unit">{unit}</span>
          </p>
          <p className="meta">
            {measure.qualifier} at <time dateTime={latest.time}>{formatUkDateTime(latest.time)}</time> UK time ({ageText(latest.time, now)})
          </p>
          {stale && (
            <p className="message message-warn" role="note">
              <strong>This reading is more than 3 hours old.</strong> The station may be offline, so treat the value with care.
            </p>
          )}
          <p className={`badge range-${rangeStatus}`}>
            <StatusIcon kind={rangeStatus as RangeIconKind} />
            <span>{RANGE_TEXT[rangeStatus]}</span>
          </p>
          {range ? (
            <>
              <RangeBar value={latest.value} low={range.low} high={range.high} />
              <p className="meta">
                Typical range for this station: {formatValue(range.low)} to {formatValue(range.high)} {unit}.
              </p>
            </>
          ) : (
            <p className="meta">
              The Environment Agency has not published a typical range for this station, so the reading cannot be compared.
            </p>
          )}
        </div>
      )}

      {detail.readingsError && (
        <div className="message message-warn" role="note">
          <p className="message-title">Recent readings could not be loaded.</p>
          <p>The station details above are still correct. Use Refresh to try again.</p>
        </div>
      )}

      {measure && !detail.readingsError && readings.length >= 2 && (
        <div className="chart-wrap">
          <h4>Last 24 hours</h4>
          <ReadingsChart readings={readings} range={range} unit={unit} />
          <details className="message-details">
            <summary>Show the {tableRows.length} most recent readings as a table</summary>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Recent readings table">
              <table>
                <caption className="sr-only">Most recent readings for {station.label}</caption>
                <thead>
                  <tr>
                    <th scope="col">Time (UK)</th>
                    <th scope="col">Level ({unit})</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((r) => (
                    <tr key={r.time}>
                      <td>{formatUkDateTime(r.time)}</td>
                      <td>{formatValue(r.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}
      {measure && !detail.readingsError && readings.length === 1 && (
        <p className="meta">Only one reading is available, which is not enough to draw a chart.</p>
      )}
      {measure && !detail.readingsError && readings.length === 0 && latest && (
        <p className="meta">No readings from the last 24 hours, so there is no chart to show.</p>
      )}
    </>
  );
}

export function StationDetailView({ api, stationId }: { api: FloodApi; stationId: string }) {
  const { status, data, error, updatedAt, reload } = useRemote((signal) => api.getStationDetail(stationId, { signal }), `station:${stationId}`);
  const busy = status === "loading" || status === "refreshing";
  return (
    <div className="detail">
      <p className="sr-only" role="status">
        {status === "loading" ? "Loading station." : data ? `Showing the latest reading for ${data.station.label}.` : error ? "Station could not be loaded." : ""}
      </p>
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
        <button type="button" className="button button-secondary" onClick={reload} disabled={busy}>
          Refresh<span className="sr-only"> station reading</span>
        </button>
      </div>
      {status === "loading" && (
        <p className="loading">
          <span className="spinner" aria-hidden="true" /> Loading station…
        </p>
      )}
      {error && !data && <ErrorMessage error={error} onRetry={reload} />}
      {error && data && (
        <div className="message message-error" role="alert">
          <p className="message-title">Could not refresh. The reading below may be out of date.</p>
          <button type="button" className="button" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {data && <Body detail={data} now={updatedAt ?? new Date()} />}
    </div>
  );
}
