import { useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { campaignRollup, effortForVisits, type CampaignFilter, type CampaignVisit } from '../coverage/dashboard';
import { campaignTable } from '../evidence/delimited';
import type { SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { visitDates } from '../operations/visit-range';
import type { Observer } from '../taxonomy/register';
import { Action, Panel, Picker } from './controls';
import { ui } from './theme';

export function CampaignScreen({ plan, state, roster, onOpen, onError }: {
  plan: SurveyPlan;
  state: Snapshot;
  roster: readonly Observer[];
  onOpen: (id: string) => void;
  onError: (message: string) => void;
}) {
  const [site, setSite] = useState('*');
  const [date, setDate] = useState('*');
  const [source, setSource] = useState<CampaignFilter['source']>('live');
  const dates = visitDates(plan.visits);
  const rollup = useMemo(() => campaignRollup(plan, state, {
    siteId: site === '*' ? undefined : site,
    from: date === '*' ? undefined : date,
    through: date === '*' ? undefined : date,
    source,
  }), [date, plan, site, source, state]);
  const effort = useMemo(() => effortForVisits(state, roster, rollup, source), [rollup, roster, source, state]);
  const share = () => {
    void Share.share({ message: campaignTable(rollup) }).catch((error: unknown) => {
      onError(error instanceof Error ? error.message : 'Unable to share the campaign table.');
    });
  };
  return <>
    <Panel>
      <Text style={ui.title}>Campaign rollup</Text>
      <Picker label="Source" choices={[{ id: 'live', label: 'Live data' }, { id: 'last-archive', label: 'Latest archives' }]}
        value={source} onChange={(id) => {
          if (id === 'live' || id === 'last-archive') setSource(id);
        }} />
      <Picker label="Site" choices={[{ id: '*', label: 'All sites' }, ...plan.quadrats]}
        value={site} onChange={setSite} />
      <Picker label="Visit date" choices={[{ id: '*', label: 'All days' }, ...dates.map((id) => ({ id, label: id }))]}
        value={date} onChange={setDate} />
      <Action label="Share campaign CSV" disabled={rollup.visits.length === 0} onPress={share} />
    </Panel>
    <Panel>
      <Text style={ui.subtitle}>Sampling effort</Text>
      <Text style={ui.bold}>{rollup.reportable} of {rollup.candidates} visits have effective readings</Text>
      <Text style={ui.text}>
        {rollup.coverage.effective}/{rollup.coverage.planned} planned cells represented · {rollup.coverage.unresolved} unresolved
      </Text>
      <Text style={ui.text}>{rollup.coverage.missing} missing among visits with results</Text>
      {rollup.strata.map((stratum) => <Text key={stratum.id} style={ui.text}>
        {stratum.label} · {stratum.sampled}/{stratum.planned} cells represented
      </Text>)}
      {effort.map((member) => <View key={member.id} style={ui.separator}>
        <Text style={ui.bold}>{member.label}</Text>
        <Text style={ui.text}>{member.visits} visits · {member.cells} cells · {member.readings} original records</Text>
        <Text style={ui.text}>{member.selectedReadings} records contributed to estimates · {member.reviews} decisions</Text>
      </View>)}
    </Panel>
    <Panel>
      <Text style={ui.subtitle}>Visit results</Text>
      {rollup.visits.map((visit) => <CampaignCard key={visit.visit.id} visit={visit} onOpen={onOpen} />)}
      {rollup.visits.length === 0 && <Text style={ui.text}>There are no visits in this selection.</Text>}
    </Panel>
  </>;
}

function CampaignCard({ visit, onOpen }: { visit: CampaignVisit; onOpen: (id: string) => void }) {
  return <View style={ui.separator}>
    <Text style={ui.bold}>{visit.siteLabel} · {visit.visit.label}</Text>
    <Text style={ui.text}>{visit.visit.observedOn} · {visit.sourceLabel}</Text>
    {visit.coverage && <>
      <Text style={ui.text}>{visit.rawCount} original records · {visit.coverage.effectiveCells} effective cells</Text>
      {visit.metrics.map((metric) => <Text key={metric.taxonId} style={ui.text}>
        {metric.taxonId} · {metric.percent == null ? 'no estimate' : `${metric.percent.toFixed(1)}%`}
        {' · '}{metric.samples} cells across {metric.representedStrata} strata
      </Text>)}
    </>}
    <Action label={`Open ${visit.visit.id} in Archive`} onPress={() => onOpen(visit.visit.id)} />
  </View>;
}
