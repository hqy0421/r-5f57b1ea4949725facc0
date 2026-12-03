import { assembleArchive, type Archive } from '../coverage/archive';
import { calculateCoverage } from '../coverage/summary';
import { FIELD_PLAN, requiredById, type SurveyPlan } from '../design/plan';
import { confirmOrigin, type Fix, type Origin } from '../marking/origin';
import { recordObservation, type Observation, type ObservationDraft } from '../observations/readings';
import { approveDecision, evaluateVisit, type Decision, type DecisionDraft } from '../review/decisions';
import { OBSERVERS, TAXONOMIES, type Observer, type Taxonomy } from '../taxonomy/register';

export type Event =
  | { kind: 'origin'; data: Origin }
  | { kind: 'observation'; data: Observation }
  | { kind: 'decision'; data: Decision }
  | { kind: 'archive'; data: Archive };
export type Row = { revision: number; event: Event };

export interface JournalStorage {
  read(): Promise<readonly Row[]>;
  append(expectedRevision: number, events: readonly Event[]): Promise<boolean>;
}

export type Snapshot = {
  revision: number;
  rows: readonly Row[];
  origins: Origin[];
  observations: Observation[];
  decisions: Decision[];
  archives: Archive[];
};

export class StaleSnapshot extends Error {
  constructor() {
    super('The survey changed. Review the latest entries and try again.');
    this.name = 'StaleSnapshot';
  }
}

export class SurveyJournal {
  constructor(
    private readonly storage: JournalStorage,
    readonly plan: SurveyPlan = FIELD_PLAN,
    readonly roster: readonly Observer[] = OBSERVERS,
    readonly registers: readonly Taxonomy[] = TAXONOMIES,
    private readonly clock = () => new Date().toISOString(),
  ) {}

  async snapshot(): Promise<Snapshot> {
    const rows = await this.storage.read();
    const result: Snapshot = { revision: 0, rows, origins: [], observations: [], decisions: [], archives: [] };
    for (const { revision, event } of rows) {
      if (revision !== result.revision + 1) throw new Error('The survey journal has a missing revision.');
      result.revision = revision;
      switch (event.kind) {
        case 'origin': result.origins.push(event.data); break;
        case 'observation': result.observations.push(event.data); break;
        case 'decision': result.decisions.push(event.data); break;
        case 'archive': result.archives.push(event.data); break;
        default: throw new Error('The survey journal contains an unknown entry.');
      }
    }
    return result;
  }

  review(state: Snapshot, visitId: string) {
    return evaluateVisit(this.plan, visitId, state.observations, state.decisions);
  }

  coverage(state: Snapshot, visitId: string) {
    return calculateCoverage(this.plan, visitId, state.observations, state.decisions);
  }

  private async current(expectedRevision: number) {
    const state = await this.snapshot();
    if (state.revision !== expectedRevision) throw new StaleSnapshot();
    return state;
  }

  private async save(revision: number, event: Event) {
    if (!await this.storage.append(revision, [event])) throw new StaleSnapshot();
  }

  async mark(expectedRevision: number, quadratId: string, fix: Fix): Promise<Origin> {
    const state = await this.current(expectedRevision);
    const quadrat = requiredById(this.plan.quadrats, quadratId, 'quadrat');
    if (state.origins.some((origin) => origin.quadratId === quadratId)) throw new Error('This quadrat is already marked.');
    const origin = confirmOrigin(quadrat, fix, `origin-${state.revision + 1}`);
    await this.save(state.revision, { kind: 'origin', data: origin });
    return origin;
  }

  async observe(expectedRevision: number, draft: ObservationDraft): Promise<Observation> {
    const state = await this.current(expectedRevision);
    const data = recordObservation(this.plan, this.roster, this.registers, state.origins, draft,
      `observation-${state.revision + 1}`, this.clock());
    await this.save(state.revision, { kind: 'observation', data });
    return data;
  }

  async decide(expectedRevision: number, draft: DecisionDraft): Promise<Decision> {
    const state = await this.current(expectedRevision);
    const cell = this.review(state, draft.visitId).find((candidate) => candidate.cellId === draft.cellId);
    if (!cell) throw new Error('This cell is outside the selected visit.');
    const data = approveDecision(this.plan, this.roster, cell, draft, `decision-${state.revision + 1}`, this.clock());
    await this.save(state.revision, { kind: 'decision', data });
    return data;
  }

  async archive(expectedRevision: number, visitId: string): Promise<Archive> {
    const state = await this.current(expectedRevision);
    const data = assembleArchive(this.plan, state.origins, state.observations, state.decisions, this.registers,
      this.roster, visitId, state.revision, this.clock(), `archive-${state.revision + 1}`);
    await this.save(state.revision, { kind: 'archive', data });
    return data;
  }
}
