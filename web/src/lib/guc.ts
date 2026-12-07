// Uzaktan Güç: tabletin duyduğu cümleden "bilgisayarı aç / kapat" komutu. Saf mantık (Node'da test edilir).
import { fold } from './fold';

// Nesne: bilgisayar(ı/ımı/ımızı), ekran(ı/ımı), mac(i/imi). Ses tanıma eki düşürebilir: yalın hâli de kabul.
const NESNE = /\b(bilgisayar(i|imi|imizi)?|ekran(i|imi)?|mac(i|imi)?)\b/;
// Fiiller: emir ve rica biçimleri. "açtım", "açık", "açılmıyor", "kapatma", "kapattım" bilerek yok.
const AC = /\b(ac|acar|acsana|acin|acabilir|acabilirmisin|uyandir|uyandirir|uyandirsana)\b/;
const KAPAT = /\b(kapat|kapatir|kapatsana|kapatin|kapatabilir|uyut|uyutur|uyutsana)\b/;
const BEKLEME = /\bbekleme mod(una|u) (al|gec|gecir|alir)\b/;
// Soru ve olumsuzluk: "açık mı", "açılmıyor", "kapalı mı" → komut değil
const DEGIL = /\b(acik|kapali|acilmiyor|kapanmiyor|acmiyor|kapatmiyor)\b/;

export type GucKomutu = 'ac' | 'kapat';

/** Cümle bir güç komutu mu? Nesne fiilden önce gelmeli ("bilgisayarı aç"); "bekleme moduna al" tek başına yeterli. */
export function gucKomutu(metin: string): GucKomutu | null {
  const t = fold(metin);
  if (!t || DEGIL.test(t)) return null;
  if (BEKLEME.test(t)) return 'kapat';
  const n = NESNE.exec(t);
  if (!n) return null;
  const sonrasi = t.slice(n.index + n[0].length);
  const k = KAPAT.exec(sonrasi), a = AC.exec(sonrasi);
  if (k && (!a || k.index < a.index)) return 'kapat';
  if (a) return 'ac';
  return null;
}
