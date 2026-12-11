import { useMemo, useState } from "react";
import { createFloodApi, type FloodApi } from "./lib/api";
import type { FloodWarning } from "./lib/types";
import { StationsPanel, type NearRequest } from "./components/StationsPanel";
import { WarningsPanel } from "./components/WarningsPanel";

export function App({ api }: { api?: FloodApi }) {
  const defaultApi = useMemo(() => createFloodApi(), []);
  const client = api ?? defaultApi;
  const [near, setNear] = useState<NearRequest | null>(null);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <h1>UK Flood Alerts</h1>
        <p>Current flood warnings and river levels for England.</p>
      </header>
      <main id="main">
        <div className="disclaimer" role="note">
          <strong>This is not an official warning service.</strong> For official information and to sign up for warnings, use{" "}
          <a href="https://check-for-flooding.service.gov.uk/">GOV.UK check for flooding</a>. In an emergency, call 999.
        </div>
        <div className="grid">
          <WarningsPanel
            api={client}
            onFindStations={(w: FloodWarning) => setNear((prev) => ({ areaId: w.floodAreaId, areaName: w.area, nonce: (prev?.nonce ?? 0) + 1 }))}
          />
          <StationsPanel api={client} nearRequest={near} />
        </div>
      </main>
      <footer className="site-footer">
        <p>
          Data: <a href="https://environment.data.gov.uk/flood-monitoring/doc/reference">Environment Agency real-time flood-monitoring API</a>, under the{" "}
          <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>. Contains public sector information
          licensed under the Open Government Licence v3.0.
        </p>
        <p>
          <a href="https://github.com/ottonielmorais2008-rgb/uk-flood-alerts">Source code on GitHub</a>
        </p>
      </footer>
    </>
  );
}
