import type { ReplacementView } from '../operations/replacements';
import type { CampaignRollup } from '../coverage/dashboard';
import type { RecordTrail } from './relationships';
import type { RepeatPair, RepeatQuery } from '../quality/repeats';
import type { CalibrationRow } from '../quality/calibration';

type Column = string | number | boolean | null | undefined;

export function csvCell(cell: Column): string {
  if (cell == null) return '';
  let value = String(cell);
  // Send text that spreadsheets can open without evaluating user-entered content.
  if (typeof cell === 'string' && /^[\s\uFEFF]*[=+\-@]/.test(value)) value = "'" + value;
  if (/[",\r\n]/.test(value)) return '"' + value.replaceAll('"', '""') + '"';
  return value;
}

export function encodeCsv(columns: readonly string[], rows: readonly (readonly Column[])[]): string {
  return [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function campaignTable(rollup: CampaignRollup): string {
  const columns = [
    'site_id', 'site', 'visit_id', 'date', 'source', 'taxon', 'cover_percent', 'sample_count',
    'strata_with_samples', 'planned_cells', 'unresolved_cells', 'missing_cells', 'raw_records',
  ];
  const rows = rollup.visits.flatMap((row) => row.metrics.map((metric) => [
    row.visit.quadratId, row.siteLabel, row.visit.id, row.visit.observedOn, row.sourceLabel,
    metric.taxonId, metric.percent, row.coverage ? metric.samples : undefined,
    row.coverage ? metric.representedStrata : undefined, row.coverage?.plannedCells,
    row.coverage?.unresolvedCells.length, row.coverage?.missingCells.length,
    row.coverage ? row.rawCount : undefined,
  ]));
  return encodeCsv(columns, rows);
}

export function calibrationPairsTable(visitId: string, scope: RepeatQuery['scope'], pairs: readonly RepeatPair[]) {
  const columns = [
    'visit_id', 'scope', 'cell', 'stratum', 'taxon', 'first_observer', 'first_reading',
    'first_percent', 'second_observer', 'second_reading', 'second_percent', 'difference_points',
    'above_threshold', 'first_entered_at', 'second_entered_at',
  ];
  const rows = pairs.flatMap((pair) => pair.readings.map((reading) => [
    visitId,
    scope,
    pair.cellId,
    pair.stratumId,
    reading.taxonId,
    pair.first.observerId,
    pair.first.id,
    reading.firstPercent,
    pair.second.observerId,
    pair.second.id,
    reading.secondPercent,
    reading.difference,
    reading.exceedsThreshold,
    pair.first.enteredAt,
    pair.second.enteredAt,
  ]));
  return encodeCsv(columns, rows);
}

export function calibrationSummaryTable(visitId: string, scope: RepeatQuery['scope'], summary: readonly CalibrationRow[]) {
  const columns = [
    'visit_id', 'scope', 'first_observer', 'second_observer', 'taxon', 'pairs', 'cells',
    'above_threshold', 'mean_absolute_difference', 'mean_second_minus_first', 'maximum_difference',
  ];
  const rows = summary.map((row) => [
    visitId,
    scope,
    row.firstObserver,
    row.secondObserver,
    row.taxonId,
    row.comparisons,
    row.cells,
    row.aboveThreshold,
    row.meanDifference,
    row.meanSignedDifference,
    row.largestDifference,
  ]);
  return encodeCsv(columns, rows);
}

export function evidenceTable(entries: readonly RecordTrail[]): string {
  const columns = [
    'visit', 'cell', 'observation', 'observer', 'register', 'origin', 'entered_at', 'role', 'taxon',
    'code', 'percent', 'in_reviews', 'in_archives',
  ];
  return encodeCsv(columns, entries.flatMap(({ record, role, citedBy, archivedIn }) => (
    record.readings.map((reading) => [
      record.visitId, record.cellId, record.id, record.observerId, record.taxonomyId, record.originId,
      record.enteredAt, role, reading.taxonId, reading.code, reading.percent,
      citedBy.map((entry) => entry.id).join(' '), archivedIn.map((entry) => entry.id).join(' '),
    ])
  )));
}

export function replacementTable(views: readonly ReplacementView[]): string {
  const columns = [
    'request_id', 'visit_id', 'original_cell_id', 'backup_cell_id', 'status', 'effective',
    'collision_key', 'requested_by', 'reason', 'requested_at',
    'reviewer_id', 'decision_approved', 'review_note', 'reviewed_at',
  ];
  const rows = views.map((view) => [
    view.id, view.visitId, view.originalCellId, view.backupCellId, view.status,
    view.effective ? 'yes' : 'no', view.collisionKey ?? '', view.requestedBy, view.reason,
    view.requestedAt, view.decision?.reviewerId ?? '',
    view.decision ? (view.decision.approved ? 'approved' : 'rejected') : '',
    view.decision?.note ?? '', view.decision?.enteredAt ?? '',
  ]);
  return encodeCsv(columns, rows);
}
