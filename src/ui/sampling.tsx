import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { Cell, Visit } from '../design/plan';
import type { Snapshot, SurveyJournal } from '../journal/survey';
import type { ObservationDraft } from '../observations/readings';
import { Action, Panel, Picker } from './controls';
import { ui } from './theme';

export function SamplingScreen({ visit, cells, state, journal, busy, onSave, initialCell }: {
  visit: Visit; cells: readonly Cell[]; state: Snapshot; journal: SurveyJournal;
  busy: boolean; onSave: (draft: ObservationDraft) => Promise<boolean>;
  initialCell?: string;
}) {
  const [cellId, setCell] = useState(cells.find((cell) => cell.id === initialCell)?.id ?? cells[0]?.id ?? '');
  const observers = journal.roster.filter((person) => person.role === 'observer');
  const [observerId, setObserver] = useState(observers[0]?.id ?? '');
  const [taxonomyId, setTaxonomy] = useState(journal.registers[0]?.id ?? '');
  const [fields, setFields] = useState<Record<string, string>>({});
  const registry = journal.registers.find((item) => item.id === taxonomyId);
  const entries = state.observations.filter((item) => item.visitId === visit.id && item.cellId === cellId);
  const marked = state.origins.some((item) => item.quadratId === visit.quadratId);

  async function save() {
    if (await onSave({ visitId: visit.id, cellId, observerId, taxonomyId, fields })) setFields({});
  }

  return <>
    <Text style={ui.title}>Stratified readings</Text>
    <Panel>
      {!marked && <Text style={ui.notice}>Mark this quadrat on the Origin tab first.</Text>}
      <Picker label="Sample cell" choices={cells.map((cell) => ({ id: cell.id, label: `${cell.id} · ${cell.stratumId}` }))}
        value={cellId} onChange={(id) => { setCell(id); setFields({}); }} />
      <Picker label="Observer" choices={observers.map((person) => ({ id: person.id, label: person.name }))}
        value={observerId} onChange={(id) => { setObserver(id); setFields({}); }} />
      <Picker label="Taxonomic register" choices={journal.registers} value={taxonomyId}
        onChange={(id) => { setTaxonomy(id); setFields({}); }} />
      <Text style={ui.text}>Enter 0 for a confirmed absence. Species can overlap, so their totals can exceed 100%.</Text>
      {registry?.taxa.map((taxon) => <View key={taxon.code} style={ui.stack}>
        <Text style={ui.label}>{taxon.label} · {taxon.code} (%)</Text>
        <TextInput accessibilityLabel={`${taxon.label} percentage`} style={ui.input}
          keyboardType="decimal-pad" editable={!busy} value={fields[taxon.code] ?? ''}
          onChangeText={(value) => setFields((old) => ({ ...old, [taxon.code]: value }))} />
      </View>)}
      <Action label="Save independent observation" disabled={busy || !marked || !registry || !observerId || !cellId}
        onPress={() => { void save(); }} />
    </Panel>
    <Panel>
      <Text style={ui.subtitle}>{cellId} · {entries.length} saved observations</Text>
      {entries.map((entry) => <View key={entry.id} style={ui.separator}>
        <Text style={ui.bold}>{entry.id} · {entry.observerId} · {entry.taxonomyId}</Text>
        <Text style={ui.text}>{entry.readings.map((item) => `${item.code} ${item.percent}%`).join(' · ')}</Text>
      </View>)}
    </Panel>
  </>;
}
