import { visitLayout, quadratAllCells, type SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { evaluateVisit } from '../review/decisions';
import { buildReplacementBoard, evaluateVisitSlots } from '../operations/replacements';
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
  const cells = new Map(quadratAllCells(quadrat).map((cell) => [cell.id, cell]));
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

  addReplacementIssues(issues, plan, state, visitId);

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
    const newEvidence = [...observations, ...decisions, ...state.replacements, ...state.replacementDecisions];
    const changed = newEvidence.filter((entry) =>
      (revisionById.get(entry.id) ?? 0) > latest.throughRevision);
    if (changed.length > 0) {
      issues.push({
        code: 'filed-before-new-evidence',
        area: 'filing',
        severity: 'advisory',
        message: `The latest archive predates ${changed.length} recorded readings, decisions or cell replacements.`,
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

/** Replacement workflow checks: backup collisions, pending swaps and gaps at final cells. */
function addReplacementIssues(
  issues: InspectionIssue[], plan: SurveyPlan, state: Snapshot, visitId: string,
): void {
  const board = buildReplacementBoard(state, visitId);

  for (const collision of board.collisions) {
    for (const view of board.colliding.filter((item) => item.collisionKey === collision.key)) {
      const isApprovedOwner = collision.approvedReplacementId === view.id;
      issues.push({
        code: 'replacement-collision',
        area: 'review',
        severity: 'attention',
        message: isApprovedOwner
          ? `Backup ${collision.backupCellId} is assigned to ${view.id}; the other claim on it still needs a different backup.`
          : `Backup ${collision.backupCellId} is claimed by ${collision.replacementIds.join(' and ')}; only one replacement can take effect.`,
        references: [view.id, collision.backupCellId, ...collision.replacementIds],
        cellId: view.originalCellId,
      });
    }
  }

  for (const view of board.pending) {
    if (view.collisionKey) continue;
    issues.push({
      code: 'replacement-pending',
      area: 'field',
      severity: 'advisory',
      message: `Replacement ${view.originalCellId} → ${view.backupCellId} is waiting for the lead's review.`,
      references: [view.id, view.backupCellId],
      cellId: view.originalCellId,
    });
  }

  const slots = evaluateVisitSlots(plan, visitId, state.observations, state.decisions, state);
  for (const slot of slots) {
    if (!slot.replacement) continue;
    if (slot.review.observations.length === 0) {
      issues.push({
        code: 'replacement-missing-readings',
        area: 'field',
        severity: 'attention',
        message: `Approved replacement ${slot.slotId} → ${slot.effectiveCellId} has no readings at the final effective cell yet.`,
        references: [slot.replacement.id, slot.effectiveCellId],
        cellId: slot.slotId,
      });
    }
    if (slot.review.conflictTaxa.length > 0 && !slot.review.effective) {
      issues.push({
        code: 'replacement-recheck',
        area: 'review',
        severity: 'attention',
        message: `Differences at the replacement cell ${slot.effectiveCellId} affect ${slot.review.conflictTaxa.join(', ')}.`,
        references: slot.review.observations.map((observation) => observation.id),
        cellId: slot.slotId,
      });
    }
  }
}
