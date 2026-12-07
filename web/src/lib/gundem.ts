// Gündem Dedektifi komutu: "Twitter'da gündemde ne var, hangisi doğru bak", "gündemdeki tweetleri getir", "gündemi kontrol et".
// Saf mantık (Node'da test edilir). Tek başına "gündemde ne var" Jarvis'in haber özetine gider (Twitter/X geçmiyorsa).
import { fold } from './fold';

const TWITTER = /\b(twitter\w*|tiviter\w*|tivit\w*|tweet\w*|twit\w*|x ?te(ki)?|xteki|x de(ki)?|x gundem\w*)\b/;
const GUNDEM = /\bgundem\w*\b/;
const DENETLE = /\b(kontrol et\w*|dogrula\w*|dogru mu|teyit\w*|incele\w*|dedektif\w*)\b/;

// Yalan Avcısı: "X'te yayılan yalanları bul", "viral yalanları avla", "yalan avına çık"
const YALAN = /\b(yalan\w*|sahte haber\w*|asilsiz\w*|uydurma\w*|dezenformasyon\w*|yanlis bilgi\w*)\b/;
const BUL = /\b(bul\w*|sapta\w*|avla\w*|ara\b|arastir\w*|yakala\w*|goster\w*|getir\w*|tespit\w*|tara\w*)\b/;
// X/Twitter/sosyal medya + yalan → her kalıpta av ("görüyor musun", "saptayabiliyor musun", "var mı"…)
const SOSYAL = /\b(internet\w*|sosyal medya\w*)\b/;

export function viralKomutu(metin: string): boolean {
  const t = fold(metin);
  if (!t) return false;
  if (/\byalan av(i|ina|cisi)\b|\bviral yalan/.test(t)) return true;
  // "bu tweet yalan mı" / "ekrandaki tweet" ekran doğrulamasıdır
  if (YALAN.test(t) && (TWITTER.test(t) || SOSYAL.test(t)) && !/\b(bu|su|ekrandaki|ekranda)\b/.test(t)) return true;
  // "bu tweet yalan mı" ekran doğrulamasıdır: soru değil, arama isteği olmalı
  if (/\b(mi|mu|mı|mü)\b/.test(t) && !BUL.test(t)) return false;
  return YALAN.test(t) && BUL.test(t);
}

// Kod Atölyesi (çekim animasyonu): "kendine yalan haber dedektörü ekle", "yalan haber dedektörünü kur".
// STT "detektör/dedektor" yazabilir; "yalan dedektörü" de kabul. "kurdun mu", "ekledin mi" gibi geçmiş zaman sorusu değil.
const DEDEKTOR = /\byal+an (haber\w* )?(de|te)[dt]ekt[oö]r\w*/;
// "kendine yalan haberleri çürüten bir modül kodla": yalan haber + modül/sistem/araç
const MODUL = /\byal+an haber\w*\b.*\b(modul\w*|sistem\w*|arac\w*)\b/;
const KUR = /\b(kodla(?!d[iı]|n)\w*|ekle(?!n?d[iı])\w*|kur(?!d[uü]|ul?d)\w*|yukle(?!n?d[iı])\w*|olustur(?!u?l?d[uü])\w*|insa et\w*|yaz(?!d[iı]|il)\w*)\b/;
export function dedektorKurKomutu(metin: string): boolean {
  const t = fold(metin);
  return (DEDEKTOR.test(t) || MODUL.test(t)) && KUR.test(t);
}

export function gundemKomutu(metin: string): boolean {
  const t = fold(metin);
  if (!t || !GUNDEM.test(t)) return false;
  if (/\bgundem dedektif/.test(t)) return true;
  if (TWITTER.test(t)) return true;
  // "gündemi kontrol et / doğrula" (Twitter demese de: doğrulama isteği)
  return /\bgundem(i|deki\w*)\b/.test(t) && DENETLE.test(t);
}
