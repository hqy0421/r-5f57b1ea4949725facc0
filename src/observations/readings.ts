import { requiredById, visitLayout, type SurveyPlan } from '../design/plan';
import type { Origin } from '../marking/origin';
import { readPercentages, requireQualified, type Observer, type Taxonomy } from '../taxonomy/register';

export type Reading = { code: string; taxonId: string; percent: number };
export type Observation = {
  id: string;
  visitId: string;
  cellId: string;
  originId: string;
  observerId: string;
  taxonomyId: string;
  enteredAt: string;
  readings: readonly Reading[];
};
export type ObservationDraft = Pick<Observation, 'visitId' | 'cellId' | 'observerId' | 'taxonomyId'>
  & { fields: Readonly<Record<string, string>> };

export function recordObservation(
  plan: SurveyPlan, roster: readonly Observer[], registers: readonly Taxonomy[],
  origins: readonly Origin[], draft: ObservationDraft, id: string, enteredAt: string,
): Observation {
  const { visit, quadrat, allCells } = visitLayout(plan, draft.visitId);
  requiredById(allCells, draft.cellId, 'cell in this quadrat');
  const origin = origins.find((candidate) => candidate.quadratId === quadrat.id);
  if (!origin) throw new Error('Mark the quadrat origin before recording an observation.');
  requireQualified(roster, draft.observerId, 'observer', visit.observedOn);
  const taxonomy = requiredById(registers, draft.taxonomyId, 'taxonomic register');
  const { visitId, cellId, observerId, taxonomyId } = draft;
  return { id, visitId, cellId, observerId, taxonomyId, originId: origin.id, enteredAt,
    readings: readPercentages(taxonomy, draft.fields) };
}
