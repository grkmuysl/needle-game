export interface ConceptCard {
  left: string;
  right: string;
  /** Grouping used by the question pool so hosts can pick which packs appear. */
  category?: string;
}

/**
 * Static bundled concept deck — the seed for the SQLite pool (see apps/server/src/db.ts).
 * Left pole maps to 0, right pole maps to 100. `category` seeds the question packs
 * a host can enable/disable when creating a room.
 */
export const CONCEPT_CARDS: ConceptCard[] = [
  { left: 'En Kötü İcat', right: 'En İyi İcat', category: 'Pop Kültür' },
  { left: 'Soğuk', right: 'Sıcak', category: 'Genel' },
  { left: 'Kimse Bilmez', right: 'Herkes Bilir', category: 'Tartışmalı' },
  { left: 'Sağlıksız', right: 'Sağlıklı', category: 'Genel' },
  { left: 'Ucuz', right: 'Pahalı', category: 'Genel' },
  { left: 'Komik', right: 'Ciddi', category: 'Kişilik' },
  { left: 'Kolay', right: 'Zor', category: 'Genel' },
  { left: 'Çirkin', right: 'Güzel', category: 'Genel' },
  { left: 'Korkak', right: 'Cesur', category: 'Kişilik' },
  { left: 'Gereksiz', right: 'Hayati', category: 'Tartışmalı' },
  { left: 'Sessiz', right: 'Gürültülü', category: 'Genel' },
  { left: 'Eski Moda', right: 'Modern', category: 'Genel' },
  { left: 'Kötü Süper Güç', right: 'İyi Süper Güç', category: 'Pop Kültür' },
  { left: 'Yavaş', right: 'Hızlı', category: 'Genel' },
  { left: 'Küçümsenen', right: 'Abartılan', category: 'Tartışmalı' },
  { left: 'Kahvaltıda Garip', right: 'Kahvaltıda Normal', category: 'Günlük Hayat' },
  { left: 'Tatilde Yapılmaz', right: 'Tatilde Yapılır', category: 'Günlük Hayat' },
  { left: 'Çocuklar İçin', right: 'Yetişkinler İçin', category: 'Günlük Hayat' },
  { left: 'Kötü Hediye', right: 'Harika Hediye', category: 'Günlük Hayat' },
  { left: 'Yumuşak', right: 'Sert', category: 'Genel' },
  { left: 'Sıradan Yetenek', right: 'Nadir Yetenek', category: 'Tartışmalı' },
  { left: 'Az Kalorili', right: 'Kalori Bombası', category: 'Günlük Hayat' },
  { left: 'İlk Buluşmada Söylenmez', right: 'İlk Buluşmada Söylenir', category: 'Kişilik' },
  { left: 'Kötü Film Adı', right: 'Harika Film Adı', category: 'Pop Kültür' },
  { left: 'Yasak Olmalı', right: 'Zorunlu Olmalı', category: 'Tartışmalı' },
  { left: 'Kışın Yapılır', right: 'Yazın Yapılır', category: 'Günlük Hayat' },
  { left: 'Ev Hayvanı Olmaz', right: 'Mükemmel Ev Hayvanı', category: 'Günlük Hayat' },
  { left: 'Işe Geç Kalma Bahanesi (Kötü)', right: 'Işe Geç Kalma Bahanesi (İyi)', category: 'Kişilik' },
  { left: 'Düşük Teknoloji', right: 'Yüksek Teknoloji', category: 'Genel' },
  { left: 'Kokusu Kötü', right: 'Kokusu Güzel', category: 'Genel' },
  { left: 'Filmde Ölür', right: 'Filmde Hayatta Kalır', category: 'Pop Kültür' },
  { left: 'Salata Malzemesi Değil', right: 'Salata Malzemesi', category: 'Günlük Hayat' },
];
