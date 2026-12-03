import { useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { calibrationPairsTable, calibrationSummaryTable } from '../evidence/delimited';
import type { SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { collectPairs, type RepeatPair, type RepeatQuery } from '../quality/repeats';
import { summarizeCalibration, type CalibrationRow } from '../quality/calibration';
import type { Observer } from '../taxonomy/register';
import { Action, Panel, Picker } from './controls';
import { ui } from './theme';

const scopes: readonly { id: RepeatQuery['scope']; label: string }[] = [
  { id: 'cross-observer', label: 'Between observers' },
  { id: 'same-observer', label: 'Same observer' },
  { id: 'all', label: 'All repeat pairs' },
];
const display = [{ id: 'all', label: 'All differences' }, { id: 'high', label: 'Above threshold' }];
const PAGE_SIZE = 8;

export function CalibrationScreen({ plan, state, roster, visitId, onError }: {
  plan: SurveyPlan;
  state: Snapshot;
  roster: readonly Observer[];
  visitId: string;
  onError: (message: string) => void;
}) {
  const [scope, setScope] = useState<RepeatQuery['scope']>('cross-observer');
  const [stratum, setStratum] = useState('*');
  const [taxon, setTaxon] = useState('*');
  const [show, setShow] = useState('all');
  const [page, setPage] = useState(1);
  const pairs = useMemo(() => collectPairs(plan, state.observations, visitId, {
    scope,
    taxonId: taxon === '*' ? undefined : taxon,
    stratumId: stratum === '*' ? undefined : stratum,
    includeAgreements: show === 'all',
  }), [plan, scope, show, state.observations, stratum, taxon, visitId]);
  const summary = useMemo(() => summarizeCalibration(pairs), [pairs]);
  const names = useMemo(() => new Map(roster.map(({ id, name }) => [id, name])), [roster]);

  function share(mode: 'summary' | 'pairs') {
    const message = mode === 'summary'
      ? calibrationSummaryTable(visitId, scope, summary)
      : calibrationPairsTable(visitId, scope, pairs);
    void Share.share({ message }).catch((error: unknown) => {
      onError(error instanceof Error ? error.message : 'Unable to share calibration results.');
    });
  }

  return <>
    <Panel>
      <Text style={ui.title}>Crew calibration</Text>
      <Text style={ui.text}>
        Compare original repeats. Differences above {plan.conflictPoints} points are highlighted.
      </Text>
      <Picker label="Observer comparison" choices={scopes} value={scope}
        onChange={(value) => {
          const selected = scopes.find((item) => item.id === value);
          if (selected) { setScope(selected.id); setPage(1); }
        }} />
      <Picker label="Stratum" choices={[{ id: '*', label: 'All strata' }, ...plan.strata]}
        value={stratum} onChange={(id) => { setStratum(id); setPage(1); }} />
      <Picker label="Taxon" choices={[{ id: '*', label: 'All taxa' }, ...plan.targetTaxa.map((id) => ({ id, label: id }))]}
        value={taxon} onChange={(id) => { setTaxon(id); setPage(1); }} />
      <Picker label="Show" choices={display} value={show}
        onChange={(id) => { setShow(id); setPage(1); }} />
    </Panel>
    {pairs.length === 0 ? <Panel>
      <Text style={ui.text}>No observations match these repeat filters.</Text>
    </Panel> : <>
      <Panel>
        <Text style={ui.subtitle}>Repeat patterns</Text>
        <View style={ui.row}>
          <Action label="Share calibration summary CSV" onPress={() => share('summary')} />
          <Action label="Share repeat pairs CSV" onPress={() => share('pairs')} />
        </View>
        <Text style={ui.text}>{pairs.length} pairs · {new Set(pairs.map((pair) => pair.cellId)).size} cells</Text>
        {summary.map((row) => <CalibrationSummary
          key={JSON.stringify([row.firstObserver, row.secondObserver, row.taxonId])} row={row} names={names} />)}
      </Panel>
      <Panel>
        <Text style={ui.subtitle}>Original pairs</Text>
        <Text style={ui.text}>Showing {Math.min(page * PAGE_SIZE, pairs.length)} of {pairs.length}</Text>
        {pairs.slice(0, page * PAGE_SIZE).map((pair) => <PairDetail
          key={JSON.stringify([pair.first.id, pair.second.id])} pair={pair} names={names} />)}
        {page * PAGE_SIZE < pairs.length &&
          <Action label="Show more pairs" onPress={() => setPage(page + 1)} />}
      </Panel>
    </>}
  </>;
}

function CalibrationSummary({ row, names }: { row: CalibrationRow; names: ReadonlyMap<string, string> }) {
  return <View style={ui.separator}>
    <Text style={ui.bold}>{row.taxonId} · {member(names, row.firstObserver)} / {member(names, row.secondObserver)}</Text>
    <Text style={ui.text}>{row.cells} cells · {row.comparisons} pairs · {row.aboveThreshold} above threshold</Text>
    <Text style={ui.text}>
      Mean absolute difference {row.meanDifference.toFixed(1)} points · largest {row.largestDifference.toFixed(1)}
    </Text>
    <Text style={ui.text}>Mean second minus first {signed(row.meanSignedDifference)} points</Text>
  </View>;
}

function PairDetail({ pair, names }: { pair: RepeatPair; names: ReadonlyMap<string, string> }) {
  return <View style={ui.separator}>
    <Text style={ui.bold}>{pair.cellId} · {pair.stratumId}</Text>
    <Text style={ui.text}>{member(names, pair.first.observerId)} · {pair.first.id} · {pair.first.enteredAt}</Text>
    <Text style={ui.text}>{member(names, pair.second.observerId)} · {pair.second.id} · {pair.second.enteredAt}</Text>
    {pair.readings.map((reading) => <Text key={reading.taxonId} style={reading.exceedsThreshold ? ui.notice : ui.text}>
      {reading.taxonId} · {reading.firstPercent}% / {reading.secondPercent}% · {reading.difference.toFixed(1)} points
    </Text>)}
  </View>;
}

function member(names: ReadonlyMap<string, string>, id: string) {
  return names.get(id) ?? id;
}

function signed(value: number) {
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
}
