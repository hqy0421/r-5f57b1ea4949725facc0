import { visitLayout, type SurveyPlan } from '../design/plan';
import { evaluateVisitSlots, type ReplacementInput } from '../operations/replacements';
import type { Decision } from '../review/decisions';
import type { Observation } from '../observations/readings';

export type StratumCoverage = {
  stratumId: string;
  weight: number;
  samples: {
    cellId: string;
    observationId: string;
    percent: number;
    /** Planned slot id when this sample was redirected to an approved backup. */
    slotCellId?: string;
    replacementId?: string;
  }[];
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
  replacementInput?: ReplacementInput,
): Coverage {
  const { cells, strata } = visitLayout(plan, visitId);
  const slots = evaluateVisitSlots(plan, visitId, observations, decisions, replacementInput);
  const effective = new Map(slots.flatMap((slot) => slot.review.effective ? [[slot.slotId, slot] as const] : []));
  const species = plan.targetTaxa.map((taxonId) => {
    const layers = strata.map(({ id: stratumId, weight }) => {
      const samples = cells.filter((cell) => cell.stratumId === stratumId).flatMap(({ id: slotId }) => {
        const slot = effective.get(slotId);
        const entry = slot?.review.effective;
        const reading = entry?.readings.find((item) => item.taxonId === taxonId);
        if (!slot || !entry || !reading) return [];
        // One sample per estimation slot. After an approved replacement the row
        // names the final effective (backup) cell; the old cell's readings stay
        // in the journal but do not add a second denominator slot.
        const row: StratumCoverage['samples'][number] = {
          cellId: slot.effectiveCellId,
          observationId: entry.id,
          percent: reading.percent,
        };
        if (slot.replacement) {
          row.slotCellId = slot.slotId;
          row.replacementId = slot.replacement.id;
        }
        return [row];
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
    visitId,
    plannedCells: cells.length,
    effectiveCells: effective.size,
    unresolvedCells: slots.filter((slot) => !slot.review.effective && slot.review.conflictTaxa.length > 0)
      .map((slot) => slot.slotId),
    missingCells: slots.filter((slot) => slot.review.observations.length === 0).map((slot) => slot.slotId),
    species,
  };
}
