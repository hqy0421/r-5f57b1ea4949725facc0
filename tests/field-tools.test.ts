import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignRollup, effortForVisits } from '../src/coverage/dashboard';
import { FIELD_PLAN } from '../src/design/plan';
import { campaignTable, calibrationPairsTable, csvCell } from '../src/evidence/delimited';
import { describeHistory, type Kind } from '../src/evidence/history';
import { inspectionTrail } from '../src/evidence/relationships';
import { MemoryJournal } from '../src/journal/memory';
import { SurveyJournal } from '../src/journal/survey';
import { installTraining, OPENING_TRIALS, TRAINING_TIME } from '../src/journal/training';
import { fieldGeoJson } from '../src/marking/geodata';
import { buildSurveyMap, stackMarkers } from '../src/marking/layout';
import { walkOrder } from '../src/marking/route';
import { buildSchedule } from '../src/operations/schedule';
import { summarizeCalibration } from '../src/quality/calibration';
import { inspectVisit } from '../src/quality/inspection';
import { collectPairs } from '../src/quality/repeats';
import { catalogForVisit, visitDirectory } from '../src/taxonomy/directory';

const visitId = 'Q01-A';
const kinds: Kind[] = ['observation', 'decision', 'origin', 'archive'];

async function training() {
  const storage = new MemoryJournal();
  await installTraining(storage);
  return new SurveyJournal(storage, undefined, undefined, undefined, () => TRAINING_TIME);
}

test('worklist filters by date, quadrat and current review status', async () => {
  const journal = await training();
  const state = await journal.snapshot();
  const schedule = buildSchedule(FIELD_PLAN, state, { filter: 'review', search: 'opening alder' });
  assert.equal(schedule.matching, 1);
  assert.deepEqual(schedule.days[0]?.visits.map((row) => row.visit.id), [visitId]);
  assert.equal(schedule.days[0]?.needsReview, 1);
  assert.equal(schedule.days[0]?.remainingCells, 1);
  assert.equal(buildSchedule(FIELD_PLAN, state, { filter: 'review', siteId: 'Q02' }).matching, 0);
  assert.throws(() => buildSchedule(FIELD_PLAN, state, { filter: 'all', since: '2026-02-30' }), /calendar/);
});

test('layout preserves planned offsets and separates a route for unresolved cells', async () => {
  const journal = await training();
  const state = await journal.snapshot();
  const map = buildSurveyMap(FIELD_PLAN, state, visitId);
  assert.equal(map.recorded, true);
  const route = walkOrder(map.points, 'conflict', 'E1');
  assert.deepEqual(route.legs.map((row) => row.stop.id), ['E2']);
  assert.equal(route.distanceM, 2);
  const geo = fieldGeoJson(map, visitId);
  assert.equal(geo.features[0]?.properties.cell, 'E1');
  const firstLongitude = geo.features[0]?.geometry?.coordinates[0];
  assert.ok(firstLongitude !== undefined);
  assert.ok(Math.abs(firstLongitude - FIELD_PLAN.quadrats[0]!.center.longitude) < 1e-10);
  const point = map.points[0]!;
  assert.equal(stackMarkers([point, { ...point, id: 'alias' }])[0]?.points.length, 2);
  const unmarked = buildSurveyMap(FIELD_PLAN, state, 'Q02-A');
  assert.ok(fieldGeoJson(unmarked, 'Q02-A').features.every((feature) => feature.geometry === null));
});

test('calibration uses distinct original pairs and keeps signed differences in crew order', async () => {
  const journal = await training();
  const state = await journal.snapshot();
  const pairs = collectPairs(FIELD_PLAN, state.observations, visitId, {
    scope: 'cross-observer',
    taxonId: 'moss',
    includeAgreements: false,
  });
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]?.cellId, 'E2');
  const row = summarizeCalibration(pairs)[0];
  assert.equal(row?.firstObserver, 'jules');
  assert.equal(row?.secondObserver, 'mei');
  assert.equal(row?.meanSignedDifference, -20);
  assert.match(calibrationPairsTable(visitId, 'cross-observer', pairs), /observation-5,50,jules,observation-6,70,20,true/);
});

test('history cursor and reading citations distinguish earlier decisions from active entries', async () => {
  const journal = await training();
  const draft = { visitId, cellId: 'E2', reviewerId: 'avery', chosenId: 'observation-6', reason: 'Field notes checked' };
  await journal.decide(8, draft);
  await journal.archive(9, visitId);
  await journal.observe(10, OPENING_TRIALS[3]!);
  const state = await journal.snapshot();
  const first = describeHistory(state.rows, journal.plan, journal.roster, { kinds, visitId, limit: 3 });
  assert.deepEqual(first.entries.map((row) => row.revision), [11, 10, 9]);
  const second = describeHistory(state.rows, journal.plan, journal.roster, {
    kinds, visitId, limit: 3, throughRevision: first.nextThrough,
  });
  assert.deepEqual(second.entries.map((row) => row.revision), [7, 6, 5]);
  const trail = inspectionTrail(journal.plan, state, { visitId, cellId: 'E2', citedOnly: true });
  const selected = trail.find((row) => row.record.id === 'observation-6');
  assert.equal(selected?.role, 'awaiting-review');
  assert.equal(selected?.citedBy[0]?.active, false);
  assert.equal(selected?.archivedIn[0]?.contributed, true);
});

test('campaign filing, qualifications and inspection use the visit and evidence scope', async () => {
  const journal = await training();
  await journal.archive(8, visitId);
  await journal.observe(9, OPENING_TRIALS[3]!);
  const state = await journal.snapshot();
  const live = campaignRollup(journal.plan, state, { source: 'live' });
  const archived = campaignRollup(journal.plan, state, { source: 'last-archive' });
  const open = live.visits.find((entry) => entry.visit.id === visitId);
  const filed = archived.visits.find((entry) => entry.visit.id === visitId);
  assert.equal(open?.rawCount, 7);
  assert.equal(filed?.rawCount, 6);
  assert.match(campaignTable(archived), /Q01-B,2026-08-18,No filed report,moss,,,,,,,/);
  const effort = effortForVisits(state, journal.roster, archived, 'last-archive');
  assert.equal(effort.reduce((total, row) => total + row.readings, 0), 6);
  assert.equal(visitDirectory(journal.roster, state, 'Q01-B', '2026-08-18')
    .find((person) => person.id === 'sam')?.available, false);
  assert.equal(catalogForVisit(journal.plan, journal.registers, state, 'Q01-B')
    .find((entry) => entry.id === '2026a')?.observations, 0);
  const report = inspectVisit({ plan: journal.plan, state, visitId, roster: journal.roster, registers: journal.registers });
  assert.ok(report.issues.some((issue) => issue.code === 'recheck' && issue.cellId === 'E2'));
  assert.ok(report.issues.some((issue) => issue.code === 'filed-before-new-evidence'
    && issue.references.includes('observation-10')));
  assert.equal(csvCell('=2+2'), "'=2+2");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
