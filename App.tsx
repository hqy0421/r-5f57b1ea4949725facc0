import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StatusBar, Text, View, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SQLiteProvider, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { FIELD_PLAN, quadratAllCells, requiredById } from './src/design/plan';
import { SurveyJournal, type Snapshot } from './src/journal/survey';
import { SQLiteJournal } from './src/journal/sqlite';
import { installTraining } from './src/journal/training';
import { seedRainScenario } from './src/journal/replacement-demo';
import { Action, Panel, Picker } from './src/ui/controls';
import { MarkingScreen } from './src/ui/marking';
import { SamplingScreen } from './src/ui/sampling';
import { ReviewScreen } from './src/ui/review';
import { ReportingScreen } from './src/ui/reporting';
import { OperationsScreen, type Destination } from './src/ui/operations';
import { ReplacementsScreen } from './src/ui/replacements';
import { LayoutScreen } from './src/ui/layout';
import { EvidenceScreen } from './src/ui/evidence';
import { CalibrationScreen } from './src/ui/calibration';
import { CampaignScreen } from './src/ui/campaign';
import { DirectoryScreen } from './src/ui/directory';
import { InspectionScreen } from './src/ui/inspection';
import { palette, ui } from './src/ui/theme';

const tabs = ['Origin', 'Sample', 'Review', 'Archive', 'Tools'] as const;
const tools = [
  { id: 'worklist', label: 'Worklist' },
  { id: 'replacements', label: 'Replacements' },
  { id: 'layout', label: 'Layout' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'calibration', label: 'Calibration' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'directory', label: 'Directory' },
  { id: 'inspection', label: 'Checklist' },
];

async function initialize(database: SQLiteDatabase) {
  await new SQLiteJournal(database).initialize();
}

function FieldNotebook() {
  const database = useSQLiteContext();
  const storage = useMemo(() => new SQLiteJournal(database), [database]);
  const journal = useMemo(() => new SurveyJournal(storage), [storage]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [tab, setTab] = useState<(typeof tabs)[number]>('Origin');
  const [quadratId, setQuadrat] = useState('Q01');
  const [visitId, setVisit] = useState('Q01-A');
  const [tool, setTool] = useState('worklist');
  const [initialCell, setInitialCell] = useState<string>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const pending = useRef(false);

  async function reload() {
    setLoading(true);
    try {
      setSnapshot(await journal.snapshot());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load the survey journal.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void journal.snapshot().then((state) => {
      if (active) setSnapshot(state);
    }).catch((error: unknown) => {
      if (active) setNotice(error instanceof Error ? error.message : 'Could not load the survey journal.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [journal]);

  async function run(operation: () => Promise<unknown>, success: string): Promise<boolean> {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setNotice('');
    let committed = false;
    try {
      await operation();
      committed = true;
      setSnapshot(await journal.snapshot());
      setNotice(success);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The survey operation failed.';
      setNotice(committed ? `Change saved. Reload the journal. ${message}` : message);
      try {
        setSnapshot(await journal.snapshot());
      } catch {
        setSnapshot(undefined);
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
    return committed;
  }

  const quadrat = requiredById(FIELD_PLAN.quadrats, quadratId, 'quadrat');
  const visits = FIELD_PLAN.visits.filter((item) => item.quadratId === quadratId);
  const visit = requiredById(visits, visitId, 'visit');
  const origin = snapshot?.origins.find((item) => item.quadratId === quadratId);
  const crossVisitTool = tab === 'Tools' && (tool === 'worklist' || tool === 'campaign');

  function openVisit(id: string, destination: Destination) {
    const next = requiredById(FIELD_PLAN.visits, id, 'visit');
    setInitialCell(undefined);
    setQuadrat(next.quadratId);
    setVisit(next.id);
    if (destination === 'Replacements') {
      setTool('replacements');
      setTab('Tools');
    } else {
      setTab(destination);
    }
    setNotice('');
  }

  return <SafeAreaView style={ui.page}>
    <StatusBar barStyle="dark-content" backgroundColor={palette.parchment} />
    <View style={ui.header}>
      <Text style={ui.brand}>QuadratField</Text>
      <Text style={ui.headerText}>Field survey notebook · Offline</Text>
    </View>
    <View style={ui.tabRow}>
      {tabs.map((item) => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }}
        style={[ui.tab, tab === item && ui.selected]} onPress={() => { setTab(item); setNotice(''); }}>
        <Text style={tab === item ? ui.actionText : ui.bold}>{item}</Text>
      </Pressable>)}
    </View>
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      {notice ? <Text accessibilityLiveRegion="polite" style={ui.notice}>{notice}</Text> : null}
      {loading && <ActivityIndicator accessibilityLabel="Opening survey journal" />}
      {!loading && !snapshot && <Action label="Reload journal" onPress={() => { void reload(); }} />}
      {snapshot && <>
        {!crossVisitTool && <Panel>
          <Picker label="Quadrat" choices={FIELD_PLAN.quadrats} value={quadratId} onChange={(id) => {
            const firstVisit = FIELD_PLAN.visits.find((item) => item.quadratId === id);
            if (!firstVisit || id === quadratId) return;
            setQuadrat(id);
            setVisit(firstVisit.id);
            setInitialCell(undefined);
            setNotice('');
          }} />
          {tab !== 'Origin' && <>
            <Picker label="Visit" choices={visits} value={visitId} onChange={(id) => { setVisit(id); setInitialCell(undefined); setNotice(''); }} />
            <Text style={ui.text}>{visit.observedOn} · {visit.id}</Text>
          </>}
        </Panel>}
        {snapshot.revision === 0 && <Panel>
          <Text style={ui.text}>Start with your own readings or load a training visit with repeats and one open conflict.</Text>
          <Action label="Load training visit" disabled={busy}
            onPress={() => { void run(() => installTraining(storage), 'Training visit loaded.'); }} />
        </Panel>}
        {tab === 'Origin' && <MarkingScreen key={quadratId} quadrat={quadrat} origin={origin} busy={busy}
          onMark={(fix) => { void run(() => journal.mark(snapshot.revision, quadratId, fix), 'Quadrat origin saved.'); }} />}
        {tab === 'Sample' && <SamplingScreen key={visitId} visit={visit} cells={quadratAllCells(quadrat)}
          state={snapshot} journal={journal} busy={busy} initialCell={initialCell}
          onSave={(draft) => run(() => journal.observe(snapshot.revision, draft), 'Observation saved.')} />}
        {tab === 'Review' && <ReviewScreen key={visitId} visitId={visitId} state={snapshot} journal={journal} busy={busy}
          onSave={(draft) => { void run(() => journal.decide(snapshot.revision, draft), 'Review decision recorded.'); }} />}
        {tab === 'Archive' && <ReportingScreen key={visitId} visitId={visitId} state={snapshot} journal={journal} busy={busy}
          onSave={() => { void run(() => journal.archive(snapshot.revision, visitId), 'Evidence archive saved.'); }}
          onError={setNotice} />}
        {tab === 'Tools' && <>
          <Panel>
            <Picker label="Notebook tools" choices={tools} value={tool}
              onChange={(id) => { setTool(id); setNotice(''); }} />
          </Panel>
          {tool === 'worklist' && <OperationsScreen state={snapshot} plan={journal.plan} onOpen={openVisit} />}
          {tool === 'replacements' && <ReplacementsScreen key={visitId} plan={journal.plan} state={snapshot}
            journal={journal} busy={busy} visitId={visitId} onError={setNotice} onOpenVisit={openVisit}
            onRequest={(draft) => run(() => journal.requestReplacement(snapshot.revision, draft),
              'Replacement claim saved — coverage stays on the original cell until review.')}
            onDecide={(draft) => run(() => journal.decideReplacement(snapshot.revision, draft),
              'Replacement review recorded.')}
            onSeedDemo={() => run(async () => {
              await seedRainScenario(journal);
              setQuadrat('Q01');
              setVisit('Q01-A');
            }, 'Rain replacement scenario loaded for Q01-A.')} />}
          {tool === 'layout' && <LayoutScreen key={visitId} state={snapshot} plan={journal.plan} visitId={visitId}
            onError={setNotice} onSample={(id) => { setInitialCell(id); setTab('Sample'); }} />}
          {tool === 'evidence' && <EvidenceScreen key={visitId} state={snapshot} rows={snapshot.rows} plan={journal.plan}
            roster={journal.roster} visitId={visitId} onError={setNotice} />}
          {tool === 'calibration' && <CalibrationScreen key={visitId} state={snapshot} plan={journal.plan}
            roster={journal.roster} visitId={visitId} onError={setNotice} />}
          {tool === 'campaign' && <CampaignScreen state={snapshot} plan={journal.plan} roster={journal.roster}
            onError={setNotice} onOpen={(id) => openVisit(id, 'Archive')} />}
          {tool === 'directory' && <DirectoryScreen key={visitId} snapshot={snapshot} plan={journal.plan}
            roster={journal.roster} registers={journal.registers} visit={visit} />}
          {tool === 'inspection' && <InspectionScreen key={visitId} plan={journal.plan} state={snapshot}
            visitId={visitId} roster={journal.roster} registers={journal.registers}
            onOpen={(destination, cellId) => { openVisit(visitId, destination); setInitialCell(cellId); }} />}
        </>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

export default function App() {
  const [storageError, setStorageError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  return <SafeAreaProvider>
    {storageError ? <SafeAreaView style={ui.page}><View style={ui.content}>
      <Text accessibilityRole="alert" style={ui.notice}>{storageError}</Text>
      <Action label="Reopen local database" onPress={() => {
        setStorageError(undefined);
        setAttempt((value) => value + 1);
      }} />
    </View></SafeAreaView>
      : <SQLiteProvider key={attempt} databaseName="quadratfield.db" onInit={initialize}
          onError={(error) => setStorageError(error.message)}>
          <FieldNotebook />
        </SQLiteProvider>}
  </SafeAreaProvider>;
}
