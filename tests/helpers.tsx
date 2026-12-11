import axe from "axe-core";
import { vi } from "vitest";
import { API_BASE } from "../src/lib/api";
import areaFixture from "./fixtures/flood-area-121WAC922.json";
import floodsSnapshot from "./fixtures/floods-snapshot.json";
import readings1029 from "./fixtures/readings-1029TH.json";
import station1029 from "./fixtures/station-1029TH.json";
import searchBourton from "./fixtures/stations-search-bourton.json";

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export async function runAxe(container: HTMLElement) {
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
  });
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(" | ")})`);
}

/** The live snapshot, with the first four warnings changed to one of each severity. */
export function allSeverities() {
  const levels: [number, string][] = [
    [1, "Severe Flood Warning"],
    [2, "Flood Warning"],
    [3, "Flood Alert"],
    [4, "Warning no longer in force"],
  ];
  return {
    ...floodsSnapshot,
    items: floodsSnapshot.items.slice(0, 4).map((item, i) => ({ ...item, severityLevel: levels[i][0], severity: levels[i][1] })),
  };
}

export function readingsEndingAt(value: number) {
  return { ...readings1029, items: readings1029.items.map((r, i) => (i === 0 ? { ...r, value } : r)) };
}

export type Handler = () => Response | Promise<Response>;

/** Route fetch by URL prefix. Longest prefix wins. Unknown URLs fail the test loudly. */
export function mockApi(table: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: string) => {
    const url = String(input);
    const keys = Object.keys(table)
      .filter((k) => url.startsWith(`${API_BASE}${k}`))
      .sort((a, b) => b.length - a.length);
    if (keys.length === 0) throw new Error(`Unexpected request: ${url}`);
    return table[keys[0]]();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export const happyTable = (): Record<string, Handler> => ({
  "/id/floods": () => json(allSeverities()),
  "/id/floodAreas/": () => json(areaFixture),
  "/id/stations?": () => json(searchBourton),
  "/id/stations/1029TH": () => json(station1029),
  "/id/measures/1029TH-level-stage-i-15_min-mASD/readings": () => json(readings1029),
});

export function hangingFetch() {
  const fetchMock = vi.fn(
    (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
