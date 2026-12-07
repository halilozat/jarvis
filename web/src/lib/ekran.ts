// "Ekrandaki haberler doğru mu?": modele gitmeden ekran doğrulamasını başlatan komut. Saf mantık (Node'da test edilir).
import { fold } from './fold';

// Ne: ekran, bu haber/gönderi/tweet/mesaj, twitter/x, gündem, viral haberler
const NE = /\b(ekran\w*|bu (haber|gonderi|tweet|twit|paylasim|mesaj|iddia)\w*|bunlar|twitter\w*|tivit\w*|x ?te(ki)?|xteki|viral\w*|haberler\w*|gonderiler\w*|tweetler\w*)\b/;
// Ne yapılsın: doğru mu, doğrula, doğruluğunu kontrol et, teyit et, incele, analiz et, yalan mı
const ISLEM = /\b(dogru mu|dogrumu|dogrula\w*|dogrulugu\w*|teyit\w*|yalan mi|gercek mi|kontrol et\w*|incele\w*|analiz et\w*)\b/;

export function ekranKomutu(metin: string): boolean {
  const t = fold(metin);
  if (!t) return false;
  // Haber Modu ve El Kontrolü'ndeki kendi komutları ("haberleri karşılaştır") karışmasın
  if (/\bkarsilastir\w*|\bkaynaklari\b/.test(t)) return false;
  // Gündem (Twitter/X gündemi) Gündem Dedektifi'ne gider
  if (/\bgundem\w*\b/.test(t)) return false;
  return NE.test(t) && ISLEM.test(t);
}
