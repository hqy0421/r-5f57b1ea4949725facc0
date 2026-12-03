import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';
import { SQLiteJournal } from '../src/journal/sqlite';
import { SurveyJournal } from '../src/journal/survey';
import { installTraining, OPENING_TRIALS } from '../src/journal/training';

function portableAdapter(database: DatabaseSync): SQLiteDatabase {
  return {
    async execAsync(sql: string) { database.exec(sql); },
    async runAsync(sql: string, ...params: (number | string)[]) { return database.prepare(sql).run(...params); },
    async getAllAsync(sql: string) { return database.prepare(sql).all(); },
  } as unknown as SQLiteDatabase;
}

test('production SQLite journals a training survey, resolves the conflict and reopens the evidence on disk', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'quadratfield-'));
  let connection: DatabaseSync | undefined;
  try {
    const file = join(folder, 'survey.db');
    connection = new DatabaseSync(file);
    const storage = new SQLiteJournal(portableAdapter(connection));
    await storage.initialize();
    await installTraining(storage);
    const rows = await storage.read();
    assert.deepEqual(rows.map((row) => row.revision), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(await storage.append(0, [rows[0]!.event]), false);
    const journal = new SurveyJournal(storage);
    let state = await journal.snapshot();
    assert.equal(journal.coverage(state, 'Q01-A').species[0]!.percent, 44);
    assert.equal(journal.review(state, 'Q01-A')[0]!.observations.length, 3);
    await journal.decide(8, {
      visitId: 'Q01-A', cellId: 'E2', reviewerId: 'avery',
      chosenId: 'observation-6', reason: 'Checked against the training sheet',
    });
    const saved = await journal.archive(9, 'Q01-A');
    assert.equal(saved.coverage.species[0]!.percent, 54);
    assert.equal(saved.coverage.effectiveCells, 3);
    connection.close();
    connection = new DatabaseSync(file);
    const reopened = new SurveyJournal(new SQLiteJournal(portableAdapter(connection)));
    state = await reopened.snapshot();
    assert.deepEqual(state.archives, [saved]);
    assert.equal(reopened.coverage(state, 'Q01-B').species[0]!.percent, 48);
    await reopened.observe(10, OPENING_TRIALS[3]!);
    state = await reopened.snapshot();
    assert.deepEqual(reopened.coverage(state, 'Q01-A').unresolvedCells, ['E2']);
    assert.equal(reopened.coverage(state, 'Q01-A').species[0]!.percent, 44);
    assert.equal(state.archives[0]!.coverage.species[0]!.percent, 54);
  } finally {
    connection?.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
