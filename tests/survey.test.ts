import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateCoverage } from '../src/coverage/summary';
import { FIELD_PLAN } from '../src/design/plan';
import { MemoryJournal } from '../src/journal/memory';
import { installTraining, OPENING_TRIALS, TRAINING_TIME } from '../src/journal/training';
import { StaleSnapshot, SurveyJournal } from '../src/journal/survey';
import { cellPosition, distanceMeters, trainingFix } from '../src/marking/origin';

const trial = OPENING_TRIALS[0]!;
const first = FIELD_PLAN.quadrats[0]!;
const fix = trainingFix(first, TRAINING_TIME);
const choice = { visitId: 'Q01-A', cellId: 'E2', reviewerId: 'avery', chosenId: 'observation-6', reason: 'Readings checked in field notes' };

test('origin quality and eligibility gate production writes', async () => {
  const journal = new SurveyJournal(new MemoryJournal());
  await assert.rejects(journal.observe(0, trial), /Mark the quadrat/);
  await assert.rejects(journal.mark(0, first.id, { ...fix, accuracyM: 13 }), /quality/);
  await assert.rejects(journal.mark(0, first.id, { ...fix, latitude: fix.latitude + 0.001 }), /outside/);
  const origin = await journal.mark(0, first.id, fix);
  const sample = cellPosition(origin, first.cells[3]!);
  assert.ok(Math.abs(distanceMeters(origin.fix, sample) - Math.sqrt(13)) < 0.001);
  await assert.rejects(journal.mark(1, first.id, fix), /already marked/);
  await assert.rejects(journal.observe(1, { ...trial, cellId: 'OTHER' }), /cell in this quadrat/);
  await assert.rejects(journal.observe(1, { ...trial, visitId: 'Q01-B', observerId: 'sam' }), /not qualified/);
  await assert.rejects(journal.observe(1, { ...trial, fields: { ...trial.fields, M1: '' } }), /0 to 100/);
  await assert.rejects(journal.observe(1, { ...trial, fields: { ...trial.fields, M1: '-1' } }), /0 to 100/);
  await assert.rejects(journal.observe(1, { ...trial, taxonomyId: '2026b' }), /outside the selected register/);
  assert.equal((await journal.snapshot()).revision, 1);
});

test('repeat measurements retain evidence without increasing the denominator', async () => {
  const storage = new MemoryJournal();
  await installTraining(storage);
  const journal = new SurveyJournal(storage);
  const state = await journal.snapshot();
  const firstVisit = journal.coverage(state, 'Q01-A');
  const edge = firstVisit.species[0]!.strata[0]!;
  const cell = journal.review(state, 'Q01-A')[0]!;
  assert.equal(state.observations.length, 7);
  assert.equal(cell.observations.length, 3);
  assert.deepEqual(edge.samples, [{ cellId: 'E1', observationId: 'observation-2', percent: 20 }]);
  assert.equal(firstVisit.species[0]!.percent, 44);
  assert.deepEqual(firstVisit.unresolvedCells, ['E2']);
  assert.deepEqual(firstVisit.missingCells, ['I2']);
  assert.equal(journal.coverage(state, 'Q01-B').species[0]!.percent, 48);
  assert.equal(journal.coverage(state, 'Q02-A').species[0]!.percent, null);
  assert.equal(journal.coverage(state, 'Q01-A').species[2]!.strata[0]!.samples[0]!.percent, 0);
  await assert.rejects(installTraining(storage), StaleSnapshot);
});

test('decision changes one cell, late evidence reopens it, archive remains reproducible', async () => {
  const storage = new MemoryJournal();
  await installTraining(storage);
  const journal = new SurveyJournal(storage, undefined, undefined, undefined, () => TRAINING_TIME);
  await assert.rejects(journal.decide(8, { ...choice, reviewerId: 'mei' }), /not qualified/);
  await assert.rejects(journal.decide(8, { ...choice, chosenId: 'observation-2' }), /observation in this cell/);
  const decision = await journal.decide(8, choice);
  assert.deepEqual(decision.observationIds, ['observation-5', 'observation-6']);
  assert.equal(journal.coverage(await journal.snapshot(), 'Q01-A').species[0]!.percent, 54);
  const archive = await journal.archive(9, 'Q01-A');
  assert.equal(archive.throughRevision, 9);
  assert.deepEqual(archive.registers.map((register) => register.id), ['2026a', '2026b']);
  assert.ok(archive.roster.some((observer) => observer.id === 'avery'));
  await journal.observe(10, OPENING_TRIALS[3]!);
  const reopened = await new SurveyJournal(storage).snapshot();
  assert.deepEqual(journal.coverage(reopened, 'Q01-A').unresolvedCells, ['E2']);
  assert.equal(journal.coverage(reopened, 'Q01-A').species[0]!.percent, 44);
  assert.deepEqual(reopened.archives, [archive]);
  assert.deepEqual(calculateCoverage(archive.plan, archive.coverage.visitId, archive.observations, archive.decisions), archive.coverage);
});

test('a stale decision cannot silently attach to later observations', async () => {
  const storage = new MemoryJournal();
  await installTraining(storage);
  const journal = new SurveyJournal(storage);
  const outcomes = await Promise.allSettled([
    journal.decide(8, choice),
    journal.decide(8, { ...choice, reviewerId: 'rowan', chosenId: 'observation-5' }),
  ]);
  assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
  const rejected = outcomes.find((outcome) => outcome.status === 'rejected');
  assert.ok(rejected?.reason instanceof StaleSnapshot);
  const state = await journal.snapshot();
  assert.equal(state.revision, 9);
  assert.equal(state.decisions.length, 1);
});
