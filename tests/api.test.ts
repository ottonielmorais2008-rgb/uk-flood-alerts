import { afterEach, describe, expect, it, vi } from "vitest";
import { API_BASE, createFloodApi, parseTypicalRange, parseWarning, pickMeasure } from "../src/lib/api";
import { ApiError } from "../src/lib/errors";
import areaFixture from "./fixtures/flood-area-121WAC922.json";
import floodsSnapshot from "./fixtures/floods-snapshot.json";
import readings1029 from "./fixtures/readings-1029TH.json";
import station1029 from "./fixtures/station-1029TH.json";
import station0009 from "./fixtures/station-0009-tidal.json";
import station53197 from "./fixtures/station-53197-suspended.json";
import searchBourton from "./fixtures/stations-search-bourton.json";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function route(table: Record<string, () => Response | Promise<Response>>) {
  return vi.fn(async (input: string) => {
    const url = String(input);
    const key = Object.keys(table).find((k) => url.startsWith(`${API_BASE}${k}`));
    if (!key) throw new Error(`Unexpected request: ${url}`);
    return table[key]();
  });
}

/** A fetch that never answers but honours the abort signal, like the real one. */
function hangingFetch() {
  return vi.fn(
    (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("getWarnings", () => {
  it("reads the live snapshot and keeps the fields the dashboard needs", async () => {
    const fetchMock = route({ "/id/floods": () => json(floodsSnapshot) });
    vi.stubGlobal("fetch", fetchMock);
    const warnings = await createFloodApi().getWarnings();
    expect(warnings.length).toBe(floodsSnapshot.items.length);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE}/id/floods`);
    const first = warnings[0];
    expect(first.severityLevel).toBe(floodsSnapshot.items[0].severityLevel);
    expect(first.area).toBe(floodsSnapshot.items[0].description);
    expect(first.county).toContain(",");
    expect(first.timeRaised).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("returns an empty list when no warnings are in force", async () => {
    vi.stubGlobal("fetch", route({ "/id/floods": () => json({ meta: {}, items: [] }) }));
    expect(await createFloodApi().getWarnings()).toEqual([]);
  });

  it("skips malformed items instead of crashing", async () => {
    const good = floodsSnapshot.items[0];
    const body = { items: [good, null, "text", { ...good, severityLevel: 9 }, { description: "no id or level" }, { ...good, floodAreaID: undefined, "@id": undefined }] };
    vi.stubGlobal("fetch", route({ "/id/floods": () => json(body) }));
    const warnings = await createFloodApi().getWarnings();
    expect(warnings).toHaveLength(1);
  });

  it("copes with missing optional fields", () => {
    const parsed = parseWarning({ floodAreaID: "X1", severityLevel: 2 });
    expect(parsed).toMatchObject({ id: "X1", area: "Unnamed area", county: "", riverOrSea: "", message: "", timeRaised: null });
  });

  it("rejects a body without items as a parse error", async () => {
    vi.stubGlobal("fetch", route({ "/id/floods": () => json({ hello: "world" }) }));
    await expect(createFloodApi().getWarnings()).rejects.toMatchObject({ kind: "parse" });
  });

  it("rejects when items is not a list", async () => {
    vi.stubGlobal("fetch", route({ "/id/floods": () => json({ items: {} }) }));
    await expect(createFloodApi().getWarnings()).rejects.toMatchObject({ kind: "parse" });
  });

  it("maps unreadable JSON to a parse error", async () => {
    vi.stubGlobal("fetch", route({ "/id/floods": () => new Response("<html>oops</html>", { status: 200 }) }));
    await expect(createFloodApi().getWarnings()).rejects.toMatchObject({ kind: "parse" });
  });

  it.each([404, 429, 500, 503])("maps HTTP %i to an http error with its status", async (status) => {
    vi.stubGlobal("fetch", route({ "/id/floods": () => json({}, status) }));
    await expect(createFloodApi().getWarnings()).rejects.toMatchObject({ kind: "http", status });
  });

  it("maps a failed fetch to a network error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(createFloodApi().getWarnings()).rejects.toMatchObject({ kind: "network" });
  });

  it("times out with AbortController when the service never answers", async () => {
    const fetchMock = hangingFetch();
    vi.stubGlobal("fetch", fetchMock);
    const error = await createFloodApi({ timeoutMs: 20 }).getWarnings().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "timeout" });
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it("reports a caller cancellation as aborted, not as a timeout", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const controller = new AbortController();
    const promise = createFloodApi({ timeoutMs: 5_000 }).getWarnings({ signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ kind: "aborted" });
  });

  it("does not even call fetch when the signal is already aborted", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();
    await expect(createFloodApi().getWarnings({ signal: controller.signal })).rejects.toMatchObject({ kind: "aborted" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("station search", () => {
  it("builds the search URL for level stations and parses the results", async () => {
    const fetchMock = route({ "/id/stations": () => json(searchBourton) });
    vi.stubGlobal("fetch", fetchMock);
    const result = await createFloodApi().searchStations("  Bourton ");
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get("search")).toBe("Bourton");
    expect(url.searchParams.get("parameter")).toBe("level");
    expect(result.stations.map((s) => s.label)).toEqual(["Bourton Dickler", "Bourton Grounds", "Bourton Windrush"]);
    expect(result.stations[0]).toMatchObject({ id: "1029TH", riverName: "River Dikler", status: "active" });
    expect(result.truncated).toBe(false);
  });

  it("returns an empty list when nothing matches", async () => {
    vi.stubGlobal("fetch", route({ "/id/stations": () => json({ items: [] }) }));
    expect(await createFloodApi().searchStations("zzzz")).toEqual({ stations: [], truncated: false });
  });

  it("flags a full page as possibly truncated", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ notation: `S${i}`, label: `Station ${i}` }));
    vi.stubGlobal("fetch", route({ "/id/stations": () => json({ items: many }) }));
    expect((await createFloodApi().searchStations("a")).truncated).toBe(true);
  });

  it("tolerates stations without a status, label or location", async () => {
    vi.stubGlobal("fetch", route({ "/id/stations": () => json({ items: [{ notation: "Q9" }, { label: "no id" }] }) }));
    const { stations } = await createFloodApi().searchStations("q");
    expect(stations).toEqual([
      { id: "Q9", label: "Station Q9", town: null, riverName: null, catchmentName: null, lat: null, long: null, status: "unknown" },
    ]);
  });
});

describe("stations near a flood area", () => {
  it("looks up the area centre and then searches within 10 km", async () => {
    const fetchMock = route({
      "/id/floodAreas/121WAC922": () => json(areaFixture),
      "/id/stations": () => json(searchBourton),
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await createFloodApi().stationsNearArea("121WAC922");
    expect(result.stations).toHaveLength(3);
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.searchParams.get("lat")).toBe("54.87693");
    expect(url.searchParams.get("long")).toBe("-1.34014");
    expect(url.searchParams.get("dist")).toBe("10");
  });

  it("explains when the area has no published location", async () => {
    vi.stubGlobal("fetch", route({ "/id/floodAreas/NOLOC": () => json({ items: { notation: "NOLOC" } }) }));
    await expect(createFloodApi().stationsNearArea("NOLOC")).rejects.toThrow(/no published location/);
  });
});

describe("station detail", () => {
  const readingsUrl = (id: string) => `/id/measures/${id}/readings`;

  it("combines the station, its typical range and the last 24 hours of readings, oldest first", async () => {
    const fetchMock = route({
      "/id/stations/1029TH": () => json(station1029),
      [readingsUrl("1029TH-level-stage-i-15_min-mASD")]: () => json(readings1029),
    });
    vi.stubGlobal("fetch", fetchMock);
    const detail = await createFloodApi().getStationDetail("1029TH");
    expect(detail.station.label).toBe("Bourton Dickler");
    expect(detail.measure).toMatchObject({ qualifier: "Stage", unitName: "mASD" });
    expect(detail.typicalRange).toEqual({ low: 0.068, high: 0.42 });
    expect(detail.readings.length).toBeGreaterThan(50);
    const times = detail.readings.map((r) => Date.parse(r.time));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(fetchMock.mock.calls[1][0]).toContain("readings?_sorted&_limit=96");
    expect(detail.readingsError).toBeNull();
  });

  it("prefers the Stage measure over the downstream one", () => {
    expect(pickMeasure((station1029 as { items: { measures: unknown } }).items.measures)?.qualifier).toBe("Stage");
  });

  it("handles a station with a single measure given as an object and no typical range", async () => {
    const fetchMock = route({
      "/id/stations/0009": () => json(station0009),
      [readingsUrl("0009-level-tidal_level-i-15_min-mAOD")]: () => json({ items: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const detail = await createFloodApi().getStationDetail("0009");
    expect(detail.measure?.qualifier).toBe("Tidal Level");
    expect(detail.typicalRange).toBeNull();
    expect(detail.measure?.latest?.value).toBeTypeOf("number");
    expect(detail.readings).toEqual([]);
  });

  it("handles a suspended station whose latest reading is only a URL", async () => {
    const fetchMock = route({
      "/id/stations/53197": () => json(station53197),
      [readingsUrl("53197-level-stage-i-15_min-m")]: () => json({ items: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const detail = await createFloodApi().getStationDetail("53197");
    expect(detail.station.status).toBe("suspended");
    expect(detail.measure?.latest).toBeNull();
    expect(detail.readings).toEqual([]);
  });

  it("handles a station with no measures at all without asking for readings", async () => {
    const fetchMock = route({ "/id/stations/NM": () => json({ items: { notation: "NM", label: "No measures" } }) });
    vi.stubGlobal("fetch", fetchMock);
    const detail = await createFloodApi().getStationDetail("NM");
    expect(detail.measure).toBeNull();
    expect(detail.readings).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the station when only the readings request fails", async () => {
    vi.stubGlobal(
      "fetch",
      route({
        "/id/stations/1029TH": () => json(station1029),
        [readingsUrl("1029TH-level-stage-i-15_min-mASD")]: () => json({}, 503),
      }),
    );
    const detail = await createFloodApi().getStationDetail("1029TH");
    expect(detail.station.id).toBe("1029TH");
    expect(detail.readings).toEqual([]);
    expect(detail.readingsError).toBe("HTTP 503");
  });

  it("skips bad readings and accepts a value published as a list", async () => {
    const body = {
      items: [
        { dateTime: "2026-12-11T10:00:00Z", value: 1.5 },
        { dateTime: "2026-12-11T10:15:00Z", value: [1.7, 1.8] },
        { dateTime: "not a date", value: 2 },
        { dateTime: "2026-12-11T10:30:00Z", value: "wet" },
        { dateTime: "2026-12-11T10:45:00Z" },
      ],
    };
    vi.stubGlobal(
      "fetch",
      route({
        "/id/stations/1029TH": () => json(station1029),
        [readingsUrl("1029TH-level-stage-i-15_min-mASD")]: () => json(body),
      }),
    );
    const detail = await createFloodApi().getStationDetail("1029TH");
    expect(detail.readings.map((r) => r.value)).toEqual([1.5, 1.7]);
  });

  it("surfaces a missing station as a 404 http error", async () => {
    vi.stubGlobal("fetch", route({ "/id/stations/NOPE": () => json({}, 404) }));
    await expect(createFloodApi().getStationDetail("NOPE")).rejects.toMatchObject({ kind: "http", status: 404 });
  });

  it("does not hide a cancellation of the readings request", async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      route({
        "/id/stations/1029TH": () => json(station1029),
        [readingsUrl("1029TH-level-stage-i-15_min-mASD")]: () => {
          controller.abort();
          throw new DOMException("Aborted", "AbortError");
        },
      }),
    );
    await expect(createFloodApi().getStationDetail("1029TH", { signal: controller.signal })).rejects.toMatchObject({ kind: "aborted" });
  });
});

describe("typical range parsing", () => {
  it.each([
    [{ typicalRangeLow: 1, typicalRangeHigh: 2 }, { low: 1, high: 2 }],
    [{ typicalRangeLow: 1 }, null],
    [{ typicalRangeHigh: 2 }, null],
    [{ typicalRangeLow: 3, typicalRangeHigh: 2 }, null],
    [{ typicalRangeLow: "1", typicalRangeHigh: "2" }, null],
    ["http://example.test/stageScale", null],
    [undefined, null],
  ])("%j -> %j", (input, expected) => {
    expect(parseTypicalRange(input)).toEqual(expected);
  });
});
