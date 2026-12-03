import { visitLayout, type SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { inspectProgress, type CellStage } from '../operations/progress';
import { cellPosition } from './origin';

export type MapPoint = {
  id: string;
  stratumId: string;
  status: CellStage;
  eastM: number;
  northM: number;
  latitude: number | null;
  longitude: number | null;
  x: number;
  y: number;
};

export type SurveyMap = {
  quadratId: string;
  recorded: boolean;
  points: MapPoint[];
  groups: { id: string; label: string; points: MapPoint[] }[];
  metresAcross: number;
  metresTall: number;
  occupied: number;
};

export function buildSurveyMap(plan: SurveyPlan, state: Snapshot, visitId: string): SurveyMap {
  const { quadrat, cells, strata } = visitLayout(plan, visitId);
  const origin = state.origins.find((candidate) => candidate.quadratId === quadrat.id);
  const { cells: progress } = inspectProgress(plan, state, visitId);
  const stages = new Map(progress.map((cell) => [cell.id, cell.stage]));
  const east = cells.map((cell) => cell.eastM);
  const north = cells.map((cell) => cell.northM);
  const west = Math.min(0, ...east);
  const south = Math.min(0, ...north);
  const metresAcross = Math.max(0, ...east) - west;
  const metresTall = Math.max(0, ...north) - south;
  const square = Math.max(1, metresAcross, metresTall);
  const pad = 10;
  const span = 100 - 2 * pad;
  const points = cells.map((cell): MapPoint => {
    const location = origin ? cellPosition(origin, cell) : null;
    return {
      id: cell.id,
      stratumId: cell.stratumId,
      status: stages.get(cell.id) ?? 'missing',
      eastM: cell.eastM,
      northM: cell.northM,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      x: pad + span * (cell.eastM - west + (square - metresAcross) / 2) / square,
      y: 100 - (pad + span * (cell.northM - south + (square - metresTall) / 2) / square),
    };
  });
  const occupied = new Set(points.map((point) => JSON.stringify([point.eastM, point.northM]))).size;
  return {
    quadratId: quadrat.id,
    recorded: !!origin,
    points,
    groups: strata.map((stratum) => ({
      id: stratum.id,
      label: stratum.label,
      points: points.filter((point) => point.stratumId === stratum.id),
    })),
    metresAcross,
    metresTall,
    occupied,
  };
}

export type PointGroup = { x: number; y: number; points: MapPoint[] };

export function stackMarkers(points: readonly MapPoint[]): PointGroup[] {
  const groups = new Map<string, PointGroup>();
  for (const point of points) {
    const key = JSON.stringify([point.x, point.y]);
    const existing = groups.get(key);
    if (existing) {
      existing.points.push(point);
    } else {
      groups.set(key, { x: point.x, y: point.y, points: [point] });
    }
  }
  return Array.from(groups.values());
}
