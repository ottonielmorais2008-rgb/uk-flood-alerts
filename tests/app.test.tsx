// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { createFloodApi } from "../src/lib/api";
import station0009 from "./fixtures/station-0009-tidal.json";
import station53197 from "./fixtures/station-53197-suspended.json";
import station1029 from "./fixtures/station-1029TH.json";
import { allSeverities, hangingFetch, happyTable, json, mockApi, readingsEndingAt } from "./helpers";

const NOW = new Date("2026-12-11T13:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function renderApp(timeoutMs = 2_000) {
  return render(<App api={createFloodApi({ timeoutMs })} />);
}

const warningsStatus = () => screen.getAllByRole("status")[0];

describe("flood warnings", () => {
  it("shows a loading state, then every warning with its severity as text", async () => {
    mockApi(happyTable());
    renderApp();
    expect(warningsStatus().textContent).toBe("Loading flood warnings.");
    await waitFor(() => expect(warningsStatus().textContent).toBe("Showing 4 of 4 warnings and alerts."));
    const list = screen.getByRole("list", { name: "Flood warnings and alerts" });
    const cards = within(list).getAllByRole("article");
    expect(cards).toHaveLength(4);
    // Most severe first, and the label is real text on each card.
    const labels = cards.map((c) => within(c).getByText(/Flood Warning|Flood Alert|Warning no longer in force/).textContent);
    expect(labels).toEqual(["Severe Flood Warning", "Flood Warning", "Flood Alert", "Warning no longer in force"]);
    // Each severity has a decorative icon that is hidden from screen readers.
    expect(list.querySelectorAll("svg[aria-hidden='true']").length).toBeGreaterThanOrEqual(4);
  });

  it("shows when each warning was raised and last changed, in UK time", async () => {
    mockApi(happyTable());
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    expect(screen.getAllByText(/Raised:/).length).toBe(4);
    expect(screen.getAllByText("11 Dec 2026, 11:57").length).toBeGreaterThan(0);
  });

  it("shows a last-updated time", async () => {
    mockApi(happyTable());
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    expect(screen.getAllByText(/Last updated/)[0].textContent).toContain("13:00:00");
  });

  it("shows a clear empty state when no warnings are in force", async () => {
    mockApi({ ...happyTable(), "/id/floods": () => json({ items: [] }) });
    renderApp();
    expect(await screen.findByText("No warnings or alerts are in force in England right now.")).toBeTruthy();
    expect(warningsStatus().textContent).toBe("No flood warnings or alerts are in force.");
    expect(screen.queryByRole("list", { name: "Flood warnings and alerts" })).toBeNull();
    expect(screen.queryByLabelText("Search by area or county")).toBeNull();
  });

  it("shows an error with a retry button, and recovers", async () => {
    let fail = true;
    mockApi({ ...happyTable(), "/id/floods": () => (fail ? json({}, 503) : json(allSeverities())) });
    const user = userEvent.setup();
    renderApp();
    const alert = await screen.findByText(/had a problem \(error 503\)/);
    expect(alert.closest("[role=alert]")).toBeTruthy();
    expect(warningsStatus().textContent).toBe("Flood warnings could not be loaded.");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(warningsStatus().textContent).toBe("Showing 4 of 4 warnings and alerts."));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a network error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    renderApp();
    expect(await screen.findByText("Could not reach the Environment Agency service.")).toBeTruthy();
  });

  it("shows a timeout state when the service never answers", async () => {
    hangingFetch();
    renderApp(30);
    expect(await screen.findByText("The Environment Agency service took too long to respond.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("cancels the request in flight when the page is closed", async () => {
    const fetchMock = hangingFetch();
    const { unmount } = renderApp(60_000);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const signal = fetchMock.mock.calls[0][1]?.signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("keeps the old warnings on screen when a refresh fails", async () => {
    let fail = false;
    mockApi({ ...happyTable(), "/id/floods": () => (fail ? json({}, 500) : json(allSeverities())) });
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    fail = true;
    await user.click(screen.getByRole("button", { name: "Refresh flood warnings" }));
    expect(await screen.findByText("Could not refresh. The warnings below may be out of date.")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Flood warnings and alerts" })).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });

  it("refreshes on demand and picks up new data", async () => {
    let body = allSeverities();
    mockApi({ ...happyTable(), "/id/floods": () => json(body) });
    const user = userEvent.setup();
    renderApp();
    await waitFor(() => expect(warningsStatus().textContent).toBe("Showing 4 of 4 warnings and alerts."));
    body = { ...body, items: body.items.slice(0, 2) };
    await user.click(screen.getByRole("button", { name: "Refresh flood warnings" }));
    await waitFor(() => expect(warningsStatus().textContent).toBe("Showing 2 of 2 warnings and alerts."));
  });

  it("filters by severity, announces the new count and can clear the filter", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await user.click(screen.getByRole("checkbox", { name: /^Flood Alert/ }));
    await waitFor(() => expect(warningsStatus().textContent).toBe("Showing 3 of 4 warnings and alerts."));
    expect(screen.queryByText("Flood Alert", { selector: ".badge span" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(warningsStatus().textContent).toBe("Showing 4 of 4 warnings and alerts."));
  });

  it("searches by county and shows a no-match message", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await user.type(screen.getByLabelText("Search by area or county"), "norfolk");
    await waitFor(() => expect(warningsStatus().textContent).toBe("Showing 2 of 4 warnings and alerts."));
    expect(screen.getByRole("heading", { name: "Hunstanton coast in Norfolk" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Tyne and Wear coast" })).toBeNull();
    await user.clear(screen.getByLabelText("Search by area or county"));
    await user.type(screen.getByLabelText("Search by area or county"), "atlantis");
    expect(await screen.findByText("No warnings match your filters.")).toBeTruthy();
    expect(warningsStatus().textContent).toBe("Showing 0 of 4 warnings and alerts.");
  });

  it("reveals the full message on request", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    const first = screen.getAllByRole("article")[0];
    await user.click(within(first).getByText("Read the full message"));
    expect(within(first).getByText(/High tides today may lead to flooding/)).toBeTruthy();
  });

  it("copes with a warning that has no message, county or times", async () => {
    const body = { items: [{ floodAreaID: "BARE1", severityLevel: 3, severity: "Flood alert" }] };
    mockApi({ ...happyTable(), "/id/floods": () => json(body) });
    renderApp();
    expect(await screen.findByRole("heading", { name: "Unnamed area" })).toBeTruthy();
    expect(screen.getByText("No message text was published for this area.")).toBeTruthy();
    expect(screen.getByText("No time published.")).toBeTruthy();
  });

  it("always shows the data attribution and the not-official notice linking to GOV.UK", async () => {
    mockApi(happyTable());
    renderApp();
    expect(screen.getByText("This is not an official warning service.")).toBeTruthy();
    const gov = screen.getByRole("link", { name: "GOV.UK check for flooding" });
    expect(gov.getAttribute("href")).toBe("https://check-for-flooding.service.gov.uk/");
    expect(screen.getByText(/Data:/).textContent).toContain("Environment Agency");
    expect(screen.getByText(/Data:/).textContent).toContain("Open Government Licence");
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
  });
});

describe("river level stations", () => {
  async function search(user: ReturnType<typeof userEvent.setup>, term = "Bourton") {
    await user.type(screen.getByLabelText("Station name"), term);
    await user.click(screen.getByRole("button", { name: "Search stations" }));
  }

  function stationStatus() {
    return screen.getAllByRole("status").find((el) => /station/i.test(el.textContent ?? "") && !/warnings/.test(el.textContent ?? ""));
  }

  it("starts with an instruction and a disabled search button", () => {
    mockApi(happyTable());
    renderApp();
    expect(screen.getByText("Search for a station to see its latest river level.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Search stations" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("searches, announces the count and shows the reading within the typical range", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await search(user);
    await screen.findByRole("list", { name: "Stations found" });
    expect(screen.getByText("3 stations found for “Bourton”.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Bourton Dickler/ }));
    expect(await screen.findByRole("heading", { name: "Bourton Dickler" })).toBeTruthy();
    expect(screen.getByText("Within the typical range")).toBeTruthy();
    expect(screen.getByText("Typical range for this station: 0.068 to 0.42 mASD.")).toBeTruthy();
    expect(screen.getAllByText("0.168", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: /Line chart of 96 readings/ })).toBeTruthy();
    expect(screen.getByText("Station active")).toBeTruthy();
    expect(screen.getByText(/UK time \(15 minutes ago\)/)).toBeTruthy();
  });

  it("offers the recent readings as an accessible table", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await search(user);
    await user.click(await screen.findByRole("button", { name: /Bourton Dickler/ }));
    await screen.findByRole("heading", { name: "Bourton Dickler" });
    await user.click(screen.getByText("Show the 24 most recent readings as a table"));
    const table = screen.getByRole("table", { name: "Most recent readings for Bourton Dickler" });
    expect(within(table).getAllByRole("row")).toHaveLength(25);
  });

  it.each([
    [0.5, "Above the typical range"],
    [0.01, "Below the typical range"],
    [0.42, "Within the typical range"],
  ])("compares a latest reading of %s with the typical range", async (value, text) => {
    mockApi({
      ...happyTable(),
      "/id/measures/1029TH-level-stage-i-15_min-mASD/readings": () => json(readingsEndingAt(value)),
    });
    const user = userEvent.setup();
    renderApp();
    await search(user);
    await user.click(await screen.findByRole("button", { name: /Bourton Dickler/ }));
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("says so clearly when a station has no typical range", async () => {
    mockApi({
      ...happyTable(),
      "/id/stations/1029TH": () => json({ ...station1029, items: { ...station1029.items, stageScale: { datum: 1 } } }),
    });
    const user = userEvent.setup();
    renderApp();
    await search(user);
    await user.click(await screen.findByRole("button", { name: /Bourton Dickler/ }));
    expect(await screen.findByText("Typical range not available")).toBeTruthy();
    expect(screen.getByText(/has not published a typical range/)).toBeTruthy();
    expect(screen.getByRole("img", { name: /Line chart/ })).toBeTruthy();
  });

  it("works for a tidal station with a single measure and no typical range", async () => {
    mockApi({
      ...happyTable(),
      "/id/stations/0009": () => json(station0009),
      "/id/measures/0009-level-tidal_level-i-15_min-mAOD/readings": () =>
        json({ items: [{ dateTime: "2026-12-11T12:30:00Z", value: -0.049 }, { dateTime: "2026-12-11T12:15:00Z", value: -0.303 }] }),
      "/id/stations?": () => json({ items: [{ notation: "0009", label: "Richmond", riverName: "Thames Tideway", town: "Richmond" }] }),
    });
    const user = userEvent.setup();
    renderApp();
    await search(user, "Richmond");
    await user.click(await screen.findByRole("button", { name: /Richmond/ }));
    await screen.findByRole("heading", { name: "Richmond" });
    expect(await screen.findByText("Typical range not available")).toBeTruthy();
    expect(screen.getByText(/Tidal Level at/)).toBeTruthy();
  });

  it("explains a suspended station with no reading and never crashes", async () => {
    mockApi({
      ...happyTable(),
      "/id/stations/53197": () => json(station53197),
      "/id/measures/53197-level-stage-i-15_min-m/readings": () => json({ items: [] }),
      "/id/stations?": () => json({ items: [{ notation: "53197", label: "Witham Friary", riverName: "Somerset Frome", status: "http://environment.data.gov.uk/flood-monitoring/def/core/statusSuspended" }] }),
    });
    const user = userEvent.setup();
    renderApp();
    await search(user, "Witham");
    expect(await screen.findByText(/Suspended/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Witham Friary/ }));
    expect(await screen.findByText("No recent reading is available for this station.")).toBeTruthy();
    expect(screen.getByText("Station suspended")).toBeTruthy();
    expect(screen.getByText("The station is suspended, so no new readings are being published.")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("warns when the latest reading is more than three hours old", async () => {
    vi.setSystemTime(new Date("2026-12-11T18:00:00Z"));
    mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await search(user);
    await user.click(await screen.findByRole("button", { name: /Bourton Dickler/ }));
    expect(await screen.findByText("This reading is more than 3 hours old.")).toBeTruthy();
    expect(screen.getByText(/5 hours ago/)).toBeTruthy();
  });

  it("keeps the station and says so when only the readings fail", async () => {
    mockApi({ ...happyTable(), "/id/measures/1029TH-level-stage-i-15_min-mASD/readings": () => json({}, 500) });
    const user = userEvent.setup();
    renderApp();
    await search(user);
    await user.click(await screen.findByRole("button", { name: /Bourton Dickler/ }));
    expect(await screen.findByText("Recent readings could not be loaded.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Bourton Dickler" })).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("shows an error when the station itself cannot be loaded, with retry", async () => {
    let fail = true;
    mockApi({
      ...happyTable(),
      "/id/stations/1029TH": () => (fail ? json({}, 404) : json(station1029)),
    });
    const user = userEvent.setup();
    renderApp();
    await search(user);
    await user.click(await screen.findByRole("button", { name: /Bourton Dickler/ }));
    expect(await screen.findByText("That record was not found.")).toBeTruthy();
    fail = false;
    await user.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(await screen.findByRole("heading", { name: "Bourton Dickler" })).toBeTruthy();
  });

  it("shows an empty state when no station matches", async () => {
    mockApi({ ...happyTable(), "/id/stations?": () => json({ items: [] }) });
    const user = userEvent.setup();
    renderApp();
    await search(user, "zzzz");
    expect(await screen.findByText("No river-level stations found matching “zzzz”.")).toBeTruthy();
    expect(stationStatus()?.textContent).toBe("No stations found for “zzzz”.");
  });

  it("shows an error when the station search fails, and retries", async () => {
    let fail = true;
    mockApi({ ...happyTable(), "/id/stations?": () => (fail ? json({}, 502) : json({ items: [{ notation: "X1", label: "Xtown" }] })) });
    const user = userEvent.setup();
    renderApp();
    await search(user);
    expect(await screen.findByText(/had a problem \(error 502\)/)).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Xtown/ })).toBeTruthy();
  });

  it("finds stations near a warning area", async () => {
    const fetchMock = mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    const [first] = screen.getAllByRole("button", { name: /Find river stations near this area/ });
    await user.click(first);
    await screen.findByRole("list", { name: "Stations found" });
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("/id/floodAreas/"))).toBe(true);
    expect(urls.some((u) => u.includes("lat=54.87693") && u.includes("dist=10"))).toBe(true);
    expect(screen.getByText(/3 stations found within 10 km of/)).toBeTruthy();
  });

  it("explains an area that has no location", async () => {
    mockApi({ ...happyTable(), "/id/floodAreas/": () => json({ items: { notation: "X" } }) });
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await user.click(screen.getAllByRole("button", { name: /Find river stations near this area/ })[0]);
    expect(await screen.findByText(/no published location/)).toBeTruthy();
  });

  it("ignores a station search that is only whitespace", async () => {
    const fetchMock = mockApi(happyTable());
    const user = userEvent.setup();
    renderApp();
    await user.type(screen.getByLabelText("Station name"), "   ");
    expect((screen.getByRole("button", { name: "Search stations" }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText("Station name"), "{Enter}");
    expect(fetchMock.mock.calls.every((c) => String(c[0]).includes("/id/floods"))).toBe(true);
  });
});
