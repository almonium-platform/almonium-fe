/**
 * An edition's kind, in words (G15): the processor names it original, adaptation, machine_translation or
 * human_translation; the reader also sees Lightly modernised when the register says so.
 */
export type EditionKind = 'original' | 'adapted' | 'translation' | 'edition';

export function editionKind(editionType: string | undefined | null): EditionKind {
  switch (editionType) {
    case 'original': return 'original';
    case 'adaptation': return 'adapted';
    case 'machine_translation':
    case 'human_translation': return 'translation';
    default: return 'edition';
  }
}

/**
 * The kind in a word or two, for a card. A machine's translation says so here, before the book is opened; how far a
 * text was rewritten is said on the book page.
 */
export function editionKindWord(editionType: string | undefined | null): string {
  switch (editionKind(editionType)) {
    case 'original': return $localize`Original`;
    case 'adapted': return $localize`Adapted`;
    case 'translation': return editionType === 'machine_translation' ? $localize`Machine translation` : $localize`Translation`;
    default: return $localize`Edition`;
  }
}

export function editionKindLabel(editionType: string | undefined | null, literaryRegister?: string | null): string {
  if (editionType === 'adaptation' && literaryRegister === 'lightly modernised') return $localize`Lightly modernised`;
  switch (editionKind(editionType)) {
    case 'original': return $localize`Original`;
    case 'adapted': return $localize`Adapted`;
    case 'translation': return editionType === 'machine_translation' ? $localize`Machine translation` : $localize`Human translation`;
    default: return $localize`Edition`;
  }
}
