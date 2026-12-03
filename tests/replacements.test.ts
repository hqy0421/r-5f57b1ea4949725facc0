import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';
import { calculateCoverage } from '../src/coverage/summary';
import { FIELD_PLAN } from '../src/design/plan';
import { replacementTable } from '../src/evidence/delimited';
import { describeHistory } from '../src/evidence/history';
import { MemoryJournal } from '../src/journal/memory';
import { SQLiteJournal } from '../src/journal/sqlite';
import { SurveyJournal, StaleSnapshot } from '../src/journal/survey';
import { installTraining, TRAINING_TIME } from '../src/journal/training';
import { seedRainScenario } from '../src/journal/replacement-demo';
import { inspectProgress } from '../src/operations/progress';
import { buildReplacementBoard } from '../src/operations/replacements';
import { buildReplacementBoard as boardFromShim } from '../src/replacements';
import { buildSchedule } from '../src/operations/schedule';
import { inspectVisit } from '../src/quality/inspection';

const visitId = 'Q01-A';

async function trainingJournal(clock: () => string = () => TRAINING_TIME) {
  const storage = new MemoryJournal();
  await installTraining(storage);
  return { storage, journal: new SurveyJournal(storage, undefined, undefined, undefined, clock) };
}

async function revision(journal: SurveyJournal): Promise<number> {
  return (await journal.snapshot()).revision;
}

function portableAdapter(database: DatabaseSync): SQLiteDatabase {
  return {
    async execAsync(sql: string) { database.exec(sql); },
    async runAsync(sql: string, ...params: (number | string)[]) { return database.prepare(sql).run(...params); },
    async getAllAsync(sql: string) { return database.prepare(sql).all(); },
  } as unknown as SQLiteDatabase;
}

test('the plan pre-lists same-stratum backup cells and replacement claims are validated', async () => {
  const q01 = FIELD_PLAN.quadrats[0]!;
  const edgeBackups = q01.backupCells!.filter((cell) => cell.stratumId === 'edge');
  assert.deepEqual(edgeBackups.map((cell) => cell.id).sort(), ['EB1', 'EB2']);
  assert.ok(q01.backupCells!.every((backup) =>
    q01.cells.some((planned) => planned.stratumId === backup.stratumId)));

  const journal = new SurveyJournal(new MemoryJournal());
  await assert.rejects(
    journal.requestReplacement(0, {
      visitId, originalCellId: 'E1', backupCellId: 'IB1', requestedBy: 'mei', reason: 'Wrong stratum',
    }),
    /same stratum/,
  );
  await assert.rejects(
    journal.requestReplacement(0, {
      visitId, originalCellId: 'E1', backupCellId: 'NOPE', requestedBy: 'mei', reason: 'Unknown backup',
    }),
    /Unknown backup cell: NOPE/,
  );
  await assert.rejects(
    journal.requestReplacement(0, {
      visitId, originalCellId: 'NOPE', backupCellId: 'EB1', requestedBy: 'mei', reason: 'Unknown original',
    }),
    /Unknown planned cell: NOPE/,
  );
  // Sam's qualification ends 2026-06-30; the summer visit date rejects him.
  await assert.rejects(
    journal.requestReplacement(0, {
      visitId: 'Q01-B', originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'sam', reason: 'Off-season claim',
    }),
    /not qualified as a observer/,
  );
  const request = await journal.requestReplacement(0, {
    visitId, originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'mei',
    reason: 'Rain made the original cell impassable.',
  });
  assert.equal(request.id, 'replacement-1');
  assert.equal(request.quadratId, 'Q01');
  await assert.rejects(
    journal.requestReplacement(1, {
      visitId, originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'mei', reason: 'Duplicate open claim',
    }),
    /already open/,
  );
});

test('two offline claims on one backup collide; only the approved claim moves coverage', async () => {
  const { journal } = await trainingJournal();

  const first = await journal.requestReplacement(await revision(journal), {
    visitId, originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'mei',
    reason: 'Rain flooded the E1 access path after the opening visit.',
  });
  const duplicate = await journal.requestReplacement(await revision(journal), {
    visitId, originalCellId: 'E2', backupCellId: 'EB1', requestedBy: 'jules',
    reason: 'E2 unreachable; I picked the same edge backup while offline.',
  });
  // The new cell is measured while the claims are still unresolved.
  const newReading = await journal.observe(await revision(journal), {
    visitId, cellId: 'EB1', observerId: 'mei', taxonomyId: '2026a',
    fields: { M1: '75', S1: '12', F1: '5' },
  });

  let state = await journal.snapshot();
  let board = buildReplacementBoard(state, visitId);
  assert.equal(board.collisions.length, 1);
  const collision = board.collisions[0]!;
  assert.equal(collision.backupCellId, 'EB1');
  assert.deepEqual(collision.replacementIds, [first.id, duplicate.id]);
  assert.equal(collision.winnerId, first.id);
  assert.deepEqual(board.pending.map((view) => view.id).sort(), [duplicate.id, first.id].sort());

  // Before the lead's review completes, coverage still follows the original E1 reading.
  let coverage = journal.coverage(state, visitId);
  const edgeBefore = coverage.species[0]!.strata[0]!;
  assert.deepEqual(edgeBefore.samples, [{ cellId: 'E1', observationId: 'observation-2', percent: 20 }]);
  assert.equal(coverage.species[0]!.percent, 44);
  assert.deepEqual(coverage.unresolvedCells, ['E2']);
  assert.deepEqual(coverage.missingCells, ['I2']);

  // The lead grants the earliest claim.
  const approval = await journal.decideReplacement(await revision(journal), {
    replacementId: first.id, visitId, reviewerId: 'avery', approved: true,
    note: 'Reconciled at base: EB1 is granted to E1.',
  });
  assert.equal(approval.id.startsWith('replacement-decision-'), true);

  // The duplicate claim cannot be approved against the same backup.
  await assert.rejects(
    journal.decideReplacement(await revision(journal), {
      replacementId: duplicate.id, visitId, reviewerId: 'avery', approved: true,
      note: 'Trying to grant the shared backup a second time.',
    }),
    /already assigned to replacement-9/,
  );
  // A stale form revision is rejected by the compare-and-append gate.
  await assert.rejects(
    journal.decideReplacement(0, {
      replacementId: duplicate.id, visitId, reviewerId: 'avery', approved: false, note: 'Stale form',
    }),
    StaleSnapshot,
  );

  state = await journal.snapshot();
  board = buildReplacementBoard(state, visitId);
  assert.equal(board.assignments.get('Q01-A/E1')?.backupCellId, 'EB1');
  assert.equal(board.assignmentsByBackup.get('Q01-A/EB1'), first.id);
  assert.equal(board.collisions[0]?.approvedReplacementId, first.id);
  const loser = board.views.find((view) => view.id === duplicate.id)!;
  assert.equal(loser.status, 'requested');
  assert.ok(loser.collisionKey);

  // After approval the slot is estimated from EB1 and occupies exactly one quota.
  coverage = journal.coverage(state, visitId);
  const edgeAfter = coverage.species[0]!.strata[0]!;
  assert.equal(edgeAfter.samples.length, 1);
  assert.deepEqual(edgeAfter.samples[0], {
    cellId: 'EB1', observationId: newReading.id, percent: 75,
    slotCellId: 'E1', replacementId: first.id,
  });
  assert.equal(edgeAfter.mean, 75);
  const inner = coverage.species[0]!.strata[1]!;
  assert.deepEqual(inner.samples, [{ cellId: 'I1', observationId: 'observation-7', percent: 60 }]);
  assert.equal(coverage.species[0]!.percent, 66); // 75*0.4 + 60*0.6
  assert.equal(coverage.plannedCells, 4);
  assert.equal(coverage.effectiveCells, 2);
  assert.deepEqual(coverage.unresolvedCells, ['E2']);
  assert.deepEqual(coverage.missingCells, ['I2']);

  // Old and new records are both retained and searchable in the chronology.
  assert.ok(state.observations.some((o) => o.id === 'observation-2' && o.cellId === 'E1'));
  assert.ok(state.observations.some((o) => o.id === newReading.id && o.cellId === 'EB1'));
  const history = describeHistory(state.rows, FIELD_PLAN, journal.roster, {
    kinds: ['replacement', 'replacement-decision'], visitId, limit: 10,
  });
  assert.ok(history.entries.some((entry) => entry.title === 'Cell replacement requested' && entry.cellId === 'E1'));
  assert.ok(history.entries.some((entry) => entry.title === 'Cell replacement approved'));

  // The losing original stays in the field worklist with replacement attention.
  const progress = inspectProgress(FIELD_PLAN, state, visitId);
  const e2 = progress.cells.find((cell) => cell.id === 'E2')!;
  assert.equal(e2.stage, 'conflict');
  assert.deepEqual(e2.pendingReplacements.map((view) => view.id), [duplicate.id]);
  assert.equal(progress.replacements.pending, 1);
  assert.equal(progress.replacements.collisions, 1);
  const schedule = buildSchedule(FIELD_PLAN, state, { filter: 'field' });
  const day = schedule.days.find((entry) => entry.date === '2026-06-10')!;
  assert.equal(day.pendingReplacements, 1);
  assert.equal(day.replacementCollisions, 1);
  assert.ok(day.visits.some((entry) => entry.visit.id === visitId));

  // The checklist flags the unresolved collision for the lead.
  const report = inspectVisit({
    plan: FIELD_PLAN, state, visitId, roster: journal.roster, registers: journal.registers,
  });
  assert.ok(report.issues.some((issue) => issue.code === 'replacement-collision' && issue.cellId === 'E2'));
});

test('the losing claim can be rejected and the original rerouted to another same-stratum backup', async () => {
  const { journal } = await trainingJournal();
  const winner = await journal.requestReplacement(await revision(journal), {
    visitId, originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'mei',
    reason: 'First worker reaches the edge backup EB1.',
  });
  const loser = await journal.requestReplacement(await revision(journal), {
    visitId, originalCellId: 'E2', backupCellId: 'EB1', requestedBy: 'jules',
    reason: 'Second worker independently picks EB1.',
  });
  await journal.decideReplacement(await revision(journal), {
    replacementId: winner.id, visitId, reviewerId: 'avery', approved: true,
    note: 'Award EB1 to the E1 slot.',
  });
  await journal.decideReplacement(await revision(journal), {
    replacementId: loser.id, visitId, reviewerId: 'avery', approved: false,
    note: 'EB1 is taken; do not use it for E2.',
  });
  const reroute = await journal.requestReplacement(await revision(journal), {
    visitId, originalCellId: 'E2', backupCellId: 'EB2', requestedBy: 'jules',
    reason: 'Reroute E2 to the other edge backup EB2.',
  });
  await journal.observe(await revision(journal), {
    visitId, cellId: 'EB1', observerId: 'mei', taxonomyId: '2026a',
    fields: { M1: '75', S1: '12', F1: '5' },
  });
  await journal.observe(await revision(journal), {
    visitId, cellId: 'EB2', observerId: 'jules', taxonomyId: '2026b',
    fields: { VM: '30', RS: '20', CL: '10' },
  });
  await journal.decideReplacement(await revision(journal), {
    replacementId: reroute.id, visitId, reviewerId: 'avery', approved: true,
    note: 'EB2 confirmed for E2 after the collision.',
  });

  const state = await journal.snapshot();
  const board = buildReplacementBoard(state, visitId);
  assert.equal(board.collisions.length, 0);
  assert.equal(board.pending.length, 0);
  assert.equal(board.assignments.get('Q01-A/E1')?.backupCellId, 'EB1');
  assert.equal(board.assignments.get('Q01-A/E2')?.backupCellId, 'EB2');

  const coverage = journal.coverage(state, visitId);
  const edge = coverage.species[0]!.strata[0]!;
  assert.deepEqual(edge.samples.map((sample) => sample.cellId).sort(), ['EB1', 'EB2']);
  assert.equal(edge.samples.length, 2); // two slots, two samples — the old E2 record is not double-counted
  assert.equal(edge.mean, 52.5); // (75 at EB1 + 30 at EB2) / 2
  assert.equal(coverage.species[0]!.percent, 57); // 52.5*0.4 + 60*0.6 (I1 still the inner sample)
});

test('approved replacements are archived with their inputs and reproduce identically', async () => {
  const { journal } = await trainingJournal();
  const e1Swap = await journal.requestReplacement(await revision(journal), {
    visitId, originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'mei',
    reason: 'Rain closure of E1.',
  });
  const i2Swap = await journal.requestReplacement(await revision(journal), {
    visitId, originalCellId: 'I2', backupCellId: 'IB2', requestedBy: 'jules',
    reason: 'Rain closure of I2.',
  });
  await journal.observe(await revision(journal), {
    visitId, cellId: 'EB1', observerId: 'mei', taxonomyId: '2026a',
    fields: { M1: '75', S1: '12', F1: '5' },
  });
  await journal.observe(await revision(journal), {
    visitId, cellId: 'IB2', observerId: 'jules', taxonomyId: '2026b',
    fields: { VM: '10', RS: '40', CL: '8' },
  });
  await journal.decideReplacement(await revision(journal), {
    replacementId: e1Swap.id, visitId, reviewerId: 'avery', approved: true, note: 'Approve E1 to EB1.',
  });
  await journal.decideReplacement(await revision(journal), {
    replacementId: i2Swap.id, visitId, reviewerId: 'rowan', approved: true, note: 'Approve I2 to IB2.',
  });
  const archive = await journal.archive(await revision(journal), visitId);
  assert.equal(archive.replacements.length, 2);
  assert.equal(archive.replacementDecisions.length, 2);
  assert.equal(archive.coverage.species[0]!.percent, 51); // 75*0.4 + 35*0.6

  const reproduced = calculateCoverage(
    archive.plan, archive.coverage.visitId, archive.observations, archive.decisions,
    { replacements: archive.replacements, replacementDecisions: archive.replacementDecisions },
  );
  assert.deepEqual(reproduced, archive.coverage);

  // Without the saved replacement decisions the same evidence reproduces the old-cell report.
  const oldSemantics = calculateCoverage(
    archive.plan, archive.coverage.visitId, archive.observations, archive.decisions,
  );
  assert.equal(oldSemantics.species[0]!.percent, 44);
});

test('the scripted rain batch seeds a resolved multi-cell replacement campaign', async () => {
  const { journal } = await trainingJournal();
  await seedRainScenario(journal);
  const state = await journal.snapshot();
  const board = buildReplacementBoard(state, visitId);
  assert.equal(board.views.length, 4);
  assert.equal(board.pending.length, 0);
  assert.equal(board.collisions.length, 0);
  assert.deepEqual(
    [...board.assignments.entries()]
      .map(([key, view]) => [key, view.backupCellId] as const)
      .sort(([a], [b]) => a.localeCompare(b)),
    [
      ['Q01-A/E1', 'EB1'],
      ['Q01-A/E2', 'EB2'],
      ['Q01-A/I2', 'IB2'],
    ],
  );
  const coverage = journal.coverage(state, visitId);
  assert.equal(coverage.plannedCells, 4);
  assert.equal(coverage.effectiveCells, 4);
  assert.deepEqual(coverage.missingCells, []);
  assert.deepEqual(coverage.unresolvedCells, []);
  assert.equal(coverage.species[0]!.percent, 42); // edge (75+30)/2=52.5, inner (60+10)/2=35
  const schedule = buildSchedule(FIELD_PLAN, state, { filter: 'field' });
  const day = schedule.days.find((entry) => entry.date === '2026-06-10')!;
  assert.equal(day.pendingReplacements, 0);

  // The CSV register and the src/replacements shim expose the same projection.
  const csv = replacementTable(board.views);
  assert.ok(csv.startsWith('request_id,visit_id,original_cell_id,backup_cell_id,status,effective,'));
  assert.ok(csv.includes('Q01-A,E1,EB1,approved,yes'));
  assert.equal(boardFromShim(state, visitId).views.length, 4);
  assert.equal(typeof journal.recordReplacementClaim, 'function');
  assert.equal(typeof journal.reviewReplacementDecision, 'function');
});

test('replacement events and the collision gate survive SQLite disk reopen', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'quadratfield-replace-'));
  let connection: DatabaseSync | undefined;
  try {
    const file = join(folder, 'survey.db');
    connection = new DatabaseSync(file);
    const storage = new SQLiteJournal(portableAdapter(connection));
    await storage.initialize();
    await installTraining(storage);
    const journal = new SurveyJournal(storage);

    const first = await journal.requestReplacement(await revision(journal), {
      visitId, originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'mei', reason: 'Rain closure.',
    });
    const duplicate = await journal.requestReplacement(await revision(journal), {
      visitId, originalCellId: 'E2', backupCellId: 'EB1', requestedBy: 'jules', reason: 'Same backup offline.',
    });
    await journal.observe(await revision(journal), {
      visitId, cellId: 'EB1', observerId: 'mei', taxonomyId: '2026a',
      fields: { M1: '75', S1: '12', F1: '5' },
    });
    await journal.decideReplacement(await revision(journal), {
      replacementId: first.id, visitId, reviewerId: 'avery', approved: true, note: 'Grant EB1 to E1.',
    });

    connection.close();
    connection = new DatabaseSync(file);
    const reopened = new SurveyJournal(new SQLiteJournal(portableAdapter(connection)));
    const state = await reopened.snapshot();
    const board = buildReplacementBoard(state, visitId);
    assert.equal(board.assignmentsByBackup.get('Q01-A/EB1'), first.id);
    assert.equal(board.collisions[0]?.replacementIds.length, 2);
    assert.equal(reopened.coverage(state, visitId).species[0]!.percent, 66);

    await assert.rejects(
      reopened.decideReplacement(await revision(reopened), {
        replacementId: duplicate.id, visitId, reviewerId: 'avery', approved: true,
        note: 'Second grant after reopen must fail.',
      }),
      /already assigned to replacement-9/,
    );
  } finally {
    connection?.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
