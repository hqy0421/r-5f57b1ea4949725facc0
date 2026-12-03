import type { RepeatPair } from './repeats';

export type CalibrationRow = {
  firstObserver: string;
  secondObserver: string;
  taxonId: string;
  comparisons: number;
  aboveThreshold: number;
  cells: number;
  meanDifference: number;
  largestDifference: number;
  meanSignedDifference: number;
};

type Distribution = {
  firstObserver: string;
  secondObserver: string;
  taxonId: string;
  cellIds: Set<string>;
  comparisons: number;
  aboveThreshold: number;
  total: number;
  signed: number;
  largest: number;
};

export function summarizeCalibration(pairs: readonly RepeatPair[]): CalibrationRow[] {
  const distributions = new Map<string, Distribution>();
  for (const pair of pairs) {
    const left = pair.first.observerId;
    const right = pair.second.observerId;
    const reverse = left > right;
    const [firstObserver, secondObserver] = reverse ? [right, left] : [left, right];
    for (const entry of pair.readings) {
      const key = JSON.stringify([firstObserver, secondObserver, entry.taxonId]);
      let group = distributions.get(key);
      if (!group) {
        group = {
          firstObserver,
          secondObserver,
          taxonId: entry.taxonId,
          cellIds: new Set<string>(),
          comparisons: 0,
          aboveThreshold: 0,
          total: 0,
          signed: 0,
          largest: 0,
        };
        distributions.set(key, group);
      }
      const shift = entry.secondPercent - entry.firstPercent;
      group.cellIds.add(pair.cellId);
      group.comparisons++;
      if (entry.exceedsThreshold) group.aboveThreshold++;
      group.total += entry.difference;
      group.signed += reverse ? -shift : shift;
      group.largest = Math.max(group.largest, entry.difference);
    }
  }
  return Array.from(distributions.values(), (group) => ({
    firstObserver: group.firstObserver,
    secondObserver: group.secondObserver,
    taxonId: group.taxonId,
    comparisons: group.comparisons,
    aboveThreshold: group.aboveThreshold,
    cells: group.cellIds.size,
    meanDifference: group.total / group.comparisons,
    largestDifference: group.largest,
    meanSignedDifference: group.signed / group.comparisons,
  })).sort((first, second) => second.aboveThreshold - first.aboveThreshold
    || second.largestDifference - first.largestDifference
    || first.taxonId.localeCompare(second.taxonId)
    || first.firstObserver.localeCompare(second.firstObserver)
    || first.secondObserver.localeCompare(second.secondObserver));
}
