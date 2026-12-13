// Ultron'un Gözü · izci testleri (ağ yok). Çalıştır: npx tsx src/ultron-izci-test.ts (server/)
// Kapsam: Uzay İstasyonu geçişleri (sınırlar, tepe, görünürlük koşulları, bağımsız saniyelik taramayla karşılaştırma),
// Güneş (gece/gündüz), adsb.lol ayrıştırma (birim çevirme, keşif tanıma), rota makullüğü, Türkçe ekler, yeni komutlar,
// şablonlardaki sayıların özetle tutarlılığı, havalimanı CSV'si, uydu kataloğu, deniz adları.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sat from 'satellite.js';
import { sehirAdi, adsbAyristir, bakis, gecisler, gecisOzeti, havalimaniAyristir, karadenizde, katalogAyristir, kodAdi, rotaDenetle, siradakiGecis, ucakKarti, yonAdi } from './ultron/goz/izci.js';
import { ekDe, ekDen, ekE, niyet, okunusSonu, sablon, sayilarTutarli } from './ultron/goz/anlatim.js';
import { denizAdi } from './ultron/goz/cografya.js';
import { tleAyristir } from './ultron/goz/katmanlar.js';
import { enYakinKamera, kameralarAyristir } from './ultron/goz/kamera.js';
import { gecenIller, kameraYayini, temizle, yerAdaylari, ytGom } from './ultron/goz/ytkamera.js';

let fail = 0, n = 0;
const ok = (ad: string, k: boolean, a = '') => { n++; if (!k) fail++; console.log(`${k ? '✓' : '✗'} ${ad}${a ? ` · ${a}` : ''}`); };
const FX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ultron', 'goz', 'fixtures');
const iss = tleAyristir(fs.readFileSync(path.join(FX, 'celestrak-stations.txt'), 'utf8'), 'istasyon').find(u => u.ad.startsWith('ISS'))!;
const ANKARA = { lat: 39.93, lon: 32.86 };
const BAS = Date.UTC(2026, 10, 25, 22, 0); // TLE dönemine yakın (2026-11-25 21:53 UTC)
const YON = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];

// ---------------------------------------------------------------- Geçişler
{
  const l = gecisler(iss, ANKARA, BAS, 48);
  ok('Geçiş: 48 saatte birkaç geçiş bulunur', l.length >= 4 && l.length <= 14, `${l.length}`);
  ok('Geçiş: sıra ve süre makul (bas < tepe < bit, 1–12 dk)', l.every(g => g.bas <= g.tepe && g.tepe <= g.bit && g.bit - g.bas >= 30_000 && g.bit - g.bas <= 12 * 60_000));
  ok('Geçiş: tepe 10°–90°', l.every(g => g.tepeAci >= 10 && g.tepeAci <= 90));
  const rec = sat.twoline2satrec(iss.tle1, iss.tle2);
  // Bağımsız denetim: ilk geçişin girişini saniyelik taramayla bul
  const g0 = l[0];
  let tara = g0.bas - 60_000;
  while (tara < g0.bas + 60_000 && (bakis(rec, ANKARA, new Date(tara))?.el ?? -90) <= 10) tara += 1000;
  ok('Geçiş: giriş anı saniyelik taramayla ±2 sn', Math.abs(tara - g0.bas) <= 2000, `${Math.round((tara - g0.bas) / 1000)} sn`);
  const elTepe = bakis(rec, ANKARA, new Date(g0.tepe))!.el;
  ok('Geçiş: tepe, giriş ve çıkıştan yüksek', elTepe > (bakis(rec, ANKARA, new Date(g0.bas))!.el) && elTepe > (bakis(rec, ANKARA, new Date(g0.bit))!.el));
  const gor = l.filter(g => g.gorunur);
  ok('Geçiş: görünür geçişlerde gözlemci karanlıkta, istasyon güneşte', gor.length > 0 && gor.every(g => { const b = bakis(rec, ANKARA, new Date(g.gorBas!))!; return b.karanlik && b.gunesli; }), `${gor.length} görünür`);
  // Görünmez sayılan geçişte görünür kısım ya hiç yok ya da 30 sn'den kısa (göz kapıp kaçırır)
  ok('Geçiş: görünmez geçişte görünür an yok ya da < 30 sn', l.filter(g => !g.gorunur).every(g => { let s = 0; for (let t = g.bas; t <= g.bit; t += 5000) { const b = bakis(rec, ANKARA, new Date(t))!; if (b.karanlik && b.gunesli) s += 5000; } return s < 35_000; }));
  ok('Geçiş: gökyüzü yolu 10 sn aralıklı', l.every(g => g.yol.length >= 3 && Math.abs(g.yol.length - Math.floor((g.bit - g.bas) / 10_000) - 1) <= 1));
  const s = siradakiGecis(l, BAS);
  ok('Geçiş: sıradaki görünür geçiş seçilir', !!s.gorunur && s.gorunur.gorunur);
  const oz = gecisOzeti(s.gorunur!, BAS);
  ok('Geçiş özeti: saat SS:DD, yönler Türkçe', /^\d{2}:\d{2}$/.test(oz.pass_time) && YON.includes(oz.pass_from) && YON.includes(oz.pass_to), JSON.stringify(oz));
  const m = sablon('gecis', { ...oz, home_city: 'Ankara' });
  ok('Geçiş şablonu: her sayı özette var', sayilarTutarli(m, { ...oz, home_city: 'Ankara' }).ok, m);
  const m2 = sablon('gecis', { ...oz, pass_visible: 'hayır', home_city: 'Ankara' });
  ok('Geçiş şablonu: görünmezse açıkça söyler', /çıplak gözle görülebilecek bir geçiş yok/.test(m2) && sayilarTutarli(m2, { ...oz, home_city: 'Ankara' }).ok, m2);
}
{
  const rec = sat.twoline2satrec(iss.tle1, iss.tle2);
  // Ankara: yerel 00:00 (UTC 21:00) karanlık, 12:00 (UTC 09:00) aydınlık
  ok('Güneş: Ankara gece yarısı karanlık', bakis(rec, ANKARA, new Date(Date.UTC(2026, 10, 25, 21, 0)))!.karanlik);
  ok('Güneş: Ankara öğlen aydınlık', !bakis(rec, ANKARA, new Date(Date.UTC(2026, 10, 26, 9, 0)))!.karanlik);
  ok('Yön adları', yonAdi(0) === 'kuzey' && yonAdi(225) === 'güneybatı' && yonAdi(359) === 'kuzey' && yonAdi(100) === 'doğu');
}

// ---------------------------------------------------------------- adsb.lol
{
  const j = { ac: [
    { hex: 'AE01CE', flight: 'JAKE11  ', r: '64-14845', t: 'R135', dbFlags: 1, alt_baro: 31000, gs: 400, track: 90, lat: 43.2, lon: 31.5, seen_pos: 2 },
    { hex: '4bc8c4', flight: 'PGT19UJ ', t: 'A21N', alt_baro: 35000, alt_geom: 35650, gs: 450, track: 247, lat: 41.5, lon: 27.1 },
    { hex: '4b8506', flight: 'TCAHF', t: 'DV20', alt_baro: 'ground', gs: 0, lat: 41.1, lon: 28.2 },
    { hex: 'ae5420', flight: 'FORTE12', dbFlags: 1, alt_baro: 52000, gs: 330, track: 10, lat: 44.0, lon: 33.0 },
    { hex: 'ae1111', flight: 'RCH123', t: 'C17', dbFlags: 1, alt_baro: 30000, gs: 420, lat: 50, lon: 10 },
  ] };
  const h = adsbAyristir(j, 1_000_000);
  ok('adsb: yerdekiler atlanır', h.length === 4);
  const rc = h.find(x => x.cs === 'JAKE11')!;
  ok('adsb: RC-135 keşif sayılır, askerî', rc.kesif === 'RC-135 keşif uçağı' && rc.askeri);
  ok('adsb: fit → metre, knot → km/sa', rc.irtifa === Math.round(31000 * 0.3048) && rc.hiz === Math.round(400 * 1.852));
  ok('adsb: geometrik irtifa varsa o', h.find(x => x.cs === 'PGT19UJ')!.irtifa === Math.round(35650 * 0.3048));
  ok('adsb: FORTE çağrı kodu → RQ-4', h.find(x => x.cs === 'FORTE12')!.kesif?.startsWith('RQ-4') === true);
  ok('adsb: C-17 askerî ama keşif değil', (() => { const c = h.find(x => x.cs === 'RCH123')!; return c.askeri && !c.kesif && c.tanim === 'C-17 Globemaster nakliye uçağı'; })());
  ok('adsb: sivil uçak askerî değil', !h.find(x => x.cs === 'PGT19UJ')!.askeri);
  ok('adsb: konum zamanı seen_pos kadar geride', rc.t === 1_000_000 - 2000);
  ok('Karadeniz kutusu', karadenizde(43.2, 31.5) && !karadenizde(50, 10));
  ok('Deniz adı: Karadeniz\'in batısı Karadeniz (Akdeniz değil)', denizAdi(43.2, 31.5) === 'Karadeniz' && denizAdi(42.5, 29.5) === 'Karadeniz');
  ok('Deniz adı: Akdeniz, Ege, Marmara', denizAdi(34.5, 30) === 'Akdeniz' && denizAdi(38.5, 25.5) === 'Ege Denizi' && denizAdi(40.75, 28.2) === 'Marmara Denizi');
  ok('Kod adı kararlı, iki hane', kodAdi('4bc8c4') === kodAdi('4BC8C4'.toLowerCase()) && /^HEDEF-\d{2}$/.test(kodAdi('4bc8c4')));
}

// ---------------------------------------------------------------- Rota
{
  const IST = { icao: 'LTFM', ad: 'Istanbul Airport', sehir: 'İstanbul', ulke: 'TR', lat: 41.27, lon: 28.73 };
  const LHR = { icao: 'EGLL', ad: 'Heathrow', sehir: 'Londra', ulke: 'GB', lat: 51.47, lon: -0.45 };
  const a = rotaDenetle(IST, LHR, 44.5, 20.5); // Belgrad civarı: koridorda
  ok('Rota: koridordaki uçak makul', a.makul && a.ilerleme > 0.2 && a.ilerleme < 0.5, JSON.stringify(a));
  const b = rotaDenetle(IST, LHR, 30, 31); // Kahire: alakasız
  ok('Rota: alakasız konum makul değil', !b.makul, JSON.stringify(b));
  const c = rotaDenetle(IST, LHR, 51.0, 2.0); // varışa yakın
  ok('Rota: varışa yakın ilerleme ~1', c.makul && c.ilerleme > 0.9);
  const k = ucakKarti({ hex: '4bc8c4', cs: 'THY1979', tip: 'A21N', tescil: 'TC-LSA', lat: 44.5, lon: 20.5, irtifa: 10620, hiz: 842, yon: 300, t: 0, askeri: false, kesif: null, tanim: 'Airbus A321neo' }, null, { kalkis: IST, varis: LHR, ...a }, ANKARA);
  ok('Kart: rota, irtifa, hız Türkçe biçimli', k.rota?.kalkis.sehir === 'İstanbul' && k.satirlar.some(([e, d]) => e === 'İRTİFA' && d === '10.620 m') && k.satirlar.some(([e, d]) => e === 'HIZ' && d === '842 km/sa'), JSON.stringify(k.satirlar));
  const k2 = ucakKarti({ hex: '4bc8c4', cs: 'THY1979', tip: 'A21N', tescil: null, lat: 30, lon: 31, irtifa: 10620, hiz: 842, yon: 300, t: 0, askeri: false, kesif: null, tanim: null }, null, { kalkis: IST, varis: LHR, ...b }, null);
  ok('Kart: makul olmayan rota gösterilmez', k2.rota === null && k2.satirlar.some(([e, d]) => e === 'ROTA' && d === 'doğrulanamadı'));
  const csv = 'id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,iso_region,municipality,scheduled_service,icao_code,iata_code,gps_code\n1,LTFM,large_airport,"Istanbul Airport",41.27,28.73,,EU,TR,TR-34,Istanbul,yes,LTFM,IST,LTFM\n2,EGLL,large_airport,"London Heathrow Airport",51.47,-0.45,,EU,GB,GB-ENG,London,yes,EGLL,LHR,EGLL\n3,XX01,small_airport,"Tarla",1,1,,EU,TR,TR-01,Köy,no,,,XX01\n';
  const hl = havalimaniAyristir(csv);
  ok('Havalimanı CSV: yalnızca büyük/orta, şehirler Türkçe', hl.length === 2 && hl[0].sehir === 'İstanbul' && hl[1].sehir === 'Londra', JSON.stringify(hl.map(x => x.sehir)));
}

{
  const c: [string, string][] = [['Pendik, Istanbul', 'İstanbul'], ["Paris (Roissy-en-France, Val-d'Oise)", 'Paris'], ['London', 'Londra'], ['Dallas-Fort Worth', 'Dallas-Fort Worth'], ['Arnavutköy, Istanbul', 'İstanbul'], ['Frankfurt am Main', 'Frankfurt']];
  ok('Şehir adları sadeleşir', c.every(([a, b]) => sehirAdi(a) === b), c.map(([a]) => sehirAdi(a)).join(' · '));
}
// ---------------------------------------------------------------- Türkçe ekler
{
  const d: [string, string][] = [[ekDen('İstanbul'), "İstanbul'dan"], [ekE('Londra'), "Londra'ya"], [ekDen('Frankfurt'), "Frankfurt'tan"], [ekE('Paris'), "Paris'e"], [ekDen('Bakü'), "Bakü'den"], [ekE('New York'), "New York'a"], [ekDen('Prag'), "Prag'dan"]];
  ok('Ekler: şehir adları', d.every(([a, b]) => a === b), d.map(x => x[0]).join(' '));
  const s: [string, string][] = [['21:47', 'de'], ['21:40', 'ta'], ['21:00', 'de'], ['06:30', 'da'], ['07:05', 'te'], ['19:53', 'te'], ['22:20', 'de'], ['10:10', 'da'], ['05:06', 'da']];
  ok('Ekler: saatler okunuşa göre', s.every(([a, b]) => ekDe(a) === b), s.map(([a]) => `${a}'${ekDe(a)}`).join(' '));
  ok('Okunuş: sayılar', okunusSonu('1979') === 'dokuz' && okunusSonu('10.620') === 'yirmi' && okunusSonu('2000') === 'bin' && okunusSonu('300') === 'yüz');
}

// ---------------------------------------------------------------- Komutlar
{
  const k: [string, string][] = [
    ['Başımın üstünde ne var?', 'konu:tepem'], ['Evimin üstünden hangi uçak geçiyor', 'konu:tepem'],
    ['Uzay istasyonu ne zaman geçecek?', 'konu:gecis'], ['İstasyonu ne zaman görebilirim', 'konu:gecis'], ['Uzay istasyonu nerede', 'konu:iss'],
    ['Karadeniz\'de casus uçağı var mı', 'konu:askeri'], ['keşif uçağı göster', 'konu:askeri'], ['Karadeniz üstünde ne uçuyor', 'konu:askeri'],
    ['Karadeniz\'de hava nasıl', 'konu:hava'],
    ['Karadeniz\'i izle, casus uçağı gelince haber ver', 'nobet:karadeniz:ac'], ['Nöbeti bırak', 'nobet:karadeniz:kapat'],
    ['İstasyon geçerken haber ver', 'nobet:iss:ac'],
    ['Termal görüşe geç', 'filtre:termal'], ['gece görüşü', 'filtre:gece'], ['normal görüş', 'filtre:normal'],
    ['Uzay istasyonuna kilitlen', 'kilit:iss'], ['Kilidi bırak', 'kilit:birak'],
    ['Kaç uydu var', 'konu:uydular'], ['Son deprem nerede oldu', 'konu:son_deprem'],
    ['Türkiye\'de şu an ne oluyor', 'konu:turkiye'], ['En büyük deprem', 'konu:deprem'],
  ];
  const ad = (x: ReturnType<typeof niyet>) => x.tip === 'konu' ? `konu:${x.konu}` : x.tip === 'nobet' ? `nobet:${x.hedef}:${x.islem}` : x.tip === 'filtre' ? `filtre:${x.mod}` : x.tip === 'kilit' ? `kilit:${x.islem}` : x.tip;
  for (const [m, b] of k) { const g = ad(niyet(m)); ok(`Komut: ${m}`, g === b, g); }
}

// ---------------------------------------------------------------- Şablonlar: sayılar özetten
{
  const t = { radius_km: 60, overhead_count: 7, home_city: 'Ankara', target_callsign: 'THY1979', target_type: 'Airbus A321neo', target_from: 'İstanbul', target_to: 'Londra', target_alt: 10620, target_speed: 842, target_km: 12 };
  const m = sablon('tepem', t);
  ok('Tepem: rota ekleri ve sayılar', /İstanbul'dan Londra'ya gidiyor/.test(m) && sayilarTutarli(m, t).ok, m);
  const a = { bs_found: 'evet', mil_now: 46, recon_now: 2, target_desc: 'RC-135 keşif uçağı', target_recon: 'evet', target_callsign: 'JAKE11', target_alt: 9449, target_region: 'Karadeniz' };
  const ma = sablon('askeri', a);
  ok('Askerî: Karadeniz keşif cümlesi', /Karadeniz üzerinde bir keşif uçağı: RC-135/.test(ma) && sayilarTutarli(ma, a).ok, ma);
  const b = { bs_found: 'hayır', mil_now: 46, recon_now: 1, target_desc: 'E-3 AWACS erken uyarı uçağı', target_recon: 'evet', target_callsign: 'NATO17', target_alt: 9000, target_region: 'Polonya' };
  const mb = sablon('askeri', b);
  ok('Askerî: Karadeniz boşsa açıkça söyler, en yakını verir', /Karadeniz üzerinde şu an sinyali açık askerî uçak yok/.test(mb) && /Polonya/.test(mb) && sayilarTutarli(mb, b).ok, mb);
  const u = { sats_active: 15769, sats_starlink: 10550, sats_above: 1025, home_city: 'Ankara' };
  const mu = sablon('uydular', u);
  ok('Uydular: sayılar', sayilarTutarli(mu, u).ok && /15\.769/.test(mu), mu);
  const d = { last_quake_place: 'Sındırgı (Balıkesir)', last_quake_min: 12, last_quake_mag: 3.4, last_quake_depth: 7.1, last_quake_km: 412, home_city: 'Ankara' };
  const md = sablon('son_deprem', d);
  ok('Son deprem: sayılar', sayilarTutarli(md, d).ok && /3,4/.test(md), md);
}

// ---------------------------------------------------------------- Katalog
{
  const metin = ['ISS (ZARYA)', iss.tle1, iss.tle2, 'STARLINK-1007', iss.tle1, iss.tle2, 'STARLINK-1008', iss.tle1, iss.tle2].join('\n');
  const k = katalogAyristir(metin, 2);
  ok('Katalog: sayılar ve örneklem', k.toplam === 3 && k.starlink === 2 && k.ornek.length === 2);
}

// ---------------------------------------------------------------- Kamera (Windy Webcams v3 örnek yanıtı)
{
  const ornek = { total: 3, webcams: [
    { webcamId: 1001, title: 'İstanbul: Galata', status: 'active', lastUpdatedOn: '2026-12-13T10:00:00.000Z', location: { city: 'İstanbul', country: 'Turkey', latitude: 41.0256, longitude: 28.9741 },
      images: { current: { icon: 'https://imgproxy.windy.com/i.jpg', thumbnail: 'https://imgproxy.windy.com/t.jpg', preview: 'https://imgproxy.windy.com/p.jpg' } },
      player: { day: 'https://webcams.windy.com/webcams/public/embed/player/1001/day', live: 'https://webcams.windy.com/webcams/public/embed/player/1001/live' }, urls: { detail: 'https://www.windy.com/webcams/1001' } },
    { webcamId: 1002, title: 'Bursa', status: 'active', location: { latitude: 40.19, longitude: 29.06 } },
    { webcamId: 1003, title: 'Kapalı', status: 'inactive', location: { latitude: 40, longitude: 29 } },
    { webcamId: 1004, title: 'Konumsuz', status: 'active' },
  ] };
  const a = kameralarAyristir(ornek);
  ok('Kamera: etkin ve konumlu kameralar ayrıştırılır', a.toplam === 3 && a.kameralar.length === 2 && a.kameralar[0].id === '1001');
  ok('Kamera: resim, oynatıcı, sayfa', a.kameralar[0].resim === 'https://imgproxy.windy.com/p.jpg' && !!a.kameralar[0].oynatici && a.kameralar[0].sayfa.endsWith('/1001'));
  ok('Kamera: canlı oynatıcı ayrı, zaman atlamalı ayrı', a.kameralar[0].canli === true && a.kameralar[0].canliOynatici === 'https://webcams.windy.com/webcams/stream/1001' && a.kameralar[0].oynatici!.endsWith('/day') && a.kameralar[1].canli === false);
  ok('Kamera: sayfa adresi yoksa Windy kamera sayfası', a.kameralar[1].sayfa === 'https://www.windy.com/webcams/1002' && a.kameralar[1].resim === null);
  const eski = process.env.WINDY_WEBCAMS_API_KEY;
  process.env.WINDY_WEBCAMS_API_KEY = 'test';
  let istek = '', baslik = '';
  const sahte = (async (u: string, i: RequestInit) => { istek = u; baslik = (i.headers as Record<string, string>)['x-windy-api-key']; return new Response(JSON.stringify(ornek), { status: 200 }); }) as unknown as typeof fetch;
  const k = await enYakinKamera(sahte, 41.0, 29.0);
  ok('Kamera: en yakını mesafeyle döner, anahtar başlıkta', k?.id === '1001' && k.km != null && k.km < 10 && baslik === 'test' && istek.includes('nearby=41.0000%2C29.0000%2C250'), istek);
  delete process.env.WINDY_WEBCAMS_API_KEY;
  let hata = '';
  await enYakinKamera(sahte, 41, 29).catch(e => { hata = (e as Error).message; });
  ok('Kamera: anahtar yoksa istek atılmaz', /tanımlı değil/.test(hata));
  if (eski) process.env.WINDY_WEBCAMS_API_KEY = eski;
}

// ---------------------------------------------------------------- YouTube canlı kamera yayınları (süzgeç ve yer adı)
{
  ok('YT: köy/meydan kamerası geçer', kameraYayini('Güce Meydan Canlı Yayın', 'Hasan Yayında') && kameraYayini('ORDU CANLI İZLE | 7/24 Altınordu Şehir Kamerası', 'GeziTivi'));
  ok('YT: haber kanalı, dizi, yabancı kamera elenir', !kameraYayini('NTV Canlı Yayın - Full HD İzle', 'NTV') && !kameraYayini('Çukur Canlı Yayın - 7/24 İzle', 'Çukur') && !kameraYayini('EarthCam Live: Dublin, Ireland', 'EarthCam') && !kameraYayini('Wildlife In The Forest - 24/7 LIVE', 'Nature Live Camera'));
  ok('YT: kanal adındaki TV havalimanı yayınını elemez', kameraYayini('iGA Istanbul Airport Live', 'Istanbul Airport TV'));
  ok('YT: başlık temizlenir', temizle('Bulancak &amp; Meydan 🔴 Canlı') === 'Bulancak & Meydan Canlı');
  const y = yerAdaylari('Alucra Merkez Canlı Yayın | Nurettin Canikli Meydanı');
  ok('YT: yer adayları başlıktan, kamera sözcükleri atılır', y[0] === 'Alucra' && !y.some(a => /canlı|yayın/i.test(a)), JSON.stringify(y));
  ok('YT: başlıktaki il bulunur, köy adı il sayılmaz', gecenIller('Pınarbeyli köyü Canlı Yayın (Tokat/Erbaa)').join() === 'tokat' && gecenIller('OSMANİYE KÖYÜ CANLI YAYIN').length === 0);
  ok('YT: gömme adresi çerezsiz ve sessiz başlar', ytGom('abc_123').startsWith('https://www.youtube-nocookie.com/embed/abc_123?autoplay=1&mute=1'));
}

console.log(`\n${n - fail}/${n} geçti`);
process.exit(fail ? 1 : 0);
