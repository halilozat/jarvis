// Sahne Modu · saf yardımcılar (testli): altyazı satırları, PCM dönüşümü, oynatma kuyruğu kararları, bölüm işaretleri.

/** Altyazıyı en fazla n satıra böl (kelime sınırında); taşarsa son satır "…" ile biter */
export function satirBol(metin: string, olc: (s: string) => number, genislik: number, n = 2): string[] {
  const k = metin.trim().split(/\s+/).filter(Boolean);
  const satirlar: string[] = [];
  let s = '';
  for (const w of k) {
    const aday = s ? `${s} ${w}` : w;
    if (olc(aday) <= genislik || !s) s = aday;
    else { satirlar.push(s); s = w; }
  }
  if (s) satirlar.push(s);
  if (satirlar.length <= n) return satirlar;
  // Uzun metinde son n satır gösterilir (konuşma ilerledikçe altyazı kayar)
  const son = satirlar.slice(-n);
  son[0] = `…${son[0]}`;
  return son;
}

/**
 * Sesle eşli altyazı: cümle n satıra sığmıyorsa n satırlık sayfalara bölünür; gösterilen sayfa, sesin ilerleme oranına
 * (0–1) göre harf sayısıyla orantılı seçilir. Böylece altyazı konuşmayı cümle cümle, sayfa sayfa izler.
 */
export function sayfaSec(satirlar: string[], n: number, oran: number): string[] {
  if (satirlar.length <= n) return satirlar;
  const sayfalar: string[][] = [];
  for (let i = 0; i < satirlar.length; i += n) sayfalar.push(satirlar.slice(i, i + n));
  const agirlik = sayfalar.map(s => s.join(' ').length);
  const toplam = agirlik.reduce((a, b) => a + b, 0);
  let hedef = Math.min(1, Math.max(0, oran)) * toplam;
  for (let i = 0; i < sayfalar.length; i++) { if (hedef < agirlik[i] || i === sayfalar.length - 1) return sayfalar[i]; hedef -= agirlik[i]; }
  return sayfalar[sayfalar.length - 1];
}

/** Float32 [-1,1] → 16 bit PCM (little-endian) */
export function pcm16(f: Float32Array): Int16Array {
  const o = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
  return o;
}

export interface Ogeler { tur: 'giris' | 'cumle'; id: number; kim: string; sira: number; metin: string }

/**
 * Planlı söz kesme: kesilen konuşmanın kuyruktaki sonraki cümleleri atılır. Çalan cümle ilk cümle değilse kısa süre
 * sonra kesilir (doğal araya girme). Döner: kalan kuyruk ve çalanın kesilip kesilmeyeceği.
 */
export function planliKes<T extends Ogeler>(kuyruk: T[], calan: T | null, id: number): { kuyruk: T[]; calaniKes: boolean } {
  return {
    kuyruk: kuyruk.filter(o => !(o.tur === 'cumle' && o.id === id && o.sira >= 1)),
    calaniKes: !!calan && calan.tur === 'cumle' && calan.id === id && calan.sira >= 1,
  };
}

/** "Kısa kes": çalan cümle biter, kuyruk boşalır; sunucuya bildirilecek son cümle */
export function kisaKes<T extends Ogeler>(calan: T | null, son: { id: number; sira: number } | null) {
  return calan?.tur === 'cumle' ? { id: calan.id, sira: calan.sira } : son;
}

/** İki cümle arası sessizlik (sn): aynı konuşmacı kısa, konuşmacı değişince biraz daha uzun, kesmede hiç */
export const ara = (onceki: { kim: string; id: number } | null, sonraki: { kim: string; id: number; kesen?: boolean }) =>
  !onceki ? 0 : sonraki.kesen ? 0 : onceki.id === sonraki.id || onceki.kim === sonraki.kim ? 0.12 : 0.28;

export interface Isaret { t: number; baslik: string }
/** Bölüm işareti ekle (aynı başlık art arda eklenmez) */
export function isaretEkle(l: Isaret[], t: number, baslik: string): Isaret[] {
  if (l.at(-1)?.baslik === baslik) return l;
  return [...l, { t: Math.max(0, Math.round(t)), baslik: baslik.slice(0, 90) }];
}

/** Sessiz altyazı süresi (ses yoksa): kelime başına ~0,36 sn, en az 1,2 sn */
export const sessizSure = (metin: string) => Math.max(1.2, metin.split(/\s+/).length * 0.36);

/** "Sahne modunu aç" / "sahne modu" (Jarvis sohbetinde; modele gitmez) */
export const sahneAcKomutu = (t: string) => /^(jarvis,?\s*)?sahne modu(nu)?(\s+(a[çc]|ba[sş]lat))?[.!]?$/i.test(t.trim());
