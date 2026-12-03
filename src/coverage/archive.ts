import { requiredById, visitLayout, type SurveyPlan } from '../design/plan';
import type { Origin } from '../marking/origin';
import type { Observation } from '../observations/readings';
import type { Decision } from '../review/decisions';
import type { Observer, Taxonomy } from '../taxonomy/register';
import type { Replacement, ReplacementDecision } from '../operations/replacements';
import { calculateCoverage, type Coverage } from './summary';

export type Archive = {
  format: 'quadratfield/1';
  id: string;
  createdAt: string;
  throughRevision: number;
  plan: SurveyPlan;
  origin: Origin;
  observations: readonly Observation[];
  decisions: readonly Decision[];
  replacements: readonly Replacement[];
  replacementDecisions: readonly ReplacementDecision[];
  registers: readonly Taxonomy[];
  roster: readonly Observer[];
  coverage: Coverage;
};

export function assembleArchive(
  plan: SurveyPlan, origins: readonly Origin[], observations: readonly Observation[],
  decisions: readonly Decision[], registers: readonly Taxonomy[], roster: readonly Observer[],
  visitId: string, throughRevision: number, createdAt: string, id: string,
  replacements: readonly Replacement[] = [], replacementDecisions: readonly ReplacementDecision[] = [],
): Archive {
  const { visit, quadrat } = visitLayout(plan, visitId);
  const origin = origins.find((candidate) => candidate.quadratId === quadrat.id);
  if (!origin) throw new Error('Mark the quadrat before archiving a visit.');
  const visitObservations = observations.filter((item) => item.visitId === visitId);
  if (visitObservations.length === 0) throw new Error('Record a reading before archiving this visit.');
  const visitDecisions = decisions.filter((item) => item.visitId === visitId);
  const visitReplacements = replacements.filter((item) => item.visitId === visitId);
  const visitReplacementDecisions = replacementDecisions.filter((item) => item.visitId === visitId);
  const registerIds = new Set(visitObservations.map((item) => item.taxonomyId));
  const members = new Set([
    ...visitObservations.map((item) => item.observerId),
    ...visitDecisions.map((item) => item.reviewerId),
    ...visitReplacements.map((item) => item.requestedBy),
    ...visitReplacementDecisions.map((item) => item.reviewerId),
  ]);
  return {
    format: 'quadratfield/1', id, createdAt, throughRevision,
    plan: { ...plan, quadrats: [quadrat], visits: [visit] }, origin, observations: visitObservations,
    decisions: visitDecisions, replacements: visitReplacements,
    replacementDecisions: visitReplacementDecisions,
    registers: [...registerIds].map((key) => requiredById(registers, key, 'register')),
    roster: [...members].map((key) => requiredById(roster, key, 'team member')),
    coverage: calculateCoverage(plan, visitId, visitObservations, visitDecisions, {
      replacements: visitReplacements,
      replacementDecisions: visitReplacementDecisions,
    }),
  };
}
