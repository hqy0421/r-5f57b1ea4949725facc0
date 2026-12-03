import { useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { SurveyPlan, Visit } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import { catalogForVisit, visitDirectory, type DirectoryMember, type RegisterEntry } from '../taxonomy/directory';
import type { Observer, Taxonomy } from '../taxonomy/register';
import { Panel, Picker } from './controls';
import { ui } from './theme';

const pages = [{ id: 'roster', label: 'Crew' }, { id: 'taxonomy', label: 'Registers' }];
const roles = [{ id: '*', label: 'All roles' }, { id: 'observer', label: 'Observers' }, { id: 'reviewer', label: 'Reviewers' }];
const qualification = [{ id: '*', label: 'All qualifications' }, { id: 'eligible', label: 'Qualified on visit date' }];

export function DirectoryScreen({ plan, visit, snapshot, roster, registers }: {
  plan: SurveyPlan;
  visit: Visit;
  snapshot: Snapshot;
  roster: readonly Observer[];
  registers: readonly Taxonomy[];
}) {
  const [page, setPage] = useState('roster');
  const [eligible, setEligible] = useState('*');
  const [role, setRole] = useState('*');
  const [search, setSearch] = useState('');
  const [registerId, setRegister] = useState('*');
  const directory = useMemo(() => visitDirectory(roster, snapshot, visit.id, visit.observedOn), [roster, snapshot, visit]);
  const catalog = useMemo(() => catalogForVisit(plan, registers, snapshot, visit.id), [plan, registers, snapshot, visit.id]);
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (terms: readonly string[]) => words.every((word) => terms.join(' ').toLowerCase().includes(word));
  const selectedPeople = directory.filter((member) => (role === '*' || role === member.role)
    && (eligible === '*' || member.available) && matches([member.name, member.role, member.id, ...member.cells]));
  const selectedRegisters = catalog.filter((register) => registerId === '*' || register.id === registerId);
  return <>
    <Panel>
      <Text style={ui.title}>Field directory</Text>
      <Text style={ui.text}>Visit {visit.id} · {visit.observedOn}</Text>
      <Picker label="Directory view" choices={pages} value={page}
        onChange={(id) => { setPage(id); setSearch(''); }} />
      <TextInput accessibilityLabel={page === 'roster' ? 'Search crew' : 'Search taxa'}
        style={ui.input} value={search} onChangeText={setSearch}
        placeholder={page === 'roster' ? 'Name, role or cell' : 'Label, code or taxon'} />
      {page === 'roster' ? <>
        <Picker label="Role" choices={roles} value={role} onChange={setRole} />
        <Picker label="Qualification" choices={qualification} value={eligible} onChange={setEligible} />
      </> : <Picker label="Register" choices={[{ id: '*', label: 'All registers' }, ...catalog]}
        value={registerId} onChange={setRegister} />}
    </Panel>
    {page === 'roster' ? <Panel>
      <Text style={ui.subtitle}>{selectedPeople.length} team members</Text>
      {selectedPeople.map((member) => <Member key={member.id} member={member} />)}
      {selectedPeople.length === 0 && <Text style={ui.text}>No members match the current filters.</Text>}
    </Panel> : selectedRegisters.map((entry) => <RegisterCard key={entry.id} register={entry} match={matches} />)}
  </>;
}

function Member({ member }: { member: DirectoryMember }) {
  return <View style={ui.separator}>
    <Text style={ui.bold}>{member.name} · {member.role}</Text>
    <Text style={member.available ? ui.text : ui.notice}>
      {member.available ? 'Qualified for this visit' : 'Outside qualification dates'}
    </Text>
    <Text style={ui.text}>Qualification {member.from} to {member.through}</Text>
    <Text style={ui.text}>{member.thisVisit} entries in this visit · {member.allVisits} visits across the notebook</Text>
    {member.cells.length > 0 && <Text style={ui.text}>Cells · {member.cells.join(', ')}</Text>}
  </View>;
}

function RegisterCard({ register, match }: { register: RegisterEntry; match: (terms: readonly string[]) => boolean }) {
  const codes = register.observedCodes.filter((value) => match([value.code, value.label, value.taxonId]));
  return <Panel>
    <Text style={ui.subtitle}>{register.label}</Text>
    <Text style={ui.text}>{register.observations} readings in this visit · {register.coverageTaxa} plan taxa</Text>
    {register.missingTargets.length > 0 &&
      <Text style={ui.notice}>Not covered by this register · {register.missingTargets.join(', ')}</Text>}
    {codes.map((value) => <View key={value.code} style={ui.separator}>
      <Text style={ui.bold}>{value.code} · {value.label}</Text>
      <Text style={ui.text}>{value.taxonId} · {value.occurrences} occurrences{value.inPlan ? ' · target taxon' : ''}</Text>
    </View>)}
    {codes.length === 0 && <Text style={ui.text}>No matching taxon codes in this register.</Text>}
  </Panel>;
}
