const EARTH_RADIUS_METRES = 6_371_000;

export interface GeoPoint {
  lat: number;
  lon: number;
}

/** Great-circle distance in metres. */
export function haversineMetres(from: GeoPoint, to: GeoPoint): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLon = toRad(to.lon - from.lon);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Waiting starts when speed is strictly under 5 km/h. */
export const WAIT_SPEED_KMH = 5;

export function waitSecondsForSegment(distanceMetres: number, elapsedSeconds: number): number {
  if (elapsedSeconds <= 0 || distanceMetres < 0) return 0;
  const speedKmh = (distanceMetres / elapsedSeconds) * 3.6;
  return speedKmh < WAIT_SPEED_KMH ? elapsedSeconds : 0;
}

export interface MeterSample {
  atMs: number;
  lat: number;
  lon: number;
}

export interface MeterTotals {
  distanceMetres: number;
  waitSeconds: number;
}

export function accumulateSample(
  previous: MeterSample,
  next: MeterSample,
  totals: MeterTotals,
): MeterTotals {
  const elapsed = (next.atMs - previous.atMs) / 1000;
  const distance = haversineMetres(previous, next);
  return {
    distanceMetres: totals.distanceMetres + (elapsed > 0 ? distance : 0),
    waitSeconds: totals.waitSeconds + waitSecondsForSegment(distance, elapsed),
  };
}

export function wholeMetres(distanceMetres: number): number {
  if (!Number.isFinite(distanceMetres) || distanceMetres <= 0) return 0;
  return Math.min(Math.round(distanceMetres), 4_294_967_295);
}

export function wholeSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.min(Math.floor(seconds), 4_294_967_295);
}
