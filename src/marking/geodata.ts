import type { SurveyMap, MapPoint } from './layout';

type Position = [longitude: number, latitude: number];
type Feature = {
  type: 'Feature';
  id: string;
  geometry: { type: 'Point'; coordinates: Position } | null;
  properties: {
    quadrat: string;
    visit: string;
    cell: string;
    stratum: string;
    status: string;
    east_m: number;
    north_m: number;
    role?: string;
    slot?: string;
  };
};

export type SurveyGeoJSON = {
  type: 'FeatureCollection';
  features: Feature[];
  bbox?: [west: number, south: number, east: number, north: number];
};

export function fieldGeoJson(map: SurveyMap, visitId: string, points: readonly MapPoint[] = map.points): SurveyGeoJSON {
  const features = points.map((point): Feature => {
    const { longitude, latitude } = point;
    const coordinates = validPosition(longitude, latitude);
    const geometry = coordinates ? { type: 'Point' as const, coordinates } : null;
    return {
      type: 'Feature',
      id: `${visitId}/${point.id}`,
      geometry,
      properties: {
        quadrat: map.quadratId,
        visit: visitId,
        cell: point.id,
        stratum: point.stratumId,
        status: point.status,
        east_m: point.eastM,
        north_m: point.northM,
        role: point.role,
        ...(point.slotId ? { slot: point.slotId } : {}),
      },
    };
  });
  const located = features.flatMap((feature) => feature.geometry ? [feature.geometry.coordinates] : []);
  if (located.length === 0) return { type: 'FeatureCollection', features };
  const bbox = bounds(located);
  return bbox ? { type: 'FeatureCollection', features, bbox } : { type: 'FeatureCollection', features };
}

function validPosition(longitude: number | null, latitude: number | null): Position | undefined {
  if (longitude == null || latitude == null || !Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    return undefined;
  }
  if (latitude < -90 || latitude > 90) return undefined;
  const wrapped = longitude >= -180 && longitude <= 180
    ? longitude
    : ((longitude + 180) % 360 + 360) % 360 - 180;
  return [wrapped, latitude];
}

function bounds(points: readonly Position[]): SurveyGeoJSON['bbox'] {
  let west = 180;
  let east = -180;
  let south = 90;
  let north = -90;
  for (const [longitude, latitude] of points) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  if (east - west > 180) return undefined;
  return [west, south, east, north];
}
