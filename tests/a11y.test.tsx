// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { createFloodApi } from "../src/lib/api";
import station53197 from "./fixtures/station-53197-suspended.json";
import station1029 from "./fixtures/station-1029TH.json";
import { hangingFetch, happyTable, json, mockApi, runAxe } from "./helpers";

// axe-core WCAG 2.0 and 2.1 A and AA rules plus best practices, on the rendered DOM in jsdom.
// jsdom has no layout or stylesheet, so colour contrast is checked separately against the live site.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T13:00:00Z"));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const renderApp = (timeoutMs = 2_000) => render(<App api={createFloodApi({ timeoutMs })} />);

async function pickStation(user: ReturnType<typeof userEvent.setup>, name = /Bourton Dickler/) {
  await user.type(screen.getByLabelText("Station name"), "Bourton");
  await user.click(screen.getByRole("button", { name: "Search stations" }));
  await user.click(await screen.findByRole("button", { name }));
}

describe("accessibility (axe-core)", () => {
  it("loading state", async () => {
    hangingFetch();
    const { container } = renderApp(60_000);
    expect(await runAxe(container)).toEqual([]);
  });

  it("warnings list with all four severities", async () => {
    mockApi(happyTable());
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    expect(await runAxe(container)).toEqual([]);
  });

  it("warnings list with the full message open", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await user.click(screen.getAllByText("Read the full message")[0]);
    expect(await runAxe(container)).toEqual([]);
  });

  it("no warnings in force", async () => {
    mockApi({ ...happyTable(), "/id/floods": () => json({ items: [] }) });
    const { container } = renderApp();
    await screen.findByText("No warnings or alerts are in force in England right now.");
    expect(await runAxe(container)).toEqual([]);
  });

  it("filters with no match", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await user.type(screen.getByLabelText("Search by area or county"), "atlantis");
    await screen.findByText("No warnings match your filters.");
    expect(await runAxe(container)).toEqual([]);
  });

  it("error state", async () => {
    mockApi({ ...happyTable(), "/id/floods": () => json({}, 500) });
    const { container } = renderApp();
    await screen.findByRole("alert");
    expect(await runAxe(container)).toEqual([]);
  });

  it("timeout state", async () => {
    hangingFetch();
    const { container } = renderApp(30);
    await screen.findByText("The Environment Agency service took too long to respond.");
    expect(await runAxe(container)).toEqual([]);
  });

  it("station results and a reading within range, with the table open", async () => {
    mockApi(happyTable());
    const user = userEvent.setup();
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await pickStation(user);
    await screen.findByRole("img", { name: /Line chart/ });
    await user.click(screen.getByText(/most recent readings as a table/));
    expect(await runAxe(container)).toEqual([]);
  });

  it("station without a typical range", async () => {
    mockApi({
      ...happyTable(),
      "/id/stations/1029TH": () => json({ ...station1029, items: { ...station1029.items, stageScale: {} } }),
    });
    const user = userEvent.setup();
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await pickStation(user);
    await screen.findByText("Typical range not available");
    expect(await runAxe(container)).toEqual([]);
  });

  it("suspended station with no reading", async () => {
    mockApi({
      ...happyTable(),
      "/id/stations/53197": () => json(station53197),
      "/id/measures/53197-level-stage-i-15_min-m/readings": () => json({ items: [] }),
      "/id/stations?": () => json({ items: [{ notation: "53197", label: "Witham Friary" }] }),
    });
    const user = userEvent.setup();
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await pickStation(user, /Witham Friary/);
    await screen.findByText("No recent reading is available for this station.");
    expect(await runAxe(container)).toEqual([]);
  });

  it("stale reading and a failed readings request", async () => {
    vi.setSystemTime(new Date("2026-12-11T20:00:00Z"));
    mockApi({ ...happyTable(), "/id/measures/1029TH-level-stage-i-15_min-mASD/readings": () => json({}, 500) });
    const user = userEvent.setup();
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await pickStation(user);
    await screen.findByText("Recent readings could not be loaded.");
    expect(await runAxe(container)).toEqual([]);
  });

  it("station search with no results and with an error", async () => {
    mockApi({ ...happyTable(), "/id/stations?": () => json({ items: [] }) });
    const user = userEvent.setup();
    const { container } = renderApp();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await user.type(screen.getByLabelText("Station name"), "zzzz");
    await user.click(screen.getByRole("button", { name: "Search stations" }));
    await screen.findByText(/No river-level stations found/);
    expect(await runAxe(container)).toEqual([]);
    cleanup();

    mockApi({ ...happyTable(), "/id/stations?": () => json({}, 503) });
    const second = renderApp();
    const user2 = userEvent.setup();
    await screen.findByRole("list", { name: "Flood warnings and alerts" });
    await user2.type(screen.getByLabelText("Station name"), "zzzz");
    await user2.click(screen.getByRole("button", { name: "Search stations" }));
    await screen.findByText(/had a problem \(error 503\)/);
    expect(await runAxe(second.container)).toEqual([]);
  });
});
