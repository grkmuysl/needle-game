import type { JokerCardDef, JokerCardId } from './types';

export const JOKER_CARDS: Record<JokerCardId, JokerCardDef> = {
  // ---- Mind Reader's (guessing) team ----
  double_clue: {
    id: 'double_clue',
    name: 'Çift İpucu',
    emoji: '💬',
    description: 'Akıl Okuyucu bu tur ikinci bir ipucu kelimesi verebilir.',
    side: 'mind_reader',
  },
  double_or_nothing: {
    id: 'double_or_nothing',
    name: 'Ya Hep Ya Hiç',
    emoji: '🎲',
    description: 'Hedefi tuttururanız puanlar iki katına çıkar, ıskalarsanız sıfır.',
    side: 'mind_reader',
  },
  wide_rings: {
    id: 'wide_rings',
    name: 'Geniş Halka',
    emoji: '🟢',
    description: 'Bu tur puanlama halkaları genişler; isabet ettirmek kolaylaşır.',
    side: 'mind_reader',
  },
  // ---- Opposing (watching) team ----
  freeze: {
    id: 'freeze',
    name: 'Dondur',
    emoji: '🧊',
    description: 'Rakip takımın tartışma süresinden 15 saniye çalar.',
    side: 'opposing',
  },
  double_bet: {
    id: 'double_bet',
    name: 'Çifte Bahis',
    emoji: '⚖️',
    description: 'Sol/sağ bonus tahminini tutturursanız +1 yerine +2 puan kazanırsınız.',
    side: 'opposing',
  },
  sabotage: {
    id: 'sabotage',
    name: 'Sabotaj',
    emoji: '🌀',
    description: 'İbre kilitlendikten sonra bile, kilitli ibreyi seçtiğiniz yöne 10 birim kaydırır.',
    side: 'opposing',
  },
};

export const JOKER_CARD_IDS = Object.keys(JOKER_CARDS) as JokerCardId[];

/** Freeze joker: how many seconds it steals from the guessing timer. */
export const FREEZE_SECONDS = 15;

/** Sabotage joker: how many units it shifts the final locked needle. */
export const SABOTAGE_SHIFT = 10;
