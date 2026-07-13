export interface ConceptCard {
  left: string;
  right: string;
  /** Grouping used by the question pool so hosts can pick which packs appear. */
  category?: string;
}

/**
 * Static bundled concept deck — the seed for the SQLite pool (see apps/server/src/db.ts).
 * Left pole maps to 0, right pole maps to 100. `category` seeds the question packs
 * a host can enable/disable when creating a room. New cards added here are inserted
 * into existing databases on startup (matched by left+right label).
 */
export const CONCEPT_CARDS: ConceptCard[] = [
  // ---- Genel ----
  { left: 'Soğuk', right: 'Sıcak', category: 'Genel' },
  { left: 'Sağlıksız', right: 'Sağlıklı', category: 'Genel' },
  { left: 'Ucuz', right: 'Pahalı', category: 'Genel' },
  { left: 'Kolay', right: 'Zor', category: 'Genel' },
  { left: 'Çirkin', right: 'Güzel', category: 'Genel' },
  { left: 'Sessiz', right: 'Gürültülü', category: 'Genel' },
  { left: 'Eski Moda', right: 'Modern', category: 'Genel' },
  { left: 'Yavaş', right: 'Hızlı', category: 'Genel' },
  { left: 'Yumuşak', right: 'Sert', category: 'Genel' },
  { left: 'Düşük Teknoloji', right: 'Yüksek Teknoloji', category: 'Genel' },
  { left: 'Kokusu Kötü', right: 'Kokusu Güzel', category: 'Genel' },
  { left: 'Tehlikeli', right: 'Güvenli', category: 'Genel' },
  { left: 'Kırılgan', right: 'Dayanıklı', category: 'Genel' },
  { left: 'Hafif', right: 'Ağır', category: 'Genel' },
  { left: 'Küçük', right: 'Devasa', category: 'Genel' },
  { left: 'Sıkıcı', right: 'Heyecan Verici', category: 'Genel' },
  { left: 'Geçici', right: 'Kalıcı', category: 'Genel' },
  { left: 'Doğal', right: 'Yapay', category: 'Genel' },

  // ---- Kişilik ----
  { left: 'Komik', right: 'Ciddi', category: 'Kişilik' },
  { left: 'Korkak', right: 'Cesur', category: 'Kişilik' },
  { left: 'İlk Buluşmada Söylenmez', right: 'İlk Buluşmada Söylenir', category: 'Kişilik' },
  { left: 'Işe Geç Kalma Bahanesi (Kötü)', right: 'Işe Geç Kalma Bahanesi (İyi)', category: 'Kişilik' },
  { left: 'İçe Dönük Hobisi', right: 'Dışa Dönük Hobisi', category: 'Kişilik' },
  { left: 'Utanç Verici Alışkanlık', right: 'Gurur Duyulacak Alışkanlık', category: 'Kişilik' },
  { left: 'Tembel İşi', right: 'Çalışkan İşi', category: 'Kişilik' },
  { left: 'Kötü Tavsiye', right: 'Altın Değerinde Tavsiye', category: 'Kişilik' },
  { left: 'Güven Vermeyen Meslek', right: 'Güven Veren Meslek', category: 'Kişilik' },
  { left: 'Sabırsız İnsan Yapar', right: 'Sabırlı İnsan Yapar', category: 'Kişilik' },
  { left: 'Kavgada Söylenmez', right: 'Kavgada Söylenir', category: 'Kişilik' },
  { left: 'Kötü Yalan', right: 'Ustaca Yalan', category: 'Kişilik' },
  { left: 'Çocukça', right: 'Olgun', category: 'Kişilik' },

  // ---- Pop Kültür ----
  { left: 'En Kötü İcat', right: 'En İyi İcat', category: 'Pop Kültür' },
  { left: 'Kötü Süper Güç', right: 'İyi Süper Güç', category: 'Pop Kültür' },
  { left: 'Kötü Film Adı', right: 'Harika Film Adı', category: 'Pop Kültür' },
  { left: 'Filmde Ölür', right: 'Filmde Hayatta Kalır', category: 'Pop Kültür' },
  { left: 'Unutulmuş Şarkı', right: 'Herkesin Dilinde Şarkı', category: 'Pop Kültür' },
  { left: 'Kötü Dizi Finali', right: 'Efsane Dizi Finali', category: 'Pop Kültür' },
  { left: 'Kimsenin İzlemediği Spor', right: 'Herkesin İzlediği Spor', category: 'Pop Kültür' },
  { left: 'Eskimiş Akım', right: 'Yeni Trend', category: 'Pop Kültür' },
  { left: 'Kötü Çizgi Film Karakteri', right: 'Efsane Çizgi Film Karakteri', category: 'Pop Kültür' },
  { left: 'Sıradan Video Oyunu', right: 'Bağımlılık Yapan Video Oyunu', category: 'Pop Kültür' },
  { left: 'Kötü Konser Deneyimi', right: 'Unutulmaz Konser Deneyimi', category: 'Pop Kültür' },
  { left: 'B Sınıfı Film', right: 'Oscar\'lık Film', category: 'Pop Kültür' },
  { left: 'Sahte Ünlü', right: 'Gerçek Yıldız', category: 'Pop Kültür' },

  // ---- Günlük Hayat ----
  { left: 'Kahvaltıda Garip', right: 'Kahvaltıda Normal', category: 'Günlük Hayat' },
  { left: 'Tatilde Yapılmaz', right: 'Tatilde Yapılır', category: 'Günlük Hayat' },
  { left: 'Çocuklar İçin', right: 'Yetişkinler İçin', category: 'Günlük Hayat' },
  { left: 'Kötü Hediye', right: 'Harika Hediye', category: 'Günlük Hayat' },
  { left: 'Az Kalorili', right: 'Kalori Bombası', category: 'Günlük Hayat' },
  { left: 'Kışın Yapılır', right: 'Yazın Yapılır', category: 'Günlük Hayat' },
  { left: 'Ev Hayvanı Olmaz', right: 'Mükemmel Ev Hayvanı', category: 'Günlük Hayat' },
  { left: 'Salata Malzemesi Değil', right: 'Salata Malzemesi', category: 'Günlük Hayat' },
  { left: 'Sabah Yapılır', right: 'Gece Yapılır', category: 'Günlük Hayat' },
  { left: 'Ev İşi (Keyifli)', right: 'Ev İşi (İşkence)', category: 'Günlük Hayat' },
  { left: 'Pazarlık Yapılmaz', right: 'Pazarlık Yapılır', category: 'Günlük Hayat' },
  { left: 'Toplu Taşımada Normal', right: 'Toplu Taşımada Ayıp', category: 'Günlük Hayat' },
  { left: 'Beş Dakikada Biter', right: 'Bütün Gün Sürer', category: 'Günlük Hayat' },
  { left: 'Komşudan İstenmez', right: 'Komşudan İstenir', category: 'Günlük Hayat' },
  { left: 'Bavula Konmaz', right: 'Bavulda Şart', category: 'Günlük Hayat' },

  // ---- Tartışmalı ----
  { left: 'Kimse Bilmez', right: 'Herkes Bilir', category: 'Tartışmalı' },
  { left: 'Gereksiz', right: 'Hayati', category: 'Tartışmalı' },
  { left: 'Küçümsenen', right: 'Abartılan', category: 'Tartışmalı' },
  { left: 'Sıradan Yetenek', right: 'Nadir Yetenek', category: 'Tartışmalı' },
  { left: 'Yasak Olmalı', right: 'Zorunlu Olmalı', category: 'Tartışmalı' },
  { left: 'Suç Sayılmaz', right: 'Affedilmez Suç', category: 'Tartışmalı' },
  { left: 'Şans İşi', right: 'Yetenek İşi', category: 'Tartışmalı' },
  { left: 'Modası Geçmeli', right: 'Sonsuza Dek Yaşamalı', category: 'Tartışmalı' },
  { left: 'Parayla Alınmaz', right: 'Parayla Alınır', category: 'Tartışmalı' },
  { left: 'Bilim', right: 'Sanat', category: 'Tartışmalı' },
  { left: 'Kişisel Tercih', right: 'Evrensel Doğru', category: 'Tartışmalı' },
  { left: 'Gençken Yapılır', right: 'Yaşlanınca Yapılır', category: 'Tartışmalı' },

  // ---- Yeme & İçme ----
  { left: 'Ketçap Yakışmaz', right: 'Ketçapsız Olmaz', category: 'Yeme & İçme' },
  { left: 'Soğuk Yenir', right: 'Sıcak Yenir', category: 'Yeme & İçme' },
  { left: 'Elle Yenmez', right: 'Elle Yenir', category: 'Yeme & İçme' },
  { left: 'Kahveye Uymaz', right: 'Kahveyle Mükemmel', category: 'Yeme & İçme' },
  { left: 'Pizza Malzemesi Olamaz', right: 'Efsane Pizza Malzemesi', category: 'Yeme & İçme' },
  { left: 'Sokak Lezzeti', right: 'Lüks Restoran Yemeği', category: 'Yeme & İçme' },
  { left: 'Kahvaltılık', right: 'Akşam Yemeği', category: 'Yeme & İçme' },
  { left: 'Çiğ Yenmez', right: 'Çiğ Yenir', category: 'Yeme & İçme' },
  { left: 'Diyet Dostu', right: 'Diyet Katili', category: 'Yeme & İçme' },
  { left: 'Yanına Ayran Gitmez', right: 'Ayransız Yenmez', category: 'Yeme & İçme' },
  { left: 'Ertesi Gün Yenmez', right: 'Ertesi Gün Daha Güzel', category: 'Yeme & İçme' },
  { left: 'Çocuk Sevmez', right: 'Çocukların Bayıldığı', category: 'Yeme & İçme' },
  { left: 'Misafire İkram Edilmez', right: 'Misafire İkramlık', category: 'Yeme & İçme' },

  // ---- Aşk & İlişkiler ----
  { left: 'Kötü İlk Buluşma Mekanı', right: 'Harika İlk Buluşma Mekanı', category: 'Aşk & İlişkiler' },
  { left: 'İlişkiyi Bitirir', right: 'İlişkiyi Güçlendirir', category: 'Aşk & İlişkiler' },
  { left: 'Romantik Değil', right: 'Aşırı Romantik', category: 'Aşk & İlişkiler' },
  { left: 'Kıskançlık Yapılmaz', right: 'Kıskançlık Haklı', category: 'Aşk & İlişkiler' },
  { left: 'Yıldönümünde Yapılmaz', right: 'Yıldönümü Klasiği', category: 'Aşk & İlişkiler' },
  { left: 'Kötü Evlilik Teklifi', right: 'Masalsı Evlilik Teklifi', category: 'Aşk & İlişkiler' },
  { left: 'Tanışırken Söylenmez', right: 'Tanışırken Söylenir', category: 'Aşk & İlişkiler' },
  { left: 'Kayınvalideyle Konuşulmaz', right: 'Kayınvalideyle Konuşulur', category: 'Aşk & İlişkiler' },
  { left: 'Çöpçatanlık Felaketi', right: 'Çöpçatanlık Başarısı', category: 'Aşk & İlişkiler' },
  { left: 'Bekarlık Avantajı', right: 'İlişki Avantajı', category: 'Aşk & İlişkiler' },
  { left: 'Küçük Jest', right: 'Büyük Fedakarlık', category: 'Aşk & İlişkiler' },

  // ---- Absürt ----
  { left: 'Zombi Kıyametinde İşe Yaramaz', right: 'Zombi Kıyametinde Hayat Kurtarır', category: 'Absürt' },
  { left: 'Uzaya Götürülmez', right: 'Uzayda Şart', category: 'Absürt' },
  { left: 'Kötü Yarışma Programı Fikri', right: 'Reyting Rekortmeni Fikir', category: 'Absürt' },
  { left: 'Ada\'da Hayatta Kalamaz', right: 'Ada\'da Kral Olur', category: 'Absürt' },
  { left: 'Berbat Takım Adı', right: 'Efsane Takım Adı', category: 'Absürt' },
  { left: 'Dinozora Yem Olur', right: 'Dinozoru Evcilleştirir', category: 'Absürt' },
  { left: 'Kötü Dövme Fikri', right: 'Havalı Dövme Fikri', category: 'Absürt' },
  { left: 'Zaman Yolcusuna Söylenmez', right: 'Zaman Yolcusuna İlk Söylenecek', category: 'Absürt' },
  { left: 'İşe Yaramaz Robot', right: 'Dünyayı Ele Geçirecek Robot', category: 'Absürt' },
  { left: 'Kötü Slogan', right: 'Akılda Kalan Slogan', category: 'Absürt' },
  { left: 'Görünmezlik Gücüyle Yapılmaz', right: 'Görünmezlik Gücüyle İlk Yapılacak', category: 'Absürt' },
  { left: 'Milyon Dolarlık Kötü Fikir', right: 'Milyon Dolarlık Dahice Fikir', category: 'Absürt' },
];
