import { useMemo, useState } from 'react';
import { Share, Text, TextInput, View } from 'react-native';
import { visitLayout, type SurveyPlan } from '../design/plan';
import { evidenceTable } from '../evidence/delimited';
import { describeHistory, type HistoryEntry, type Kind } from '../evidence/history';
import { inspectionTrail, type RecordTrail } from '../evidence/relationships';
import type { Row, Snapshot } from '../journal/survey';
import type { Observer } from '../taxonomy/register';
import { Action, Panel, Picker } from './controls';
import { ui } from './theme';

const kinds: { id: Kind; label: string }[] = [
  { id: 'origin', label: 'Origins' },
  { id: 'observation', label: 'Readings' },
  { id: 'decision', label: 'Reviews' },
  { id: 'replacement', label: 'Replacement requests' },
  { id: 'replacement-decision', label: 'Replacement reviews' },
  { id: 'archive', label: 'Archives' },
];
const viewChoices = [{ id: 'history', label: 'Chronology' }, { id: 'trail', label: 'Record trail' }];
const ANY = { id: '*', label: 'All' };

type EvidenceProps = {
  state: Snapshot;
  rows: readonly Row[];
  plan: SurveyPlan;
  roster: readonly Observer[];
  visitId: string;
  onError: (message: string) => void;
};

export function EvidenceScreen(props: EvidenceProps) {
  const [view, setView] = useState('history');
  const names = useMemo(() => new Map(props.roster.map((member) => [member.id, member.name])), [props.roster]);
  return <>
    <Panel>
      <Text style={ui.title}>Visit evidence</Text>
      <Picker label="Evidence view" choices={viewChoices} value={view} onChange={setView} />
    </Panel>
    {view === 'history' ? <History {...props} names={names} /> : <Trail {...props} names={names} />}
  </>;
}

type NamedEvidence = EvidenceProps & { names: ReadonlyMap<string, string> };

function History({ plan, names, roster, rows, visitId }: NamedEvidence) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('*');
  const [actor, setActor] = useState('*');
  const [cursors, setCursors] = useState<readonly number[]>([]);
  const availableKinds = kinds.filter((item) => kind === '*' || item.id === kind).map((item) => item.id);
  const history = describeHistory(rows, plan, roster, {
    kinds: availableKinds,
    visitId,
    actor: actor === '*' ? undefined : actor,
    search: query,
    limit: 12,
    throughRevision: cursors.at(-1),
  });
  const actors = [ANY, ...roster.map(({ id, name }) => ({ id, label: name }))];
  const next = history.nextThrough;
  return <>
    <Panel>
      <Picker label="Event kind" choices={[ANY, ...kinds]} value={kind}
        onChange={(id) => { setKind(id); setCursors([]); }} />
      <Picker label="Team member" choices={actors} value={actor}
        onChange={(id) => { setActor(id); setCursors([]); }} />
      <TextInput accessibilityLabel="Search evidence" style={ui.input} placeholder="Search entries"
        value={query} onChangeText={(value) => { setQuery(value); setCursors([]); }} />
    </Panel>
    <Panel>
      <Text style={ui.subtitle}>Newest entries first</Text>
      {history.entries.length === 0 && <Text style={ui.text}>No matching journal entries.</Text>}
      {history.entries.map((entry) => <Entry key={entry.revision} entry={entry} names={names} />)}
      <View style={ui.row}>
        {cursors.length > 0 &&
          <Action label="Newer entries" onPress={() => setCursors(cursors.slice(0, -1))} />}
        {next !== undefined && <Action label="Older entries" onPress={() => setCursors([...cursors, next])} />}
      </View>
    </Panel>
  </>;
}

function Entry({ entry, names }: { entry: HistoryEntry; names: ReadonlyMap<string, string> }) {
  return <View style={ui.separator}>
    <Text style={ui.bold}>{entry.title} · #{entry.revision}</Text>
    <Text style={ui.text}>{entry.id} · {entry.date}</Text>
    {entry.cellId && <Text style={ui.text}>Cell {entry.cellId}</Text>}
    {entry.actor && <Text style={ui.text}>{names.get(entry.actor) ?? entry.actor}</Text>}
    {entry.details.map((detail, index) => <Text key={index} style={ui.text}>{detail}</Text>)}
  </View>;
}

function Trail({ plan, state, names, roster, visitId, onError }: NamedEvidence) {
  const [cellId, setCell] = useState('*');
  const [observerId, setObserver] = useState('*');
  const [cited, setCited] = useState('*');
  const [visible, setVisible] = useState(10);
  const { allCells: cells, strata } = visitLayout(plan, visitId);
  const stratumLabel = (id: string) => strata.find((stratum) => stratum.id === id)?.label ?? id;
  const records = inspectionTrail(plan, state, {
    visitId,
    cellId: cellId === '*' ? undefined : cellId,
    observerId: observerId === '*' ? undefined : observerId,
    citedOnly: cited === 'cited',
  });
  return <>
    <Panel>
      <Picker label="Cell (planned + pre-listed backups)" choices={[ANY, ...cells.map((cell) => ({
        id: cell.id, label: `${cell.id} · ${stratumLabel(cell.stratumId)}`,
      }))]}
        onChange={(id) => { setCell(id); setVisible(10); }} value={cellId} />
      <Picker label="Observer" choices={[ANY, ...roster.filter((observer) => observer.role === 'observer')
        .map(({ id, name }) => ({ id, label: name }))]}
        onChange={(id) => { setObserver(id); setVisible(10); }} value={observerId} />
      <Picker label="Show records" choices={[ANY, { id: 'cited', label: 'Cited in a review or archive' }]}
        onChange={(id) => { setCited(id); setVisible(10); }} value={cited} />
    </Panel>
    <Panel>
      <Text style={ui.subtitle}>{records.length} original records</Text>
      <Action label="Share selected evidence CSV" disabled={records.length === 0} onPress={() => {
        void Share.share({ message: evidenceTable(records) }).catch((error: unknown) =>
          onError(error instanceof Error ? error.message : 'Unable to share the evidence table.'));
      }} />
      {records.length === 0 && <Text style={ui.text}>No recorded readings match these filters.</Text>}
      {records.slice(0, visible).map((record) => <Citations key={record.record.id} entry={record} names={names} />)}
      {visible < records.length && <Action label="Show more records" onPress={() => setVisible(visible + 10)} />}
    </Panel>
  </>;
}

function Citations({ entry, names }: { entry: RecordTrail; names: ReadonlyMap<string, string> }) {
  const { record, role, otherRecords, citedBy, archivedIn } = entry;
  return <View style={ui.separator}>
    <Text style={ui.bold}>{record.cellId} · {record.id} · {names.get(record.observerId) ?? record.observerId}</Text>
    <Text style={ui.text}>{role.replaceAll('-', ' ')} · {record.enteredAt}</Text>
    <Text style={entry.originAvailable ? ui.text : ui.notice}>
      Origin {record.originId}{!entry.originAvailable ? ' · unavailable' : ''}
    </Text>
    {otherRecords.length > 0 && <Text style={ui.text}>Other readings at this cell · {otherRecords.join(', ')}</Text>}
    {citedBy.map((decision) => <Text key={decision.id} style={ui.text}>
      {decision.id} · {decision.selected ? 'selected' : 'considered'} · {decision.active ? 'current review' : 'earlier review'}
    </Text>)}
    {archivedIn.map((archive) => <Text key={archive.id} style={ui.text}>
      {archive.id} · {archive.createdAt} · {archive.contributed ? 'used in the estimate' : 'included as evidence'}
    </Text>)}
  </View>;
}
