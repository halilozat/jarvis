// Ultron Karargâhı · arayüz mantığı testleri (DOM yok). Çalıştır: server/node_modules/.bin/tsx web/src/ultron/goz/karargah.test.ts
import type { GozVeri, UcakHedefi } from '../api';
import {
  analistKomutu, bantBasliklari, depremDosyasi, dikeyOdak, dikeySayaclar, dosyaAlanlari, dosyaGecerli, guvenliCumle, lensKatmanlari, LENSLER,
  olayAkisi, SAYACLAR, sayacDegeri, sayilar, sayilarVeride, ucakDosyasi, yanginDosyasi,
} from './karargah';

let fail = 0, n = 0;
const ok = (ad: string, k: boolean, a = '') => { n++; if (!k) fail++; console.log(`${k ? '✓' : '✗'} ${ad}${a ? ` · ${a}` : ''}`); };

const SIMDI = Date.UTC(2026, 11, 13, 12, 0);
const iso = new Date(SIMDI - 60_000).toISOString();
const veri: GozVeri = {
  zaman: iso, ev: { ad: 'Ankara', lat: 39.93, lon: 32.86 },
  katmanlar: {
    ucus: { ad: 'ucus', kaynak: 'OpenSky', updatedAt: iso, durum: 'ok', items: [], summary: { flights_now: 5544 } },
    uydu: { ad: 'uydu', kaynak: 'CelesTrak', updatedAt: iso, durum: 'ok', items: [], summary: { uydu_sayisi: 15769, starlink: 10550 } },
    deprem_dunya: { ad: 'deprem_dunya', kaynak: 'USGS', updatedAt: iso, durum: 'ok', summary: { quakes_24h: 210, max_mag_24h: 5.1 }, items: [
      { id: 'us1', lat: 19.4, lon: -99.1, mag: 5.1, yer: 'Meksika', t: SIMDI - 3_600_000, derinlik: 35 },
      { id: 'us2', lat: 39.25, lon: 28.04, mag: 4.6, yer: 'Sındırgı (Balıkesir)', t: SIMDI - 600_000, derinlik: 10 },
      { id: 'us3', lat: 10, lon: 10, mag: 3.0, yer: 'Küçük', t: SIMDI - 60_000, derinlik: 5 },
      { id: 'us4', lat: 10, lon: 10, mag: 6.0, yer: 'Eski', t: SIMDI - 2 * 86_400_000, derinlik: 5 },
    ] },
    deprem_tr: { ad: 'deprem_tr', kaynak: 'AFAD', updatedAt: iso, durum: 'ok', summary: { tr_quakes_24h: 86 }, items: [
      { id: 'af1', lat: 39.24, lon: 28.05, mag: 4.5, yer: 'Sındırgı (Balıkesir)', t: SIMDI - 600_000 + 20_000, derinlik: 9.8 },
      { id: 'af2', lat: 38, lon: 27, mag: 2.1, yer: 'İzmir', t: SIMDI - 120_000, derinlik: 7 },
    ] },
    yangin: { ad: 'yangin', kaynak: 'NASA FIRMS', updatedAt: null, durum: 'yok', items: [], summary: {} },
    haber: { ad: 'haber', kaynak: 'Haber modu', updatedAt: iso, durum: 'ok', summary: {}, items: [
      { baslik: 'Son dakika manşet', kaynak: 'AA', zaman: new Date(SIMDI - 300_000).toISOString(), yer: null, lat: null, lon: null, sonDakika: true },
      { baslik: 'Sıradan manşet', kaynak: 'BBC', zaman: new Date(SIMDI - 100_000).toISOString(), yer: null, lat: null, lon: null, sonDakika: false },
    ] },
  },
};

// ---------------------------------------------------------------- Lens → katman
{
  ok('Lens: DÜNYA bütün görsel katmanları açar, bakış serbest', lensKatmanlari('dunya').acik.length === 9 && LENSLER[0].bakis === null);
  ok('Lens: HAVA → uçuş, askerî, uydu', JSON.stringify(lensKatmanlari('hava').acik) === JSON.stringify(['ucus', 'askeri', 'uydu']));
  ok('Lens: AFET → deprem, yangın, hava', JSON.stringify(lensKatmanlari('afet').acik) === JSON.stringify(['deprem', 'yangin', 'hava']));
  ok('Lens: DENİZ gemi katmanını eksik olarak bildirir', lensKatmanlari('deniz').eksik.includes('gemi') && lensKatmanlari('deniz').acik.includes('askeri'));
  ok('Lens: KAMERALAR kamera katmanını açar, eksik yok', lensKatmanlari('kamera').acik[0] === 'kamera' && lensKatmanlari('kamera').eksik.length === 0);
  ok('Lens: DENİZ gemi katmanını eksik söyler', lensKatmanlari('deniz').eksik[0] === 'gemi');
  ok('Lens: her lensin bakışı geçerli', LENSLER.every(l => !l.bakis || (Math.abs(l.bakis.lat) <= 90 && Math.abs(l.bakis.lon) <= 180 && l.bakis.zoom > 0)));
}

// ---------------------------------------------------------------- Sayaçlar: her sayı bir kaynağa bağlı
{
  for (const s of SAYACLAR) {
    const d = sayacDegeri(s, veri);
    if (!s.veri) { ok(`Sayaç ${s.ad}: veri katmanı yoksa sayı yok`, d.deger === null && d.durum === 'bagli-degil'); continue; }
    const k = veri.katmanlar[s.veri];
    if (d.deger != null) ok(`Sayaç ${s.ad}: değer katman özetinden, kaynak ve zamanlı`, d.deger === k?.summary[s.anahtar!] && d.kaynak === k?.kaynak && !!d.zaman, `${d.deger}`);
    else ok(`Sayaç ${s.ad}: kaynak yoksa sayı yok`, d.durum === 'yok' || d.durum === 'yukleniyor');
  }
  ok('Sayaç: veri gelmeden "yükleniyor"', sayacDegeri(SAYACLAR[0], null).durum === 'yukleniyor');
  ok('Dikey sayaçlar: en fazla 4, bağlı olmayan yok', ['dunya', 'hava', 'deniz', 'afet', 'kamera'].every(l => { const x = dikeySayaclar(l as any); return x.length <= 4 && x.length >= 3 && x.every(s => s.veri); }));
}

// ---------------------------------------------------------------- Olay akışı
{
  const o = olayAkisi(veri, SIMDI);
  ok('Olay akışı: en yeni üstte', o.every((x, i) => i === 0 || o[i - 1].t >= x.t));
  ok('Olay akışı: aynı deprem iki kaynaktan bir kez (Türkiye kaynağı kalır)', o.filter(x => x.metin.includes('Sındırgı')).length === 1 && o.find(x => x.metin.includes('Sındırgı'))!.kaynak === 'AFAD');
  ok('Olay akışı: küçük ve 24 saatten eski depremler yok', !o.some(x => x.metin.includes('Küçük') || x.metin.includes('Eski') || x.metin.includes('İzmir')));
  ok('Olay akışı: yalnızca son dakika manşeti', o.some(x => x.metin === 'Son dakika manşet') && !o.some(x => x.metin === 'Sıradan manşet'));
  ok('Olay akışı: en fazla 8 satır', olayAkisi(veri, SIMDI, 8).length <= 8 && olayAkisi(veri, SIMDI, 2).length === 2);
  ok('Olay akışı: her olay kaynaklı ve zamanlı', o.every(x => !!x.kaynak && Number.isFinite(x.t)));
  ok('Olay metni: Türkçe ondalık', o.some(x => x.metin === 'M 5,1 · Meksika'));
  ok('Alt bant: manşetler kaynaklı, yeni önce', bantBasliklari(veri)[0].metin === 'Sıradan manşet' && bantBasliklari(veri).every(b => !!b.kaynak));
}

// ---------------------------------------------------------------- Dikey: tek odak
{
  ok('Dikey: hiçbir şey yoksa son olaylar', dikeyOdak({ alarm: false, dosya: false, gecis: false, ajan: false }) === 'olaylar');
  ok('Dikey: alarm her şeyin önünde', dikeyOdak({ alarm: true, dosya: true, gecis: true, ajan: true }) === 'alarm');
  ok('Dikey: dosya kartı geçiş ve ajandan önce', dikeyOdak({ alarm: false, dosya: true, gecis: true, ajan: true }) === 'dosya');
  ok('Dikey: geçiş ajandan önce', dikeyOdak({ alarm: false, dosya: false, gecis: true, ajan: true }) === 'gecis');
  ok('Dikey: her durumda tek odak', [0, 1].flatMap(a => [0, 1].flatMap(b => [0, 1].flatMap(c => [0, 1].map(d => dikeyOdak({ alarm: !!a, dosya: !!b, gecis: !!c, ajan: !!d }))))).every(x => typeof x === 'string'));
}

// ---------------------------------------------------------------- Dosya kartları
{
  const h: UcakHedefi = { tur: 'ucak', hex: '4bc8c4', lat: 44, lon: 20, irtifa: 10620, hiz: 842, yon: 300, t: SIMDI - 5000, soz: '', kaynak: ['adsb.lol', 'hexdb.io', 'OurAirports'], kart: {
    kod: 'HEDEF-12', sinif: 'SİVİL', baslik: 'THY1979', alt: 'Airbus A321neo', satirlar: [['TİP', 'Airbus A321neo'], ['ROTA', 'İstanbul → Londra'], ['İRTİFA', '10.620 m'], ['HIZ', '842 km/sa'], ['TESCİL', '']],
    rota: { kalkis: { sehir: 'İstanbul', icao: 'LTFM', lat: 41.27, lon: 28.73 }, varis: { sehir: 'Londra', icao: 'EGLL', lat: 51.47, lon: -0.45 }, ilerleme: 0.3 } } };
  const d = ucakDosyasi(h);
  ok('Uçak dosyası: başlık rota ile', d.baslik === 'THY1979 · İSTANBUL → LONDRA', d.baslik);
  ok('Uçak dosyası: kalkış/varış alanları, ROTA tekrarı yok, boş alan atılır', dosyaAlanlari(d).some(([e]) => e === 'KALKIŞ') && !dosyaAlanlari(d).some(([e]) => e === 'ROTA' || e === 'TESCİL'));
  ok('Uçak dosyası: kaynak ve zaman', dosyaGecerli(d) && d.kaynak === 'adsb.lol · hexdb.io · OurAirports' && d.zaman === h.t);
  const dd = depremDosyasi({ id: 'x', lat: 39.24, lon: 28.05, mag: 4.5, yer: 'Sındırgı', t: SIMDI - 600_000, derinlik: 9.8 }, 'AFAD', SIMDI, { lat: 39.93, lon: 32.86 });
  ok('Deprem dosyası: büyüklük, derinlik, zaman, uzaklık', dd.baslik === 'M 4,5 · SINDIRGI' && dosyaAlanlari(dd).length === 5 && dosyaGecerli(dd), dd.baslik);
  ok('Yangın dosyası: güncelleme zamanı yoksa gösterilmez', !dosyaGecerli(yanginDosyasi({ lat: 1, lon: 2, frp: 0 }, null, null)));
  ok('Yangın dosyası: FRP 0 ise ışınım alanı atılır', !dosyaAlanlari(yanginDosyasi({ lat: 1, lon: 2, frp: 0 }, iso, null)).some(([e]) => e === 'IŞINIM GÜCÜ'));
}

// ---------------------------------------------------------------- Ultron'un cümlesindeki sayılar veriyle doğrulanır
{
  ok('Sayılar: binlik, ondalık, saat', JSON.stringify(sayilar('15.769 uydu, M 5,1, saat 07:04')) === JSON.stringify([15769, 5.1, 7, 4]));
  ok('Doğrulama: veriden gelen sayı geçer', sayilarVeride('Son 24 saatte 210 deprem; en büyüğü 5,1.', [210, 5.1]));
  ok('Doğrulama: uydurma sayı kalır', !sayilarVeride('Son 24 saatte 300 deprem.', [210, 5.1]));
  ok('Güvenli cümle: uydurma sayılı cümle atılır', guvenliCumle('Afet lensi. Dünyada 999 yangın var.', [60296], 'Afet lensi.') === 'Afet lensi.');
  ok('Güvenli cümle: hepsi uydurmaysa yedek', guvenliCumle('Tam 42 uçak.', [], 'Hava lensi.') === 'Hava lensi.');
}

// ---------------------------------------------------------------- Analist komutları
{
  const k = (m: string) => JSON.stringify(analistKomutu(m));
  ok("Komut: boğaz'a dön", analistKomutu("Boğaz'a dön")?.tip === 'don' && (analistKomutu("Boğaz'a dön") as any).yer?.ad === 'İstanbul Boğazı');
  ok('Komut: boğaza dön (kesmesiz)', (analistKomutu('boğaza dön') as any)?.yer?.ad === 'İstanbul Boğazı');
  ok("Komut: Ultron, Karadeniz'e odaklan", (analistKomutu("Ultron, Karadeniz'e odaklan") as any)?.yer?.ad === 'Karadeniz');
  ok("Komut: bilinmeyen yer → ad (sunucuda aranır)", (analistKomutu("Tokyo'ya dön") as any)?.ad === 'tokyo' && (analistKomutu("Tokyo'ya dön") as any)?.yer === null, k("Tokyo'ya dön"));
  ok('Komut: dünyaya dön', analistKomutu('dünyaya dön')?.tip === 'dunya');
  ok('Komut: son 24 saatin depremlerini göster', analistKomutu('Son 24 saatin depremlerini göster')?.tip === 'depremler24');
  ok('Komut: son yirmi dört saatin depremleri', analistKomutu('son yirmi dört saatin depremleri')?.tip === 'depremler24');
  ok('Komut: afet lensi', (analistKomutu('afet lensine geç') as any)?.lens === 'afet' && (analistKomutu('lens deniz') as any)?.lens === 'deniz');
  ok('Komut: CRT', (analistKomutu('CRT') as any)?.mod === 'crt');
  ok('Komut: en yakın kamerayı aç', analistKomutu('en yakın kamerayı aç')?.tip === 'kamera');
  ok('Komut: ajanı sahaya gönder', (analistKomutu('Ajanı sahaya gönder: Karadeniz’deki gemi trafiğini araştır') as any)?.gorev === 'Karadeniz’deki gemi trafiğini araştır');
  ok('Komut: mevcut sunucu komutlarını ezmez', ['başımın üstünde ne var', 'evimin üstündeki uçağı bul', 'termal', 'gece görüşü', 'uzay istasyonu ne zaman geçecek', 'kilidi bırak', 'Karadeniz\'i izle, casus uçağı gelince haber ver', 'sadece depremler', 'deprem katmanını kapat'].every(m => analistKomutu(m) === null),
    ['başımın üstünde ne var', 'evimin üstündeki uçağı bul', 'termal', 'gece görüşü', 'kilidi bırak', 'sadece depremler'].map(m => k(m)).join(' '));
}

// Film sahneleri komutları
{
  const k = (x: string) => analistKomutu(x) as any;
  ok("Komut: boğaz'a in → dalış", k("Boğaz'a in")?.tip === 'don' && k("Boğaz'a in")?.dal === true && k("Boğaz'a dön")?.dal === false);
  ok("Komut: bursa'ya dal → dalış (adla)", k("bursa'ya dal")?.tip === 'don' && k("bursa'ya dal")?.ad === 'bursa' && k("bursa'ya dal")?.dal === true);
  ok('Komut: kamera duvarı / gözlerini aç', k('kamera duvarını aç')?.tip === 'duvar' && k('Ultron gözlerini aç')?.acik === true && k('duvarı kapat')?.acik === false);
  ok('Komut: kokpit aç/kapat', k('kokpite geç')?.tip === 'kokpit' && k('kokpite geç')?.acik === true && k('kokpitten çık')?.acik === false);
  ok('Komut: uydu görüntüsü / hologram', k('uydu görüntüsünü kapat')?.acik === false && k('uydu görüntüsünü aç')?.acik === true && k('hologram görünümü')?.acik === false);
  ok('Komut: sinyal tara', k('sinyal tara')?.tip === 'sinyal' && k('askerî uçakları tara')?.tip === 'sinyal');
  ok('Senaryo: "en yakın askeri uçuşu bul" sinyal alarmı', k('en yakın askeri uçuşu bul')?.tip === 'sinyal' && k('askeri uçağı bul')?.tip === 'sinyal');
  ok('Senaryo: "Tüm kameraları tara" kamera duvarı', k('Tüm kameraları tara')?.tip === 'duvar' && k('kameraları tara')?.tip === 'duvar');
  ok('Senaryo: "Istanbul boğazına in" (büyük I) Boğaz dalışı', (() => { const x = k('Istanbul boğazına in') as any; return x?.tip === 'don' && x.yer?.ad === 'İstanbul Boğazı' && x.dal === true; })());
  ok('Senaryo: "bu depremle ilgili her şeyi araştır" ajanları gönderir', k('bu depremle ilgili her şeyi araştır')?.tip === 'arastir' && k('ajanlarımı sahaya gönder')?.tip === 'arastir' && k('ajanlarımı bölgeye gönder')?.tip === 'arastir' && k('ajanı sahaya gönder: Van depremini araştır')?.tip === 'ajan');
  ok('Senaryo: "Kokpite gir" / "Bölgedeki en yakın kameraya bağlan"', k('Kokpite gir')?.tip === 'kokpit' && k('Bölgedeki en yakın kameraya bağlan')?.tip === 'kamera');
  ok('Komut: müziği kapat / aç', k('müziği kapat')?.tip === 'muzik' && k('müziği kapat')?.acik === false && k('müziği aç')?.acik === true);
  ok('Komut: en yakın kamera bozulmadı', k('en yakın kamerayı aç')?.tip === 'kamera');
}

console.log(`\n${n - fail}/${n} geçti`);
process.exit(fail ? 1 : 0);
