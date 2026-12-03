import type { MapPoint } from './layout';

export type RouteScope = 'missing' | 'conflict' | 'all';
export type RouteLeg = { stop: MapPoint; distanceM: number; elapsedM: number };
export type FieldRoute = {
  start: { eastM: number; northM: number };
  legs: RouteLeg[];
  distanceM: number;
  returnM: number;
};

function distance(a: { eastM: number; northM: number }, b: { eastM: number; northM: number }) {
  return Math.hypot(a.eastM - b.eastM, a.northM - b.northM);
}

export function walkOrder(
  points: readonly MapPoint[], scope: RouteScope, startId?: string, stratumId?: string,
): FieldRoute {
  const start = points.find((point) => point.id === startId);
  if (startId && !start) throw new Error('The route start is not a planned cell.');
  const coordinate = { eastM: start?.eastM ?? 0, northM: start?.northM ?? 0 };
  let current = coordinate;
  let elapsedM = 0;
  const legs: RouteLeg[] = [];
  const remaining = points.filter((point) => (!stratumId || stratumId === point.stratumId)
    && (scope === 'all' || point.status === scope));
  while (remaining.length > 0) {
    let best = 0;
    let shortest = distance(current, remaining[best]!);
    for (let index = 1; index < remaining.length; index++) {
      const nextDistance = distance(current, remaining[index]!);
      if (nextDistance < shortest || (nextDistance === shortest && remaining[index]!.id < remaining[best]!.id)) {
        best = index;
        shortest = nextDistance;
      }
    }
    const stop = remaining.splice(best, 1)[0]!;
    elapsedM += shortest;
    legs.push({ stop, distanceM: shortest, elapsedM });
    current = stop;
  }
  return { start: coordinate, legs, distanceM: elapsedM, returnM: distance(current, coordinate) };
}

export function directionForRoute(from: { eastM: number; northM: number }, to: MapPoint): string {
  const east = to.eastM - from.eastM;
  const north = to.northM - from.northM;
  if (east === 0 && north === 0) return 'At the same point';
  const parts: string[] = [];
  if (north) parts.push(`${Math.abs(north).toFixed(1)} m ${north > 0 ? 'north' : 'south'}`);
  if (east) parts.push(`${Math.abs(east).toFixed(1)} m ${east > 0 ? 'east' : 'west'}`);
  return parts.join(', ');
}
