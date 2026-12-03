import { trainingFix } from '../marking/origin';
import type { ObservationDraft } from '../observations/readings';
import { MemoryJournal } from './memory';
import { StaleSnapshot, SurveyJournal, type JournalStorage } from './survey';

export const TRAINING_TIME = '2026-06-10T09:00:00.000Z';

export const OPENING_TRIALS: readonly ObservationDraft[] = [
  { visitId: 'Q01-A', cellId: 'E1', observerId: 'mei', taxonomyId: '2026a', fields: { M1: '20', S1: '30', F1: '0' } },
  { visitId: 'Q01-A', cellId: 'E1', observerId: 'mei', taxonomyId: '2026a', fields: { M1: '33', S1: '30', F1: '0' } },
  { visitId: 'Q01-A', cellId: 'E1', observerId: 'jules', taxonomyId: '2026b', fields: { VM: '24', RS: '31', CL: '0' } },
  { visitId: 'Q01-A', cellId: 'E2', observerId: 'mei', taxonomyId: '2026a', fields: { M1: '50', S1: '10', F1: '10' } },
  { visitId: 'Q01-A', cellId: 'E2', observerId: 'jules', taxonomyId: '2026b', fields: { VM: '70', RS: '10', CL: '12' } },
  { visitId: 'Q01-A', cellId: 'I1', observerId: 'jules', taxonomyId: '2026b', fields: { VM: '60', RS: '25', CL: '5' } },
  { visitId: 'Q01-B', cellId: 'E1', observerId: 'mei', taxonomyId: '2026b', fields: { VM: '48', RS: '45', CL: '0' } },
];

export async function installTraining(storage: JournalStorage) {
  const memory = new MemoryJournal();
  const replay = new SurveyJournal(memory, undefined, undefined, undefined, () => TRAINING_TIME);
  const first = replay.plan.quadrats[0];
  if (!first) throw new Error('The training quadrat is missing.');
  await replay.mark(0, first.id, trainingFix(first, TRAINING_TIME));
  for (const [index, draft] of OPENING_TRIALS.entries()) await replay.observe(index + 1, draft);
  const rows = await memory.read();
  if (!await storage.append(0, rows.map(({ event }) => event))) throw new StaleSnapshot();
}
