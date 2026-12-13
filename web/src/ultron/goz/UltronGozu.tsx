// Ultron Paketi · B: Ultron'un Gözü — Karargâh arayüzü. Gerçek veriyle beslenen canlı dünya izleme aracı. Rakamlar sunucudaki
// katman servislerinden gelir; Ultron yalnızca bu rakamları seslendirir (uydurma sayı yok; kaynak yoksa "VERİ YOK").
// Yatay: üstte canlı sayaçlar, solda lens/katman/görünüm, ortada küre, sağda olay akışı ve dosya kartı, altta başlık bandı.
// Dikey (9:16, ?ui=dikey ya da V): üstte 3–4 büyük sayaç, ortada küre, altta tek odak (alarm / dosya / geçiş / ajan / son olaylar).
// Hedefler yalnızca nesne ve olaylar: uçak, uydu, deprem, yangın. Kişi arama ya da takip yok.
// Kısayollar: ⌘K komut paleti · V dikey · L temiz kayıt · 1–4 görünüm · U uydu görüntüsü · G kamera duvarı · K kokpit · Esc kilidi bırak / kapat.
import { metric } from '../../lib/api';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { voice } from '../../lib/speech';
import { gozArastir, gozAyar, gozKameraDuvar, gozKameraId, gozKameraYakin, gozKatmanlar, gozNobet, gozSor, gozUcak, gozUydular, gozYer, konusYolu, sesCoz, type DepremAlarmi, type Gecis, type GozVeri, type NobetDurumu, type NobetOlayi, type SorCevap, type UcakHedefi, type Kamera } from '../api';
import { KameraDuvari, KokpitHud, SinyalAlarmi, UyanisPerdesi, type Sinyal } from './Sahneler';
import { UltronMuzik } from './muzik';
import { SnapDetector, ekKare, startClapListener, type ClapListener } from '../../lib/clap';
import { kirp, replik, sinirlayici, yankiKur } from '../ses';
import { GozKuresi, GORSEL_KATMANLAR, type Filtre, type GorselKatman, type Nesne } from './kure';
import { SATIRLAR } from './satirlar';
import { efekt } from './efekt';
import { KameraPenceresi, kameraDurumu, TaramaPaneli, type KameraDurum, type TaramaIstegi } from './Tarama';
import {
  analistKomutu, bantBasliklari, depremDosyasi, dikeyOdak, dikeySayaclar, dosyaGecerli, guvenliCumle, koordinat, LENSLER, lensKatmanlari, olayAkisi,
  SAYACLAR, sayacDegeri, ucakDosyasi, uyduDosyasi, yanginDosyasi, YERLER, type DepremKaydi, type Dosya, type Lens, type Olay,
} from './karargah';
import { AjanKarti, AlarmKarti, AltBant, Daktilo, DosyaKarti, GecisKarti, KaynaklarPaneli, KomutPaleti, OlayAkisi, Saatler, SayacKutusu, SolPanel, type Ajan, type PaletOgesi } from './KarargahArayuz';
import '../ultron.css';
import './goz.css';

const KATMAN_ADI: Record<string, GorselKatman> = { ucus: 'ucus', deprem: 'deprem', yangin: 'yangin', uydu: 'uydu', haber: 'haber', siber: 'siber', hava: 'hava', askeri: 'askeri', kamera: 'kamera' };
const BILINMIYOR = 'Bunu göremiyorum. Başının üstündeki uçakları, Uzay İstasyonu geçişini, casus uçaklarını, depremleri, uyduları, yangınları ya da haberleri sor.';
const FILTRE_SOZ: Record<Filtre, string> = { normal: 'Normal görüş.', termal: 'Termal görüş.', gece: 'Gece görüşü.', crt: 'Tüplü ekran.' };
const tr = (x: number) => x.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
const saatTR = (ms: number) => new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, d1 = (b.lat - a.lat) * r, d2 = (b.lon - a.lon) * r;
  const x = Math.sin(d1 / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(d2 / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}
const sade = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');

type Kilit =
  | { tur: 'ucak'; hedef: UcakHedefi; no: number; kayip: boolean }
  | { tur: 'iss'; no: number }
  | { tur: 'uydu'; ad: string; no: number }
  | { tur: 'deprem'; d: DepremKaydi; kaynak: string; no: number }
  | { tur: 'yangin'; f: { lat: number; lon: number; frp: number }; no: number }
  | { tur: 'kamera'; c: { id: string; ad: string; lat: number; lon: number }; no: number };
interface Sahne { w: number; h: number; d: boolean }

/** Sahne boyutu: yatayda tam pencere; dikeyde (yatay ekranda) ortada 9:16 kutu, telefonda tam ekran */
function sahneOlc(zorla: boolean | null): Sahne {
  const W = window.innerWidth, H = window.innerHeight;
  const d = zorla ?? H > W * 1.05;
  if (d && W / H > 9 / 16) return { w: Math.round((H * 9) / 16), h: H, d };
  return { w: W, h: H, d };
}
/** Açılış töreni (alkış + şıklatma). ?giris=0 kapatır; Savaş Modu'ndan geçişte zaten kendi sahnesi var. */
const girisAcik = () => new URLSearchParams(window.location.search).get('giris') !== '0';
const UYANIS_ASAMA = 5; // 1 göz · 2 küre büyür · 3 üst şerit · 4 sol panel · 5 sağ panel + selam
const ilkDikey = (): boolean | null => (new URLSearchParams(window.location.search).get('ui') === 'dikey' ? true : null);

export default function UltronGozu({ gecis, komutla = false, girdi, nobetGirdi, cihaz, onKapat, onMic, dinliyor }: {
  gecis: boolean; /** Sözle açıldı ("Ultron, gözlerini aç"): göz alkış beklemeden açılır */ komutla?: boolean; girdi: MutableRefObject<((t: string) => void) | null>; nobetGirdi?: MutableRefObject<((e: NobetOlayi) => void) | null>;
  cihaz?: string; onKapat(): void; onMic(): void; dinliyor: boolean;
}) {
  const sahneRef = useRef<HTMLDivElement>(null);
  const tuvalRef = useRef<HTMLCanvasElement>(null);
  const etiketRef = useRef<HTMLDivElement>(null);
  const reaktorRef = useRef<HTMLDivElement>(null);
  const nisanRef = useRef<HTMLDivElement>(null);
  const irtifaRef = useRef<HTMLDivElement>(null);
  const kureRef = useRef<GozKuresi | null>(null);
  const zamanRef = useRef(0);
  const seviyeRef = useRef(0);
  const sesRef = useRef<{ dur(): void } | null>(null);
  const uyduRef = useRef<[string, string, string][] | null>(null);
  const [dikeyZorla, setDikeyZorla] = useState<boolean | null>(ilkDikey);
  const [sahne, setSahne] = useState<Sahne>(() => sahneOlc(ilkDikey()));
  const sahneBoyut = useRef(sahne);
  const [veri, setVeri] = useState<GozVeri | null>(null);
  const [konusma, setKonusma] = useState<{ metin: string; kaynak?: string } | null>(null);
  const [acik, setAcik] = useState<Record<GorselKatman, boolean>>(() => Object.fromEntries(GORSEL_KATMANLAR.map(k => [k, true])) as Record<GorselKatman, boolean>);
  const [lens, setLens] = useState<Lens>('dunya');
  const [yaz, setYaz] = useState('');
  const [konum, setKonum] = useState<{ lat: number; lon: number } | null>(null);
  const [kapaniyor, setKapaniyor] = useState(false);
  const [kilit, setKilit] = useState<Kilit | null>(null);
  const [tarama, setTarama] = useState<TaramaIstegi | null>(null);
  const [kamera, setKamera] = useState<KameraDurum | null>(null);
  const [kameraVar, setKameraVar] = useState(false);
  const [sessiz, setSessiz] = useState(false);
  const [taramaBitmeyen, setTaramaBitmeyen] = useState<number | null>(null);
  useEffect(() => {
    if (!tarama) { setTaramaBitmeyen(null); return; }
    setTaramaBitmeyen(tarama.no);
    const id = window.setTimeout(() => setTaramaBitmeyen(x => (x === tarama.no ? null : x)), 900 + tarama.satirlar.length * 330);
    return () => clearTimeout(id);
  }, [tarama]);
  const [gecisKarti, setGecisKarti] = useState<Gecis | null>(null);
  const [alarm, setAlarm] = useState<(DepremAlarmi & { no: number }) | null>(null);
  const [filtre, setFiltre] = useState<Filtre>('normal');
  const [nobet, setNobet] = useState<NobetDurumu | null>(null);
  const [temiz, setTemiz] = useState(false);
  const [palet, setPalet] = useState(false);
  const [kaynaklar, setKaynaklar] = useState(false);
  const [ajan, setAjan] = useState<Ajan | null>(null);
  const [ajanUrl, setAjanUrl] = useState<string | null>(null);
  const [duvar, setDuvar] = useState<{ durum: 'yukleniyor' | 'tamam' | 'yok' | 'anahtar' | 'hata'; kameralar: Kamera[] } | null>(null);
  const [sinyal, setSinyal] = useState<Sinyal | null>(null);
  const sinyalSonra = useRef<(() => void) | null>(null);
  const [kokpit, setKokpit] = useState(false);
  const [goruntuAcik, setGoruntuAcik] = useState(true);
  const konumRef = useRef(konum);
  konumRef.current = konum;
  const veriRef = useRef(veri);
  veriRef.current = veri;
  const kilitNo = useRef(0);
  // Uyanış: 0 karanlık · 1 göz · 2 küre · 3 katmanlar · null bitti. Küre açılışı (acilis) aşamalara bağlı ilerler.
  const torenIlk = useRef(!gecis && girisAcik()).current;
  const [uyanis, setUyanis] = useState<number | null>(torenIlk ? 0 : null);
  const [uyandi, setUyandi] = useState(false);
  const [gozDal, setGozDal] = useState(false);
  const [vurus, setVurus] = useState(0);
  const acilisR = useRef<{ bas: number | null; tavan: number }>({ bas: torenIlk ? null : 0, tavan: torenIlk ? 1.3 : Infinity });
  const uyanisIlerle = useRef<(neden: string) => void>(() => {});
  const muzikRef = useRef<UltronMuzik | null>(null);
  const konusBitis = useRef(0);

  // Sahne ölçüsü: pencere değişince ya da V ile dikey/yatay geçince
  useLayoutEffect(() => {
    const f = () => { const s = sahneOlc(dikeyZorla); sahneBoyut.current = s; setSahne(s); kureRef.current?.boyut(s.w, s.h); };
    f();
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, [dikeyZorla]);

  // Küre ve kare döngüsü (React yeniden çizimi yok: etiketler ve nişangâh doğrudan DOM'da)
  useEffect(() => {
    const c = tuvalRef.current!;
    const k = new GozKuresi(c);
    kureRef.current = k;
    if (uyduRef.current) k.uyduBulutu(uyduRef.current);
    if (veriRef.current) k.veri(veriRef.current);
    k.boyut(sahneBoyut.current.w, sahneBoyut.current.h);
    const t0 = performance.now();
    let raf = 0;
    const havuz: HTMLDivElement[] = [];
    let say = 0;
    const kare = () => {
      const t = (performance.now() - t0) / 1000;
      zamanRef.current = t;
      const { w, h } = sahneBoyut.current;
      const ac = acilisR.current;
      k.render(t, { acilis: gecis ? null : ac.bas == null ? 0 : Math.min(t - ac.bas, ac.tavan), w, h });
      muzikRef.current?.konusma(performance.now() < konusBitis.current);
      const kutu = etiketRef.current;
      if (kutu) {
        k.ekranEtiketleri.forEach((e, i) => {
          let d = havuz[i];
          if (!d) { d = document.createElement('div'); havuz.push(d); kutu.appendChild(d); }
          const sinif = `ug-etiket ${e.tur}`;
          if (d.className !== sinif) d.className = sinif;
          if (d.textContent !== e.metin) d.textContent = e.metin;
          d.style.transform = `translate(${e.x.toFixed(1)}px, ${e.y.toFixed(1)}px)`;
          if (d.style.display) d.style.display = '';
        });
        for (let i = k.ekranEtiketleri.length; i < havuz.length; i++) if (havuz[i].style.display !== 'none') havuz[i].style.display = 'none';
      }
      const n = nisanRef.current;
      if (n) {
        const e = k.hedefEkran;
        if (e && e.gor) { n.style.transform = `translate(${e.x.toFixed(1)}px, ${e.y.toFixed(1)}px)`; n.style.opacity = '1'; }
        else n.style.opacity = '0';
      }
      if (reaktorRef.current) reaktorRef.current.style.setProperty('--sv', seviyeRef.current.toFixed(3));
      // İrtifa ve görüntü göstergesi (6 karede bir)
      const ir = irtifaRef.current;
      if (ir && ++say % 6 === 0) {
        const a = k.anlik, km = a.irtifaKm;
        const irt = km >= 100 ? `${Math.round(km).toLocaleString('tr-TR')} KM` : `${km.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} KM`;
        const coz = a.mpp >= 1000 ? `${Math.round(a.mpp / 1000).toLocaleString('tr-TR')} KM` : `${Math.max(30, Math.round(a.mpp))} M`;
        const yuk = a.landsat && k.karoYukleniyor;
        const m = `İRT ${irt} · ${Math.abs(a.lat).toFixed(2)}°${a.lat >= 0 ? 'K' : 'G'} ${Math.abs(a.lon).toFixed(2)}°${a.lon >= 0 ? 'D' : 'B'} · ÇÖZ ${coz}${yuk ? ' · ◌ GÖRÜNTÜ İYİLEŞTİRİLİYOR' : ''}`;
        const g = a.goruntu ? (a.landsat ? 'GÖRÜNTÜ · NASA GIBS · LANDSAT 2000' : 'GÖRÜNTÜ · NASA GIBS · BLUE MARBLE') : '';
        if (ir.dataset.m !== m + g) { ir.dataset.m = m + g; ir.innerHTML = `<b>${m}</b>${g ? `<small>${g}</small>` : ''}`; ir.classList.toggle('yuk', !!yuk); }
      }
      raf = requestAnimationFrame(kare);
    };
    raf = requestAnimationFrame(kare);
    return () => { cancelAnimationFrame(raf); k.dispose(); kureRef.current = null; };
  }, [gecis]);

  // Veri: açılışta ve 30 sn'de bir. Yeni deprem (Türkiye, M ≥ 3, son 15 dk) → alarm.
  const gorulenDeprem = useRef<Set<string> | null>(null);
  useEffect(() => {
    let canli = true;
    const al = () => gozKatmanlar().then(v => {
      if (!canli) return;
      setVeri(v); kureRef.current?.veri(v);
      const liste = (v.katmanlar.deprem_tr?.durum !== 'yok' ? v.katmanlar.deprem_tr?.items ?? [] : []) as DepremKaydi[];
      if (!gorulenDeprem.current) { gorulenDeprem.current = new Set(liste.map(d => d.id)); return; }
      const yeni = liste.filter(d => !gorulenDeprem.current!.has(d.id));
      for (const d of yeni) gorulenDeprem.current.add(d.id);
      const buyuk = yeni.filter(d => d.tr !== false && d.mag >= 3 && Date.now() - d.t < 15 * 60_000).sort((a, b) => b.mag - a.mag)[0];
      if (buyuk) {
        const ev = konumRef.current ?? v.ev;
        alarmGoster({ lat: buyuk.lat, lon: buyuk.lon, mag: buyuk.mag, yer: buyuk.yer, t: buyuk.t, derinlik: buyuk.derinlik, km: ev ? Math.round(km(ev, buyuk)) : null });
        void konus(`Yeni deprem. ${buyuk.yer}. Büyüklüğü ${tr(Math.round(buyuk.mag * 10) / 10)}.${ev ? ` ${ev === v.ev && v.ev ? v.ev.ad + ' şehrine' : 'Sana'} ${tr(Math.round(km(ev, buyuk)))} kilometre uzakta.` : ''}`);
      }
    }).catch(() => {});
    void al();
    const id = setInterval(al, 30_000);
    gozUydular().then(k => { if (!canli) return; uyduRef.current = k.ornek; kureRef.current?.uyduBulutu(k.ornek); }).catch(() => {});
    gozNobet().then(n => canli && setNobet(n)).catch(() => {});
    gozAyar().then(a => { if (canli) { setAjanUrl(a.ajanUrl); setKameraVar(!!a.kamera); } }).catch(() => {});
    return () => { canli = false; clearInterval(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Kilitli uçak: 8 sn'de bir sunucudan son konum (arada ölü hesapla akar)
  const kilitHex = kilit?.tur === 'ucak' ? kilit.hedef.hex : null;
  useEffect(() => {
    if (!kilitHex) return;
    let canli = true, kayip = 0;
    const id = setInterval(async () => {
      const r = await gozUcak(kilitHex, konumRef.current).catch(() => null);
      if (!canli || !r) return;
      if (!r.hedef) { if (++kayip >= 3) setKilit(k => (k?.tur === 'ucak' && k.hedef.hex === kilitHex ? { ...k, kayip: true } : k)); return; }
      kayip = 0;
      const h = r.hedef;
      kureRef.current?.hedefGuncelle({ lat: h.lat, lon: h.lon, irtifa: h.irtifa, hiz: h.hiz, yon: h.yon, t: h.t, rota: h.kart.rota ? { kalkis: h.kart.rota.kalkis, varis: h.kart.rota.varis } : null });
      setKilit(k => (k?.tur === 'ucak' && k.hedef.hex === kilitHex ? { ...k, hedef: h, kayip: false } : k));
    }, 8000);
    return () => { canli = false; clearInterval(id); };
  }, [kilitHex]);

  /** Ultron konuşur: sunucu sesi (Ultron'un sesi) + metal/yankı; ses seviyesi reaktörü atar. Ses yoksa yalnızca yazı. */
  const konus = async (metin: string, kaynak?: string) => {
    sesRef.current?.dur();
    setKonusma({ metin, kaynak });
    voice.unlock();
    const ctx = voice.context;
    if (!ctx) return;
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    const b = await sesCoz(ctx, konusYolu(metin)).catch(() => null);
    if (!b) return;
    const k = kirp(b);
    const an = ctx.createAnalyser(); an.fftSize = 512;
    const g = ctx.createGain(); g.connect(an); an.connect(ctx.destination);
    const sn = sinirlayici(ctx); sn.connect(g);
    const y = yankiKur(ctx, sn);
    const t = ctx.currentTime + 0.05;
    replik(ctx, { id: 'goz', kim: 'ultron', ton: 'sakin', metin, vurus: 0, bas: 0, sure: k.sure }, k, t, sn, y);
    const buf = new Float32Array(an.fftSize);
    let canli = true;
    const olc = () => { if (!canli) return; an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; seviyeRef.current = Math.min(1, Math.sqrt(s / buf.length) * 6); requestAnimationFrame(olc); };
    olc();
    sesRef.current = { dur: () => { canli = false; seviyeRef.current = 0; try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); setTimeout(() => g.disconnect(), 200); } catch { /* */ } } };
    konusBitis.current = performance.now() + (k.sure / 0.93 + 0.3) * 1000;
    setTimeout(() => { if (sesRef.current) { canli = false; seviyeRef.current = 0; } }, (k.sure / 0.93 + 0.5) * 1000);
  };

  // Açılış: yalnızca selam ("Selam. Tüm dünyayı görüyorum."). Bilgi yalnızca sorulunca ya da tıklanınca gelir.
  const soruldu = useRef(false);
  const selamVer = () => { gozSor('', { kaynak: cihaz, selam: true }).then(c => { if (c.metin && !soruldu.current) void konus(c.metin); }).catch(() => {}); };
  useEffect(() => {
    if (torenIlk) return; // törenle açılışta selam finalden sonra
    const id = setTimeout(selamVer, gecis ? 600 : 1200);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const uyanisAsamaRef = useRef<number | null>(uyanis);
  uyanisAsamaRef.current = uyanis;
  // Arka plan müziği: törenle açılışta karanlıkta başlar, yoksa doğrudan kısık döngü. Kapanınca söner.
  useEffect(() => {
    let olu = false;
    void voice.hazirla().then(ctx => {
      if (olu || !ctx) return;
      const m = new UltronMuzik(ctx);
      m.basla(torenIlk && uyanisAsamaRef.current != null);
      if (uyanisAsamaRef.current) m.asama(uyanisAsamaRef.current);
      m.sustur(efekt.kapali);
      muzikRef.current = m;
    });
    return () => { olu = true; muzikRef.current?.dur(); muzikRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tören: alkış (tek, doğrulanmış) ya da şıklatma bir aşama ilerletir. Duyulmazsa kendisi geçer; Boşluk/Enter/→ ya da
  // dokunma da geçirir, Esc atlar. Mikrofon yalnızca tören boyunca açık; Ultron konuşurken analiz yok.
  useEffect(() => {
    if (!torenIlk) return;
    // Duyulmayan vuruşta takılı kalmasın diye uzun bir emniyet süresi; kısa olunca yavaş şıklatmada araya girip aşama atlatıyordu
    const ARA_MS = 350, OTO = 10_000, DAL_MS = 1500;
    let asama = 0, son = 0, bitti = false, oto = 0, dalZ = 0, dalindi = false;
    let dinleyici: ClapListener | null = null;
    const t0 = performance.now();
    kureRef.current?.acilisUzakligi(3.4, 0); // küre uzakta, küçük başlar
    const temizle = () => {
      clearTimeout(oto); clearTimeout(dalZ);
      ekKare.f = null;
      dinleyici?.stop(); dinleyici = null;
      window.removeEventListener('keydown', tus, true);
    };
    const kureAc = (tavanKaldir: boolean) => {
      const a = acilisR.current, t = zamanRef.current;
      if (a.bas == null) a.bas = t;
      if (tavanKaldir && a.tavan !== Infinity) { a.bas = t - Math.min(1.3, t - a.bas); a.tavan = Infinity; }
    };
    /** Göz ekrana dalar: perde kalkar, uzakta küçük küre görünür (katmanlar henüz kapalı) */
    const dal = () => { if (dalindi) return; dalindi = true; clearTimeout(dalZ); setGozDal(true); kureAc(false); };
    /** Küre büyüyerek gelir, katmanlar sırayla yanar */
    const buyut = (sure: number) => { dal(); kureAc(true); kureRef.current?.acilisUzakligi(1, zamanRef.current, sure); };
    const bitir = (neden: string) => {
      if (bitti) return;
      bitti = true;
      temizle();
      console.info(`[göz] uyanış bitti · ${neden} · ${Math.round(performance.now() - t0)} ms`);
      if (asama < 2) buyut(1.4);
      setUyanis(null);
      setUyandi(true);
      setTimeout(() => setUyandi(false), 2400);
      muzikRef.current?.final();
      setTimeout(selamVer, 1100);
    };
    const ilerle = (neden: string) => {
      if (bitti) return;
      const simdi = performance.now();
      if (simdi - son < ARA_MS) return; // aynı vuruşun yankısı / iki algılayıcının ikisi birden
      son = simdi;
      asama++;
      console.info(`[göz] uyanış ${asama} · ${neden} · ${Math.round(simdi - t0)} ms`);
      if (neden !== 'otomatik' && neden !== 'komut') setVurus(v => v + 1);
      clearTimeout(oto);
      if (asama >= UYANIS_ASAMA) { bitir(neden); return; }
      setUyanis(asama);
      muzikRef.current?.asama(asama);
      if (asama === 1) dalZ = window.setTimeout(dal, DAL_MS);
      if (asama === 2) buyut(2.4);
      oto = window.setTimeout(() => ilerle('otomatik'), OTO);
    };
    uyanisIlerle.current = ilerle;
    const tus = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); bitir('atlandı'); return; }
      if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopImmediatePropagation(); ilerle('tuş'); }
    };
    window.addEventListener('keydown', tus, true);
    // Sözle açıldıysa ("gözlerini aç") göz hemen açılır; değilse ilk alkışı bekler
    oto = window.setTimeout(() => ilerle(komutla ? 'komut' : 'otomatik'), komutla ? 250 : OTO);
    // Mikrofon: tek alkış (alkış algılayıcısı) + şıklatma (tiz bantta ani patlama). Müzik 1,5 kHz'in altında kalır.
    void voice.hazirla().then(ctx => {
      if (bitti) return;
      if (!ctx || ctx.state !== 'running') { console.warn('[göz] ses bağlamı çalışmıyor: alkış/şıklatma dinlenemiyor (ekrana bir kez dokunun); tören tuşla ya da kendiliğinden ilerler'); return; }
      // İlk 2 sn algılayıcılar odanın ses seviyesini öğrenir; bu arada gelen vuruş sayılmaz (yoksa ortam gürültüsü şıklatma sanılıyor)
      let hazir = Infinity;
      const mikrofondan = (neden: string, adayT = performance.now() - 100) => {
        const simdi = performance.now();
        if (simdi < hazir) { console.info(`[göz] ${neden} sayılmadı (alışma)`); metric('göz şıklatma', 0, `${neden} sayılmadı: alışma`); return; }
        // Aşama değişiminin "braam"ı odada çınlarken gelen vuruş sayılmaz (aynı vuruşun yankısı da buraya düşer)
        if (adayT - son < 500) { console.info(`[göz] ${neden} sayılmadı (geçiş vuruşu)`); metric('göz şıklatma', 0, `${neden} sayılmadı: geçiş vuruşu`); return; }
        if (muzikRef.current?.vurusYakin(simdi - adayT)) { console.info(`[göz] ${neden} sayılmadı (müziğin kendi vuruşu)`); metric('göz şıklatma', 0, `${neden} sayılmadı: müzik vuruşu`); return; }
        ilerle(neden);
      };
      // Uzaktan şıklatma da duyulsun: eşik düşük (k 4); müziğin kendi vuruşları ayrıca eleniyor (vurusYakin). Adaylar sunucu loguna düşer (tanı).
      const siklatma = new SnapDetector(t => mikrofondan('şıklatma', t), { k: 4, onAday: b => { console.debug(`[göz] aday ${b}`); metric('göz şıklatma adayı', 0, b); } });
      ekKare.f = fr => siklatma.process(fr);
      startClapListener(ctx, { sens: 3.5 }, { onClap: () => mikrofondan('alkış') }, () => performance.now() < konusBitis.current)
        .then(l => { if (bitti) l.stop(); else { dinleyici = l; hazir = performance.now() + 1500; console.info('[göz] mikrofon açık: alkış ve şıklatma dinleniyor'); } })
        .catch(err => console.warn('[göz] mikrofon açılamadı; tören tuşla ya da kendiliğinden ilerler', err));
    });
    return () => { bitti = true; temizle(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const katmanAyarla = (ad: GorselKatman, deger: boolean) => { kureRef.current?.gorunur(ad, deger); setAcik(a => ({ ...a, [ad]: deger })); };
  const kapat = () => {
    if (kapaniyor) return;
    sesRef.current?.dur();
    muzikRef.current?.dur(0.7);
    setKapaniyor(true); // kısa mavi geri dönüş
    setTimeout(onKapat, 900);
  };

  // ---------------------------------------------------------------- Kilit ve dosya kartları
  const yeniNo = () => ++kilitNo.current;
  /** Ajan tarama sahnesi: yalnızca gerçekten yapılan sorguların satırları */
  const taramaBaslat = (no: number, etiket: string, lat: number | null, lon: number | null, satirlar: string[]) => {
    setTarama({ no, etiket, lat, lon, satirlar: [...satirlar, lat != null ? 'UYDU GÖRÜNTÜSÜ · NASA GIBS' : 'YÖRÜNGE ÇİZİLDİ', 'DOSYA AÇILDI'] });
  };
  const ucakKilitle = (h: UcakHedefi) => {
    const k = kureRef.current;
    if (!k) return;
    if (!acik.ucus && !acik.askeri) katmanAyarla('ucus', true);
    k.kilitle({ tur: 'ucak', hex: h.hex, lat: h.lat, lon: h.lon, irtifa: h.irtifa, hiz: h.hiz, yon: h.yon, t: h.t, rota: h.kart.rota ? { kalkis: h.kart.rota.kalkis, varis: h.kart.rota.varis } : null }, zamanRef.current);
    const no = yeniNo();
    setKilit({ tur: 'ucak', hedef: h, no, kayip: false });
    setKokpit(false);
    setKamera(null);
    taramaBaslat(no, h.kart.kod || h.hex.toUpperCase(), h.lat, h.lon, [`HEDEF YAKALANDI · ${h.kart.kod || h.hex.toUpperCase()}`, `ICAO24 ${h.hex.toUpperCase()} ÇÖZÜLDÜ`, ...(h.kaynak ?? []).slice(0, 3).map((k, i) => `${i ? 'ÇAPRAZ DOĞRULAMA' : 'KAYNAK SORGUSU'} · ${k}`)]);
    setGecisKarti(null);
  };
  const issKilitle = () => {
    const k = kureRef.current;
    if (!k) return;
    if (!acik.uydu) katmanAyarla('uydu', true);
    k.kilitle({ tur: 'iss', lat: 0, lon: 0, irtifa: null, hiz: null, yon: null, t: Date.now() }, zamanRef.current);
    const no = yeniNo();
    setKilit({ tur: 'iss', no });
    setKamera(null);
    taramaBaslat(no, 'ISS', null, null, ['HEDEF YAKALANDI · ISS (ZARYA)', 'YÖRÜNGE ÇÖZÜLÜYOR · SGP4', 'KAYNAK SORGUSU · CelesTrak TLE']);
  };
  const uyduKilitle = (ad: string) => {
    if (ad.startsWith('ISS')) { issKilitle(); return; }
    kureRef.current?.kilitle({ tur: 'uydu', ad, lat: 0, lon: 0, irtifa: null, hiz: null, yon: null, t: Date.now() }, zamanRef.current);
    const no = yeniNo();
    setKilit({ tur: 'uydu', ad, no });
    setKamera(null);
    taramaBaslat(no, ad, null, null, [`HEDEF YAKALANDI · ${ad}`, 'YÖRÜNGE ÇÖZÜLÜYOR · SGP4', 'KAYNAK SORGUSU · CelesTrak TLE']);
    setGecisKarti(null);
  };
  const noktaKilitle = (lat: number, lon: number) => kureRef.current?.kilitle({ tur: 'nokta', lat, lon, irtifa: null, hiz: null, yon: null, t: Date.now() }, zamanRef.current);
  const depremKilitle = (d: DepremKaydi, kaynak: string) => {
    sonDeprem.current = { yer: d.yer, lat: d.lat, lon: d.lon, mag: d.mag, t: d.t, derinlik: d.derinlik };
    noktaKilitle(d.lat, d.lon); const no = yeniNo(); setKilit({ tur: 'deprem', d, kaynak, no }); setGecisKarti(null); setKamera(null);
    taramaBaslat(no, `M${tr(Math.round(d.mag * 10) / 10)}`, d.lat, d.lon, [`SİSMİK OLAY · M${tr(Math.round(d.mag * 10) / 10)}`, `KAYNAK SORGUSU · ${kaynak}`, 'MERKEZ ÜSSÜ ÇÖZÜLDÜ']);
  };
  const yanginKilitle = (f: { lat: number; lon: number; frp: number }) => {
    noktaKilitle(f.lat, f.lon); const no = yeniNo(); setKilit({ tur: 'yangin', f, no }); setGecisKarti(null); setKamera(null);
    taramaBaslat(no, 'TERMAL İZ', f.lat, f.lon, ['TERMAL İZ YAKALANDI', 'KAYNAK SORGUSU · NASA FIRMS', ...(f.frp ? [`IŞINIM GÜCÜ · ${tr(Math.round(f.frp))} MW`] : [])]);
  };
  /** Kamera: tıklanan noktadaki kamera ya da bir hedefe en yakın kamera; görüntü her açılışta taze istenir */
  const kameraAc = async (yer: { lat: number; lon: number } | null, id?: string, kilitsiz = false) => {
    setKamera({ durum: 'yukleniyor' });
    const c = id ? await gozKameraId(id, null).catch(() => null) : yer ? await gozKameraYakin(yer.lat, yer.lon).catch(() => null) : null;
    const d = kameraDurumu(c);
    if (kilitsiz && d.durum === 'tamam') {
      // Kilitli hedef yokken: bulunan kameraya kilitlen (pencere kamera kartında açılır)
      const k = d.k; noktaKilitle(k.lat, k.lon); const no = yeniNo();
      setKilit({ tur: 'kamera', c: { id: k.id, ad: k.ad, lat: k.lat, lon: k.lon }, no }); setGecisKarti(null);
      setTarama({ no, etiket: 'KAMERA', lat: k.lat, lon: k.lon, satirlar: [k.kaynak === 'youtube' ? 'CANLI YAYIN · YouTube' : 'KAMERA AĞI · Windy Webcams', `KAMERA ${k.id.replace(/^yt-/, '')} SEÇİLDİ`, 'GÖRÜNTÜ AKIŞI İSTENİYOR'] });
    }
    setKamera(d);
    if (d.durum === 'tamam') void konus(`${d.k.canliOynatici ? 'Canlı görüntü' : 'Kamera'} bağlandı. ${(d.k.sehir ?? d.k.ad).split(',')[0]}.${d.k.km != null && d.k.km >= 1 && !id ? ` Hedefe ${tr(Math.round(d.k.km))} kilometre.` : ''}`);
    else if (d.durum === 'anahtar') void konus('Kamera ağı bağlı değil.');
    else if (d.durum === 'yok') void konus('Yakında açık kamera yok.');
    else void konus('Kamera ağına ulaşamadım.');
  };
  const kameraKilitle = (c: { id: string; ad: string; lat: number; lon: number }) => {
    noktaKilitle(c.lat, c.lon); const no = yeniNo(); setKilit({ tur: 'kamera', c, no }); setGecisKarti(null);
    setTarama({ no, etiket: 'KAMERA', lat: c.lat, lon: c.lon, satirlar: [c.id.startsWith('yt-') ? 'CANLI YAYIN · YouTube' : 'KAMERA AĞI · Windy Webcams', `KAMERA ${c.id.replace(/^yt-/, '')} SEÇİLDİ`, 'GÖRÜNTÜ AKIŞI İSTENİYOR'] });
    void kameraAc({ lat: c.lat, lon: c.lon }, c.id);
  };
  const kilitBirak = () => { kureRef.current?.kilitle(null, zamanRef.current); setKilit(null); setTarama(null); setKamera(null); setKokpit(false); };
  const hexKilitle = async (hex: string, sessiz = false) => {
    const r = await gozUcak(hex, konumRef.current).catch(() => null);
    if (!r?.hedef) { if (!sessiz) void konus('Hedefin sinyali kayboldu.'); return; }
    ucakKilitle(r.hedef);
    if (!sessiz) void konus(r.hedef.soz);
  };
  const alarmGoster = (a: DepremAlarmi) => {
    sonDeprem.current = { yer: a.yer, lat: a.lat, lon: a.lon, mag: a.mag, t: a.t, derinlik: a.derinlik };
    kureRef.current?.depremAlarmi(a.lat, a.lon, a.mag, zamanRef.current);
    if (!kilit) kureRef.current?.odakla(a.lat, a.lon, 3.2, zamanRef.current);
    const no = Date.now();
    efekt.alarm();
    setAlarm({ ...a, no });
    setTimeout(() => setAlarm(x => (x?.no === no ? null : x)), 14_000);
  };
  const filtreAyarla = (m: Filtre) => { kureRef.current?.filtre(m); setFiltre(m); };

  const ev = konum ?? veri?.ev ?? null;
  /** Kaynağı ve zamanı olan dosya kartı (uydu kartı canlı bileşende kurulur) */
  const dosya: Dosya | null = useMemo(() => {
    if (!kilit) return null;
    if (kilit.tur === 'ucak') return ucakDosyasi(kilit.hedef);
    if (kilit.tur === 'deprem') return depremDosyasi(kilit.d, kilit.kaynak, Date.now(), ev);
    if (kilit.tur === 'yangin') { const d = yanginDosyasi(kilit.f, veri?.katmanlar.yangin?.updatedAt ?? null, ev); return dosyaGecerli(d) ? d : null; }
    return null;
  }, [kilit, ev, veri]);
  const uyduKilitli = kilit?.tur === 'iss' || kilit?.tur === 'uydu';

  const nesneSec = (n: Nesne) => {
    soruldu.current = true;
    if (n.tur === 'ucak') { void hexKilitle(n.hex); return; }
    if (n.tur === 'uydu') { uyduKilitle(n.ad); void konus(n.ad.startsWith('ISS') ? 'Uzay İstasyonuna kilitlendim.' : `${n.ad}. Yörüngede. Kilitlendim.`); return; }
    if (n.tur === 'deprem') {
      const kaynak = (n.tr ? veri?.katmanlar.deprem_tr?.kaynak : veri?.katmanlar.deprem_dunya?.kaynak) ?? (n.tr ? 'AFAD' : 'USGS');
      depremKilitle(n, kaynak);
      void konus(`Deprem. ${n.yer}. Büyüklüğü ${tr(Math.round(n.mag * 10) / 10)}.`);
      return;
    }
    if (n.tur === 'kamera') { kameraKilitle(n); return; }
    yanginKilitle(n);
    void konus('Aktif yangın noktası. Uydu tespiti.');
  };
  // Elle gezinme: tek parmak/fare sürükle → döndür; iki parmak kıstır ya da tekerlek/trackpad → yakınlaştır.
  // 6 pikselden az hareket tıklama sayılır (hedef seçer).
  const isaretci = useRef(new Map<number, { x: number; y: number }>());
  const suruklendi = useRef(false);
  const tuvalBas = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    isaretci.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (isaretci.current.size === 1) suruklendi.current = false;
  };
  const tuvalKay = (e: React.PointerEvent) => {
    const m = isaretci.current, onceki = m.get(e.pointerId);
    if (!onceki) return;
    const k = kureRef.current;
    if (m.size >= 2) {
      const [a, b] = [...m.values()];
      const d0 = Math.hypot(a.x - b.x, a.y - b.y);
      m.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c, d] = [...m.values()];
      const d1 = Math.hypot(c.x - d.x, c.y - d.y);
      if (d0 > 0 && d1 > 0) k?.yakinlas(d0 / d1, zamanRef.current);
      suruklendi.current = true;
      return;
    }
    const dx = e.clientX - onceki.x, dy = e.clientY - onceki.y;
    m.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!suruklendi.current && Math.hypot(dx, dy) < 1) return;
    suruklendi.current = suruklendi.current || Math.abs(dx) + Math.abs(dy) > 0;
    k?.surukle(dx, dy, zamanRef.current, sahne.h);
  };
  const tuvalBirak = (e: React.PointerEvent) => { isaretci.current.delete(e.pointerId); };
  const basKonum = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const c = tuvalRef.current;
    if (!c) return;
    const f = (e: WheelEvent) => {
      e.preventDefault(); // trackpad kıstırması (ctrl+tekerlek) sayfayı büyütmesin
      const hiz = e.ctrlKey ? 0.012 : 0.0016;
      kureRef.current?.yakinlas(Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * hiz))), zamanRef.current);
    };
    c.addEventListener('wheel', f, { passive: false });
    return () => c.removeEventListener('wheel', f);
  }, [gecis]);
  const tuvalTikla = (e: React.MouseEvent) => {
    const b = basKonum.current;
    if (suruklendi.current && b && Math.hypot(e.clientX - b.x, e.clientY - b.y) >= 6) return;
    const r = sahneRef.current!.getBoundingClientRect();
    const n = kureRef.current?.enYakinNesne(e.clientX - r.left, e.clientY - r.top, sahne.w, sahne.h);
    if (n) nesneSec(n);
  };
  const olaySec = (o: Olay) => {
    soruldu.current = true;
    if (o.deprem) { depremKilitle(o.deprem, o.kaynak); void konus(`Deprem. ${o.deprem.yer}. Büyüklüğü ${tr(Math.round(o.deprem.mag * 10) / 10)}.`); return; }
    if (o.lat != null && o.lon != null) { kilitBirak(); kureRef.current?.odakla(o.lat, o.lon, 2.4, zamanRef.current); }
  };

  // ---------------------------------------------------------------- Lensler ve analist komutları
  const sayac = (id: string) => sayacDegeri(SAYACLAR.find(s => s.id === id)!, veriRef.current).deger;
  const lensSec = (l: Lens, sessiz = false) => {
    const t = LENSLER.find(x => x.id === l)!;
    const { acik: ac } = lensKatmanlari(l);
    for (const k of GORSEL_KATMANLAR) katmanAyarla(k, ac.includes(k));
    setLens(l);
    efekt.vizilti();
    if (kilit) kilitBirak();
    if (t.bakis) kureRef.current?.odakla(t.bakis.lat, t.bakis.lon, t.bakis.zoom, zamanRef.current);
    else kureRef.current?.serbestBirak(zamanRef.current);
    if (sessiz) return;
    const u = sayac('ucak'), d = sayac('deprem'), y = sayac('yangin'), c = sayac('kamera');
    const ccH = veriRef.current?.katmanlar.kamera?.summary.canli, cc = typeof ccH === 'number' && ccH > 0 ? ccH : null;
    const soz: Record<Lens, [string, (number | null)[], string]> = {
      dunya: ['Dünya lensi. Tüm katmanlar açık.', [], 'Dünya lensi.'],
      hava: [`Hava lensi.${u != null ? ` ${tr(u)} uçak havada.` : ''}`, [u], 'Hava lensi.'],
      deniz: ['Deniz lensi. Gemi verisi bağlı değil. Yalnızca askerî uçuşlar.', [], 'Deniz lensi.'],
      afet: [`Afet lensi.${d != null ? ` Son 24 saatte ${tr(d)} deprem.` : ''}${y != null ? ` ${tr(y)} yangın noktası.` : ''}`, [d, y], 'Afet lensi.'],
      kamera: c != null ? [`Kamera lensi. ${tr(c)} kamera${cc ? `, ${tr(cc)} tanesi canlı video` : ''}. Bir noktaya dokun.`, [c, cc], 'Kamera lensi.'] : ['Kamera ağı bağlı değil.', [], 'Kamera ağı bağlı değil.'],
    };
    const [m, izin, yedek] = soz[l];
    void konus(guvenliCumle(m, izin, yedek));
  };
  const yereDon = async (ad: string, lat?: number, lon?: number, zoom = 5, dal = false) => {
    if (lat == null || lon == null) {
      const r = await gozYer(ad).catch(() => null);
      if (!r?.yer) { void konus('Bu yeri haritada bulamadım.'); return; }
      ({ lat, lon } = r.yer); ad = r.yer.ad;
    }
    if (kilit) kilitBirak();
    if (dal) {
      // Dalış: yörüngeden şehre. Ses: vızıltı, inişte kilit sesi.
      setGoruntuAcik(true);
      kureRef.current?.dal(lat!, lon!, zamanRef.current);
      efekt.vizilti(); setTimeout(() => efekt.kilit(), 4300);
      void konus(`İniyorum. ${ad}.`);
      return;
    }
    kureRef.current?.odakla(lat!, lon!, zoom, zamanRef.current);
    void konus(`${ad}.`);
  };
  // ---------------------------------------------------------------- Film sahneleri: kamera duvarı, kokpit, sinyal
  const duvarAc = async () => {
    setDuvar({ durum: 'yukleniyor', kameralar: [] });
    const r = await gozKameraDuvar().catch(() => null);
    const durum = !r ? 'hata' : r.sebep === 'anahtar' ? 'anahtar' : r.sebep === 'hata' ? 'hata' : r.kameralar.length ? 'tamam' : 'yok';
    setDuvar({ durum, kameralar: r?.kameralar ?? [] });
    if (durum === 'tamam') void konus(`${tr(r!.kameralar.length)} göz açılıyor. Hepsi şu an canlı.`);
    else if (durum === 'anahtar') void konus('Canlı yayın ağı bağlı değil.');
    else if (durum === 'yok') void konus('Şu an canlı yayın yok.');
    else void konus('Göz ağına ulaşamadım.');
  };
  const duvarKapat = () => setDuvar(null);
  // Kokpitteyken motor uğultusu (efekt sesi kapalıysa çalmaz)
  useEffect(() => { if (kokpit && !sessiz) efekt.motor(true); return () => efekt.motor(false); }, [kokpit, sessiz]);
  const kokpitAc = (acik: boolean) => {
    const k = kureRef.current;
    if (!k) return;
    if (acik && kilit?.tur !== 'ucak') { void konus('Önce bir uçağa kilitlen.'); return; }
    if (!k.kokpit(acik, zamanRef.current)) return;
    setKokpit(acik);
    if (acik) { setGoruntuAcik(true); efekt.vizilti(); void konus('Kokpit.'); } else efekt.tik();
  };
  /** Sinyal: önce alarm sahnesi, bitince hedefe kilit ve Ultron'un sözü */
  const sinyalBaslat = (x: { hex: string; cs: string; tanim: string | null; bolge: string; irtifa: number | null; hiz: number | null; kesif: boolean }, soz: string | null) => {
    sinyalSonra.current = () => { void hexKilitle(x.hex, true); if (soz) void konus(soz); };
    setSinyal({ no: Date.now(), cs: x.cs, tanim: x.tanim, bolge: x.bolge, irtifa: x.irtifa, hiz: x.hiz, kesif: x.kesif });
  };
  /** Askerî katmanı tara: Karadeniz'deki keşif uçağı > Karadeniz'deki askerî > Türkiye'ye en yakın keşif > en yakın askerî */
  const sinyalTara = () => {
    const l = ((veriRef.current?.katmanlar.askeri?.durum !== 'yok' ? veriRef.current?.katmanlar.askeri?.items : []) ?? []) as { hex: string; cs: string; lat: number; lon: number; irtifa: number | null; hiz: number | null; kesif: string | null; tanim: string | null; bolge: string }[];
    if (!l.length) { void konus('Şu an açık askerî sinyal yok.'); return; }
    const kd = (h: { lat: number; lon: number }) => h.lat > 40.8 && h.lat < 46.9 && h.lon > 27.4 && h.lon < 41.9;
    const uz = (h: { lat: number; lon: number }) => Math.hypot(h.lat - 40, (h.lon - 34) * Math.cos(40 * Math.PI / 180));
    const puan = (h: (typeof l)[number]) => (kd(h) ? 0 : 1000) + (h.kesif ? 0 : 500) + uz(h);
    const h = [...l].sort((a, b) => puan(a) - puan(b))[0];
    const tanim = h.kesif ?? h.tanim;
    const soz = kd(h) ? `Karadeniz'de sinyal. ${h.cs || 'Çağrı kodu yok'}${tanim ? `. ${tanim}` : ''}.` : `Karadeniz temiz. En yakın askerî sinyal ${h.bolge} üzerinde. ${h.cs || 'Çağrı kodu yok'}${tanim ? `, ${tanim}` : ''}.`;
    sinyalBaslat({ hex: h.hex, cs: h.cs, tanim, bolge: h.bolge, irtifa: h.irtifa, hiz: h.hiz, kesif: !!h.kesif }, soz);
  };
  /** Ekranda konuşulan son deprem: "bu depremle ilgili her şeyi araştır" görevi bununla kurulur */
  /** Dikeyde tek odak var: ajan gönderilince kartı dosyanın önüne geçer; yeni bir kilit dosyayı geri getirir */
  const [ajanOnde, setAjanOnde] = useState(false);
  useEffect(() => { setAjanOnde(false); }, [kilit?.no]);
  const sonDeprem = useRef<{ yer: string; lat: number; lon: number; mag: number; t: number; derinlik: number } | null>(null);
  /** Ultron'un kendi ajanı: araştırmayı sunucu yapar (artçılar, bölgenin geçmişi, basın), rapor karta düşer */
  const depremiArastir = async () => {
    const d = sonDeprem.current;
    if (!d) { void konus('Önce bir depreme odaklan. "En yakın depremi bul" de.'); return; }
    const bas = Date.now();
    efekt.gonder();
    setAjanOnde(true);
    setAjan({ gorev: `${d.yer} · M${d.mag.toLocaleString('tr-TR')} depremi: artçılar, bölgenin geçmişi, basın`, durum: 'GÖNDERİLDİ', bas, bit: null, rapor: null, not: null, kim: 'Ultron ajanları' });
    void konus('Ajanlarımı sahaya gönderiyorum.');
    setTimeout(() => setAjan(a => (a && a.bas === bas && a.durum === 'GÖNDERİLDİ' ? { ...a, durum: 'ÇALIŞIYOR' } : a)), 1400);
    try {
      // Sahne için en az 8 sn sahada kalır (rapor anında dönse bile sayaç işlesin)
      const [r] = await Promise.all([gozArastir(d), new Promise(res => setTimeout(res, 8000))]);
      setAjan(a => (a && a.bas === bas ? { ...a, durum: 'RAPOR GELDİ', rapor: r.rapor, bit: Date.now() } : a));
      void konus(r.ozet);
    } catch {
      setAjan(a => (a && a.bas === bas ? { ...a, not: 'Ajan dönemedi: bağlantı koptu.' } : a));
      void konus('Ajanlarımdan haber alamıyorum. Bağlantı koptu.');
    }
  };
  const ajanGonder = async (gorev: string, soz = 'Ajan sahaya gönderildi.') => {
    let not: string | null = null;
    try { await navigator.clipboard.writeText(gorev); } catch { not = 'Görev panoya kopyalanamadı; elle kopyala.'; }
    let pencere: Window | null = null;
    if (ajanUrl) { pencere = window.open(ajanUrl, 'ultron-ajan', 'popup,width=1180,height=820'); if (!pencere) not = 'Açılır pencere engellendi. AJAN SAYFASINI AÇ düğmesine bas.'; }
    else not = `${not ? not + ' ' : ''}ABACUS_AGENT_URL tanımlı değil; ajan sayfasını kendin aç. Görev panoda.`;
    const bas = Date.now();
    efekt.gonder();
    setAjanOnde(true);
    setAjan({ gorev, durum: 'GÖNDERİLDİ', bas, bit: null, rapor: null, not });
    if (pencere) setTimeout(() => setAjan(a => (a && a.bas === bas && a.durum === 'GÖNDERİLDİ' ? { ...a, durum: 'ÇALIŞIYOR' } : a)), 1500);
    void konus(soz);
  };
  const ajanSayfasi = () => { if (!ajanUrl) return; const p = window.open(ajanUrl, 'ultron-ajan', 'popup,width=1180,height=820'); if (p) setAjan(a => (a ? { ...a, durum: 'ÇALIŞIYOR', not: null } : a)); };
  const ajanRapor = (r: string) => { setAjan(a => (a ? { ...a, durum: 'RAPOR GELDİ', rapor: r, bit: Date.now() } : a)); void konus('Ajanın raporu geldi.'); };

  /** Arayüzün kendi komutları; eşleşmezse false (söz sunucuya gider) */
  const analist = (metin: string): boolean => {
    const k = analistKomutu(metin);
    if (!k) return false;
    soruldu.current = true;
    switch (k.tip) {
      case 'lens': lensSec(k.lens); break;
      case 'dunya': lensSec('dunya', true); void konus('Tüm dünyayı görüyorum.'); break;
      case 'don': void yereDon(k.yer?.ad ?? k.ad, k.yer?.lat, k.yer?.lon, k.yer?.zoom, k.dal); break;
      case 'goruntu': kureRef.current?.goruntuAyarla(k.acik); setGoruntuAcik(k.acik); void konus(k.acik ? 'Uydu görüntüsü.' : 'Hologram.'); break;
      case 'duvar': if (k.acik) void duvarAc(); else duvarKapat(); break;
      case 'kokpit': kokpitAc(k.acik); break;
      case 'sinyal': sinyalTara(); break;
      case 'muzik': muzikRef.current?.sustur(!k.acik); void konus(k.acik ? 'Müzik.' : 'Sessizlik.'); break;
      case 'depremler24': {
        for (const g of GORSEL_KATMANLAR) katmanAyarla(g, g === 'deprem');
        setLens('afet'); if (kilit) kilitBirak();
        kureRef.current?.serbestBirak(zamanRef.current);
        const s = veriRef.current?.katmanlar.deprem_dunya?.summary;
        const n = typeof s?.quakes_24h === 'number' ? s.quakes_24h : null, m = typeof s?.max_mag_24h === 'number' ? s.max_mag_24h : null;
        void konus(guvenliCumle(`Son 24 saat.${n != null ? ` ${tr(n)} deprem.` : ''}${m != null ? ` En büyüğü ${tr(m)}${s?.max_place_24h ? `, ${s.max_place_24h}` : ''}.` : ''}`, [n, m], 'Son 24 saatin depremleri.'));
        break;
      }
      case 'filtre': filtreAyarla(k.mod); void konus(FILTRE_SOZ[k.mod]); break;
      case 'kamera': {
        const h = kilit?.tur === 'deprem' ? kilit.d : kilit?.tur === 'yangin' ? kilit.f : kilit?.tur === 'ucak' ? kilit.hedef : kilit?.tur === 'kamera' ? kilit.c : null;
        const yer = h ? { lat: h.lat, lon: h.lon } : kureRef.current?.bakisMerkezi(zamanRef.current) ?? null;
        void kameraAc(yer, undefined, !h);
        break;
      }
      case 'ajan': void ajanGonder(k.gorev); break;
      case 'arastir': void depremiArastir(); break;
      case 'palet': setPalet(true); break;
      case 'kaynaklar': setKaynaklar(true); break;
      case 'dikey': setDikeyZorla(k.acik); break;
    }
    return true;
  };

  const cevapla = async (metin: string) => {
    if (analist(metin)) return;
    soruldu.current = true;
    let c: SorCevap;
    try { c = await gozSor(metin, { konum: konumRef.current, kaynak: cihaz }); } catch { konus('Bağlantı koptu. Veri gelmiyor.'); return; }
    const n = c.niyet;
    if (n.tip === 'kapat') { kapat(); return; }
    if (n.tip === 'ac') { kilitBirak(); setGecisKarti(null); kureRef.current?.serbestBirak(zamanRef.current); konus('Tüm dünyayı görüyorum.'); return; }
    if (n.tip === 'filtre' && n.mod) { filtreAyarla(n.mod); konus(FILTRE_SOZ[n.mod]); return; }
    if (n.tip === 'kilit') {
      if (n.islem === 'iss') { issKilitle(); konus('Uzay İstasyonuna kilitlendim. Saatte yaklaşık yirmi sekiz bin kilometre hızla gidiyor.'); }
      else { kilitBirak(); konus('Kilit bırakıldı.'); }
      return;
    }
    if (n.tip === 'nobet') {
      if (c.nobet) setNobet(c.nobet);
      if (c.gecis) setGecisKarti(c.gecis);
      if (c.metin) konus(c.metin);
      return;
    }
    if (n.tip === 'katman' && n.katman) {
      const ad = KATMAN_ADI[n.katman];
      if (n.islem === 'sadece') for (const k of GORSEL_KATMANLAR) katmanAyarla(k, k === ad);
      else katmanAyarla(ad, n.islem === 'ac');
      konus(n.islem === 'sadece' ? `Yalnızca ${SATIRLAR.find(s => s.gorsel === ad)?.ad.toLocaleLowerCase('tr')} katmanı.` : `${SATIRLAR.find(s => s.gorsel === ad)?.ad} katmanı ${n.islem === 'ac' ? 'açık' : 'kapandı'}.`);
      return;
    }
    if (n.tip === 'bilinmiyor' || !c.metin) { konus(BILINMIYOR); return; }
    if (c.katman && KATMAN_ADI[c.katman] && !acik[KATMAN_ADI[c.katman]]) katmanAyarla(KATMAN_ADI[c.katman], true);
    if (c.yakinlar) kureRef.current?.yakinUcaklar(c.yakinlar);
    if (c.hedef) ucakKilitle(c.hedef);
    else if (c.kilit === 'iss') issKilitle();
    else {
      if (kilit) kilitBirak();
      if (c.odak) kureRef.current?.odakla(c.odak.lat, c.odak.lon, c.odak.zoom, zamanRef.current);
    }
    setGecisKarti(c.gecis ?? null);
    if (c.alarm) alarmGoster(c.alarm);
    else if (n.konu === 'son_deprem' && c.odak && c.ozet && typeof c.ozet.last_quake_place === 'string') {
      const o = c.ozet as Record<string, any>;
      sonDeprem.current = { yer: o.last_quake_place, lat: c.odak.lat, lon: c.odak.lon, mag: Number(o.last_quake_mag), t: Date.now() - Number(o.last_quake_min ?? 0) * 60_000, derinlik: Number(o.last_quake_depth) };
    }
    konus(c.metin, c.kaynak);
  };
  useEffect(() => { girdi.current = t => void cevapla(t); return () => { girdi.current = null; }; });

  // Nöbet haberleri (SSE → App → burası). Sesli söyleme yalnızca nöbeti kuran cihazda.
  useEffect(() => {
    if (!nobetGirdi) return;
    nobetGirdi.current = e => {
      const benim = !e.konusan || e.konusan === cihaz;
      if (e.hedef && e.tur === 'askeri') sinyalBaslat({ hex: e.hedef.hex, cs: e.hedef.cs, tanim: e.hedef.tanim, bolge: 'Karadeniz', irtifa: e.hedef.irtifa, hiz: e.hedef.hiz, kesif: e.hedef.kesif }, null);
      else if (e.hedef) void hexKilitle(e.hedef.hex, true);
      if (e.tur === 'iss-simdi') issKilitle();
      if (e.tur === 'bitti') setNobet(x => (x ? { ...x, karadeniz: null } : x));
      if (benim) void konus(e.metin); else setKonusma({ metin: e.metin });
    };
    return () => { nobetGirdi.current = null; };
  });

  // Klavye: ⌘K palet · Esc kapat/bırak · 1–4 görünüm · V dikey · L temiz kayıt (yazı alanında değilken)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalet(p => !p); return; }
      if (e.key === 'Escape') {
        if (palet) setPalet(false); else if (kaynaklar) setKaynaklar(false); else if (kokpit) kokpitAc(false); else if (kilit) kilitBirak(); else kapat();
        return;
      }
      const hedef = (e.target as HTMLElement)?.tagName;
      if (hedef === 'INPUT' || hedef === 'TEXTAREA' || palet || e.metaKey || e.ctrlKey || e.altKey) return;
      const m = ({ '1': 'normal', '2': 'termal', '3': 'gece', '4': 'crt' } as Record<string, Filtre>)[e.key];
      if (m) filtreAyarla(m);
      const t = e.key.toLocaleLowerCase('tr');
      if (t === 'v') setDikeyZorla(!sahne.d);
      if (t === 'l') setTemiz(x => !x);
      if (t === 'm') setSessiz(x => { efekt.sustur(!x); muzikRef.current?.sustur(!x); return !x; });
      if (t === 'u') { const y = !goruntuAcik; kureRef.current?.goruntuAyarla(y); setGoruntuAcik(y); }
      if (t === 'g') { if (duvar) duvarKapat(); else void duvarAc(); }
      if (t === 'k') kokpitAc(!kokpit);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  });
  useEffect(() => () => sesRef.current?.dur(), []);

  const konumIste = () => {
    if (konum) { setKonum(null); return; }
    navigator.geolocation?.getCurrentPosition(p => setKonum({ lat: p.coords.latitude, lon: p.coords.longitude }), () => konus('Konum izni verilmedi. Ayarlardaki şehri kullanıyorum.'), { timeout: 8000 });
  };

  // ---------------------------------------------------------------- Komut paleti
  const paletOgeleri: PaletOgesi[] = [
    ...LENSLER.map(l => ({ id: 'l-' + l.id, grup: 'LENS', ad: l.ad, calistir: () => lensSec(l.id) })),
    ...SATIRLAR.map(s => ({ id: 'k-' + s.id, grup: 'KATMAN', ad: `${s.ad} ${acik[s.gorsel] ? 'kapat' : 'aç'}`, calistir: () => katmanAyarla(s.gorsel, !acik[s.gorsel]) })),
    ...(['normal', 'termal', 'gece', 'crt'] as Filtre[]).map((m, i) => ({ id: 'f-' + m, grup: 'GÖRÜNÜM', ad: m === 'normal' ? 'Normal' : m === 'termal' ? 'Termal' : m === 'gece' ? 'Gece görüşü' : 'CRT', ipucu: String(i + 1), calistir: () => filtreAyarla(m) })),
    { id: 's-tepe', grup: 'HEDEF', ad: 'Başımın üstündeki uçak', calistir: () => void cevapla('başımın üstünde ne var') },
    { id: 's-iss', grup: 'HEDEF', ad: 'Uzay İstasyonuna kilitlen', calistir: () => void cevapla('uzay istasyonuna kilitlen') },
    { id: 's-gecis', grup: 'HEDEF', ad: 'Uzay İstasyonu ne zaman geçecek', calistir: () => void cevapla('uzay istasyonu ne zaman geçecek') },
    { id: 's-casus', grup: 'HEDEF', ad: 'Casus uçakları', calistir: () => void cevapla('casus uçakları göster') },
    { id: 's-24', grup: 'OLAY', ad: 'Son 24 saatin depremleri', calistir: () => analist('son 24 saatin depremlerini göster') },
    { id: 's-sinyal', grup: 'HEDEF', ad: 'Sinyal tara (askerî uçak)', calistir: sinyalTara },
    { id: 'g-duvar', grup: 'GÖRÜNÜM', ad: duvar ? 'Kamera duvarını kapat' : 'Kamera duvarı (canlı yayınlar)', ipucu: 'G', calistir: () => (duvar ? duvarKapat() : void duvarAc()) },
    ...(kilit?.tur === 'ucak' ? [{ id: 'g-kokpit', grup: 'GÖRÜNÜM', ad: kokpit ? 'Kokpitten çık' : 'Kokpit görünümü', ipucu: 'K', calistir: () => kokpitAc(!kokpit) }] : []),
    { id: 'g-goruntu', grup: 'GÖRÜNÜM', ad: goruntuAcik ? 'Hologram görünümü' : 'Uydu görüntüsü', ipucu: 'U', calistir: () => { kureRef.current?.goruntuAyarla(!goruntuAcik); setGoruntuAcik(!goruntuAcik); } },
    ...YERLER.slice(0, 6).map(y => ({ id: 'd-' + y.ad, grup: 'DALIŞ', ad: `${y.ad}'a in`, calistir: () => void yereDon(y.ad, y.lat, y.lon, y.zoom, true) })),
    ...YERLER.map(y => ({ id: 'y-' + y.ad, grup: 'YER', ad: y.ad, calistir: () => void yereDon(y.ad, y.lat, y.lon, y.zoom) })),
    { id: 'g-dunya', grup: 'YER', ad: 'Tüm dünya', calistir: () => analist('dünyaya dön') },
    ...(kilit ? [{ id: 'g-birak', grup: 'HEDEF', ad: 'Kilidi bırak', ipucu: 'Esc', calistir: kilitBirak }] : []),
    { id: 'g-dikey', grup: 'EKRAN', ad: sahne.d ? 'Yatay görünüm' : 'Dikey görünüm (9:16)', ipucu: 'V', calistir: () => setDikeyZorla(!sahne.d) },
    { id: 'g-temiz', grup: 'EKRAN', ad: temiz ? 'Temiz kayıttan çık' : 'Temiz kayıt modu', ipucu: 'L', calistir: () => setTemiz(x => !x) },
    { id: 'g-kaynak', grup: 'BİLGİ', ad: 'Kaynaklar ve lisanslar', calistir: () => setKaynaklar(true) },
  ];
  const paletDinamik = useCallback((q: string): PaletOgesi[] => {
    if (!q) return [];
    const out: PaletOgesi[] = [];
    const aj = q.match(/^ajan[ıi]?\s*(?:sahaya\s+)?(?:g[öo]nder)?\s*[:,-]\s*(.+)$/i);
    if (aj && aj[1].trim().length > 2) out.push({ id: 'a-gorev', grup: 'AJAN', ad: `Sahaya gönder: “${aj[1].trim()}”`, calistir: () => void ajanGonder(aj[1].trim()) });
    const s = sade(q).replace(/\s+/g, '');
    if (s.length >= 2) {
      const v = veriRef.current?.katmanlar;
      const ucus = ((v?.ucus?.durum !== 'yok' ? v?.ucus?.items : []) ?? []) as [number, number, number, number, string, string, string?][];
      const mil = ((v?.askeri?.durum !== 'yok' ? v?.askeri?.items : []) ?? []) as { hex: string; cs: string; tanim: string | null }[];
      const bulunan = new Map<string, PaletOgesi>();
      for (const m of mil) if (m.cs && sade(m.cs).startsWith(s)) bulunan.set(m.hex, { id: 'u-' + m.hex, grup: 'UÇUŞ', ad: m.cs, ipucu: m.tanim ?? 'askerî', calistir: () => void hexKilitle(m.hex) });
      for (const u of ucus) if (u[6] && u[4] && sade(u[4].trim()).startsWith(s) && !bulunan.has(u[6])) bulunan.set(u[6], { id: 'u-' + u[6], grup: 'UÇUŞ', ad: u[4].trim(), ipucu: u[5], calistir: () => void hexKilitle(u[6]!) });
      out.push(...[...bulunan.values()].slice(0, 6));
    }
    if (q.length >= 3 && !aj) {
      const yer = YERLER.find(y => y.anahtar.some(a => sade(a).startsWith(sade(q))));
      if (!yer) out.push({ id: 'y-ara', grup: 'YER', ad: `Git: ${q}`, ipucu: 'şehir ara', sona: true, calistir: () => void yereDon(q) });
      out.push({ id: 'a-q', grup: 'AJAN', ad: `Ajanı sahaya gönder: “${q}”`, sona: true, calistir: () => void ajanGonder(q) });
    }
    return out;
  }, [ajanUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- Görünüm
  const olaylar = useMemo(() => olayAkisi(veri, Date.now(), 8), [veri]);
  const basliklar = useMemo(() => bantBasliklari(veri), [veri]);
  const kartVar = !!dosya || uyduKilitli || kilit?.tur === 'kamera';
  const odak = dikeyOdak({ alarm: !!alarm, dosya: kartVar && !ajanOnde, gecis: !!gecisKarti, ajan: !!ajan });
  const birim = sahne.d ? sahne.w / 1080 : Math.min(sahne.w / 1920, sahne.h / 1080);
  const askeriKilit = kilit?.tur === 'ucak' && kilit.hedef.kart.sinif !== 'SİVİL';

  const taramaSurer = !!tarama && tarama.no === kilit?.no && taramaBitmeyen === tarama.no;
  const kameraDugmesi = (lat: number, lon: number) => (
    kameraVar
      ? <button className="ug-kamera-dg acik" onClick={() => void kameraAc({ lat, lon })}>◫ EN YAKIN KAMERA</button>
      : <button className="ug-kamera-dg" disabled title="WINDY_WEBCAMS_API_KEY tanımlı değil">EN YAKIN KAMERA · ANAHTAR YOK</button>
  );
  const dosyaGoster = () => {
    const tara = tarama && tarama.no === kilit?.no ? <TaramaPaneli t={tarama} en={sahne.d} /> : null;
    if (sahne.d && taramaSurer) return tara; // dikeyde tek odak: önce tarama, sonra dosya
    const kam = kamera ? <KameraPenceresi d={kamera} onKapat={kilit?.tur === 'kamera' ? kilitBirak : () => setKamera(null)} /> : null;
    if (kilit?.tur === 'kamera') return <>{!sahne.d && tara}<section className="ug-dosya kamera"><header><span className="sinif">AÇIK KAYNAK · {kamera?.durum === 'tamam' && kamera.k.kaynak === 'youtube' ? 'CANLI YAYIN' : 'WEB KAMERASI'}</span><span className="dosya-no">KAM-{kilit.c.id}</span></header>{kam}</section></>;
    if (dosya) return (
      <>
        {!sahne.d && tara}
        <DosyaKarti dosya={dosya} kod={kilit?.tur === 'ucak' ? kilit.hedef.kart.kod : `HEDEF-${kilit?.no ?? 0}`} en={sahne.d ? (kam ? 2 : 5) : kam ? 4 : undefined} onKapat={kilitBirak} not={kilit?.tur === 'ucak' && kilit.kayip ? 'Sinyal kayboldu. Son konumdan tahmin ediliyor.' : null}
          cocuk={kam ?? ((kilit?.tur === 'deprem' || kilit?.tur === 'yangin') ? kameraDugmesi(kilit.tur === 'deprem' ? kilit.d.lat : kilit.f.lat, kilit.tur === 'deprem' ? kilit.d.lon : kilit.f.lon) : null)} />
      </>
    );
    if (uyduKilitli) return <>{!sahne.d && tara}<CanliUydu en={sahne.d ? 4 : undefined} kure={kureRef} ad={kilit.tur === 'iss' ? 'ISS (ZARYA)' : kilit.ad} no={kilit.no} ev={ev} onKapat={kilitBirak} /></>;
    return null;
  };
  const gecisGoster = () => (gecisKarti ? <GecisKarti g={gecisKarti} onKapat={() => setGecisKarti(null)} /> : null);
  const ajanGoster = () => (ajan ? <AjanKarti ajan={ajan} url={ajanUrl} onAc={ajanSayfasi} onRapor={ajanRapor} onKapat={() => setAjan(null)} /> : null);

  return createPortal(
    <div className={`ultron-goz karargah${sahne.d ? ' dikey' : ' yatay'}${temiz ? ' temiz' : ''}${gecis ? ' gecis' : ''}${kapaniyor ? ' kapaniyor' : ''}${kilit ? ' kilitli' : ''} f-${filtre}${alarm ? ' alarmda' : ''}${kokpit ? ' kokpitte' : ''}${uyanis != null ? ` uyanis u${uyanis}` : ''}${uyandi ? ' uyandi' : ''}`}>
      <div ref={sahneRef} className="ug-sahne" style={{ width: sahne.w, height: sahne.h, ['--b' as string]: birim.toFixed(4) }}>
        <canvas ref={tuvalRef} className="ug-kure" onClick={tuvalTikla} onPointerDown={e => { basKonum.current = { x: e.clientX, y: e.clientY }; tuvalBas(e); }} onPointerMove={tuvalKay} onPointerUp={tuvalBirak} onPointerCancel={tuvalBirak} />
        <div ref={etiketRef} className="ug-etiketler" />
        <div ref={nisanRef} className={`ug-nisan${kilit ? ' acik' : ''}${askeriKilit || kilit?.tur === 'deprem' || kilit?.tur === 'yangin' ? ' kizil' : ''}${kilit?.tur === 'kamera' ? ' beyaz' : ''}`} key={kilit?.no ?? 0} aria-hidden>
          <i /><i /><i /><i />
          {kilit && <span className="ug-nisan-tara" />}
          {kilit && (
            <div className="ug-nisan-yazi">
              <b>{kilit.tur === 'ucak' && kilit.kayip ? 'SİNYAL KAYBOLDU' : 'HEDEF KİLİTLENDİ'}</b>
              <KilitKoordinat kure={kureRef} no={kilit.no} />
            </div>
          )}
        </div>
        <div ref={irtifaRef} className="ug-irtifa" aria-hidden />
        {(uyanis != null || uyandi) && torenIlk && (
          <div style={uyanis == null ? { pointerEvents: 'none' } : undefined}>
            <UyanisPerdesi asama={uyanis ?? 5} dal={gozDal || uyanis == null} vurus={vurus} onIlerle={() => uyanisIlerle.current('dokunma')} />
          </div>
        )}
        {kokpit && kilit?.tur === 'ucak' && <KokpitHud h={kilit.hedef} onCik={() => kokpitAc(false)} />}
        {duvar && <KameraDuvari kameralar={duvar.kameralar} durum={duvar.durum} onKapat={duvarKapat} onSec={c => { duvarKapat(); kameraKilitle({ id: c.id, ad: c.ad, lat: c.lat, lon: c.lon }); }} />}
        {sinyal && <SinyalAlarmi s={sinyal} onBitti={() => { setSinyal(null); const f = sinyalSonra.current; sinyalSonra.current = null; f?.(); }} />}
        <div className="ug-tarama" aria-hidden />
        <div className="ug-kose" aria-hidden><i /><i /><i /><i /></div>

        <header className="ug-serit">
          <div className="ug-marka">
            <div ref={reaktorRef} className="ug-reaktor" aria-hidden><i /><i /><b /></div>
            <div>
              <h1>ULTRON · GÖZ · <em>AÇIK</em></h1>
              <p>
                {LENSLER.find(l => l.id === lens)!.ad} LENSİ{sessiz ? ' · EFEKT SESİ KAPALI' : ''}{filtre !== 'normal' ? ` · ${filtre === 'termal' ? 'TERMAL' : filtre === 'gece' ? 'GECE GÖRÜŞÜ' : 'CRT'}` : ''}
                {(nobet?.karadeniz || nobet?.iss) && <span className="ug-nobet"> · ◉ NÖBET{nobet.karadeniz ? ' KARADENİZ' : ''}{nobet.iss?.gorBas ? ` · İSTASYON ${saatTR(nobet.iss.gorBas)}` : ''}</span>}
              </p>
            </div>
          </div>
          <div className="ug-sayaclar">
            {(sahne.d ? dikeySayaclar(lens) : SAYACLAR).map(s => <SayacKutusu key={s.id} s={s} veri={veri} buyuk={sahne.d} />)}
          </div>
          {!sahne.d && <Saatler />}
        </header>

        {!sahne.d && (
          <SolPanel veri={veri} acik={acik} lens={lens} filtre={filtre} konum={!!konum} onLens={l => lensSec(l)} onKatman={katmanAyarla}
            onFiltre={m => { filtreAyarla(m); }} onKonum={konumIste} onKaynaklar={() => setKaynaklar(true)} onPalet={() => setPalet(true)} />
        )}

        {sahne.d ? (
          <div className={`ug-odak ${odak}`}>
            {odak === 'alarm' && alarm && <AlarmKarti a={alarm} key={alarm.no} />}
            {odak === 'dosya' && dosyaGoster()}
            {odak === 'gecis' && gecisGoster()}
            {odak === 'ajan' && ajanGoster()}
            {odak === 'olaylar' && <OlayAkisi olaylar={olaylar.slice(0, 3)} onSec={olaySec} baslik={false} />}
          </div>
        ) : (
          <>
            <div className="ug-sag">
              <OlayAkisi olaylar={kartVar || gecisKarti ? olaylar.slice(0, 4) : olaylar} onSec={olaySec} />
              {dosyaGoster()}
              {!kartVar && gecisGoster()}
              {ajanGoster()}
            </div>
            {alarm && <div className="ug-alarm-kutu"><AlarmKarti a={alarm} key={alarm.no} /></div>}
            <AltBant basliklar={basliklar} />
          </>
        )}

        {konusma && (
          <div className="ug-balon" key={konusma.metin}>
            <b>ULTRON · ANALİST</b>
            <p>{konusma.metin}</p>
            {konusma.kaynak && <small>KAYNAK · {konusma.kaynak}</small>}
          </div>
        )}

        <footer className="ug-girdi gelistirici">
          <form onSubmit={e => { e.preventDefault(); if (yaz.trim()) { void cevapla(yaz.trim()); setYaz(''); } }}>
            <input value={yaz} onChange={e => setYaz(e.target.value)} placeholder="Ultron'a söyle… (boğaz'a dön · afet lensi · başımın üstünde ne var)" />
          </form>
          <button className={dinliyor ? 'on' : ''} onClick={onMic} aria-label="Konuş">◉</button>
          {sahne.d && <button onClick={() => setPalet(true)} aria-label="Komut paleti">⌘K</button>}
          <button className="geri" onClick={kapat}>Jarvis'i geri getir</button>
        </footer>
      </div>

      {palet && <KomutPaleti ogeler={paletOgeleri} dinamik={paletDinamik} onKapat={() => setPalet(false)} />}
      {kaynaklar && <KaynaklarPaneli onKapat={() => setKaynaklar(false)} />}
    </div>,
    document.body,
  );
}

/** Kilit çerçevesinin altında, kilitlenme anındaki koordinat harf harf yazılır */
function KilitKoordinat({ kure, no }: { kure: MutableRefObject<GozKuresi | null>; no: number }) {
  const [m, setM] = useState('');
  useEffect(() => {
    const id = setTimeout(() => { const h = kure.current?.hedefKonum; if (h) setM(koordinat(h.lat, h.lon)); }, 120);
    return () => clearTimeout(id);
  }, [kure, no]);
  return <span className="ug-nisan-koor">{m && <Daktilo metin={m} anahtar={String(no)} />}</span>;
}

/** Uydu / Uzay İstasyonu dosyası: konum, irtifa ve hız SGP4 ile her saniye yeniden hesaplanır */
function CanliUydu({ kure, ad, no, ev, onKapat, en }: { en?: number; kure: MutableRefObject<GozKuresi | null>; ad: string; no: number; ev: { lat: number; lon: number } | null; onKapat(): void }) {
  const [d, setD] = useState<Dosya | null>(null);
  useEffect(() => {
    const al = () => { const h = kure.current?.hedefKonum; if (h) setD({ ...uyduDosyasi(ad, h, Date.now(), ev), id: `s-${no}-${ad}` }); };
    const ilk = setTimeout(al, 150);
    const id = setInterval(al, 1000);
    return () => { clearTimeout(ilk); clearInterval(id); };
  }, [kure, ad, no, ev]);
  return d ? <DosyaKarti dosya={d} en={en} kod={ad.startsWith('ISS') ? 'HEDEF-25544' : `HEDEF-${no}`} onKapat={onKapat} /> : null;
}
