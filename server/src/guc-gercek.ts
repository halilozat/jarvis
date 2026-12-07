// Uzaktan Güç gerçek testi (bu Mac'te): ekranı kapatır, 5 sn bekler, açar ve masaüstündeki Jarvis sayfasının onayını
// bekler. TUR kez (varsayılan 5) tekrarlar; başarı sayısını ve ortalama süreyi yazar.
// Ön koşul: sunucu açık, Uzaktan güç açık, hedef cihazda (masaüstü) Jarvis sayfası açık.
//   npm run test:guc            (TUR=10 npm run test:guc)
import 'dotenv/config';

const API = `http://localhost:${process.env.PORT || 8787}`;
const TOKEN = process.env.ACCESS_TOKEN || '';
const baslik = { 'Content-Type': 'application/json', ...(TOKEN ? { 'x-jarvis-token': TOKEN } : {}) };
const TUR = Number(process.env.TUR || 5);
const bekle = (ms: number) => new Promise(r => setTimeout(r, ms));

// SSE'yi düz fetch ile oku (Node'da EventSource yok)
type Olay = { type: string; id?: string; durum?: string; sureMs?: number; neden?: string };
const dinleyiciler: ((o: Olay) => void)[] = [];
async function dinle() {
  const r = await fetch(`${API}/api/events?client=guc-test-${process.pid}&device=telefon&role=camera`, { headers: baslik });
  if (!r.ok || !r.body) throw new Error(`olay akışı açılamadı: HTTP ${r.status}`);
  const okuyucu = r.body.getReader(); const coz = new TextDecoder(); let tampon = '';
  (async () => {
    for (;;) {
      const { value, done } = await okuyucu.read();
      if (done) break;
      tampon += coz.decode(value, { stream: true });
      let i;
      while ((i = tampon.indexOf('\n\n')) >= 0) {
        const parca = tampon.slice(0, i); tampon = tampon.slice(i + 2);
        const veri = parca.split('\n').find(s => s.startsWith('data: '));
        if (veri) try { const o = JSON.parse(veri.slice(6)); dinleyiciler.forEach(f => f(o)); } catch { /* yok say */ }
      }
    }
  })();
}
const olayBekle = (kosul: (o: Olay) => boolean, ms: number) => new Promise<Olay | null>(ok => {
  const f = (o: Olay) => { if (kosul(o)) { temizle(); ok(o); } };
  const z = setTimeout(() => { temizle(); ok(null); }, ms);
  const temizle = () => { clearTimeout(z); const i = dinleyiciler.indexOf(f); if (i >= 0) dinleyiciler.splice(i, 1); };
  dinleyiciler.push(f);
});
const gonder = async (eylem: 'ac' | 'kapat') => {
  for (let deneme = 0; ; deneme++) {
    const r = await fetch(`${API}/api/guc`, { method: 'POST', headers: baslik, body: JSON.stringify({ eylem, kaynak: 'tablet' }) });
    const j: any = await r.json().catch(() => ({}));
    // Hız sınırı (dakikada 10): testin kendi sorunu, sunucunun değil → bekle, tekrar dene
    if (r.status === 429 && deneme < 8) { await bekle(8000); continue; }
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j.id as string;
  }
};

const durum: any = await fetch(`${API}/api/guc/durum`, { headers: baslik }).then(r => r.json());
console.log(`Kontrol: macOS ${durum.destekli ? '✓' : '✗'} · uzaktan güç ${durum.acik ? '✓' : '✗'} · uyku engeli ${durum.uykuEngeli ? '✓' : '✗'} · kapak ${durum.kapakKapali ? '✗ kapalı' : '✓ açık'} · ekran koruyucu ${durum.ekranKoruyucuSn === 0 ? '✓ hiçbir zaman' : `⚠ ${durum.ekranKoruyucuSn ?? 'varsayılan'} sn`} · hedef (${durum.hedef}) ${durum.hedefBagli ? '✓ bağlı' : '✗ bağlı değil'}`);
if (!durum.destekli || !durum.acik || !durum.hedefBagli) { console.error('Ön koşullar sağlanmadı; test durdu.'); process.exit(1); }
await dinle();
await bekle(500);

const sureler: number[] = [];
for (let t = 1; t <= TUR; t++) {
  try {
    await gonder('kapat');
    const k = await olayBekle(o => o.type === 'guc-durum' && (o.durum === 'kapatildi' || o.durum === 'hata'), 4000);
    if (k?.durum !== 'kapatildi') { console.log(`tur ${t}: ✗ kapatılamadı (${k?.neden ?? 'zaman aşımı'})`); await bekle(5000); continue; }
    await bekle(5000);
    const t0 = Date.now();
    const id = await gonder('ac');
    const a = await olayBekle(o => o.type === 'guc-durum' && o.id === id && (o.durum === 'acildi' || o.durum === 'yanit-yok' || o.durum === 'hata'), 6000);
    if (a?.durum === 'acildi') { const ms = a.sureMs ?? Date.now() - t0; sureler.push(ms); console.log(`tur ${t}: ✓ açıldı ${(ms / 1000).toFixed(2)} sn`); }
    else console.log(`tur ${t}: ✗ ${a?.durum ?? 'zaman aşımı'}${a?.neden ? ` · ${a.neden}` : ''}`);
  } catch (e) {
    console.log(`tur ${t}: ✗ ${(e as Error).message}`);
  }
  await bekle(3000);
}
const ort = sureler.length ? sureler.reduce((a, b) => a + b, 0) / sureler.length : NaN;
console.log(`\nSonuç: ${sureler.length}/${TUR} başarılı · ortalama ${Number.isFinite(ort) ? (ort / 1000).toFixed(2) + ' sn' : '—'} · en uzun ${sureler.length ? (Math.max(...sureler) / 1000).toFixed(2) + ' sn' : '—'}`);
process.exit(sureler.length === TUR ? 0 : 1);
