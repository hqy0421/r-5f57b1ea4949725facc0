import { visitLayout, type SurveyPlan, type Visit } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import {
  buildReplacementBoard,
  evaluateVisitSlots,
  type ReplacementStatus,
  type ReplacementView,
} from './replacements';

export type CellStage = 'missing' | 'conflict' | 'observed' | 'reviewed';
export type VisitStage = 'unmarked' | 'ready' | 'collecting' | 'needs-review' | 'complete';
export type FieldCell = {
  /** Stable planned slot id (the original cell). */
  id: string;
  stratumId: string;
  stage: CellStage;
  /** Records at the currently effective cell (the approved backup after a swap). */
  records: number;
  observerIds: readonly string[];
  conflictTaxa: readonly string[];
  effectiveId?: string;
  decisionId?: string;
  /** Cell actually feeding this slot: the approved backup, otherwise the original. */
  effectiveCellId: string;
  replaced: boolean;
  replacementId?: string;
  replacementStatus?: ReplacementStatus;
  /** Open replacement claims targeting this slot that have not been approved. */
  pendingReplacements: readonly ReplacementView[];
};

export type FieldLayer = {
  id: string;
  label: string;
  planned: number;
  observed: number;
  effective: number;
  unresolved: number;
  missing: number;
};

export type ReplacementProgress = {
  requests: number;
  pending: number;
  approved: number;
  rejected: number;
  collisions: number;
  collidingIds: readonly string[];
  /** Requests awaiting the lead's review or blocked by a collision. */
  needsAttention: number;
};

export type VisitProgress = {
  visit: Visit;
  siteLabel: string;
  stage: VisitStage;
  marked: boolean;
  complete: number;
  remaining: number;
  outstandingReview: number;
  rawRecords: number;
  archiveCount: number;
  cells: FieldCell[];
  layers: FieldLayer[];
  replacements: ReplacementProgress;
};

export function inspectProgress(plan: SurveyPlan, state: Snapshot, visitId: string): VisitProgress {
  const { visit, quadrat, cells, strata } = visitLayout(plan, visitId);
  const slots = evaluateVisitSlots(plan, visitId, state.observations, state.decisions, state);
  const board = buildReplacementBoard(state, visitId);
  const pendingByOriginal = new Map<string, ReplacementView[]>();
  for (const view of board.pending) {
    const list = pendingByOriginal.get(view.originalCellId) ?? [];
    list.push(view);
    pendingByOriginal.set(view.originalCellId, list);
  }
  const marked = state.origins.some((origin) => origin.quadratId === quadrat.id);
  const stratumBySlot = new Map(cells.map((cell) => [cell.id, cell.stratumId]));
  const mapped = slots.map((slot): FieldCell => {
    const { slotId, effectiveCellId, replacement, review } = slot;
    const records = review.observations;
    const stage = classCell(records.length, !!review.effective, !!review.decision);
    return {
      id: slotId,
      stratumId: stratumBySlot.get(slotId) ?? '',
      stage,
      records: records.length,
      observerIds: Array.from(new Set(records.map((record) => record.observerId))),
      conflictTaxa: review.conflictTaxa,
      effectiveId: review.effective?.id,
      decisionId: review.decision?.id,
      effectiveCellId,
      replaced: !!replacement,
      replacementId: replacement?.id,
      replacementStatus: replacement?.status,
      pendingReplacements: pendingByOriginal.get(slotId) ?? [],
    };
  });
  const layers = strata.map(({ id, label }) => summarizeLayer(id, label, mapped));
  const complete = layers.reduce((total, layer) => total + layer.effective, 0);
  const remaining = layers.reduce((total, layer) => total + layer.missing, 0);
  const outstandingReview = layers.reduce((total, layer) => total + layer.unresolved, 0);
  // Every saved reading for the visit counts as field effort, including readings
  // at original cells retained after a swap and at pre-listed backups.
  const rawRecords = state.observations.filter((record) => record.visitId === visitId).length;
  const replacementProgress: ReplacementProgress = {
    requests: board.views.length,
    pending: board.pending.length,
    approved: board.views.filter((view) => view.status === 'approved').length,
    rejected: board.views.filter((view) => view.status === 'rejected').length,
    collisions: board.collisions.length,
    collidingIds: Array.from(new Set(board.colliding.map((view) => view.id))),
    needsAttention: board.pending.length,
  };
  return {
    visit,
    siteLabel: quadrat.label,
    stage: classifyVisit(marked, rawRecords, remaining, outstandingReview, replacementProgress.needsAttention),
    marked,
    complete,
    remaining,
    outstandingReview,
    rawRecords,
    archiveCount: state.archives.filter((archive) => archive.coverage.visitId === visitId).length,
    cells: mapped,
    layers,
    replacements: replacementProgress,
  };
}

function classCell(count: number, effective: boolean, decided: boolean): CellStage {
  if (count === 0) return 'missing';
  if (!effective) return 'conflict';
  return decided ? 'reviewed' : 'observed';
}

function summarizeLayer(id: string, label: string, cells: readonly FieldCell[]): FieldLayer {
  const included = cells.filter((cell) => cell.stratumId === id);
  const missing = included.filter((cell) => cell.stage === 'missing').length;
  const unresolved = included.filter((cell) => cell.stage === 'conflict').length;
  const observed = included.length - missing;
  return {
    id,
    label,
    planned: included.length,
    observed,
    effective: observed - unresolved,
    unresolved,
    missing,
  };
}

function classifyVisit(
  marked: boolean, records: number, missing: number, disputes: number, replacementsPending: number,
): VisitStage {
  if (!marked) return 'unmarked';
  if (disputes > 0) return 'needs-review';
  if (replacementsPending > 0) return 'collecting';
  if (records === 0) return 'ready';
  return missing > 0 ? 'collecting' : 'complete';
}

export function progressLabel(stage: VisitStage): string {
  switch (stage) {
    case 'unmarked': return 'Origin needed';
    case 'ready': return 'Ready to sample';
    case 'collecting': return 'Sampling in progress';
    case 'needs-review': return 'Review needed';
    case 'complete': return 'All planned cells represented';
  }
}
