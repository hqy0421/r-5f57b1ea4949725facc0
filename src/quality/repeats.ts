import { visitLayout, type SurveyPlan } from '../design/plan';
import type { Observation } from '../observations/readings';

export type PairReading = {
  taxonId: string;
  firstPercent: number;
  secondPercent: number;
  difference: number;
  exceedsThreshold: boolean;
};

export type RepeatPair = {
  cellId: string;
  stratumId: string;
  first: Observation;
  second: Observation;
  differentObservers: boolean;
  readings: PairReading[];
};

export type RepeatQuery = {
  scope: 'cross-observer' | 'same-observer' | 'all';
  taxonId?: string;
  stratumId?: string;
  includeAgreements: boolean;
};

export function collectPairs(
  plan: SurveyPlan,
  observations: readonly Observation[],
  visitId: string,
  query: RepeatQuery,
): RepeatPair[] {
  const { cells } = visitLayout(plan, visitId);
  const byCell = new Map<string, Observation[]>();
  const selected = new Set(cells.filter((cell) => !query.stratumId || cell.stratumId === query.stratumId)
    .map((cell) => cell.id));
  for (const observation of observations) {
    if (observation.visitId !== visitId || !selected.has(observation.cellId)) continue;
    const entries = byCell.get(observation.cellId) ?? [];
    entries.push(observation);
    byCell.set(observation.cellId, entries);
  }
  const taxa = plan.targetTaxa.filter((taxonId) => !query.taxonId || query.taxonId === taxonId);
  const results: RepeatPair[] = [];
  for (const cell of cells) {
    const entries = byCell.get(cell.id) ?? [];
    for (const [index, first] of entries.entries()) {
      for (let right = index + 1; right < entries.length; right++) {
        const second = entries[right]!;
        const differentObservers = first.observerId !== second.observerId;
        if (query.scope === 'cross-observer' && !differentObservers) continue;
        if (query.scope === 'same-observer' && differentObservers) continue;
        const readings = compareReadings(first, second, taxa, plan.conflictPoints);
        if (readings.length === 0 || (!query.includeAgreements && !readings.some((row) => row.exceedsThreshold))) {
          continue;
        }
        results.push({ cellId: cell.id, stratumId: cell.stratumId, first, second, differentObservers, readings });
      }
    }
  }
  return results;
}

function compareReadings(first: Observation, second: Observation, taxa: readonly string[], threshold: number) {
  const values = (entry: Observation) => new Map(entry.readings.map((reading) => [reading.taxonId, reading.percent]));
  const a = values(first);
  const b = values(second);
  return taxa.flatMap((taxonId): PairReading[] => {
    const firstPercent = a.get(taxonId);
    const secondPercent = b.get(taxonId);
    if (firstPercent === undefined || secondPercent === undefined) return [];
    const difference = Math.abs(firstPercent - secondPercent);
    return [{ taxonId, firstPercent, secondPercent, difference, exceedsThreshold: difference > threshold }];
  });
}
