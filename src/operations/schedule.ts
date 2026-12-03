import type { SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { inspectProgress, type VisitProgress } from './progress';
import { selectVisits } from './visit-range';

export type ScheduleFilter = 'all' | 'field' | 'review' | 'ready-to-file' | 'filed';
export type ScheduleQuery = {
  filter: ScheduleFilter;
  search?: string;
  since?: string;
  through?: string;
  siteId?: string;
};

export type ScheduleDay = {
  date: string;
  visits: VisitProgress[];
  waitingForOrigin: number;
  needsReview: number;
  remainingCells: number;
  pendingReplacements: number;
  replacementCollisions: number;
};

export type Schedule = {
  days: ScheduleDay[];
  matching: number;
  eligible: number;
  byFilter: Record<ScheduleFilter, number>;
};

function matchesFilter(entry: VisitProgress, filter: ScheduleFilter): boolean {
  switch (filter) {
    case 'all': return true;
    case 'field': return !entry.marked || entry.remaining > 0 || entry.replacements.needsAttention > 0;
    case 'review': return entry.outstandingReview > 0;
    case 'ready-to-file': return entry.stage === 'complete' && entry.archiveCount === 0;
    case 'filed': return entry.archiveCount > 0;
  }
}

function matchesSearch(entry: VisitProgress, words: readonly string[]) {
  const phrase = [
    entry.visit.id,
    entry.visit.label,
    entry.visit.quadratId,
    entry.siteLabel,
  ].join(' ').toLowerCase();
  return words.every((word) => phrase.includes(word));
}

export function buildSchedule(plan: SurveyPlan, snapshot: Snapshot, query: ScheduleQuery): Schedule {
  const words = (query.search ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const eligible = selectVisits(plan.visits, { from: query.since, through: query.through, siteId: query.siteId })
    .map((visit) => inspectProgress(plan, snapshot, visit.id))
    .filter((entry) => matchesSearch(entry, words));
  const byFilter: Schedule['byFilter'] = { all: 0, field: 0, review: 0, 'ready-to-file': 0, filed: 0 };
  const filters = Object.keys(byFilter) as ScheduleFilter[];
  for (const entry of eligible) {
    for (const filter of filters) {
      if (matchesFilter(entry, filter)) byFilter[filter] += 1;
    }
  }
  const matching = eligible.filter((entry) => matchesFilter(entry, query.filter));
  matching.sort(compareVisits);
  const groups = new Map<string, ScheduleDay>();
  for (const entry of matching) {
    const date = entry.visit.observedOn;
    let day = groups.get(date);
    if (!day) {
      day = {
        date, visits: [], waitingForOrigin: 0, needsReview: 0, remainingCells: 0,
        pendingReplacements: 0, replacementCollisions: 0,
      };
      groups.set(date, day);
    }
    day.visits.push(entry);
    day.waitingForOrigin += entry.marked ? 0 : 1;
    day.needsReview += entry.outstandingReview;
    day.remainingCells += entry.remaining;
    day.pendingReplacements += entry.replacements.pending;
    day.replacementCollisions += entry.replacements.collisions;
  }
  return { days: Array.from(groups.values()), matching: matching.length, eligible: eligible.length, byFilter };
}

function compareVisits(first: VisitProgress, second: VisitProgress): number {
  return first.visit.observedOn.localeCompare(second.visit.observedOn)
    || second.outstandingReview - first.outstandingReview
    || first.siteLabel.localeCompare(second.siteLabel)
    || first.visit.id.localeCompare(second.visit.id);
}
