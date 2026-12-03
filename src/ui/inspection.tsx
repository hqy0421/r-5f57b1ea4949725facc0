import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import type { SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { inspectVisit, type InspectionArea, type InspectionIssue } from '../quality/inspection';
import type { Observer, Taxonomy } from '../taxonomy/register';
import { Action, Panel, Picker } from './controls';
import type { Destination } from './operations';
import { ui } from './theme';

const areas: { id: InspectionArea; label: string }[] = [
  { id: 'field', label: 'Field work' },
  { id: 'review', label: 'Review' },
  { id: 'filing', label: 'Archives' },
];
const severityOptions = [{ id: '*', label: 'All items' }, { id: 'attention', label: 'Needs attention' }];
const PAGE = 12;

export function InspectionScreen({ plan, state, roster, registers, visitId, onOpen }: {
  plan: SurveyPlan;
  state: Snapshot;
  roster: readonly Observer[];
  registers: readonly Taxonomy[];
  visitId: string;
  onOpen: (destination: Destination, cellId?: string) => void;
}) {
  const [area, setArea] = useState('*');
  const [severity, setSeverity] = useState('*');
  const [limit, setLimit] = useState(PAGE);
  const [expanded, setExpanded] = useState<string>();
  const result = useMemo(() => inspectVisit({ plan, state, visitId, roster, registers }),
    [plan, registers, roster, state, visitId]);
  const attention = result.issues.filter((issue) => issue.severity === 'attention');
  const entries = result.issues.filter((issue) => (area === '*' || area === issue.area)
    && (severity === '*' || severity === issue.severity));
  const choices = [{ id: '*', label: 'All stages' }, ...areas.map(({ id, label }) => ({
    id,
    label: `${label} (${result.issues.filter((issue) => issue.area === id).length})`,
  }))];
  return <>
    <Panel>
      <Text style={ui.title}>Review checklist</Text>
      <Text style={ui.text}>{result.visitId} · {result.observations} readings · {result.decisions} decisions · {result.archives} archives</Text>
      <Text style={attention.length ? ui.notice : ui.text}>
        {attention.length ? `${attention.length} items need attention` : 'No issues requiring attention'}
      </Text>
      <Picker label="Stage" choices={choices} value={area}
        onChange={(id) => { setArea(id); setLimit(PAGE); setExpanded(undefined); }} />
      <Picker label="Severity" choices={severityOptions} value={severity}
        onChange={(id) => { setSeverity(id); setLimit(PAGE); setExpanded(undefined); }} />
    </Panel>
    <Panel>
      <Text style={ui.subtitle}>Showing {Math.min(entries.length, limit)} of {entries.length} items</Text>
      {entries.length === 0 && <Text style={ui.text}>No checklist items match these filters.</Text>}
      {entries.slice(0, limit).map((entry) => {
        const key = JSON.stringify([entry.code, entry.cellId, entry.references[0]]);
        return <Issue key={key} issue={entry} expanded={key === expanded}
          onToggle={() => setExpanded(key === expanded ? undefined : key)} onOpen={onOpen} />;
      })}
      {entries.length > limit &&
        <Action label="Show more items" onPress={() => setLimit(limit + PAGE)} />}
    </Panel>
  </>;
}

function Issue({ issue, expanded, onToggle, onOpen }: {
  issue: InspectionIssue;
  expanded: boolean;
  onToggle: () => void;
  onOpen: (destination: Destination, cellId?: string) => void;
}) {
  const tab = destinationFor(issue);
  const area = areas.find((item) => item.id === issue.area)?.label;
  return <View style={ui.separator}>
    <Text style={ui.bold}>{area}{issue.cellId ? ` · ${issue.cellId}` : ''}</Text>
    <Text style={issue.severity === 'attention' ? ui.notice : ui.text}>{issue.message}</Text>
    {issue.references.length > 0 && <Action label={expanded ? 'Hide evidence IDs' : 'Show evidence IDs'}
      onPress={onToggle} />}
    {expanded && issue.references.map((reference) =>
      <Text style={ui.text} selectable key={reference}>{reference}</Text>)}
    <Action label={`Open ${tab}`} onPress={() => onOpen(tab, issue.cellId)} />
  </View>;
}

function destinationFor(issue: InspectionIssue): Destination {
  if (issue.code.startsWith('replacement-')) return 'Replacements';
  if (issue.area === 'filing') return 'Archive';
  if (issue.area === 'review') return 'Review';
  return issue.code === 'unmarked' ? 'Origin' : 'Sample';
}
