import type { JokerCardDef, JokerCardId } from './types';

export const JOKER_CARDS: Record<JokerCardId, JokerCardDef> = {
  double_clue: {
    id: 'double_clue',
    name: 'Çift İpucu',
    emoji: '💬',
    description: 'Akıl Okuyucu bu tur ikinci bir ipucu kelimesi verebilir.',
  },
  freeze: {
    id: 'freeze',
    name: 'Dondur',
    emoji: '🧊',
    description: 'Rakip takımın tartışma süresinden 15 saniye çalar.',
  },
  double_or_nothing: {
    id: 'double_or_nothing',
    name: 'Ya Hep Ya Hiç',
    emoji: '🎲',
    description: 'Hedefi tuttururanız puanlar iki katına çıkar, ıskalarsanız sıfır.',
  },
  spy_panic: {
    id: 'spy_panic',
    name: 'Casus Paniği',
    emoji: '🚨',
    description: 'Bu tur casus etkisiz hale gelir — kimse sabotaj yapamaz.',
  },
};

export const JOKER_CARD_IDS = Object.keys(JOKER_CARDS) as JokerCardId[];

/** Freeze joker: how many seconds it steals from the guessing timer. */
export const FREEZE_SECONDS = 15;
