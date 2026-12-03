/**
 * Convenience entry point for the cell-replacement domain.
 *
 * The canonical implementation lives in `./operations/replacements`; this module
 * re-exports it so the workflow can be imported as `../src/replacements` as well.
 */
export {
  replacementSlotKey,
  replacementBackupKey,
  replacementStatusOf,
  recordReplacement,
  reviewReplacement,
  buildReplacementBoard,
  approvedBackupForSlot,
  evaluateVisitSlots,
} from './operations/replacements';
export type {
  Replacement,
  ReplacementDraft,
  ReplacementDecision,
  ReplacementDecisionDraft,
  ReplacementInput,
  ReplacementStatus,
  ReplacementCollision,
  ReplacementView,
  ReplacementBoard,
  SlotReview,
} from './operations/replacements';
