import type { Cell, Position, Quadrat } from '../design/plan';

export type Fix = Position & { accuracyM: number; takenAt: string; source: 'training' | 'gps' };
export type Origin = { id: string; quadratId: string; fix: Fix; offsetM: number };

const EARTH_RADIUS = 6_371_000;
const rad = (degrees: number) => degrees * Math.PI / 180;
const deg = (radians: number) => radians * 180 / Math.PI;

export function distanceMeters(a: Position, b: Position): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude))
    * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(Math.max(0, Math.min(h, 1))));
}

export function trainingFix(quadrat: Quadrat, takenAt: string): Fix {
  return { ...quadrat.center, accuracyM: 3, takenAt, source: 'training' };
}

export function confirmOrigin(quadrat: Quadrat, fix: Fix, id: string): Origin {
  if (!Number.isFinite(fix.latitude) || Math.abs(fix.latitude) > 90 ||
      !Number.isFinite(fix.longitude) || Math.abs(fix.longitude) > 180 ||
      !Number.isFinite(fix.accuracyM) || fix.accuracyM <= 0 || fix.accuracyM > 12 ||
      !Number.isFinite(Date.parse(fix.takenAt))) {
    throw new Error('This location fix does not meet the survey quality requirements.');
  }
  const offsetM = distanceMeters(quadrat.center, fix);
  if (offsetM > quadrat.toleranceM) throw new Error('The location is outside the planned quadrat.');
  return { id, quadratId: quadrat.id, fix: { ...fix }, offsetM };
}

export function cellPosition(origin: Origin, cell: Cell): Position {
  const angular = Math.hypot(cell.eastM, cell.northM) / EARTH_RADIUS;
  const bearing = Math.atan2(cell.eastM, cell.northM);
  const latitude = rad(origin.fix.latitude);
  const longitude = rad(origin.fix.longitude);
  const targetLatitude = Math.asin(Math.sin(latitude) * Math.cos(angular)
    + Math.cos(latitude) * Math.sin(angular) * Math.cos(bearing));
  const targetLongitude = longitude + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(latitude),
    Math.cos(angular) - Math.sin(latitude) * Math.sin(targetLatitude));
  return { latitude: deg(targetLatitude), longitude: ((deg(targetLongitude) + 540) % 360) - 180 };
}
