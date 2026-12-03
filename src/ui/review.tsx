import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { Snapshot, SurveyJournal } from '../journal/survey';
import type { CellReview, DecisionDraft } from '../review/decisions';
import { Action, Panel, Picker } from './controls';
import { ui } from './theme';

function DecisionForm({ cell, visitId, journal, busy, onSave }: {
  cell: CellReview; visitId: string; journal: SurveyJournal; busy: boolean;
  onSave: (draft: DecisionDraft) => void;
}) {
  const reviewers = journal.roster.filter((person) => person.role === 'reviewer');
  const [reviewerId, setReviewer] = useState(reviewers[0]?.id ?? '');
  const [chosenId, setChosen] = useState('');
  const [reason, setReason] = useState('');
  return <>
    <Picker label="Independent reviewer" choices={reviewers.map((person) => ({ id: person.id, label: person.name }))}
      value={reviewerId} onChange={setReviewer} />
    <Picker label="Use observation" choices={cell.observations.map((entry) => ({ id: entry.id, label: entry.id }))}
      value={chosenId} onChange={setChosen} />
    <Text style={ui.label}>Reason for selecting this observation</Text>
    <TextInput accessibilityLabel="Review reason" style={ui.input} value={reason} onChangeText={setReason} />
    <Action label="Resolve cell conflict" disabled={busy || !chosenId || !reviewerId || reason.trim().length < 5}
      onPress={() => onSave({ visitId, cellId: cell.cellId, reviewerId, chosenId, reason })} />
  </>;
}

export function ReviewScreen({ visitId, journal, state, busy, onSave }: {
  visitId: string; journal: SurveyJournal; state: Snapshot; busy: boolean;
  onSave: (draft: DecisionDraft) => void;
}) {
  return <>
    <Text style={ui.title}>Review field readings</Text>
    {journal.review(state, visitId).map((cell) => <Panel key={cell.cellId}>
      <Text style={ui.subtitle}>{cell.cellId} · {cell.observations.length} observations</Text>
      {cell.conflictTaxa.length > 0 && <Text style={ui.notice}>Disagreement · {cell.conflictTaxa.join(', ')}</Text>}
      {cell.observations.length === 0 && <Text style={ui.text}>Awaiting first reading</Text>}
      {cell.observations.map((entry) => <View style={ui.separator} key={entry.id}>
        <Text style={ui.bold}>{entry.id} · {entry.observerId} · {entry.taxonomyId}
          {entry.id === cell.effective?.id ? ' · Counts in coverage' : ''}</Text>
        <Text style={ui.text}>{entry.readings.map((item) => `${item.code} ${item.percent}%`).join(' · ')}</Text>
      </View>)}
      {cell.decision && <Text style={ui.text}>Reviewed by {cell.decision.reviewerId} · {cell.decision.reason}</Text>}
      {cell.conflictTaxa.length > 0 && !cell.decision && <DecisionForm
        key={cell.observations.map((entry) => entry.id).join(',')} cell={cell}
        visitId={visitId} journal={journal} busy={busy} onSave={onSave} />}
    </Panel>)}
  </>;
}
