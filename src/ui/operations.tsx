import { useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { progressLabel, type VisitProgress } from '../operations/progress';
import { buildSchedule, type ScheduleFilter, type ScheduleQuery } from '../operations/schedule';
import { Action, Panel, Picker } from './controls';
import { ui } from './theme';

export type Destination = 'Origin' | 'Sample' | 'Review' | 'Archive' | 'Replacements';
type OpenVisit = (visitId: string, destination: Destination) => void;

const filters: readonly { id: ScheduleFilter; label: string }[] = [
  { id: 'all', label: 'All visits' },
  { id: 'field', label: 'Field work' },
  { id: 'review', label: 'Review' },
  { id: 'ready-to-file', label: 'Ready to file' },
  { id: 'filed', label: 'Filed' },
];

type Criteria = Pick<ScheduleQuery, 'since' | 'through' | 'search'>;

export function OperationsScreen({ state, plan, onOpen }: {
  state: Snapshot;
  plan: SurveyPlan;
  onOpen: OpenVisit;
}) {
  const [criteria, setCriteria] = useState<Criteria>({});
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [site, setSite] = useState('*');
  const [required, setRequired] = useState<Criteria>({});
  const sites = [{ id: '*', label: 'All sites' }, ...plan.quadrats];

  const result = useMemo(() => {
    try {
      return { schedule: buildSchedule(plan, state, { ...criteria, filter, siteId: site === '*' ? undefined : site }) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to read the worklist.' };
    }
  }, [criteria, filter, plan, site, state]);

  const options = filters.map(({ id, label }) => ({
    id,
    label: result.schedule ? `${label} (${result.schedule.byFilter[id]})` : label,
  }));

  return <>
    <Panel>
      <Text style={ui.title}>Field worklist</Text>
      <Text style={ui.text}>Find scheduled visits and open the work that still needs attention.</Text>
      <Picker label="Site" choices={sites} value={site} onChange={setSite} />
      <View style={ui.stack}>
        <Text style={ui.label}>Search visits</Text>
        <TextInput accessibilityLabel="Search visits" style={ui.input}
          value={required.search ?? ''} onChangeText={(search) => setRequired({ ...required, search })}
          autoCorrect={false} placeholder="Site, visit or label"
          onSubmitEditing={() => setCriteria(required)} />
      </View>
      <View style={ui.stack}>
        <Text style={ui.label}>Date range</Text>
        <TextInput accessibilityLabel="First visit date" style={ui.input}
          value={required.since ?? ''} onChangeText={(since) => setRequired({ ...required, since })}
          autoCapitalize="none" placeholder="From YYYY-MM-DD" />
        <TextInput accessibilityLabel="Last visit date" style={ui.input}
          value={required.through ?? ''} onChangeText={(through) => setRequired({ ...required, through })}
          autoCapitalize="none" placeholder="Through YYYY-MM-DD" />
      </View>
      <View style={ui.row}>
        <Action label="Apply search" onPress={() => setCriteria(required)} />
        <Action label="Clear search" onPress={() => { setRequired({}); setCriteria({}); setSite('*'); setFilter('all'); }} />
      </View>
      {result.error && <Text accessibilityRole="alert" style={ui.notice}>{result.error}</Text>}
      <Picker label="Work status" choices={options} value={filter}
        onChange={(value) => {
          const selected = filters.find((item) => item.id === value);
          if (selected) setFilter(selected.id);
        }} />
    </Panel>
    {result.schedule && <Text accessibilityLiveRegion="polite" style={ui.text}>
      {result.schedule.matching} of {result.schedule.eligible} visits match
    </Text>}
    {result.schedule?.days.map((day) => <Panel key={day.date}>
      <Text style={ui.subtitle}>{day.date}</Text>
      <Text style={ui.text}>{day.remainingCells} unvisited cells · {day.needsReview} under review · {day.waitingForOrigin} origins missing</Text>
      {(day.pendingReplacements > 0 || day.replacementCollisions > 0) &&
        <Text accessibilityLiveRegion="polite" style={ui.notice}>
          {day.pendingReplacements} replacement claim(s) awaiting review · {day.replacementCollisions} backup collision(s)
        </Text>}
      {day.visits.map((entry) => <WorkCard key={entry.visit.id} entry={entry} onOpen={onOpen} />)}
    </Panel>)}
    {result.schedule?.matching === 0 && <Text style={ui.text}>No visits match those filters.</Text>}
  </>;
}

function WorkCard({ entry, onOpen }: { entry: VisitProgress; onOpen: OpenVisit }) {
  const id = entry.visit.id;
  const replacementAttention = entry.replacements.needsAttention > 0 || entry.replacements.collisions > 0;
  const next: Destination = !entry.marked ? 'Origin'
    : replacementAttention ? 'Replacements'
    : entry.outstandingReview > 0 ? 'Review'
    : entry.remaining > 0 ? 'Sample'
    : 'Archive';
  return <View style={ui.separator}>
    <Text style={ui.bold}>{entry.siteLabel} · {entry.visit.label}</Text>
    <Text style={ui.text}>{id} · {progressLabel(entry.stage)}</Text>
    <Text style={ui.text}>
      {entry.complete} effective · {entry.remaining} missing · {entry.outstandingReview} unresolved
    </Text>
    {entry.replacements.requests > 0 && <Text style={replacementAttention ? ui.notice : ui.text}>
      Replacements · {entry.replacements.approved} active · {entry.replacements.pending} pending
      {entry.replacements.collisions > 0 ? ` · ${entry.replacements.collisions} collision(s)` : ''}
    </Text>}
    <Text style={ui.text}>{entry.rawRecords} raw records · {entry.archiveCount} archived reports</Text>
    {entry.layers.map((layer) => <Text key={layer.id} style={ui.text}>
      {layer.label} · {layer.effective}/{layer.planned} effective · {layer.unresolved} unresolved
    </Text>)}
    <Action label={`Open ${id} in ${next}`} onPress={() => onOpen(id, next)} />
  </View>;
}
