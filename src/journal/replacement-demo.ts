import { trainingFix } from '../marking/origin';
import type { ObservationDraft } from '../observations/readings';
import { TRAINING_TIME } from './training';
import type { SurveyJournal } from './survey';

/**
 * A scripted post-rain replacement batch for the training notebook.
 *
 * Two offline workers claim the same edge backup (EB1) for different original
 * cells (E1 and E2). At the base the lead grants EB1 to E1, rejects the duplicate
 * claim for E2 and reroutes E2 to EB2; the inner I2 slot moves to IB2. Readings
 * at the new cells are saved so the resulting coverage can be inspected.
 *
 * The scenario is additive: it only appends journal entries and is safe to run
 * after "Load training visit". It is not part of installTraining so the baseline
 * revision-based tests keep their exact journal shape.
 */
export const RAIN_DEMO_OBSERVATIONS: readonly ObservationDraft[] = [
  {
    visitId: 'Q01-A', cellId: 'EB1', observerId: 'mei', taxonomyId: '2026a',
    fields: { M1: '75', S1: '12', F1: '5' },
  },
  {
    visitId: 'Q01-A', cellId: 'IB2', observerId: 'jules', taxonomyId: '2026b',
    fields: { VM: '10', RS: '40', CL: '8' },
  },
  {
    visitId: 'Q01-A', cellId: 'EB2', observerId: 'jules', taxonomyId: '2026b',
    fields: { VM: '30', RS: '20', CL: '10' },
  },
];

async function revisionOf(journal: SurveyJournal): Promise<number> {
  return (await journal.snapshot()).revision;
}

export async function seedRainScenario(journal: SurveyJournal): Promise<void> {
  let state = await journal.snapshot();
  if (!state.origins.some((origin) => origin.quadratId === 'Q01')) {
    const quadrat = journal.plan.quadrats.find((candidate) => candidate.id === 'Q01');
    if (!quadrat) throw new Error('The training quadrat is missing.');
    await journal.mark(state.revision, 'Q01', trainingFix(quadrat, TRAINING_TIME));
  }

  const first = await journal.requestReplacement(await revisionOf(journal), {
    visitId: 'Q01-A', originalCellId: 'E1', backupCellId: 'EB1', requestedBy: 'mei',
    reason: 'Rain flooded the E1 access track; EB1 is the pre-listed edge backup.',
  });
  const duplicate = await journal.requestReplacement(await revisionOf(journal), {
    visitId: 'Q01-A', originalCellId: 'E2', backupCellId: 'EB1', requestedBy: 'jules',
    reason: 'E2 is unreachable too; I selected the same edge backup while offline.',
  });
  const inner = await journal.requestReplacement(await revisionOf(journal), {
    visitId: 'Q01-A', originalCellId: 'I2', backupCellId: 'IB2', requestedBy: 'jules',
    reason: 'The inner track is washed out near I2 after the climate change.',
  });

  for (const draft of RAIN_DEMO_OBSERVATIONS) {
    await journal.observe(await revisionOf(journal), draft);
  }

  await journal.decideReplacement(await revisionOf(journal), {
    replacementId: first.id, visitId: 'Q01-A', reviewerId: 'avery', approved: true,
    note: 'Reconciled at base: EB1 is granted to E1; the duplicate E2 claim must reroute.',
  });
  await journal.decideReplacement(await revisionOf(journal), {
    replacementId: duplicate.id, visitId: 'Q01-A', reviewerId: 'avery', approved: false,
    note: 'EB1 already assigned to E1; reject this claim and route E2 to EB2.',
  });
  const reroute = await journal.requestReplacement(await revisionOf(journal), {
    visitId: 'Q01-A', originalCellId: 'E2', backupCellId: 'EB2', requestedBy: 'jules',
    reason: 'Rerouted after the EB1 collision; EB2 is the remaining edge backup.',
  });
  await journal.decideReplacement(await revisionOf(journal), {
    replacementId: reroute.id, visitId: 'Q01-A', reviewerId: 'avery', approved: true,
    note: 'Same-stratum edge backup EB2 confirmed for the E2 slot.',
  });
  await journal.decideReplacement(await revisionOf(journal), {
    replacementId: inner.id, visitId: 'Q01-A', reviewerId: 'rowan', approved: true,
    note: 'Inner backup IB2 confirmed for the I2 slot.',
  });
}
