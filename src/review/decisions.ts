import { requiredById, visitLayout, type SurveyPlan } from '../design/plan';
import type { Observation } from '../observations/readings';
import { requireQualified, type Observer } from '../taxonomy/register';

export type Decision = {
  id: string;
  visitId: string;
  cellId: string;
  reviewerId: string;
  chosenId: string;
  observationIds: readonly string[];
  reason: string;
  enteredAt: string;
};
export type DecisionDraft = Pick<Decision, 'visitId' | 'cellId' | 'reviewerId' | 'chosenId' | 'reason'>;
export type CellReview = {
  cellId: string;
  observations: readonly Observation[];
  conflictTaxa: readonly string[];
  effective?: Observation;
  decision?: Decision;
};

function conflicts(a: Observation, b: Observation, plan: SurveyPlan): string[] {
  const first = new Map(a.readings.map((item) => [item.taxonId, item.percent]));
  const second = new Map(b.readings.map((item) => [item.taxonId, item.percent]));
  return plan.targetTaxa.filter((taxon) => {
    const left = first.get(taxon);
    const right = second.get(taxon);
    return left == null || right == null || Math.abs(left - right) > plan.conflictPoints;
  });
}

export function evaluateCell(
  plan: SurveyPlan, cellId: string, entries: readonly Observation[], allDecisions: readonly Decision[],
): CellReview {
  const decisions = allDecisions.filter((item) => item.cellId === cellId);
  const candidates = new Set<string>();
  entries.forEach((a, index) => {
    for (const b of entries.slice(index + 1)) {
      if (a.observerId !== b.observerId) conflicts(a, b, plan).forEach((taxon) => candidates.add(taxon));
    }
  });
  const conflictTaxa = plan.targetTaxa.filter((taxon) => candidates.has(taxon));
  // Journal order is authoritative. A later observation changes the decision's evidence set.
  const latest = decisions.at(-1);
  const decision = latest?.observationIds.length === entries.length &&
    latest.observationIds.every((id, index) => id === entries[index]?.id) ? latest : undefined;
  const effective = conflictTaxa.length === 0 ? entries[0]
    : entries.find((item) => item.id === decision?.chosenId);
  return { cellId, observations: entries, conflictTaxa, effective, decision };
}

export function evaluateVisit(
  plan: SurveyPlan, visitId: string, allObservations: readonly Observation[], allDecisions: readonly Decision[],
): CellReview[] {
  const { cells } = visitLayout(plan, visitId);
  const observations = allObservations.filter((item) => item.visitId === visitId);
  const decisions = allDecisions.filter((item) => item.visitId === visitId);
  return cells.map(({ id: cellId }) =>
    evaluateCell(plan, cellId, observations.filter((item) => item.cellId === cellId), decisions));
}

export function approveDecision(
  plan: SurveyPlan, roster: readonly Observer[], cell: CellReview,
  draft: DecisionDraft, id: string, enteredAt: string,
): Decision {
  const { visit } = visitLayout(plan, draft.visitId);
  if (draft.cellId !== cell.cellId || cell.conflictTaxa.length === 0 || cell.decision) {
    throw new Error('This cell has no unresolved conflict.');
  }
  requireQualified(roster, draft.reviewerId, 'reviewer', visit.observedOn);
  if (cell.observations.some((item) => item.observerId === draft.reviewerId)) {
    throw new Error('A field observer cannot adjudicate their own cell.');
  }
  requiredById(cell.observations, draft.chosenId, 'observation in this cell');
  const reason = draft.reason.trim();
  if (reason.length < 5) throw new Error('Add a short reason for the review decision.');
  return { ...draft, id, enteredAt, reason, observationIds: cell.observations.map((item) => item.id) };
}
