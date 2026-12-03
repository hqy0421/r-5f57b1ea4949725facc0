import { visitLayout, type SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { evaluateVisit } from '../review/decisions';
import type { Observer, Taxonomy } from '../taxonomy/register';
import type { Observation } from '../observations/readings';

export type InspectionArea = 'field' | 'review' | 'filing';
export type InspectionIssue = {
  code: string;
  area: InspectionArea;
  severity: 'attention' | 'advisory';
  message: string;
  references: string[];
  cellId?: string;
};
export type Inspection = {
  visitId: string;
  issues: InspectionIssue[];
  observations: number;
  decisions: number;
  archives: number;
};

type CheckContext = {
  plan: SurveyPlan;
  state: Snapshot;
  visitId: string;
  roster: readonly Observer[];
  registers: readonly Taxonomy[];
};

export function inspectVisit({ plan, state, visitId, roster, registers }: CheckContext): Inspection {
  const { visit, quadrat } = visitLayout(plan, visitId);
  const observations = state.observations.filter((row) => row.visitId === visitId);
  const decisions = state.decisions.filter((row) => row.visitId === visitId);
  const archives = state.archives.filter((row) => row.coverage.visitId === visitId);
  const issues: InspectionIssue[] = [];
  const registered = new Map(registers.map((register) => [register.id, register]));
  const members = new Map(roster.map((member) => [member.id, member]));
  const cells = new Map(quadrat.cells.map((cell) => [cell.id, cell]));
  const origins = new Map(state.origins.map((origin) => [origin.id, origin]));
  const observationsById = new Map(observations.map((observation) => [observation.id, observation]));
  const revisionById = new Map(state.rows.map(({ revision, event }) => [event.data.id, revision]));

  if (!state.origins.some((origin) => origin.quadratId === quadrat.id)) {
    issues.push({
      code: 'unmarked',
      area: 'field',
      severity: 'attention',
      message: 'Confirm the quadrat origin before recording field readings.',
      references: [quadrat.id],
    });
  }

  for (const observation of observations) {
    const add = forObservation(issues, observation);
    const place = origins.get(observation.originId);
    if (!place || place.quadratId !== quadrat.id) {
      add('origin-reference', 'The reading refers to an origin outside this quadrat or unavailable in the journal.');
    }
    if (!cells.has(observation.cellId)) {
      add('cell-reference', 'The recorded cell is absent from the current visit plan.');
    }
    if (!qualified(members.get(observation.observerId), 'observer', visit.observedOn)) {
      add('observer-qualification', 'Check the observer’s qualification for the scheduled visit date.');
    }
    const register = registered.get(observation.taxonomyId);
    if (!register) {
      add('register-reference', 'The register required for this reading is absent.');
      continue;
    }
    const unrecognized = getUnknownReadings(observation, register);
    if (unrecognized.length > 0) {
      add('code-reference', `Check the stored code assignments for ${unrecognized.join(', ')}.`);
    }
  }

  const reviewed = evaluateVisit(plan, visitId, observations, decisions);
  for (const cell of reviewed) {
    if (cell.observations.length === 0) {
      issues.push({
        code: 'unsampled',
        area: 'field',
        severity: 'advisory',
        message: 'There are no readings for this planned cell.',
        references: [],
        cellId: cell.cellId,
      });
    }
    if (cell.conflictTaxa.length > 0 && !cell.effective) {
      issues.push({
        code: 'recheck',
        area: 'review',
        severity: 'attention',
        message: `Unresolved differences affect ${cell.conflictTaxa.join(', ')}.`,
        references: cell.observations.map((observation) => observation.id),
        cellId: cell.cellId,
      });
    }
  }

  for (const decision of decisions) {
    const missing = decision.observationIds.filter((id) => observationsById.get(id)?.cellId !== decision.cellId);
    if (missing.length > 0 || !decision.observationIds.includes(decision.chosenId)) {
      issues.push({
        code: 'decision-reference',
        area: 'review',
        severity: 'attention',
        message: 'A review refers to an unavailable reading or a reading from a different cell.',
        references: Array.from(new Set([decision.id, decision.chosenId, ...missing])),
        cellId: decision.cellId,
      });
    }
  }

  const latest = archives.reduce<Snapshot['archives'][number] | undefined>((previous, archive) =>
    previous && previous.throughRevision >= archive.throughRevision ? previous : archive, undefined);
  if (latest) {
    const changed = [...observations, ...decisions].filter((entry) =>
      (revisionById.get(entry.id) ?? 0) > latest.throughRevision);
    if (changed.length > 0) {
      issues.push({
        code: 'filed-before-new-evidence',
        area: 'filing',
        severity: 'advisory',
        message: `The latest archive predates ${changed.length} recorded readings or decisions.`,
        references: [latest.id, ...changed.map((entry) => entry.id)],
      });
    }
  } else if (observations.length > 0) {
    issues.push({
      code: 'unfiled',
      area: 'filing',
      severity: 'advisory',
      message: 'This visit has readings but no archived coverage report yet.',
      references: [],
    });
  }

  issues.sort((a, b) => Number(b.severity === 'attention') - Number(a.severity === 'attention')
    || a.area.localeCompare(b.area)
    || (a.cellId ?? '').localeCompare(b.cellId ?? '')
    || a.code.localeCompare(b.code));
  return { visitId, issues, observations: observations.length, decisions: decisions.length, archives: archives.length };
}

function forObservation(issues: InspectionIssue[], observation: Observation) {
  return (code: string, message: string) => {
    issues.push({
      code,
      message,
      area: 'field',
      severity: 'attention',
      cellId: observation.cellId,
      references: [observation.id],
    });
  };
}

function qualified(member: Observer | undefined, role: Observer['role'], date: string) {
  return !!member && member.role === role && date >= member.from && date <= member.through;
}

function getUnknownReadings(observation: Observation, register: Taxonomy) {
  const codes = new Map(register.taxa.map((item) => [item.code, item.id]));
  return observation.readings.flatMap((reading) => codes.get(reading.code) === reading.taxonId ? [] : [reading.code]);
}
