export type SeverityLevel = 1 | 2 | 3 | 4;

export interface FloodWarning {
  id: string;
  /** Short area name, for example "Tyne and Wear coast". */
  area: string;
  county: string;
  riverOrSea: string;
  floodAreaId: string;
  severityLevel: SeverityLevel;
  message: string;
  /** Local UK time without a zone, exactly as published by the API. */
  timeRaised: string | null;
  timeSeverityChanged: string | null;
  timeMessageChanged: string | null;
  isTidal: boolean;
}

export type StationStatus = "active" | "suspended" | "closed" | "unknown";

export interface Station {
  id: string;
  label: string;
  town: string | null;
  riverName: string | null;
  catchmentName: string | null;
  lat: number | null;
  long: number | null;
  status: StationStatus;
}

export interface Reading {
  /** ISO time, UTC. */
  time: string;
  value: number;
}

export interface TypicalRange {
  low: number;
  high: number;
}

export interface Measure {
  id: string;
  qualifier: string;
  unitName: string;
  /** Latest reading embedded in the station record, when the API includes one. */
  latest: Reading | null;
}

export interface StationDetail {
  station: Station;
  measure: Measure | null;
  typicalRange: TypicalRange | null;
  /** Oldest first. */
  readings: Reading[];
  /** Set when the readings request failed but the station record loaded. */
  readingsError: string | null;
}
