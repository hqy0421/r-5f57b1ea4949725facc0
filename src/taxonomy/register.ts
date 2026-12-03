import { requiredById } from '../design/plan';

export type Taxon = { id: string; code: string; label: string };
export type Taxonomy = { id: string; label: string; taxa: readonly Taxon[] };
export type Observer = {
  id: string;
  name: string;
  role: 'observer' | 'reviewer';
  from: string;
  through: string;
};

export const TAXONOMIES: readonly Taxonomy[] = [
  { id: '2026a', label: 'Spring register', taxa: [
    { id: 'moss', code: 'M1', label: 'Velvet moss' },
    { id: 'sedge', code: 'S1', label: 'Ridge sedge' },
    { id: 'forb', code: 'F1', label: 'Copperleaf' },
  ] },
  { id: '2026b', label: 'Summer register', taxa: [
    { id: 'moss', code: 'VM', label: 'Velvet moss aggregate' },
    { id: 'sedge', code: 'RS', label: 'Ridge sedge' },
    { id: 'forb', code: 'CL', label: 'Copperleaf' },
  ] },
];

export const OBSERVERS: readonly Observer[] = [
  { id: 'mei', name: 'Mei', role: 'observer', from: '2026-01-01', through: '2026-12-31' },
  { id: 'jules', name: 'Jules', role: 'observer', from: '2026-04-01', through: '2026-12-31' },
  { id: 'sam', name: 'Sam', role: 'observer', from: '2026-04-01', through: '2026-06-30' },
  { id: 'avery', name: 'Avery', role: 'reviewer', from: '2026-01-01', through: '2026-12-31' },
  { id: 'rowan', name: 'Rowan', role: 'reviewer', from: '2026-01-01', through: '2026-12-31' },
];

export function requireQualified(observers: readonly Observer[], id: string, role: Observer['role'], date: string) {
  const observer = requiredById(observers, id, 'field team member');
  if (observer.role !== role || date < observer.from || date > observer.through) {
    throw new Error(`${observer.name} is not qualified as a ${role} for ${date}.`);
  }
  return observer;
}

export function readPercentages(taxonomy: Taxonomy, fields: Readonly<Record<string, string>>) {
  const taxaByCode = new Map(taxonomy.taxa.map((taxon) => [taxon.code, taxon]));
  if (Object.keys(fields).some((code) => !taxaByCode.has(code))) {
    throw new Error('A reading contains a code outside the selected register.');
  }
  return taxonomy.taxa.map(({ code, id }) => {
    const value = fields[code]?.trim();
    if (!value || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) || Number(value) > 100) {
      throw new Error(`Enter a percentage from 0 to 100 for ${code}.`);
    }
    return { code, taxonId: id, percent: Number(value) };
  });
}
