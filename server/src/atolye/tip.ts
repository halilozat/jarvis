// Jarvis modül arayüzü. Kod Atölyesi'nin yazdığı her modül bu dosyayı içe aktarır (yalnızca tip olarak).
// Bu dosya her taslağın yanına aynen kopyalanır: modül kendi klasöründe tek başına tip denetiminden geçer.

export interface ModulKarti {
  /** Ekranda kısa bir kart: başlık ve en fazla 8 satır */
  baslik: string;
  satirlar: string[];
}

export interface ModulYaniti {
  /** Jarvis'in sesli söyleyeceği cümle(ler). Türkçe, kısa, "efendim" hitabıyla, markdown yok. */
  soz: string;
  kart?: ModulKarti;
}

export interface ModulAraclari {
  /** Modülün kendi küçük JSON deposu (not, liste, sayaç gibi kalıcı veriler için). Başka dosyaya erişim yoktur. */
  depo: {
    oku<T = unknown>(): T | null;
    yaz(veri: unknown): void;
  };
  /** Şimdiki zaman (İstanbul saatiyle göstermek için toLocale... ve timeZone: 'Europe/Istanbul' kullanın) */
  simdi: Date;
}

export interface Modul {
  /** kebab-case kısa ad: "doviz-kuru" */
  ad: string;
  /** Ekranda görünen ad: "Döviz Kuru" */
  baslik: string;
  aciklama: string;
  /**
   * Komut kalıpları. Kullanıcının sözü önce sadeleştirilir: küçük harf, ç→c ğ→g ı→i ö→o ş→s ü→u,
   * noktalama ve kesme işareti boşluk olur. Örn. "Jarvis, doları söyler misin?" → "jarvis dolari soyler misin".
   * Kalıplar bu sadeleşmiş metne uygulanır; Türkçe ekler için \w* kullanın.
   */
  komutlar: RegExp[];
  /** Örnek komutlar (doğal yazımla). Testte her biri komutlarla eşleşmeli ve çalıştırılır. 2–5 tane. */
  ornekler: string[];
  /** metin: kullanıcının HAM cümlesi (sadeleştirilmemiş; sayı/ad ayıklarken gerekirse kendin sadeleştir) */
  calistir(metin: string, arac: ModulAraclari): Promise<ModulYaniti>;
}
