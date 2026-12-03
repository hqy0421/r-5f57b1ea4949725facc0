export type Position = { latitude: number; longitude: number };
export type Cell = { id: string; stratumId: string; eastM: number; northM: number };
export type Stratum = { id: string; label: string; weight: number };
export type Quadrat = {
  id: string;
  label: string;
  center: Position;
  toleranceM: number;
  cells: readonly Cell[];
};
export type Visit = { id: string; quadratId: string; label: string; observedOn: string };
export type SurveyPlan = {
  id: string;
  strata: readonly Stratum[];
  quadrats: readonly Quadrat[];
  visits: readonly Visit[];
  conflictPoints: number;
  targetTaxa: readonly string[];
};

export function requiredById<T extends { id: string }>(items: readonly T[], id: string, label: string): T {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Unknown ${label}: ${id}`);
  return item;
}

export function visitLayout(plan: SurveyPlan, visitId: string) {
  const visit = requiredById(plan.visits, visitId, 'visit');
  const quadrat = requiredById(plan.quadrats, visit.quadratId, 'quadrat');
  return { visit, quadrat, cells: quadrat.cells, strata: plan.strata };
}

export const FIELD_PLAN: SurveyPlan = {
  id: 'ridge-training-1',
  strata: [
    { id: 'edge', label: 'Edge', weight: 0.4 },
    { id: 'inner', label: 'Interior', weight: 0.6 },
  ],
  quadrats: [
    {
      id: 'Q01', label: 'Alder Hollow', center: { latitude: 45.1234, longitude: -110.2345 }, toleranceM: 18,
      cells: [
        { id: 'E1', stratumId: 'edge', eastM: 0, northM: 0 },
        { id: 'E2', stratumId: 'edge', eastM: 0, northM: 2 },
        { id: 'I1', stratumId: 'inner', eastM: 2, northM: 1 },
        { id: 'I2', stratumId: 'inner', eastM: 2, northM: 3 },
      ],
    },
    {
      id: 'Q02', label: 'Shale Shoulder', center: { latitude: 45.124, longitude: -110.235 }, toleranceM: 18,
      cells: [
        { id: 'E1', stratumId: 'edge', eastM: 0, northM: 0 },
        { id: 'E2', stratumId: 'edge', eastM: 1, northM: 0 },
        { id: 'I1', stratumId: 'inner', eastM: 2, northM: 2 },
        { id: 'I2', stratumId: 'inner', eastM: 3, northM: 2 },
      ],
    },
  ],
  visits: [
    { id: 'Q01-A', quadratId: 'Q01', label: 'Opening survey', observedOn: '2026-06-10' },
    { id: 'Q01-B', quadratId: 'Q01', label: 'Summer revisit', observedOn: '2026-08-18' },
    { id: 'Q02-A', quadratId: 'Q02', label: 'Opening survey', observedOn: '2026-06-10' },
    { id: 'Q02-B', quadratId: 'Q02', label: 'Summer revisit', observedOn: '2026-08-18' },
  ],
  conflictPoints: 15,
  targetTaxa: ['moss', 'sedge', 'forb'],
};
