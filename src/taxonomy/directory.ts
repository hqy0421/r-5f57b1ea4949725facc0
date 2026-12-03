import type { SurveyPlan } from '../design/plan';
import type { Snapshot } from '../journal/survey';
import type { Observer, Taxonomy } from './register';

export type DirectoryMember = Observer & {
  available: boolean;
  thisVisit: number;
  allVisits: number;
  cells: string[];
};

export function visitDirectory(
  roster: readonly Observer[], state: Snapshot, visitId: string, observedOn: string,
): DirectoryMember[] {
  return roster.map((observer): DirectoryMember => {
    const authored = observer.role === 'observer'
      ? state.observations.filter((entry) => entry.observerId === observer.id)
      : state.decisions.filter((entry) => entry.reviewerId === observer.id);
    const visited = authored.filter((entry) => entry.visitId === visitId);
    return {
      ...observer,
      available: observer.from <= observedOn && observedOn <= observer.through,
      thisVisit: visited.length,
      allVisits: new Set(authored.map((entry) => entry.visitId)).size,
      cells: Array.from(new Set(visited.map((entry) => entry.cellId))).sort(),
    };
  }).sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name));
}

export type RegisterEntry = {
  id: string;
  label: string;
  coverageTaxa: number;
  missingTargets: string[];
  observations: number;
  observedCodes: { code: string; label: string; taxonId: string; occurrences: number; inPlan: boolean }[];
};

export function catalogForVisit(
  plan: SurveyPlan, registers: readonly Taxonomy[], state: Snapshot, visitId: string,
): RegisterEntry[] {
  const observations = state.observations.filter((item) => item.visitId === visitId);
  return registers.map((register) => {
    const records = observations.filter((item) => item.taxonomyId === register.id);
    const observedCodes = register.taxa.map((taxon) => ({
      code: taxon.code,
      label: taxon.label,
      taxonId: taxon.id,
      inPlan: plan.targetTaxa.includes(taxon.id),
      occurrences: records.filter((item) => item.readings.some((reading) => reading.code === taxon.code)).length,
    }));
    const missingTargets = plan.targetTaxa.filter((id) => !register.taxa.some((taxon) => taxon.id === id));
    return {
      id: register.id,
      label: register.label,
      coverageTaxa: plan.targetTaxa.length - missingTargets.length,
      missingTargets,
      observations: records.length,
      observedCodes,
    };
  });
}
