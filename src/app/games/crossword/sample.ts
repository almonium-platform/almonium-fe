import {Clue, letters} from './crossword';

// The eight entries and their starting squares in Crossword C1.
const entries: [string, string, string, Clue['position']][] = [
  ['attendre', 'to wait', 'Il fallait ___ la nuit pour traverser la ville.', [1, 0, false]],
  ['orage', 'storm', 'Un ___ éclata au moment où ils sortaient.', [0, 6, true]],
  ['tiède', 'lukewarm', 'L’eau était encore ___ dans la bassine.', [1, 1, true]],
  ['épaule', 'shoulder', 'Elle posa la main sur son ___ sans rien dire.', [1, 3, true]],
  ['veille', 'the day before', 'La ___ de son départ, il ne dormit pas.', [5, 0, false]],
  ['vif', 'sharp, lively', 'Le froid était ___ et le ciel sans nuages.', [5, 0, true]],
  ['échec', 'failure', 'Après cet ___, il n’osa plus rien tenter.', [5, 5, true]],
  ['brume', 'mist', 'La ___ montait lentement de la rivière.', [8, 1, false]],
];

export const sample = entries.map(([entry, meaning, sentence, position]) => ({
  entry, meaning, sentence, position, letters: letters(entry, 'FR'), source: '',
}));
