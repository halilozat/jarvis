// Kod Atölyesi ajanı: "Jarvis kendine şu özelliği ekle" → model planlar, dosyaları yazar, test eder, düzeltir.
// Beyin: Jarvis'in mevcut sağlayıcısı (Abacus RouteLLM, OpenAI uyumlu araç çağrısı). Model ATOLYE_MODEL (varsayılan
// claude-opus-5-5). Her adım `yay` ile ekrana gider (gerçek kod, gerçek test çıktısı). Taslak server/data/atolye/<id>/
// altında; kullanıcı onaylamadan Jarvis'e eklenmez.
import fs from 'node:fs';
import path from 'node:path';
import { MOCK, routellmStream, type ChatMessage } from '../routellm.js';
import { DOSYA_ADI, SUNUCU, TIP_KAYNAK, testEt, type TestSonucu } from './kutu.js';

export const MODEL = () => process.env.ATOLYE_MODEL || 'claude-opus-5-5';
export const TASLAK_KOK = path.join(SUNUCU, 'data', 'atolye');
const MAKS_TUR = 18;
const MAKS_SURE_MS = 10 * 60_000;

export interface Plan { ad: string; baslik: string; ozet: string; dosyalar: string[] }
export type Yay = (olay: Record<string, unknown>) => void;
export type AjanSonucu =
  | { tur: 'hazir'; plan: Plan; test: TestSonucu; ozet: string }
  | { tur: 'vazgecti'; neden: string }
  | { tur: 'hata'; neden: string };

const ARACLAR = [
  {
    type: 'function', function: {
      name: 'plan_yap', description: 'Modülün planı: kebab-case ad, ekranda görünen başlık, bir cümlelik özet ve yazılacak dosyalar (index.ts dahil).',
      parameters: { type: 'object', properties: { ad: { type: 'string' }, baslik: { type: 'string' }, ozet: { type: 'string' }, dosyalar: { type: 'array', items: { type: 'string' } } }, required: ['ad', 'baslik', 'ozet', 'dosyalar'] },
    },
  },
  {
    type: 'function', function: {
      name: 'dosya_yaz', description: 'Bir dosyayı TAM içeriğiyle yazar (varsa üzerine). Yalnızca modül klasöründe, alt klasör yok, .ts uzantılı. tip.ts yazılamaz.',
      parameters: { type: 'object', properties: { yol: { type: 'string' }, icerik: { type: 'string' } }, required: ['yol', 'icerik'] },
    },
  },
  {
    type: 'function', function: {
      name: 'test_et', description: 'Güvenlik denetimi, tsc --strict, paketleme ve her örnek komutun kum havuzunda gerçekten çalıştırılması. Raporu döndürür.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function', function: {
      name: 'bitir', description: 'Son test geçtiyse ve sonrasında dosya değişmediyse işi bitirir. Kullanıcıya modülü onaya sunar.',
      parameters: { type: 'object', properties: { ozet: { type: 'string', description: 'Modülün ne yaptığı, tek cümle' } }, required: ['ozet'] },
    },
  },
  {
    type: 'function', function: {
      name: 'vazgec', description: 'İstek bu ortamda yapılamıyorsa (fiziksel cihaz, ödeme, hesap girişi, kullanıcının dosyaları, ekran kontrolü…). Kısa neden.',
      parameters: { type: 'object', properties: { neden: { type: 'string' } }, required: ['neden'] },
    },
  },
];

function sistemIstemi(): string {
  const tip = fs.readFileSync(TIP_KAYNAK, 'utf8');
  return `Sen Jarvis'in Kod Atölyesi'sin. Kullanıcının istediği yeni yeteneği Jarvis'e TypeScript modülü olarak yazarsın. Yazdığın kod ekranda canlı gösterilir, gerçekten test edilir ve kullanıcı onaylarsa Jarvis'e eklenir.

## Modül arayüzü (tip.ts hazır, değiştirme)
\`\`\`ts
${tip}
\`\`\`

## Çalışma ortamı
- Modül izinleri kısıtlı ayrı bir süreçte çalışır. Yalnızca global fetch (internet), Intl/Date gibi standart JS ve arac.depo vardır.
- Node modülleri, process, require, dinamik import, eval, dosya sistemi, npm paketi YOK. İçe aktarma yalnızca aynı klasörden: import type { Modul } from './tip'; import { x } from './yardimci';
- API anahtarı gerektirmeyen ücretsiz açık servisler kullan (ör. döviz https://open.er-api.com/v6/latest/USD, hava https://api.open-meteo.com/v1/forecast, Vikipedi REST https://tr.wikipedia.org/api/rest_v1/). Anahtar isteyen bir servis gerekiyorsa en yakın anahtarsız çözümü seç.
- Her fetch'e signal: AbortSignal.timeout(8000) ekle. Ağ hatasında modül çökmesin, kibarca söylesin. calistir en fazla 12 sn sürebilir.

## Kurallar
- Dosyalar: index.ts (export default modül) ve gerekirse 1–3 küçük yardımcı dosya. Toplam 40–200 satır. Okunaklı olsun: ekranda harf harf yazılırken izleniyor. Türkçe adlar, kısa Türkçe yorumlar.
- komutlar: sadeleşmiş metne uyan, Türkçe ekleri \\w* ile karşılayan ama ÖZGÜL kalıplar. "Jarvis" ön eki gelebilir. Genel sözleri yakalama. Jarvis'in var olan yetenekleriyle çakışma: sohbet, hava durumu, haberler, müzik, kitaplık, YouTube, saat/tarih, fotoğraf zaten var.
- ornekler: kullanıcının gerçekten söyleyeceği 2–4 doğal cümle; her biri komutlarla eşleşmeli.
- soz seslendirilir: 1–3 kısa cümle, "efendim" hitabı, markdown/emoji/madde işareti yok. Sayılar Türkçe biçimde (toLocaleString('tr-TR'), ondalık virgül). Kısaltma yerine okunuş (TL değil lira).
- Gerekirse kart: kısa başlık ve en fazla 8 satır.
- Kalıcı veri gerekiyorsa (liste, not, sayaç) arac.depo.oku/yaz.

## Akış
1. plan_yap.
2. dosya_yaz ile her dosyayı tam içeriğiyle yaz (yardımcılar önce, index.ts en son).
3. test_et. Hata varsa ilgili dosyayı tamamen yeniden yaz ve tekrar test et.
4. Test geçince bitir.
Her araç çağrısından önce ne yaptığını tek kısa Türkçe cümleyle yaz (ekranda terminal notu olur; "efendim" yok, sade ve teknik).
İstek bu ortamda hiç yapılamıyorsa vazgec çağır.`;
}

/** Test raporu: model için ayrıntılı metin, ekran için kısa satırlar */
export function testRaporu(t: TestSonucu): { model: string; ekran: string[] } {
  const ekran: string[] = [];
  const model: string[] = [t.ok ? 'TEST GEÇTİ' : 'TEST BAŞARISIZ'];
  for (const h of t.hatalar) { ekran.push(`✗ ${h}`); model.push(`- ${h}`); }
  for (const s of t.sonuclar) {
    if (s.hata) { ekran.push(`✗ "${s.metin}" → ${s.hata}`); model.push(`- "${s.metin}" (sade: "${s.sade}") → HATA: ${s.hata}`); }
    else { ekran.push(`✓ "${s.metin}" → ${s.soz} (${s.ms} ms)`); model.push(`- "${s.metin}" → soz: ${s.soz}${s.kart ? ` | kart: ${s.kart.baslik} / ${s.kart.satirlar.join(' · ')}` : ''} (${s.ms} ms)`); }
  }
  if (t.ok) ekran.push(`✓ ${t.sonuclar.length}/${t.sonuclar.length} örnek komut geçti`);
  return { model: model.join('\n'), ekran };
}

const notKisalt = (s: string) => s.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);

export async function ajanCalistir(istek: string, klasor: string, yay: Yay, iptal: AbortSignal): Promise<AjanSonucu> {
  if (MOCK) return { tur: 'hata', neden: 'Beyin ayarlı değil (demo modu); kod yazmak için Ayarlar → Beyin.' };
  fs.mkdirSync(klasor, { recursive: true });
  const sinyal = AbortSignal.any([iptal, AbortSignal.timeout(MAKS_SURE_MS)]);
  const mesajlar: ChatMessage[] = [
    { role: 'system', content: sistemIstemi() },
    { role: 'user', content: `Kullanıcının isteği: "${istek}"` },
  ];
  let plan: Plan | null = null;
  let sonTest: TestSonucu | null = null;
  let degisti = false;
  let durtme = 0;

  for (let tur = 0; tur < MAKS_TUR; tur++) {
    if (sinyal.aborted) return { tur: 'hata', neden: iptal.aborted ? 'iptal' : 'süre doldu' };
    yay({ adim: 'dusunuyor' });
    const r = await routellmStream({ model: MODEL(), messages: mesajlar, tools: ARACLAR, tool_choice: 'auto', max_tokens: 16000 }, undefined, sinyal);
    mesajlar.push({ role: 'assistant', content: r.content || null, ...(r.tool_calls.length ? { tool_calls: r.tool_calls } : {}) });
    const not = notKisalt(r.content);
    if (not) yay({ adim: 'not', metin: not });
    if (!r.tool_calls.length) {
      if (++durtme > 2) return { tur: 'hata', neden: 'model araç çağırmadı' };
      mesajlar.push({ role: 'user', content: 'Araçlarla devam et: dosyaları dosya_yaz ile yaz, test_et ile dene, geçince bitir çağır.' });
      continue;
    }
    for (const c of r.tool_calls) {
      let a: any = {};
      try { a = JSON.parse(c.function.arguments || '{}'); } catch { /* aşağıda hata döner */ }
      let cevap: string;
      let bitis: AjanSonucu | null = null;
      switch (c.function.name) {
        case 'plan_yap': {
          const ad = String(a.ad ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
          const dosyalar = Array.isArray(a.dosyalar) ? a.dosyalar.map(String).filter((d: string) => DOSYA_ADI.test(d) && d !== 'tip.ts').slice(0, 8) : [];
          if (!ad || !a.baslik) { cevap = 'HATA: ad ve baslik gerekli'; break; }
          plan = { ad, baslik: String(a.baslik).slice(0, 40), ozet: String(a.ozet ?? '').slice(0, 200), dosyalar: dosyalar.includes('index.ts') ? dosyalar : [...dosyalar, 'index.ts'] };
          yay({ adim: 'plan', ...plan });
          cevap = 'Plan kaydedildi. Dosyaları dosya_yaz ile yaz.';
          break;
        }
        case 'dosya_yaz': {
          const yol = String(a.yol ?? '').replace(/^\.\//, '');
          const icerik = typeof a.icerik === 'string' ? a.icerik : '';
          if (!DOSYA_ADI.test(yol) || yol === 'tip.ts') { cevap = `HATA: "${yol}" yazılamaz (aynı klasörde .ts dosyası olmalı; tip.ts hazır)`; break; }
          if (!icerik.trim()) { cevap = 'HATA: içerik boş (argümanlar eksik geldiyse dosyayı yeniden yaz)'; break; }
          fs.writeFileSync(path.join(klasor, yol), icerik.endsWith('\n') ? icerik : icerik + '\n');
          degisti = true;
          if (plan && !plan.dosyalar.includes(yol)) { plan.dosyalar.push(yol); yay({ adim: 'plan', ...plan }); }
          yay({ adim: 'dosya', yol, icerik });
          cevap = `${yol} yazıldı (${icerik.split('\n').length} satır).`;
          break;
        }
        case 'test_et': {
          yay({ adim: 'test', durum: 'basladi' });
          try {
            sonTest = await testEt(klasor, s => yay({ adim: 'test', durum: 'adim', metin: s }));
          } catch (e) {
            sonTest = { ok: false, hatalar: [`kum havuzu: ${(e as Error).message}`], sonuclar: [] };
          }
          degisti = false;
          const rapor = testRaporu(sonTest);
          yay({ adim: 'test', durum: 'bitti', basarili: sonTest.ok, satirlar: rapor.ekran });
          cevap = rapor.model;
          break;
        }
        case 'bitir': {
          if (!sonTest?.ok) cevap = 'HATA: önce test_et geçmeli.';
          else if (degisti) cevap = 'HATA: son testten sonra dosya değişti; tekrar test_et.';
          else if (!plan || !sonTest.bilgi) cevap = 'HATA: plan_yap eksik.';
          else {
            const ozet = String(a.ozet ?? plan.ozet).slice(0, 200);
            // Modülün kendi adı/başlığı esastır (testteki bilgi)
            plan = { ...(plan as Plan), ad: sonTest.bilgi.ad, baslik: sonTest.bilgi.baslik };
            bitis = { tur: 'hazir', plan, test: sonTest, ozet };
            cevap = 'Tamam.';
          }
          break;
        }
        case 'vazgec':
          bitis = { tur: 'vazgecti', neden: String(a.neden ?? 'bu ortamda yapılamıyor').slice(0, 240) };
          cevap = 'Tamam.';
          break;
        default:
          cevap = `HATA: bilinmeyen araç ${c.function.name}`;
      }
      mesajlar.push({ role: 'tool', tool_call_id: c.id, content: cevap });
      if (bitis) return bitis;
    }
  }
  return { tur: 'hata', neden: `${MAKS_TUR} turda bitmedi` };
}
