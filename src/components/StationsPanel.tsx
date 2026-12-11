import { useEffect, useId, useState } from "react";
import type { FloodApi } from "../lib/api";
import { useRemote } from "../lib/useRemote";
import type { Station } from "../lib/types";
import { StationDetailView } from "./StationDetailView";
import { ErrorMessage, Notice } from "./StatusMessage";

export interface NearRequest {
  areaId: string;
  areaName: string;
  nonce: number;
}

type Query = { kind: "search"; term: string } | { kind: "near"; areaId: string; areaName: string };

interface ResultsProps {
  api: FloodApi;
  query: Query;
  selectedId: string | null;
  onSelect: (station: Station) => void;
}

const STATUS_WORD = { active: "", suspended: "Suspended", closed: "Closed", unknown: "" } as const;

function StationResults({ api, query, selectedId, onSelect }: ResultsProps) {
  const key = query.kind === "search" ? `search:${query.term}` : `near:${query.areaId}`;
  const { status, data, error, reload } = useRemote(
    (signal) => (query.kind === "search" ? api.searchStations(query.term, { signal }) : api.stationsNearArea(query.areaId, { signal })),
    key,
  );
  const what = query.kind === "search" ? `“${query.term}”` : `${query.areaName}`;

  let announcement = "";
  if (status === "loading") announcement = `Looking for stations ${query.kind === "search" ? "matching" : "near"} ${what}.`;
  else if (data && data.stations.length === 0) announcement = `No stations found ${query.kind === "search" ? "for" : "near"} ${what}.`;
  else if (data) announcement = `${data.stations.length}${data.truncated ? " or more" : ""} station${data.stations.length === 1 ? "" : "s"} found ${query.kind === "search" ? "for" : "within 10 km of"} ${what}.`;
  else if (error) announcement = "Station search failed.";

  return (
    <div>
      <p className="count" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
      {status === "loading" && (
        <p className="loading" aria-hidden="true">
          <span className="spinner" /> Searching…
        </p>
      )}
      {error && <ErrorMessage error={error} onRetry={reload} />}
      {data && data.stations.length === 0 && (
        <Notice title={`No river-level stations found ${query.kind === "search" ? `matching ${what}` : `near ${what}`}.`}>
          <p>{query.kind === "search" ? "Search by the station name, which is often a town or bridge, for example “Bourton” or “Richmond”." : "Try searching by name instead."}</p>
        </Notice>
      )}
      {data && data.stations.length > 0 && (
        <>
          {data.truncated && <p className="meta">Showing the first {data.stations.length} stations. Narrow your search to see others.</p>}
          <ul className="station-list" aria-label="Stations found">
            {data.stations.map((s) => (
              <li key={s.id}>
                <button type="button" className="station-button" aria-pressed={s.id === selectedId} onClick={() => onSelect(s)}>
                  <span className="station-name">{s.label}</span>
                  <span className="meta">
                    {[s.riverName, s.town].filter(Boolean).join(" · ") || "No river or town listed"}
                    {STATUS_WORD[s.status] ? ` · ${STATUS_WORD[s.status]}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function StationsPanel({ api, nearRequest }: { api: FloodApi; nearRequest: NearRequest | null }) {
  const [query, setQuery] = useState<Query | null>(null);
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<Station | null>(null);
  const headingId = useId();

  useEffect(() => {
    if (!nearRequest) return;
    setQuery({ kind: "near", areaId: nearRequest.areaId, areaName: nearRequest.areaName });
    setSelected(null);
    // Move focus to the section so keyboard and screen-reader users land on the results.
    document.getElementById(headingId)?.focus();
  }, [nearRequest, headingId]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const term = text.trim();
    if (!term) return;
    setQuery({ kind: "search", term });
    setSelected(null);
  }

  return (
    <section className="panel" aria-labelledby={headingId}>
      <h2 id={headingId} tabIndex={-1}>
        River level stations
      </h2>
      <p className="meta">
        Pick a station to compare its latest reading with its typical range. Search by name, or use “Find river stations near this area” on a warning.
      </p>
      <form className="filters" role="search" aria-label="Find a river level station" onSubmit={submit}>
        <div className="field">
          <label htmlFor="station-search">Station name</label>
          <input
            id="station-search"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="For example Bourton or Richmond"
            autoComplete="off"
          />
        </div>
        <button type="submit" className="button" disabled={text.trim() === ""}>
          Search stations
        </button>
      </form>

      {!query && (
        <p className="count" role="status" aria-live="polite">
          Search for a station to see its latest river level.
        </p>
      )}
      {query && <StationResults api={api} query={query} selectedId={selected?.id ?? null} onSelect={setSelected} />}

      {selected && (
        <div className="selected">
          <StationDetailView key={selected.id} api={api} stationId={selected.id} />
        </div>
      )}
    </section>
  );
}
