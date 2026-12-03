import { visitLayout, type SurveyPlan, type Visit } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import type { Observer } from '../taxonomy/register';
import { inspectProgress } from '../operations/progress';
import { selectVisits } from '../operations/visit-range';
import { calculateCoverage, type Coverage } from './summary';

export type CampaignFilter = {
  siteId?: string;
  from?: string;
  through?: string;
  source: 'live' | 'last-archive';
};

export type SurveyMetric = {
  taxonId: string;
  percent: number | null;
  samples: number;
  representedStrata: number;
};

export type CampaignVisit = {
  visit: Visit;
  siteLabel: string;
  sourceLabel: string;
  coverage: Coverage | undefined;
  metrics: SurveyMetric[];
  archiveId?: string;
  rawCount: number;
};

export type CampaignRollup = {
  candidates: number;
  visits: CampaignVisit[];
  reportable: number;
  coverage: {
    planned: number;
    effective: number;
    unresolved: number;
    missing: number;
  };
  strata: {
    id: string;
    label: string;
    planned: number;
    sampled: number;
  }[];
};

export type FieldEffort = {
  id: string;
  label: string;
  visits: number;
  cells: number;
  readings: number;
  reviews: number;
  selectedReadings: number;
};

function recentArchives(archives: Snapshot['archives']) {
  const result = new Map<string, Snapshot['archives'][number]>();
  for (const archive of archives) {
    const id = archive.coverage.visitId;
    const previous = result.get(id);
    if (!previous || archive.throughRevision > previous.throughRevision) result.set(id, archive);
  }
  return result;
}

export function campaignRollup(plan: SurveyPlan, state: Snapshot, filter: CampaignFilter): CampaignRollup {
  const window = selectVisits(plan.visits, filter);
  const archives = recentArchives(state.archives);
  const visits = window.map((visit): CampaignVisit => {
    const { quadrat } = visitLayout(plan, visit.id);
    const archived = filter.source === 'last-archive' ? archives.get(visit.id) : undefined;
    const coverage = filter.source === 'live'
      ? calculateCoverage(plan, visit.id, state.observations, state.decisions)
      : archived?.coverage;
    const rawCount = filter.source === 'live'
      ? inspectProgress(plan, state, visit.id).rawRecords
      : (archived?.observations.length ?? 0);
    const metrics = plan.targetTaxa.map((taxonId): SurveyMetric => {
      const species = coverage?.species.find((item) => item.taxonId === taxonId);
      const layers = species?.strata ?? [];
      return {
        taxonId,
        percent: species?.percent ?? null,
        samples: layers.reduce((total, layer) => total + layer.samples.length, 0),
        representedStrata: layers.filter((layer) => layer.samples.length > 0).length,
      };
    });
    return {
      visit,
      siteLabel: quadrat.label,
      sourceLabel: archived ? `Archive ${archived.id}` : coverage ? 'Live journal' : 'No filed report',
      coverage,
      metrics,
      archiveId: archived?.id,
      rawCount,
    };
  }).sort((a, b) => a.visit.observedOn.localeCompare(b.visit.observedOn)
    || a.siteLabel.localeCompare(b.siteLabel)
    || a.visit.id.localeCompare(b.visit.id));

  const available = visits.flatMap((row) => row.coverage ? [row.coverage] : []);
  const reportable = available.filter((coverage) => coverage.effectiveCells > 0).length;
  const coverage = available.reduce((current, next) => ({
    planned: current.planned + next.plannedCells,
    effective: current.effective + next.effectiveCells,
    missing: current.missing + next.missingCells.length,
    unresolved: current.unresolved + next.unresolvedCells.length,
  }), { planned: 0, effective: 0, missing: 0, unresolved: 0 });

  const strata = plan.strata.map((stratum) => {
    let planned = 0;
    let sampled = 0;
    for (const row of visits) {
      if (!row.coverage) continue;
      const usePlan = row.archiveId ? archives.get(row.visit.id)?.plan ?? plan : plan;
      const { cells } = visitLayout(usePlan, row.visit.id);
      planned += cells.filter((cell) => cell.stratumId === stratum.id).length;
      const used = new Set<string>();
      for (const species of row.coverage.species) {
        const layer = species.strata.find((item) => item.stratumId === stratum.id);
        for (const sample of layer?.samples ?? []) used.add(sample.cellId);
      }
      sampled += used.size;
    }
    return { id: stratum.id, label: stratum.label, planned, sampled };
  });
  return { candidates: window.length, visits, reportable, coverage, strata };
}

export function effortForVisits(
  state: Snapshot, roster: readonly Observer[], rollup: CampaignRollup, source: CampaignFilter['source'],
): FieldEffort[] {
  const visitIds = new Set(rollup.visits.map((row) => row.visit.id));
  const archiveIds = new Set(rollup.visits.flatMap(({ archiveId }) => archiveId ? [archiveId] : []));
  const archives = state.archives.filter((archive) => archiveIds.has(archive.id));
  const observations = source === 'live'
    ? state.observations.filter((entry) => visitIds.has(entry.visitId))
    : archives.flatMap((archive) => archive.observations);
  const decisions = source === 'live'
    ? state.decisions.filter((entry) => visitIds.has(entry.visitId))
    : archives.flatMap((archive) => archive.decisions);
  const used = new Set<string>();
  for (const visit of rollup.visits) {
    for (const species of visit.coverage?.species ?? []) {
      for (const stratum of species.strata) {
        for (const sample of stratum.samples) used.add(sample.observationId);
      }
    }
  }
  const fieldTeam = new Set([...observations.map((entry) => entry.observerId),
    ...decisions.map((entry) => entry.reviewerId)]);
  const labels = new Map(roster.map(({ id, name }) => [id, name]));
  return Array.from(fieldTeam, (id): FieldEffort => {
    const samples = observations.filter((entry) => entry.observerId === id);
    const reviews = decisions.filter((entry) => entry.reviewerId === id);
    return {
      id,
      label: labels.get(id) ?? id,
      visits: new Set([...samples.map((entry) => entry.visitId), ...reviews.map((entry) => entry.visitId)]).size,
      cells: new Set(samples.map((entry) => JSON.stringify([entry.visitId, entry.cellId]))).size,
      readings: samples.length,
      reviews: reviews.length,
      selectedReadings: samples.filter((entry) => used.has(entry.id)).length,
    };
  }).sort((a, b) => b.visits - a.visits || b.readings - a.readings || a.label.localeCompare(b.label));
}
