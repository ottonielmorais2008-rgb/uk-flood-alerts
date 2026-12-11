import { describe, expect, it } from "vitest";
import { compareToRange, formatValue, isStale, latestReading } from "../src/lib/readings";
import { countBySeverity, filterWarnings, latestChange, severityInfo } from "../src/lib/severity";
import { ageText, formatUkDateTime, formatUkDayTime, formatUkShortTime } from "../src/lib/time";
import type { FloodWarning, SeverityLevel } from "../src/lib/types";

function warning(overrides: Partial<FloodWarning>): FloodWarning {
  return {
    id: "A",
    area: "Area",
    county: "County",
    riverOrSea: "River",
    floodAreaId: "A",
    severityLevel: 3,
    message: "",
    timeRaised: "2026-12-11T10:00:00",
    timeSeverityChanged: "2026-12-11T10:00:00",
    timeMessageChanged: "2026-12-11T10:00:00",
    isTidal: false,
    ...overrides,
  };
}

const ALL = new Set<SeverityLevel>([1, 2, 3, 4]);

describe("severity", () => {
  it("uses the four official severity names", () => {
    expect([1, 2, 3, 4].map((l) => severityInfo(l as SeverityLevel).label)).toEqual([
      "Severe Flood Warning",
      "Flood Warning",
      "Flood Alert",
      "Warning no longer in force",
    ]);
  });

  it("counts warnings per severity", () => {
    const list = [warning({ severityLevel: 1 }), warning({ severityLevel: 3 }), warning({ severityLevel: 3 })];
    expect(countBySeverity(list)).toEqual({ 1: 1, 2: 0, 3: 2, 4: 0 });
  });

  it("filters by severity and sorts the most severe first, then the most recently changed", () => {
    const list = [
      warning({ id: "a", area: "Alpha", severityLevel: 3, timeSeverityChanged: "2026-12-11T09:00:00" }),
      warning({ id: "b", area: "Bravo", severityLevel: 2 }),
      warning({ id: "c", area: "Charlie", severityLevel: 3, timeSeverityChanged: "2026-12-11T11:00:00", timeMessageChanged: null }),
      warning({ id: "d", area: "Delta", severityLevel: 4 }),
    ];
    expect(filterWarnings(list, ALL, "").map((w) => w.id)).toEqual(["b", "c", "a", "d"]);
    expect(filterWarnings(list, new Set<SeverityLevel>([3]), "").map((w) => w.id)).toEqual(["c", "a"]);
    expect(filterWarnings(list, new Set<SeverityLevel>(), "")).toEqual([]);
  });

  it("searches area, county and river or sea, ignoring case, and needs every word to match", () => {
    const list = [
      warning({ id: "a", area: "Tyne and Wear coast", county: "County Durham, Sunderland", riverOrSea: "North Sea" }),
      warning({ id: "b", area: "Thames at Richmond", county: "Greater London", riverOrSea: "River Thames" }),
    ];
    expect(filterWarnings(list, ALL, "durham").map((w) => w.id)).toEqual(["a"]);
    expect(filterWarnings(list, ALL, "THAMES").map((w) => w.id)).toEqual(["b"]);
    expect(filterWarnings(list, ALL, "north sea").map((w) => w.id)).toEqual(["a"]);
    expect(filterWarnings(list, ALL, "london coast")).toEqual([]);
    expect(filterWarnings(list, ALL, "   ")).toHaveLength(2);
  });

  it("finds the latest change time, ignoring missing times", () => {
    expect(latestChange(warning({ timeRaised: "2026-12-11T08:00:00", timeSeverityChanged: null, timeMessageChanged: "2026-12-11T09:30:00" }))).toBe("2026-12-11T09:30:00");
    expect(latestChange(warning({ timeRaised: null, timeSeverityChanged: null, timeMessageChanged: null }))).toBeNull();
  });
});

describe("readings", () => {
  const range = { low: 0.068, high: 0.42 };

  it("compares a value with the typical range, including the boundaries", () => {
    expect(compareToRange(0.01, range)).toBe("below");
    expect(compareToRange(0.068, range)).toBe("within");
    expect(compareToRange(0.42, range)).toBe("within");
    expect(compareToRange(0.43, range)).toBe("above");
    expect(compareToRange(1, null)).toBe("no-range");
  });

  it("flags a reading older than three hours as stale", () => {
    const now = new Date("2026-12-11T13:00:00Z");
    expect(isStale({ time: "2026-12-11T12:00:00Z", value: 1 }, now)).toBe(false);
    expect(isStale({ time: "2026-12-11T09:59:00Z", value: 1 }, now)).toBe(true);
  });

  it("takes the newest of the readings list and the embedded latest reading", () => {
    const list = [{ time: "2026-12-11T10:00:00Z", value: 1 }, { time: "2026-12-11T10:15:00Z", value: 2 }];
    expect(latestReading(list, null)?.value).toBe(2);
    expect(latestReading([], { time: "2026-12-11T09:00:00Z", value: 5 })?.value).toBe(5);
    expect(latestReading(list, { time: "2026-12-11T10:30:00Z", value: 3 })?.value).toBe(3);
    expect(latestReading(list, { time: "2026-12-11T09:00:00Z", value: 3 })?.value).toBe(2);
    expect(latestReading([], null)).toBeNull();
  });

  it("formats values without trailing zeros", () => {
    expect(formatValue(0.168)).toBe("0.168");
    expect(formatValue(2)).toBe("2");
    expect(formatValue(-0.3)).toBe("-0.3");
    expect(formatValue(0)).toBe("0");
    expect(formatValue(10)).toBe("10");
  });
});

describe("time", () => {
  it("shows zone-less warning times as published (already UK local time)", () => {
    expect(formatUkDateTime("2026-12-11T11:57:57")).toBe("11 Dec 2026, 11:57");
  });

  it("converts UTC reading times to UK time, winter and summer", () => {
    expect(formatUkDateTime("2026-12-11T12:45:00Z")).toBe("11 Dec 2026, 12:45");
    expect(formatUkDateTime("2026-07-01T12:45:00Z")).toBe("1 Jul 2026, 13:45");
  });

  it("makes short axis labels", () => {
    expect(formatUkDayTime("2026-12-10T13:15:00Z")).toBe("10 Dec 13:15");
    expect(formatUkShortTime("2026-07-01T12:05:00Z")).toBe("13:05");
  });

  it("returns unreadable input unchanged", () => {
    expect(formatUkDateTime("soon")).toBe("soon");
    expect(formatUkDateTime("2026-13-99TZ")).toBe("2026-13-99TZ");
  });

  it("describes ages in plain words", () => {
    const now = new Date("2026-12-11T13:00:00Z");
    expect(ageText("2026-12-11T12:59:40Z", now)).toBe("just now");
    expect(ageText("2026-12-11T12:59:00Z", now)).toBe("1 minute ago");
    expect(ageText("2026-12-11T12:15:00Z", now)).toBe("45 minutes ago");
    expect(ageText("2026-12-11T10:00:00Z", now)).toBe("3 hours ago");
    expect(ageText("2026-12-06T13:00:00Z", now)).toBe("5 days ago");
  });
});
