import type { Visit } from '../design/plan';

export function visitDates(visits: readonly Visit[]): string[] {
  return Array.from(new Set(visits.map((visit) => visit.observedOn))).sort();
}

export function parseVisitDate(input: string | undefined): string | undefined {
  if (!input?.trim()) return undefined;
  const value = input.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Enter a date like 2026-06-10.');
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error('Choose an existing calendar date.');
  }
  return value;
}

export type VisitRange = {
  from?: string;
  through?: string;
  siteId?: string;
};

export function selectVisits(visits: readonly Visit[], { from, through, siteId }: VisitRange): Visit[] {
  const start = parseVisitDate(from);
  const end = parseVisitDate(through);
  if (start && end && start > end) {
    throw new Error('The first date is after the last date.');
  }
  return visits.filter((visit) => {
    if (siteId && visit.quadratId !== siteId) return false;
    if (start && visit.observedOn < start) return false;
    return !end || visit.observedOn <= end;
  });
}
