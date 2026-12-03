import { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { visitLayout, type SurveyPlan } from '../design/plan';
import { replacementTable } from '../evidence/delimited';
import type { Snapshot, SurveyJournal } from '../journal/survey';
import { inspectProgress } from '../operations/progress';
import {
  buildReplacementBoard,
  replacementBackupKey,
  type ReplacementDecisionDraft,
  type ReplacementDraft,
  type ReplacementStatus,
  type ReplacementView,
} from '../operations/replacements';
import type { Destination } from './operations';
import { Action, Panel, Picker } from './controls';
import { palette, ui } from './theme';

type ReplacementsScreenProps = {
  plan: SurveyPlan;
  state: Snapshot;
  journal: SurveyJournal;
  busy: boolean;
  visitId: string;
  onRequest: (draft: ReplacementDraft) => Promise<boolean>;
  onDecide: (draft: ReplacementDecisionDraft) => Promise<boolean>;
  onSeedDemo: () => Promise<boolean>;
  onOpenVisit: (visitId: string, destination: Destination) => void;
  onError: (message: string) => void;
};

const statusLabel: Record<ReplacementStatus, string> = {
  requested: 'Awaiting review',
  approved: 'Approved · effective',
  rejected: 'Rejected',
};

export function ReplacementsScreen({
  plan, state, journal, busy, visitId, onRequest, onDecide, onSeedDemo, onOpenVisit, onError,
}: ReplacementsScreenProps) {
  const layout = useMemo(() => visitLayout(plan, visitId), [plan, visitId]);
  const board = useMemo(() => buildReplacementBoard(state, visitId), [state, visitId]);
  const progressByVisit = useMemo(
    () => new Map(plan.visits.map((visit) => [visit.id, inspectProgress(plan, state, visit.id)])),
    [plan, state],
  );
  const names = useMemo(
    () => new Map(journal.roster.map((member) => [member.id, member.name])),
    [journal.roster],
  );
  const slotReviews = useMemo(() => journal.slotReviews(state, visitId), [journal, state, visitId]);

  async function shareRegister() {
    try {
      await Share.share({ message: replacementTable(board.views) });
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Unable to share the replacement register.');
    }
  }

  return <>
    <Text style={ui.title}>Cell replacements</Text>
    <Panel>
      <Text style={ui.text}>
        When rain or another change closes a planned cell, move its slot to a pre-listed backup in the
        same stratum. Field claims can be made offline and compete for one backup; the lead's approval is
        the gate that switches the map and stratified coverage. Every old and new reading stays in the
        evidence record.
      </Text>
    </Panel>

    <Panel>
      <Text style={ui.subtitle}>Batch status · all visits</Text>
      <Text style={ui.text}>Climate-driven closures arrive in batches — open a visit to reconcile its claims.</Text>
      {plan.visits.map((visit) => {
        const progress = progressByVisit.get(visit.id);
        if (!progress) return null;
        const attention = progress.replacements.needsAttention > 0 || progress.replacements.collisions > 0;
        const current = visit.id === visitId;
        return <View key={visit.id} style={ui.separator}>
          <Text style={ui.bold}>{visit.id} · {progress.siteLabel} · {visit.observedOn}{current ? ' · open here' : ''}</Text>
          <Text style={attention ? ui.notice : ui.text}>
            {progress.replacements.pending} replacement pending · {progress.replacements.collisions} collisions
            {' · '}{progress.remaining} cells missing · {progress.outstandingReview} unresolved disputes
          </Text>
          {!current && <Action label={`Open replacements for ${visit.id}`}
            onPress={() => onOpenVisit(visit.id, 'Replacements')} />}
        </View>;
      })}
      <View style={ui.row}>
        <Action label="Load rain-replacement demo (Q01-A)" disabled={busy}
          onPress={() => { void onSeedDemo(); }} />
        <Action label="Share replacement CSV" disabled={busy || board.views.length === 0}
          onPress={() => { void shareRegister(); }} />
      </View>
    </Panel>

    <Panel>
      <Text style={ui.subtitle}>{visitId} · replacement board</Text>
      <Text style={ui.text}>
        {board.views.length} claims · {board.pending.length} awaiting review · {board.collisions.length} collisions
        {' · '}{board.assignments.size} active swaps
      </Text>
      {slotReviews.map((slot) => <Text key={slot.slotId} style={ui.text}>
        Slot {slot.slotId} → {slot.effectiveCellId}
        {slot.replacement ? ` · via ${slot.replacement.id} (${slot.replacement.status})` : ' · planned cell'}
        {' · '}{slotStage(slot.review.observations.length, !!slot.review.effective,
          slot.review.conflictTaxa.join(', '), !!slot.review.decision)}
      </Text>)}
    </Panel>

    {board.collisions.map((collision) => <Panel key={collision.key}>
      <Text style={styles.collisionTitle}>Backup collision · {collision.backupCellId}</Text>
      <Text style={ui.text}>
        Claims {collision.replacementIds.join(' and ')} target this one backup from different planned
        cells. A backup can replace at most one slot per visit, so only one claim can take effect.
      </Text>
      <Text style={ui.notice}>
        Earliest claim {collision.winnerId} has priority.
        {collision.approvedReplacementId
          ? ` ${collision.approvedReplacementId} is approved; the other claim stays on the field list until rejected or rerouted.`
          : ' Review the claims below: approve one and reject or reroute the other.'}
      </Text>
    </Panel>)}

    {board.views.length === 0 && <Panel>
      <Text style={ui.text}>No replacement claims for {visitId} yet. Propose the first below.</Text>
    </Panel>}
    {board.views.map((view) => <ReplacementCard key={view.id}
      view={view} visitId={visitId} state={state} names={names} reviewers={journal.roster.filter((m) => m.role === 'reviewer')}
      busy={busy} onDecide={onDecide} />)}

    <RequestForm layout={layout} board={board} visitId={visitId}
      observers={journal.roster.filter((m) => m.role === 'observer')} busy={busy} onRequest={onRequest} />
  </>;
}

function slotStage(count: number, effective: boolean, conflictTaxa: string, decided: boolean): string {
  if (count === 0) return 'no readings at effective cell';
  if (!effective) return `unresolved conflict (${conflictTaxa})`;
  return decided ? 'reviewed' : 'readings count';
}

function ReplacementCard({ view, visitId, state, names, reviewers, busy, onDecide }: {
  view: ReplacementView;
  visitId: string;
  state: Snapshot;
  names: ReadonlyMap<string, string>;
  reviewers: readonly { id: string; name: string }[];
  busy: boolean;
  onDecide: (draft: ReplacementDecisionDraft) => Promise<boolean>;
}) {
  const originalRecords = useMemo(
    () => state.observations.filter((item) => item.visitId === visitId && item.cellId === view.originalCellId),
    [state.observations, visitId, view.originalCellId],
  );
  const backupRecords = useMemo(
    () => state.observations.filter((item) => item.visitId === visitId && item.cellId === view.backupCellId),
    [state.observations, visitId, view.backupCellId],
  );
  return <Panel>
    <View style={styles.cardHead}>
      <Text style={ui.subtitle}>{view.originalCellId} → {view.backupCellId}</Text>
      <StatusBadge status={view.status} collision={!!view.collisionKey} effective={view.effective} />
    </View>
    <Text style={ui.text}>Request {view.id} · {names.get(view.requestedBy) ?? view.requestedBy} · {view.requestedAt}</Text>
    <Text style={ui.text}>Reason · {view.reason}</Text>
    {view.collisionKey && view.status === 'requested' && <Text style={ui.notice}>
      Shared backup {view.backupCellId} has competing live claims; this request cannot take effect until the collision is resolved.
    </Text>}
    {view.collisionKey && view.status === 'approved' && <Text style={ui.text}>
      Other live claims still target {view.backupCellId}; reject or reroute them so the backup pool stays reconciled.
    </Text>}
    {view.effective && <Text style={styles.activeText}>
      Active swap · coverage and the map now estimate slot {view.originalCellId} from {view.backupCellId}.
    </Text>}
    {view.decision && <Text style={ui.text}>
      {view.decision.approved ? 'Approved' : 'Rejected'} by {names.get(view.decision.reviewerId) ?? view.decision.reviewerId}
      {' · '}{view.decision.note} ({view.decision.enteredAt})
    </Text>}
    <RecordList title={`Original cell ${view.originalCellId} · ${originalRecords.length} retained record(s)`}
      records={originalRecords} names={names} />
    <RecordList title={`Backup ${view.backupCellId} · ${backupRecords.length} record(s)`}
      records={backupRecords} names={names} />
    {view.status === 'requested' && <DecisionForm key={view.id} view={view} reviewers={reviewers}
      busy={busy} onDecide={onDecide} />}
  </Panel>;
}

function StatusBadge({ status, collision, effective }: {
  status: ReplacementStatus; collision: boolean; effective: boolean;
}) {
  const tone = status === 'approved'
    ? (effective ? styles.badgeActive : styles.badgeApproved)
    : status === 'rejected' ? styles.badgeRejected : collision ? styles.badgeCollision : styles.badgePending;
  return <View style={[styles.badge, tone]}>
    <Text style={styles.badgeText}>{statusLabel[status]}{collision && status === 'requested' ? ' · collision' : ''}</Text>
  </View>;
}

function RecordList({ title, records, names }: {
  title: string;
  records: readonly Snapshot['observations'][number][];
  names: ReadonlyMap<string, string>;
}) {
  return <View style={ui.separator}>
    <Text style={ui.label}>{title}</Text>
    {records.length === 0 && <Text style={ui.text}>No readings saved at this cell yet.</Text>}
    {records.map((record) => <Text key={record.id} style={ui.text} selectable>
      {record.id} · {names.get(record.observerId) ?? record.observerId} · register {record.taxonomyId}
      {'\n'}{record.readings.map((reading) => `${reading.code} ${reading.percent}%`).join(' · ')}
    </Text>)}
  </View>;
}

function DecisionForm({ view, reviewers, busy, onDecide }: {
  view: ReplacementView;
  reviewers: readonly { id: string; name: string }[];
  busy: boolean;
  onDecide: (draft: ReplacementDecisionDraft) => Promise<boolean>;
}) {
  const [reviewerId, setReviewer] = useState(reviewers[0]?.id ?? '');
  const [note, setNote] = useState('');
  const noteValid = note.trim().length >= 5;
  async function decide(approved: boolean) {
    await onDecide({ replacementId: view.id, visitId: view.visitId, reviewerId, approved, note: note.trim() });
  }
  return <View style={ui.separator}>
    <Text style={ui.label}>Lead reconciliation</Text>
    <Picker label="Reviewer" choices={reviewers.map((person) => ({ id: person.id, label: person.name }))}
      value={reviewerId} onChange={setReviewer} />
    <Text style={ui.label}>Review note (at least 5 characters)</Text>
    <TextInput accessibilityLabel="Replacement review note" style={ui.input} value={note}
      onChangeText={setNote} placeholder="How was the shared backup reconciled?" />
    <View style={ui.row}>
      <View style={styles.flexAction}>
        <Action label="Approve swap" disabled={busy || !reviewerId || !noteValid}
          onPress={() => { void decide(true); }} />
      </View>
      <View style={styles.flexAction}>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || !reviewerId || !noteValid }}
          disabled={busy || !reviewerId || !noteValid}
          onPress={() => { void decide(false); }}
          style={[styles.rejectAction, (busy || !reviewerId || !noteValid) && ui.disabled]}>
          <Text style={styles.rejectText}>Reject claim</Text>
        </Pressable>
      </View>
    </View>
    <Text style={ui.text}>Approving a backup already granted to another claim is blocked by the journal.</Text>
  </View>;
}

function RequestForm({ layout, board, visitId, observers, busy, onRequest }: {
  layout: ReturnType<typeof visitLayout>;
  board: ReturnType<typeof buildReplacementBoard>;
  visitId: string;
  observers: readonly { id: string; name: string }[];
  busy: boolean;
  onRequest: (draft: ReplacementDraft) => Promise<boolean>;
}) {
  const [originalId, setOriginal] = useState(layout.cells[0]?.id ?? '');
  const [backupId, setBackup] = useState('');
  const [requestedBy, setRequestedBy] = useState(observers[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const original = layout.cells.find((cell) => cell.id === originalId);
  const stratumLabel = (id: string) => layout.strata.find((stratum) => stratum.id === id)?.label ?? id;
  const backupChoices = layout.backupCells
    .filter((backup) => !original || backup.stratumId === original.stratumId)
    .map((backup) => {
      const owner = board.assignmentsByBackup.get(replacementBackupKey(visitId, backup.id));
      const live = board.views.filter((view) => view.backupCellId === backup.id && view.status !== 'rejected');
      let label = `${backup.id} · ${stratumLabel(backup.stratumId)}`;
      if (owner) label += ` · already ${owner}`;
      else if (live.length > 1) label += ` · collision ${live.map((view) => view.id).join(' + ')}`;
      else if (live.length === 1) label += ` · open claim ${live[0]!.id}`;
      return { id: backup.id, label };
    });
  const canSubmit = !busy && !!originalId && !!backupId && !!requestedBy && reason.trim().length > 0;

  async function submit() {
    const ok = await onRequest({
      visitId, originalCellId: originalId, backupCellId: backupId,
      requestedBy, reason: reason.trim(),
    });
    if (ok) setReason('');
  }

  return <Panel>
    <Text style={ui.subtitle}>Propose a replacement claim</Text>
    <Text style={ui.text}>
      Pick the planned slot that cannot be entered and a pre-listed backup from the same stratum.
      The claim is saved immediately for offline reconciliation; coverage keeps the original cell until approval.
    </Text>
    <Picker label="Original planned cell" choices={layout.cells.map((cell) => ({
      id: cell.id, label: `${cell.id} · ${stratumLabel(cell.stratumId)}`,
    }))} value={originalId} onChange={(id) => { setOriginal(id); setBackup(''); }} />
    <Picker label="Same-stratum backup" choices={backupChoices} value={backupId} onChange={setBackup} />
    <Picker label="Requesting field member" choices={observers.map((person) => ({ id: person.id, label: person.name }))}
      value={requestedBy} onChange={setRequestedBy} />
    <Text style={ui.label}>Reason for the replacement</Text>
    <TextInput accessibilityLabel="Replacement reason" style={ui.input} value={reason}
      onChangeText={setReason} placeholder="e.g. Rain flooded the access track to this cell."
      multiline />
    <Action label="Save replacement claim" disabled={!canSubmit} onPress={() => { void submit(); }} />
  </Panel>;
}

const styles = StyleSheet.create({
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '800', color: palette.white },
  badgePending: { backgroundColor: palette.muted, borderColor: palette.muted },
  badgeCollision: { backgroundColor: palette.ochre, borderColor: palette.ochre },
  badgeApproved: { backgroundColor: palette.leaf, borderColor: palette.leaf },
  badgeActive: { backgroundColor: palette.forest, borderColor: palette.forest },
  badgeRejected: { backgroundColor: palette.white, borderColor: palette.border },
  collisionTitle: { color: palette.ochre, fontSize: 17, fontWeight: '800' },
  activeText: { color: palette.forest, fontSize: 15, fontWeight: '700' },
  flexAction: { flex: 1 },
  rejectAction: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8,
    borderWidth: 1.5, borderColor: palette.ochre, backgroundColor: palette.white, paddingHorizontal: 8 },
  rejectText: { color: palette.ochre, fontSize: 15, fontWeight: '800' },
});
