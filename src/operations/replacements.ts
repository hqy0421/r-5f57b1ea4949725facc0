import { requiredById, visitLayout, type SurveyPlan } from '../design/plan';
import type { Observation } from '../observations/readings';
import { evaluateCell, type CellReview, type Decision } from '../review/decisions';
import { requireQualified, type Observer } from '../taxonomy/register';

/**
 * Cell replacement (换格).
 *
 * A planned cell is one estimation slot. When rain or another climate change
 * makes it inaccessible, the lead substitutes a pre-listed backup cell from the
 * SAME stratum. Field members may propose replacements while offline; the
 * journal keeps every claim. A backup can be granted to at most one original
 * slot per visit, so two claims on the same backup collide and only the approved
 * claim becomes the final effective cell. Coverage keeps using the original
 * cell until a replacement is reviewed and approved; afterwards the slot is
 * estimated from the backup alone — old and new readings are both retained as
 * evidence but never occupy two denominator slots.
 */

export type Replacement = {
  id: string;
  visitId: string;
  quadratId: string;
  /** The planned slot being replaced. */
  originalCellId: string;
  /** The pre-listed same-stratum backup that takes the slot. */
  backupCellId: string;
  requestedBy: string;
  reason: string;
  requestedAt: string;
};

export type ReplacementDraft = Pick<
  Replacement, 'visitId' | 'originalCellId' | 'backupCellId' | 'requestedBy' | 'reason'
>;

export type ReplacementDecision = {
  id: string;
  replacementId: string;
  visitId: string;
  reviewerId: string;
  approved: boolean;
  note: string;
  enteredAt: string;
};

export type ReplacementDecisionDraft = Pick<
  ReplacementDecision, 'replacementId' | 'visitId' | 'reviewerId' | 'approved' | 'note'
>;

export type ReplacementInput = {
  readonly replacements: readonly Replacement[];
  readonly replacementDecisions: readonly ReplacementDecision[];
};

export type ReplacementStatus = 'requested' | 'approved' | 'rejected';

export type ReplacementCollision = {
  key: string;
  visitId: string;
  backupCellId: string;
  /** Claim ids in journal order (earliest claim first). */
  replacementIds: string[];
  /** The earliest claim; the deterministic merge winner before review. */
  winnerId: string;
  /** The claim the lead has already approved, if any. */
  approvedReplacementId?: string;
};

export type ReplacementView = Replacement & {
  /** Derived from the latest review decision on the request. */
  status: ReplacementStatus;
  decision?: ReplacementDecision;
  /** Journal position of the request event, used for deterministic ordering. */
  order: number;
  collisionKey?: string;
  /** True when this approved request currently owns its original slot. */
  effective: boolean;
};

export type ReplacementBoard = {
  views: ReplacementView[];
  collisions: ReplacementCollision[];
  /** original slot key (`visitId/originalCellId`) -> approved view. */
  assignments: ReadonlyMap<string, ReplacementView>;
  /** backup key (`visitId/backupCellId`) -> approved replacement id. */
  assignmentsByBackup: ReadonlyMap<string, string>;
  /** Requests still awaiting the lead's review. */
  pending: ReplacementView[];
  /** Views taking part in an unresolved (non-rejected) backup collision. */
  colliding: ReplacementView[];
};

export type SlotReview = {
  /** Planned original cell id — the stable estimation slot. */
  slotId: string;
  /** Cell whose readings feed the estimate: the approved backup, else the original. */
  effectiveCellId: string;
  replacement?: ReplacementView;
  review: CellReview;
};

type ScopedView = Replacement & {
  status: ReplacementStatus;
  decision?: ReplacementDecision;
  order: number;
};

export const replacementSlotKey = (visitId: string, originalCellId: string): string =>
  `${visitId}/${originalCellId}`;

export const replacementBackupKey = (visitId: string, backupCellId: string): string =>
  `${visitId}/${backupCellId}`;

function latestDecisionByRequest(decisions: readonly ReplacementDecision[]) {
  const latest = new Map<string, ReplacementDecision>();
  decisions.forEach((decision) => latest.set(decision.replacementId, decision));
  return latest;
}

export function replacementStatusOf(
  request: Replacement, decisions: readonly ReplacementDecision[],
): { status: ReplacementStatus; decision?: ReplacementDecision } {
  const decision = decisions.filter((item) => item.replacementId === request.id).at(-1);
  if (!decision) return { status: 'requested' };
  return { status: decision.approved ? 'approved' : 'rejected', decision };
}

/** Validate and construct a replacement request event (the offline field claim). */
export function recordReplacement(
  plan: SurveyPlan, roster: readonly Observer[], input: ReplacementInput,
  draft: ReplacementDraft, id: string, enteredAt: string,
): Replacement {
  const { visit, quadrat, cells, backupCells } = visitLayout(plan, draft.visitId);
  const original = requiredById(cells, draft.originalCellId, 'planned cell');
  const backup = requiredById(backupCells, draft.backupCellId, 'backup cell');
  if (original.stratumId !== backup.stratumId) {
    throw new Error('A replacement must use a pre-listed backup from the same stratum as the original cell.');
  }
  requireQualified(roster, draft.requestedBy, 'observer', visit.observedOn);
  const reason = draft.reason.trim();
  if (!reason) throw new Error('Describe why the original cell cannot be sampled.');
  const active = input.replacements.some((request) => {
    if (request.visitId !== draft.visitId
      || request.originalCellId !== draft.originalCellId
      || request.backupCellId !== draft.backupCellId) return false;
    return replacementStatusOf(request, input.replacementDecisions).status !== 'rejected';
  });
  if (active) throw new Error('This replacement claim is already open for that original and backup.');
  return {
    id,
    visitId: draft.visitId,
    quadratId: quadrat.id,
    originalCellId: original.id,
    backupCellId: backup.id,
    requestedBy: draft.requestedBy,
    reason,
    requestedAt: enteredAt,
  };
}

/**
 * Validate and construct the lead's review decision for a replacement request.
 * Approval is the gate that makes the swap effective; the unique-backup rule is
 * enforced here so two offline claims on one backup can never both take effect.
 */
export function reviewReplacement(
  plan: SurveyPlan, roster: readonly Observer[], input: ReplacementInput,
  draft: ReplacementDecisionDraft, id: string, enteredAt: string,
): ReplacementDecision {
  const request = input.replacements.find((candidate) => candidate.id === draft.replacementId);
  if (!request) throw new Error('Unknown replacement request.');
  if (draft.visitId !== request.visitId) throw new Error('The replacement belongs to a different visit.');
  const { visit } = visitLayout(plan, request.visitId);
  requireQualified(roster, draft.reviewerId, 'reviewer', visit.observedOn);
  if (input.replacementDecisions.some((decision) => decision.replacementId === request.id)) {
    throw new Error('This replacement request has already been reviewed.');
  }
  const note = draft.note.trim();
  if (note.length < 5) throw new Error('Add a short review note (at least 5 characters).');
  if (draft.approved) {
    const board = buildReplacementBoard(input, request.visitId);
    const backupOwner = board.assignmentsByBackup.get(
      replacementBackupKey(request.visitId, request.backupCellId),
    );
    if (backupOwner && backupOwner !== request.id) {
      throw new Error(
        `Backup ${request.backupCellId} is already assigned to ${backupOwner}; `
        + 'one backup can replace at most one original cell. Re-route the other cell.',
      );
    }
    const slotOwner = board.assignments.get(replacementSlotKey(request.visitId, request.originalCellId));
    if (slotOwner && slotOwner.id !== request.id) {
      throw new Error(
        `Original cell ${request.originalCellId} already has approved replacement ${slotOwner.id}.`,
      );
    }
  }
  return {
    id,
    replacementId: request.id,
    visitId: request.visitId,
    reviewerId: draft.reviewerId,
    approved: draft.approved,
    note,
    enteredAt,
  };
}

/**
 * Project the journal into the replacement board for one visit (or every visit).
 * Journal/array order is authoritative for claim priority.
 */
export function buildReplacementBoard(input: ReplacementInput, visitId?: string): ReplacementBoard {
  const latest = latestDecisionByRequest(input.replacementDecisions);
  const scoped: ScopedView[] = input.replacements
    .map((request, order) => {
      const decision = latest.get(request.id);
      const status: ReplacementStatus = decision ? (decision.approved ? 'approved' : 'rejected') : 'requested';
      return { ...request, status, decision, order };
    })
    .filter((view) => !visitId || view.visitId === visitId);

  // Live claims only: a rejected request has released its backup.
  const groups = new Map<string, ScopedView[]>();
  for (const view of scoped) {
    if (view.status === 'rejected') continue;
    const key = replacementBackupKey(view.visitId, view.backupCellId);
    const group = groups.get(key);
    if (group) group.push(view);
    else groups.set(key, [view]);
  }

  const collisions: ReplacementCollision[] = [];
  const collisionKeyByView = new Map<string, string>();
  for (const [key, group] of groups) {
    if (group.length < 2) continue;
    const ordered = [...group].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    const approved = ordered.find((view) => view.status === 'approved');
    const collision: ReplacementCollision = {
      key,
      visitId: ordered[0]!.visitId,
      backupCellId: ordered[0]!.backupCellId,
      replacementIds: ordered.map((view) => view.id),
      winnerId: ordered[0]!.id,
      approvedReplacementId: approved?.id,
    };
    collisions.push(collision);
    for (const view of ordered) collisionKeyByView.set(view.id, key);
  }

  const assignments = new Map<string, ReplacementView>();
  const assignmentsByBackup = new Map<string, string>();
  for (const view of [...scoped].sort((a, b) => a.order - b.order)) {
    if (view.status !== 'approved') continue;
    const slotKey = replacementSlotKey(view.visitId, view.originalCellId);
    const backupKey = replacementBackupKey(view.visitId, view.backupCellId);
    // Defensive earliest-wins if the journal ever holds two approved claims on
    // one slot/backup (the write gate normally prevents this).
    if (!assignments.has(slotKey)) assignments.set(slotKey, { ...view, effective: true });
    if (!assignmentsByBackup.has(backupKey)) assignmentsByBackup.set(backupKey, view.id);
  }

  const views = scoped.map((view) => ({
    ...view,
    collisionKey: collisionKeyByView.get(view.id),
    effective: view.status === 'approved'
      && assignments.get(replacementSlotKey(view.visitId, view.originalCellId))?.id === view.id,
  }));
  const pending = views.filter((view) => view.status === 'requested');
  const colliding = views.filter((view) => view.collisionKey);
  return { views, collisions, assignments, assignmentsByBackup, pending, colliding };
}

/** Approved backup assignment for one planned slot, if the swap has been granted. */
export function approvedBackupForSlot(
  board: ReplacementBoard, visitId: string, originalCellId: string,
): ReplacementView | undefined {
  return board.assignments.get(replacementSlotKey(visitId, originalCellId));
}

/**
 * Evaluate every planned slot against the cell that is currently authoritative:
 * the approved backup after a granted replacement, otherwise the original cell.
 * The conflict/review rules are unchanged; only the cell whose records are read
 * is redirected. Without approved replacements this is exactly evaluateVisit.
 */
export function evaluateVisitSlots(
  plan: SurveyPlan, visitId: string, observations: readonly Observation[],
  decisions: readonly Decision[], replacementInput?: ReplacementInput,
): SlotReview[] {
  const { cells } = visitLayout(plan, visitId);
  const visitObservations = observations.filter((item) => item.visitId === visitId);
  const visitDecisions = decisions.filter((item) => item.visitId === visitId);
  const board = replacementInput ? buildReplacementBoard(replacementInput, visitId) : undefined;
  return cells.map((cell) => {
    const replacement = board ? approvedBackupForSlot(board, visitId, cell.id) : undefined;
    const effectiveCellId = replacement?.backupCellId ?? cell.id;
    const entries = visitObservations.filter((item) => item.cellId === effectiveCellId);
    const review = evaluateCell(plan, effectiveCellId, entries, visitDecisions);
    return { slotId: cell.id, effectiveCellId, replacement, review };
  });
}
