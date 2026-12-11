import type { Reading, TypicalRange } from "./types";

export const STALE_AFTER_MS = 3 * 60 * 60 * 1000;

export type RangeStatus = "below" | "within" | "above" | "no-range";

export function compareToRange(value: number, range: TypicalRange | null): RangeStatus {
  if (!range) return "no-range";
  if (value < range.low) return "below";
  if (value > range.high) return "above";
  return "within";
}

export function isStale(reading: Reading, now: Date): boolean {
  return now.getTime() - Date.parse(reading.time) > STALE_AFTER_MS;
}

/** The newest reading from the readings list, falling back to the one embedded in the station record. */
export function latestReading(readings: readonly Reading[], embedded: Reading | null): Reading | null {
  const newest = readings.at(-1) ?? null;
  if (newest && embedded) return Date.parse(embedded.time) > Date.parse(newest.time) ? embedded : newest;
  return newest ?? embedded;
}

export function formatValue(value: number): string {
  return value.toFixed(3).replace(/\.?0+$/, "") || "0";
}
