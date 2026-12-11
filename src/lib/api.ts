import { ApiError } from "./errors";
import { DEFAULT_TIMEOUT_MS, getJson, type RequestOptions } from "./http";
import type {
  FloodWarning,
  Measure,
  Reading,
  SeverityLevel,
  Station,
  StationDetail,
  StationStatus,
  TypicalRange,
} from "./types";

export const API_BASE = "https://environment.data.gov.uk/flood-monitoring";
export const STATION_LIMIT = 30;
export const NEARBY_KM = 10;
export const READINGS_LIMIT = 96; // 24 hours at 15-minute intervals

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  // The API sometimes publishes a value as a list when a measure has several parts.
  if (Array.isArray(value)) return num(value.find((v) => typeof v === "number" && Number.isFinite(v)));
  return null;
}

/** The API returns one object when there is one item and an array when there are several. */
function asList(value: unknown): Json[] {
  if (Array.isArray(value)) return value.filter(isObject);
  return isObject(value) ? [value] : [];
}

function items(body: unknown): unknown {
  if (!isObject(body) || !("items" in body)) {
    throw new ApiError("parse", "The response had no items field.");
  }
  return body.items;
}

function idFromUrl(value: unknown): string | null {
  const text = str(value);
  return text ? (text.split("/").pop() ?? null) : null;
}

export function parseWarning(raw: unknown): FloodWarning | null {
  if (!isObject(raw)) return null;
  const level = raw.severityLevel;
  if (level !== 1 && level !== 2 && level !== 3 && level !== 4) return null;
  const area = isObject(raw.floodArea) ? raw.floodArea : {};
  const id = str(raw.floodAreaID) ?? idFromUrl(raw["@id"]);
  if (!id) return null;
  return {
    id,
    area: str(raw.description) ?? "Unnamed area",
    county: str(area.county) ?? "",
    riverOrSea: str(area.riverOrSea) ?? "",
    floodAreaId: id,
    severityLevel: level as SeverityLevel,
    message: str(raw.message) ?? "",
    timeRaised: str(raw.timeRaised),
    timeSeverityChanged: str(raw.timeSeverityChanged),
    timeMessageChanged: str(raw.timeMessageChanged),
    isTidal: raw.isTidal === true,
  };
}

function parseStatus(value: unknown): StationStatus {
  const text = str(value)?.toLowerCase() ?? "";
  if (text.endsWith("statusactive")) return "active";
  if (text.endsWith("statussuspended")) return "suspended";
  if (text.endsWith("statusclosed")) return "closed";
  return "unknown";
}

export function parseStation(raw: unknown): Station | null {
  if (!isObject(raw)) return null;
  const id = str(raw.notation) ?? str(raw.stationReference) ?? idFromUrl(raw["@id"]);
  if (!id) return null;
  return {
    id,
    label: str(raw.label) ?? `Station ${id}`,
    town: str(raw.town),
    riverName: str(raw.riverName),
    catchmentName: str(raw.catchmentName),
    lat: num(raw.lat),
    long: num(raw.long),
    status: parseStatus(raw.status),
  };
}

function parseReading(raw: unknown): Reading | null {
  if (!isObject(raw)) return null;
  const time = str(raw.dateTime);
  const value = num(raw.value);
  if (!time || value === null || Number.isNaN(Date.parse(time))) return null;
  return { time, value };
}

const QUALIFIER_ORDER = ["Stage", "Tidal Level", "Downstream Stage"];

function parseMeasure(raw: Json): Measure | null {
  const id = str(raw.notation) ?? idFromUrl(raw["@id"]);
  if (!id) return null;
  return {
    id,
    qualifier: str(raw.qualifier) ?? "Level",
    unitName: str(raw.unitName) ?? "",
    // latestReading is a full object for working stations and just a URL for stale ones.
    latest: parseReading(raw.latestReading),
  };
}

export function pickMeasure(rawMeasures: unknown): Measure | null {
  const measures = asList(rawMeasures)
    .filter((m) => str(m.parameter) === null || str(m.parameter) === "level")
    .map(parseMeasure)
    .filter((m): m is Measure => m !== null);
  for (const qualifier of QUALIFIER_ORDER) {
    const match = measures.find((m) => m.qualifier === qualifier);
    if (match) return match;
  }
  return measures[0] ?? null;
}

export function parseTypicalRange(stageScale: unknown): TypicalRange | null {
  if (!isObject(stageScale)) return null;
  const low = num(stageScale.typicalRangeLow);
  const high = num(stageScale.typicalRangeHigh);
  if (low === null || high === null || low > high) return null;
  return { low, high };
}

export interface StationList {
  stations: Station[];
  /** True when the API may have more matches than were returned. */
  truncated: boolean;
}

export interface FloodApi {
  getWarnings(options?: RequestOptions): Promise<FloodWarning[]>;
  searchStations(term: string, options?: RequestOptions): Promise<StationList>;
  stationsNearArea(floodAreaId: string, options?: RequestOptions): Promise<StationList>;
  getStationDetail(stationId: string, options?: RequestOptions): Promise<StationDetail>;
}

export interface FloodApiConfig {
  timeoutMs?: number;
}

function toStationList(body: unknown): StationList {
  const stations = asList(items(body))
    .map(parseStation)
    .filter((s): s is Station => s !== null);
  return { stations, truncated: stations.length >= STATION_LIMIT };
}

export function createFloodApi(config: FloodApiConfig = {}): FloodApi {
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const get = (path: string, options: RequestOptions = {}) =>
    getJson(`${API_BASE}${path}`, { timeoutMs, ...options });

  return {
    async getWarnings(options) {
      const body = await get("/id/floods", options);
      const list = items(body);
      if (!Array.isArray(list)) throw new ApiError("parse", "The warnings list was not a list.");
      return list.map(parseWarning).filter((w): w is FloodWarning => w !== null);
    },

    async searchStations(term, options) {
      const query = new URLSearchParams({
        parameter: "level",
        search: term.trim(),
        _limit: String(STATION_LIMIT),
      });
      return toStationList(await get(`/id/stations?${query}`, options));
    },

    async stationsNearArea(floodAreaId, options) {
      const areaBody = await get(`/id/floodAreas/${encodeURIComponent(floodAreaId)}`, options);
      const area = items(areaBody);
      const lat = isObject(area) ? num(area.lat) : null;
      const long = isObject(area) ? num(area.long) : null;
      if (lat === null || long === null) {
        throw new ApiError("parse", "This flood area has no published location, so nearby stations cannot be found.");
      }
      const query = new URLSearchParams({
        parameter: "level",
        lat: String(lat),
        long: String(long),
        dist: String(NEARBY_KM),
        _limit: String(STATION_LIMIT),
      });
      return toStationList(await get(`/id/stations?${query}`, options));
    },

    async getStationDetail(stationId, options) {
      const body = await get(`/id/stations/${encodeURIComponent(stationId)}`, options);
      const raw = items(body);
      const station = parseStation(raw);
      if (!station || !isObject(raw)) throw new ApiError("parse", "The station record was incomplete.");

      const measure = pickMeasure(raw.measures);
      const typicalRange = parseTypicalRange(raw.stageScale);
      let readings: Reading[] = [];
      let readingsError: string | null = null;

      if (measure) {
        try {
          const readingsBody = await get(
            `/id/measures/${encodeURIComponent(measure.id)}/readings?_sorted&_limit=${READINGS_LIMIT}`,
            options,
          );
          const list = items(readingsBody);
          if (!Array.isArray(list)) throw new ApiError("parse", "The readings were not a list.");
          readings = list
            .map(parseReading)
            .filter((r): r is Reading => r !== null)
            .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
        } catch (error) {
          // A cancelled request must stay cancelled; any other readings failure is shown inline.
          if (error instanceof ApiError && error.kind === "aborted") throw error;
          readingsError = error instanceof ApiError ? error.message : "Readings could not be loaded.";
        }
      }
      return { station, measure, typicalRange, readings, readingsError };
    },
  };
}
