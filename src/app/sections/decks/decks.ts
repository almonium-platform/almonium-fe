export type Rules = Record<string, string[]>;
export interface Deck { id?: string; title: string; rules: Rules }
export interface Facet { id: string; name: string; options: {id: string; name: string}[] }
export interface Library { active: boolean; saved: Deck[]; catalogue: {facets: Facet[]; starters: Deck[]} }
export interface Meaning {
  key: string;
  word: string;
  level: string | null;
  pos: string;
  definition: string;
  example: string | null;
  translation: string | null;
}
export interface DeckCount { words: number; meanings: number }
export interface DeckPage { total: number; items: Meaning[]; kept: string[] }

export function toggle(rules: Rules, facet: string, value: string): Rules {
  const copy = {...rules};
  const before = rules[facet] ?? [];
  const next = before.includes(value) ? before.filter(item => item !== value) : [...before, value];
  if (next.length) copy[facet] = next;
  else delete copy[facet];
  return copy;
}

export function describe(rules: Rules, facets: Facet[]): string {
  return facets.filter(f => rules[f.id]).map(f =>
    f.options.filter(o => rules[f.id].includes(o.id)).map(o => o.name).join(', ')
  ).join(' · ');
}
