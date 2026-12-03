import type { Snapshot } from '../journal/survey';
import type { Observation } from '../observations/readings';
import { quadratAllCells, visitLayout, type SurveyPlan } from '../design/plan';
import { evaluateCell } from '../review/decisions';

export type ObservationRole = 'effective' | 'retained-repeat' | 'awaiting-review';
export type RecordTrail = {
  record: Observation;
  role: ObservationRole;
  originAvailable: boolean;
  otherRecords: string[];
  citedBy: { id: string; selected: boolean; active: boolean }[];
  archivedIn: { id: string; createdAt: string; contributed: boolean }[];
};

export type TrailQuery = {
  visitId: string;
  cellId?: string;
  observerId?: string;
  citedOnly?: boolean;
};

export function inspectionTrail(plan: SurveyPlan, state: Snapshot, query: TrailQuery): RecordTrail[] {
  const { visitId, cellId, observerId } = query;
  const { quadrat } = visitLayout(plan, visitId);
  const visitObservations = state.observations.filter((item) => item.visitId === visitId);
  const decisions = state.decisions.filter((decision) => decision.visitId === visitId);
  // Trace planned slots AND pre-listed backups so readings at both the original
  // and the replacement cell remain queryable after a swap.
  const cells = quadratAllCells(quadrat).map((cell) =>
    evaluateCell(plan, cell.id, visitObservations.filter((item) => item.cellId === cell.id), decisions));
  const origins = new Set(state.origins.map((origin) => origin.id));
  const references = archiveReferences(state, visitId);
  return cells.flatMap((cell) => {
    if (cellId && cell.cellId !== cellId) return [];
    const cellDecisions = decisions.filter((decision) => decision.cellId === cell.cellId);
    return cell.observations.flatMap((record): RecordTrail[] => {
      if (observerId && record.observerId !== observerId) return [];
      const citedBy = cellDecisions.filter((decision) => decision.observationIds.includes(record.id))
        .map((decision) => ({
          id: decision.id,
          selected: decision.chosenId === record.id,
          active: cell.decision?.id === decision.id,
        }));
      const archivedIn = references.get(record.id) ?? [];
      if (query.citedOnly && citedBy.length === 0 && archivedIn.length === 0) return [];
      const role: ObservationRole = cell.effective?.id === record.id
        ? 'effective'
        : cell.effective ? 'retained-repeat' : 'awaiting-review';
      return [{
        record,
        role,
        originAvailable: origins.has(record.originId),
        otherRecords: cell.observations.filter((item) => item.id !== record.id).map((item) => item.id),
        citedBy,
        archivedIn,
      }];
    });
  });
}

function archiveReferences(state: Snapshot, visitId: string): Map<string, RecordTrail['archivedIn']> {
  const index = new Map<string, RecordTrail['archivedIn']>();
  for (const archive of state.archives) {
    if (archive.coverage.visitId !== visitId) continue;
    const used = new Set<string>();
    for (const species of archive.coverage.species) {
      for (const stratum of species.strata) {
        for (const sample of stratum.samples) used.add(sample.observationId);
      }
    }
    for (const record of archive.observations) {
      const entries = index.get(record.id) ?? [];
      entries.push({ id: archive.id, createdAt: archive.createdAt, contributed: used.has(record.id) });
      index.set(record.id, entries);
    }
  }
  return index;
}
