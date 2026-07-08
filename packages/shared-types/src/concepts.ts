export interface ConceptCard {
  left: string;
  right: string;
}

/**
 * Static bundled concept deck for MVP (open question §9: backend-managed pool is post-MVP).
 * Left pole maps to 0, right pole maps to 100.
 */
export const CONCEPT_CARDS: ConceptCard[] = [
  { left: 'En Kötü İcat', right: 'En İyi İcat' },
  { left: 'Soğuk', right: 'Sıcak' },
  { left: 'Kimse Bilmez', right: 'Herkes Bilir' },
  { left: 'Sağlıksız', right: 'Sağlıklı' },
  { left: 'Ucuz', right: 'Pahalı' },
  { left: 'Komik', right: 'Ciddi' },
  { left: 'Kolay', right: 'Zor' },
  { left: 'Çirkin', right: 'Güzel' },
  { left: 'Korkak', right: 'Cesur' },
  { left: 'Gereksiz', right: 'Hayati' },
  { left: 'Sessiz', right: 'Gürültülü' },
  { left: 'Eski Moda', right: 'Modern' },
  { left: 'Kötü Süper Güç', right: 'İyi Süper Güç' },
  { left: 'Yavaş', right: 'Hızlı' },
  { left: 'Küçümsenen', right: 'Abartılan' },
  { left: 'Kahvaltıda Garip', right: 'Kahvaltıda Normal' },
  { left: 'Tatilde Yapılmaz', right: 'Tatilde Yapılır' },
  { left: 'Çocuklar İçin', right: 'Yetişkinler İçin' },
  { left: 'Kötü Hediye', right: 'Harika Hediye' },
  { left: 'Yumuşak', right: 'Sert' },
  { left: 'Sıradan Yetenek', right: 'Nadir Yetenek' },
  { left: 'Az Kalorili', right: 'Kalori Bombası' },
  { left: 'İlk Buluşmada Söylenmez', right: 'İlk Buluşmada Söylenir' },
  { left: 'Kötü Film Adı', right: 'Harika Film Adı' },
  { left: 'Yasak Olmalı', right: 'Zorunlu Olmalı' },
  { left: 'Kışın Yapılır', right: 'Yazın Yapılır' },
  { left: 'Ev Hayvanı Olmaz', right: 'Mükemmel Ev Hayvanı' },
  { left: 'Işe Geç Kalma Bahanesi (Kötü)', right: 'Işe Geç Kalma Bahanesi (İyi)' },
  { left: 'Düşük Teknoloji', right: 'Yüksek Teknoloji' },
  { left: 'Kokusu Kötü', right: 'Kokusu Güzel' },
  { left: 'Filmde Ölür', right: 'Filmde Hayatta Kalır' },
  { left: 'Salata Malzemesi Değil', right: 'Salata Malzemesi' },
];
