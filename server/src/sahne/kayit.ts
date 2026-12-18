// Sahne Modu · kayıt çıktıları. İstemci kayıt sürerken görüntüyü (video.webm) ve her sesin ayrı parçasını (16 bit PCM)
// parça parça gönderir; dosyalar diskte büyür (uzun sahne belleği doldurmaz). Kayıt bitince PCM'ler WAV olur;
// konuşma dökümü .srt ve .txt, YouTube bölümleri chapters.txt olarak yazılır. Sahne kapanınca ozet.md de buraya.
// Çıktılar: server/data/sahne/kayitlar/<tarih>_<slug>/ (git'e girmez).
import fs from 'node:fs';
import path from 'node:path';
import type { BolumOzeti, Oge } from './hafiza.js';
import { ek } from './yonetmen.js';

export const PARCALAR = ['video.webm', 'kullanici.pcm', 'jarvis.pcm', 'ultron.pcm', 'friday.pcm'] as const;
export type ParcaAdi = (typeof PARCALAR)[number];

const iki = (n: number) => String(n).padStart(2, '0');
/** Kayıt klasörü adı: 2026-12-13_2130_<slug> */
export function klasorAdi(slug: string, d = new Date()) {
  return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}_${iki(d.getHours())}${iki(d.getMinutes())}_${slug.replace(/[^a-z0-9-]/g, '').slice(0, 60) || 'sahne'}`;
}
/** Kök altında güvenli klasör yolu (dışarı çıkan ya da tuhaf adlar reddedilir) */
export function klasorYolu(kok: string, ad: string): string | null {
  // Yalnızca harf, rakam, alt çizgi ve tire: "/" ve "." olmadığı için kökün dışına çıkamaz
  if (!/^[\w-]{1,100}$/.test(ad)) return null;
  const p = path.join(path.resolve(kok), ad);
  return fs.existsSync(p) ? p : null;
}
export function kayitBaslat(kok: string, slug: string, d = new Date()) {
  let ad = klasorAdi(slug, d);
  for (let i = 2; fs.existsSync(path.join(kok, ad)); i++) ad = `${klasorAdi(slug, d)}-${i}`;
  fs.mkdirSync(path.join(kok, ad), { recursive: true });
  return ad;
}
export function parcaEkle(klasor: string, ad: ParcaAdi, veri: Buffer) {
  if (!PARCALAR.includes(ad)) throw new Error('geçersiz parça');
  fs.appendFileSync(path.join(klasor, ad), veri);
}

/** 16 bit mono PCM → WAV (başlık + veri) */
export function wavYap(pcm: Buffer, sr: number): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export interface DokumOlayi { /** kayıt başından ms */ bas: number; bit: number; kim: string; metin: string; tepki?: boolean }
export interface Isaret { /** kayıt başından ms */ t: number; baslik: string }

const sure = (ms: number, virgul: boolean) => {
  const t = Math.max(0, Math.round(ms));
  const s = Math.floor(t / 1000), d = Math.floor(s / 60);
  return `${iki(Math.floor(d / 60))}:${iki(d % 60)}:${iki(s % 60)}${virgul ? `,${String(t % 1000).padStart(3, '0')}` : ''}`;
};

/** .srt: her konuşma cümlesi konuşanın adıyla (kısa tepkiler hariç: üst üste binmesin) */
export function srt(olaylar: DokumOlayi[], ad: (kim: string) => string): string {
  return olaylar.filter(o => !o.tepki && o.metin.trim()).sort((a, b) => a.bas - b.bas)
    .map((o, i) => `${i + 1}\n${sure(o.bas, true)} --> ${sure(Math.max(o.bit, o.bas + 400), true)}\n${ad(o.kim)}: ${o.metin.trim()}\n`).join('\n');
}
/** .txt: okunur döküm (tepkiler parantez içinde) */
export function txt(olaylar: DokumOlayi[], ad: (kim: string) => string): string {
  return olaylar.filter(o => o.metin.trim()).sort((a, b) => a.bas - b.bas)
    .map(o => `[${sure(o.bas, false)}] ${o.tepki ? `(${ad(o.kim)}: ${o.metin.trim()})` : `${ad(o.kim)}: ${o.metin.trim()}`}`).join('\n') + '\n';
}

/** YouTube zaman damgası: 00:00 / 12:34 / 1:02:03 */
export function ytZaman(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), d = Math.floor((s % 3600) / 60), sn = s % 60;
  return h ? `${h}:${iki(d)}:${iki(sn)}` : `${iki(d)}:${iki(sn)}`;
}
/**
 * chapters.txt (YouTube açıklamasına yapıştırılır): ilk bölüm 00:00'da olmalı (yoksa "Giriş" eklenir), bölümler en
 * az 10 sn arayla (daha yakın işaret bir öncekiyle birleşir).
 */
export function chapters(isaretler: Isaret[], girisBasligi = 'Giriş'): string {
  const s = [...isaretler].filter(i => i.baslik.trim()).sort((a, b) => a.t - b.t);
  const out: Isaret[] = [];
  for (const i of s) {
    const t = Math.max(0, i.t);
    if (!out.length && t >= 10_000) out.push({ t: 0, baslik: girisBasligi });
    const son = out.at(-1);
    if (!out.length) out.push({ t: 0, baslik: i.baslik.trim() });
    else if (t - son!.t < 10_000) son!.baslik = i.baslik.trim();
    else out.push({ t, baslik: i.baslik.trim() });
  }
  if (!out.length) out.push({ t: 0, baslik: girisBasligi });
  return out.map(i => `${ytZaman(i.t)} ${i.baslik}`).join('\n') + '\n';
}

/** Bölüm özeti → ozet.md (YouTube açıklaması için) */
export function ozetMd(b: BolumOzeti, ad: (kim: string) => string, bolumler?: string): string {
  const l = (x: Oge[]) => (x.length ? x.map(o => `- ${o.metin}`).join('\n') : '- —');
  return `# Bölüm ${b.no}: ${b.baslik}

**Tarih:** ${b.tarih}
**Konu:** ${b.konu}

## Sorular
${b.sorular.length ? b.sorular.map((s, i) => `${i + 1}. ${s}`).join('\n') : '- —'}

## Kim ne dedi
${b.tutumlar.length ? b.tutumlar.map(t => `- **${ad(t.kim)}**${t.soru ? ` (${t.soru})` : ''}: ${t.metin}${t.arguman ? ` En güçlü argümanı: ${t.arguman}` : ''}`).join('\n') : '- —'}

## ${ek(ad('kullanici'), 'ilgi')} görüşleri ve kararları
${l(b.kullanici)}

## Çözülmeyen tartışmalar
${l(b.cozulmeyen)}

## Akılda kalanlar
${l(b.anlar)}

## Sonraki bölümlere
${l(b.sonraya)}
${b.onemli.length ? `\n## Önemli notlar\n${l(b.onemli)}\n` : ''}${bolumler ? `\n## Bölümler\n${bolumler}` : ''}`;
}

/** Kayıt bitti: PCM → WAV, döküm ve bölüm işaretleri */
export function kayitBitir(klasor: string, o: { olaylar: DokumOlayi[]; isaretler: Isaret[]; sr: number; ad: (kim: string) => string }): string[] {
  const yazilan: string[] = [];
  for (const p of PARCALAR.filter(x => x.endsWith('.pcm'))) {
    const f = path.join(klasor, p);
    if (!fs.existsSync(f)) continue;
    const w = path.join(klasor, p.replace(/\.pcm$/, '.wav'));
    fs.writeFileSync(w, wavYap(fs.readFileSync(f), o.sr));
    fs.rmSync(f);
    yazilan.push(path.basename(w));
  }
  const yaz = (ad: string, s: string) => { fs.writeFileSync(path.join(klasor, ad), s); yazilan.push(ad); };
  yaz('dokum.srt', srt(o.olaylar, o.ad));
  yaz('dokum.txt', txt(o.olaylar, o.ad));
  yaz('chapters.txt', chapters(o.isaretler));
  if (fs.existsSync(path.join(klasor, 'video.webm'))) yazilan.unshift('video.webm');
  return yazilan;
}
