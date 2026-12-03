import { visitLayout, type SurveyPlan } from '../design/plan';
import { evaluateVisit, type Decision } from '../review/decisions';
import type { Observation } from '../observations/readings';

export type StratumCoverage = {
  stratumId: string;
  weight: number;
  samples: { cellId: string; observationId: string; percent: number }[];
  mean: number | null;
  sum: number;
};
export type SpeciesCoverage = { taxonId: string; strata: StratumCoverage[]; percent: number | null };
export type Coverage = {
  visitId: string;
  plannedCells: number;
  effectiveCells: number;
  unresolvedCells: string[];
  missingCells: string[];
  species: SpeciesCoverage[];
};

export function calculateCoverage(
  plan: SurveyPlan, visitId: string, observations: readonly Observation[], decisions: readonly Decision[],
): Coverage {
  const { cells, strata } = visitLayout(plan, visitId);
  const review = evaluateVisit(plan, visitId, observations, decisions);
  const effective = new Map(review.flatMap(({ cellId, effective }) => effective ? [[cellId, effective] as const] : []));
  const species = plan.targetTaxa.map((taxonId) => {
    const layers = strata.map(({ id: stratumId, weight }) => {
      const samples = cells.filter((cell) => cell.stratumId === stratumId).flatMap(({ id: cellId }) => {
        const entry = effective.get(cellId);
        const reading = entry?.readings.find((item) => item.taxonId === taxonId);
        return entry && reading ? [{ cellId, observationId: entry.id, percent: reading.percent }] : [];
      });
      const sum = samples.reduce((total, row) => total + row.percent, 0);
      return { stratumId, weight, samples, sum, mean: samples.length ? sum / samples.length : null };
    });
    const participating = layers.filter((layer) => layer.mean !== null);
    const weight = participating.reduce((total, layer) => total + layer.weight, 0);
    const percent = weight > 0
      ? participating.reduce((total, layer) => total + (layer.mean ?? 0) * (layer.weight / weight), 0)
      : null;
    return { taxonId, strata: layers, percent };
  });
  return {
    visitId, plannedCells: cells.length, effectiveCells: effective.size,
    unresolvedCells: review.filter((cell) => !cell.effective && cell.conflictTaxa.length > 0).map((cell) => cell.cellId),
    missingCells: review.filter((cell) => cell.observations.length === 0).map((cell) => cell.cellId),
    species,
  };
}
