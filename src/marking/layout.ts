import { quadratAllCells, visitLayout, type Cell, type SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { inspectProgress, type CellStage } from '../operations/progress';
import { evaluateCell } from '../review/decisions';
import { cellPosition } from './origin';

export type MapPoint = {
  id: string;
  /** Planned slot id when this point represents an approved backup replacement. */
  slotId?: string;
  replacementId?: string;
  role: 'planned' | 'backup';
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
  /** One point per planned slot, positioned at the final effective cell. */
  points: MapPoint[];
  /** Pre-listed backup cells not currently assigned to a slot. */
  backupPoints: MapPoint[];
  groups: { id: string; label: string; points: MapPoint[] }[];
  metresAcross: number;
  metresTall: number;
  occupied: number;
};

export function buildSurveyMap(plan: SurveyPlan, state: Snapshot, visitId: string): SurveyMap {
  const { quadrat, cells, backupCells, strata } = visitLayout(plan, visitId);
  const origin = state.origins.find((candidate) => candidate.quadratId === quadrat.id);
  const { cells: progress } = inspectProgress(plan, state, visitId);
  const fieldBySlot = new Map(progress.map((cell) => [cell.id, cell]));
  const cellIndex = new Map(quadratAllCells(quadrat).map((cell) => [cell.id, cell]));

  // The transform fits planned slots and the whole pre-listed backup pool.
  const extentCells = [...cells, ...backupCells];
  const east = extentCells.map((cell) => cell.eastM);
  const north = extentCells.map((cell) => cell.northM);
  const west = Math.min(0, ...east);
  const south = Math.min(0, ...north);
  const metresAcross = Math.max(0, ...east) - west;
  const metresTall = Math.max(0, ...north) - south;
  const square = Math.max(1, metresAcross, metresTall);
  const pad = 10;
  const span = 100 - 2 * pad;
  const project = (cell: { eastM: number; northM: number }) => ({
    x: pad + span * (cell.eastM - west + (square - metresAcross) / 2) / square,
    y: 100 - (pad + span * (cell.northM - south + (square - metresTall) / 2) / square),
  });
  const locate = (cell: Cell) =>
    origin ? cellPosition(origin, cell) : null;

  const points = cells.map((planned): MapPoint => {
    const field = fieldBySlot.get(planned.id);
    const effective = cellIndex.get(field?.effectiveCellId ?? planned.id) ?? planned;
    const location = locate(effective);
    const xy = project(effective);
    return {
      id: effective.id,
      slotId: planned.id,
      replacementId: field?.replacementId,
      role: field?.replaced ? 'backup' : 'planned',
      stratumId: effective.stratumId,
      status: field?.stage ?? 'missing',
      eastM: effective.eastM,
      northM: effective.northM,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      x: xy.x,
      y: xy.y,
    };
  });

  const assignedBackups = new Set(points.filter((point) => point.role === 'backup').map((point) => point.id));
  const visitObservations = state.observations.filter((item) => item.visitId === visitId);
  const visitDecisions = state.decisions.filter((item) => item.visitId === visitId);
  const backupPoints = backupCells
    .filter((backup) => !assignedBackups.has(backup.id))
    .map((backup): MapPoint => {
      const review = evaluateCell(plan, backup.id,
        visitObservations.filter((item) => item.cellId === backup.id), visitDecisions);
      const status: CellStage = review.observations.length === 0 ? 'missing'
        : !review.effective ? 'conflict'
        : review.decision ? 'reviewed' : 'observed';
      const location = locate(backup);
      const xy = project(backup);
      return {
        id: backup.id, role: 'backup' as const, stratumId: backup.stratumId, status,
        eastM: backup.eastM, northM: backup.northM,
        latitude: location?.latitude ?? null, longitude: location?.longitude ?? null,
        x: xy.x, y: xy.y,
      };
    });

  const occupied = new Set(points.map((point) => JSON.stringify([point.eastM, point.northM]))).size;
  return {
    quadratId: quadrat.id,
    recorded: !!origin,
    points,
    backupPoints,
    groups: strata.map((stratum) => ({
      id: stratum.id,
      label: stratum.label,
      points: [...points, ...backupPoints].filter((point) => point.stratumId === stratum.id),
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
