import type { FloodWarning, SeverityLevel } from "./types";

export interface SeverityInfo {
  level: SeverityLevel;
  label: string;
  meaning: string;
}

export const SEVERITIES: readonly SeverityInfo[] = [
  { level: 1, label: "Severe Flood Warning", meaning: "Severe flooding. Danger to life." },
  { level: 2, label: "Flood Warning", meaning: "Flooding is expected. Immediate action required." },
  { level: 3, label: "Flood Alert", meaning: "Flooding is possible. Be prepared." },
  { level: 4, label: "Warning no longer in force", meaning: "No longer in force. Flooding is no longer expected." },
];

export function severityInfo(level: SeverityLevel): SeverityInfo {
  return SEVERITIES[level - 1];
}

export function countBySeverity(warnings: readonly FloodWarning[]): Record<SeverityLevel, number> {
  const counts: Record<SeverityLevel, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const w of warnings) counts[w.severityLevel] += 1;
  return counts;
}

export function latestChange(w: FloodWarning): string | null {
  const times = [w.timeSeverityChanged, w.timeMessageChanged, w.timeRaised].filter((t): t is string => t !== null);
  return times.sort().at(-1) ?? null;
}

export function filterWarnings(
  warnings: readonly FloodWarning[],
  levels: ReadonlySet<SeverityLevel>,
  query: string,
): FloodWarning[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return warnings
    .filter((w) => levels.has(w.severityLevel))
    .filter((w) => {
      if (terms.length === 0) return true;
      const haystack = `${w.area} ${w.county} ${w.riverOrSea}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    })
    .sort(
      (a, b) =>
        a.severityLevel - b.severityLevel ||
        (latestChange(b) ?? "").localeCompare(latestChange(a) ?? "") ||
        a.area.localeCompare(b.area),
    );
}
