# UK Flood Alerts

A live dashboard of **flood warnings and river levels for England**, built on the Environment Agency real-time flood-monitoring API.

**Live demo:** https://uk-flood-alerts.vercel.app

It is a small React app built around one job: reading a public API that is sometimes slow or incomplete, and **failing gracefully**. Slow responses, empty results, errors, offline stations and missing data each have a clear, accessible state.

> **This is not an official warning service.** For official information and to sign up for warnings, use [GOV.UK check for flooding](https://check-for-flooding.service.gov.uk/). In an emergency, call 999.

## Features

**Flood warnings and alerts**

- Every current warning with its **severity**, area, county, river or sea, the time it was raised and when it last changed, and the full message on request.
- The four official levels: Severe Flood Warning, Flood Warning, Flood Alert and Warning no longer in force. Most severe first, then most recently changed.
- **Filter by severity** (with a count for each level) and **search by area or county**. Every word you type must match.
- A "Find river stations near this area" button on each warning.

**River level stations**

- Search stations by name, or find those within 10 km of a warning area.
- Pick a station to see its **latest reading compared with the station's typical range** (`typicalRangeLow` and `typicalRangeHigh` from the API's `stageScale`): below, within or above.
- A chart of the last 24 hours (up to 96 readings) with the typical range shaded, plus the same readings as a table.

**Always visible:** a "last updated" time (UK time) with a Refresh button on the warnings and on the selected station, the data attribution, and the not-official notice with the GOV.UK link.

## How failures are handled

| Situation | What you see |
| --- | --- |
| Loading | A spinner and an announced "Loading…" message |
| No warnings in force | A clear "No warnings or alerts are in force" message, no empty list |
| Network failure, HTTP 404, 429, 5xx, unreadable response | A plain-English error with a Try again button |
| Slow service | A **15 second timeout** per request (`AbortController`), then a timeout message |
| You leave, search again or refresh | The request in flight is **cancelled** with `AbortController`, so an old answer cannot overwrite a newer one |
| Refresh fails | The previous data **stays on screen** with a "may be out of date" notice |
| Station is suspended or closed, or has no reading | "No recent reading is available", with the reason, and no chart |
| Latest reading older than 3 hours | A warning that the station may be offline |
| No typical range published | "Typical range not available" and no comparison, instead of a wrong one |
| Readings request fails but the station loads | The station is shown with a note, not an error page |
| Malformed items in the API response | Skipped, never a crash |

Real quirks of the API that are handled: a single measure comes back as an object rather than a list, `latestReading` is only a URL for suspended stations, a reading `value` can be a list, flood times have no time zone (they are UK local time and are shown as published), and `status` can be missing.

## Accessibility

Built to WCAG 2.1 AA:

- **Severity is never colour alone.** Each level has its own text label and its own icon shape (octagon, triangle, diamond, tick), and the colours are only a reinforcement.
- Reading comparisons also use text and an icon ("Within the typical range").
- `aria-live` regions announce result counts ("Showing 3 of 9 warnings and alerts."), loading and errors. Errors use `role="alert"`.
- Every input has a visible `<label>`; the filter and search forms are `search` landmarks; a skip link jumps to the content.
- Built from native controls (buttons, inputs, checkboxes, disclosure widgets), with a strong visible focus ring and controls at least 44 px tall. A manual keyboard-only pass is listed under "Not yet tested".
- The chart has a text description, and the same data is available as a table.
- Times use `<time>`; decorative icons are hidden from screen readers; the spinner stops with `prefers-reduced-motion`.

## Tech

React 19, TypeScript, Vite, Vitest, Testing Library, axe-core, ESLint, GitHub Actions and Vercel. The only runtime dependencies are React and React DOM. There is no API key and no backend: the browser calls the Environment Agency API directly, which allows cross-origin requests.

## Data

[Environment Agency real-time flood-monitoring API](https://environment.data.gov.uk/flood-monitoring/doc/reference) (beta service), under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Contains public sector information licensed under the Open Government Licence v3.0. This is an independent portfolio project, not an official service.

## Run it locally

Requires Node.js 20.9 or newer.

```bash
npm ci
npm run dev        # http://localhost:5173
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run the tests once |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Typecheck and build to `dist/` |

## Tests

`npm test` runs **95 tests**. CI runs lint, typecheck, tests and build on every push and pull request.

- **API layer** (mocked `fetch`, with real API responses saved as fixtures): URLs and query strings, parsing of warnings, stations, readings and typical ranges, an empty list, malformed items, a missing `items` field, unreadable JSON, HTTP 404, 429, 500 and 503, a network failure, **timeout**, caller abort, an already-aborted signal, a single measure given as an object, a suspended station with a URL as its latest reading, a station with no measures, a failing readings request, bad readings, and a missing flood-area location.
- **Logic**: severity filtering, sorting and searching, comparison with the typical range (including the boundaries), stale readings, UK time conversion across winter and summer, and age text.
- **UI** (Testing Library): loading, empty, error and retry, network and timeout states, cancelling on unmount, keeping old data when a refresh fails, refresh, severity filter and search with count announcements, station search and selection, above, within and below the typical range, no typical range, suspended station, stale reading, failed readings, no search results and nearby stations.
- **Accessibility**: axe-core (WCAG 2.0 and 2.1 A and AA rules plus best practices) runs in 13 states of the app, with no violations.

- **Live check**: axe-core (same rule set, including colour contrast) was also run in headless Chrome against the deployed site, in 11 states: warnings loaded, a message open, a filter with no match, station results, a station with its chart, the same with the readings table open, stations near a warning area, a simulated API error (503), a simulated timeout, a simulated empty list, and a 375 px mobile width. Result: **0 violations in all 11 states**, and no horizontal scrolling at 375 px. In the two chart states axe could not decide colour contrast automatically for the chart text and the scrolling table (reported as "needs review", not as a failure); the colours used there, #374151 on #cfe8d6 and on white, and #1b1b1b on #eef2f6 and white, measure 7.9:1 or better, but that was a calculation, not a screen-reader or human check.

**Not yet tested:**

- A manual screen-reader pass (for example NVDA or VoiceOver) and a manual keyboard-only walkthrough.
- Colour contrast inside the unit tests: jsdom has no layout or stylesheet, so contrast is only covered by the live check above.
- Real-device, Safari and Firefox testing.
- Behaviour during a major flood event: when the live API was checked there were only Flood Alerts, so Severe Flood Warning and Flood Warning appear in the tests with real records whose severity was edited, not with live ones.

## Project layout

```
src/
  lib/http.ts          fetch with timeout and cancellation, error mapping
  lib/api.ts           Environment Agency client and response parsing
  lib/severity.ts      severity labels, filtering, sorting
  lib/readings.ts      typical-range comparison, stale readings
  lib/time.ts          UK time formatting
  lib/useRemote.ts     loading hook: cancel, refresh, keep old data
  components/          warnings, stations, chart, icons
tests/                 Vitest suites and real API fixtures
```

## Licence

MIT
