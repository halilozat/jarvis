// Sahne Modu: Jarvis, Ultron ve Friday'in kullanıcının yönettiği canlı, hafızalı sohbeti; tek çekim kayıt.
// Tuval (1920×1080) filmin kendisidir; üstteki kontroller geliştirici öğeleridir (L ile gizlenir, kayda girmez).
// Dinleme Toplantı Odası'nın canlı dinleyicisiyle (VAD, araya girme, yankı süzgeci) yapılır.
import { useEffect, useRef, useState } from 'react';
import { clientId, headers } from '../lib/api';
import { CanliDinleyici } from '../toplanti/canli';
import { mikrofonKisiti } from '../lib/mikrofon';
import * as A from './api';
import { ciz, G, Y, type CizimDurumu } from './cizim';
import { Kaydedici } from './kayit';
import { SesMotoru, type CalOge } from './oynatici';
import './sahne.css';

type Asama = 'secim' | 'hazirlaniyor' | 'sahne' | 'kapaniyor' | 'bitti';
interface Secenek { kayit: boolean; kamera: boolean; kameraYer: 'kose' | 'orta'; muzik: boolean; sessizlik: number }
interface DokumSatiri { kim: A.Kim | 'kullanici'; metin: string; kesildi?: boolean; tepki?: boolean }

const SECENEK_ANAHTAR = 'jarvis.sahne.secenek';
const ilkSecenek = (): Secenek => {
  try { return { kayit: true, kamera: true, kameraYer: 'kose', muzik: false, sessizlik: 550, ...JSON.parse(localStorage.getItem(SECENEK_ANAHTAR) || '{}') }; }
  catch { return { kayit: true, kamera: true, kameraYer: 'kose', muzik: false, sessizlik: 550 }; }
};

async function havuz(isler: (() => Promise<unknown>)[], n = 2) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < isler.length) await isler[i++]().catch(() => {}); }));
}

export default function SahneModu({ onClose }: { onClose(): void }) {
  const [durum, setDurum] = useState<A.Durum | null>(null);
  const [secili, setSecili] = useState<string>('');
  const [konu, setKonu] = useState('');
  const [secenek, setSecenek] = useState<Secenek>(ilkSecenek);
  const [asama, setAsama] = useState<Asama>('secim');
  const [panel, setPanel] = useState<null | 'ayar' | 'hafiza'>(null);
  const [gelistirici, setGelistirici] = useState(true);
  const [sahneDurumu, setSahneDurumu] = useState('');
  const [dokum, setDokum] = useState<DokumSatiri[]>([]);
  const [bilgiler, setBilgiler] = useState<{ id: number; metin: string }[]>([]);
  const [gecikmeler, setGecikmeler] = useState<number[]>([]);
  const [sonuc, setSonuc] = useState<{ ozet: A.BolumOzeti | null; kayit: { klasor: string; dosyalar: string[] } | null } | null>(null);
  const [hata, setHata] = useState('');
  const [yazi, setYazi] = useState('');
  const [kayitVar, setKayitVar] = useState(false);

  const tuval = useRef<HTMLCanvasElement>(null);
  const kameraVideo = useRef<HTMLVideoElement>(null);
  const motor = useRef<SesMotoru | null>(null);
  const dinleyici = useRef<CanliDinleyici | null>(null);
  const kaydedici = useRef<Kaydedici | null>(null);
  const akislar = useRef<MediaStream[]>([]);
  const sahneId = useRef<string | null>(null);
  const asamaRef = useRef(asama);
  asamaRef.current = asama;
  const konusmalar = useRef(new Map<number, { kim: A.Kim; kesilen: A.Kim | null }>());
  const girisNo = useRef(0);
  const calanBas = useRef(new Map<CalOge, number>());
  const kullaniciBas = useRef<number | null>(null);
  const araSon = useRef({ metin: '', t: 0 });
  const sessizlikBas = useRef(0);
  const altyaziAnahtar = useRef<number | 'giris' | null>(null);
  const bilgiNo = useRef(0);
  const d = useRef<CizimDurumu>({
    baslik: '', bolumNo: 0, soru: null, sonSozler: false, katilimcilar: ['jarvis', 'ultron', 'friday'],
    renk: { jarvis: '#4de1ff', ultron: '#ff3344', friday: '#b36bff' }, ad: { jarvis: 'Jarvis', ultron: 'Ultron', friday: 'Friday' },
    kullanici: '', konusan: null, seviye: () => 0, kullaniciSeviye: 0, kullaniciKonusuyor: false, flas: null, altyazi: null, tepkiler: [],
    kamera: null, kameraYer: 'kose', perde: null,
  });

  const bilgi = (metin: string) => {
    const id = ++bilgiNo.current;
    setBilgiler(b => [...b.slice(-3), { id, metin }]);
    setTimeout(() => setBilgiler(b => b.filter(x => x.id !== id)), 5000);
  };
  const dokumEkle = (s: DokumSatiri) => setDokum(l => [...l.slice(-60), s]);

  // ---------------------------------------------------------------- Başlangıç verisi
  const yenile = () => A.sahneDurum().then(x => {
    setDurum(x);
    setSecili(s => s || x.bolumler.find(b => b.bolum)?.slug || '');
    d.current.kullanici = x.kullanici;
    for (const k of A.KIMLER) { d.current.renk[k] = x.ayar.karakterler[k].renk; d.current.ad[k] = x.ayar.karakterler[k].ad; }
  }).catch(e => setHata(e.message));
  useEffect(() => { void yenile(); }, []);
  // Giriş ve tepki seslerini seçim ekranındayken sunucuda ısıt (diske yazılır): sahne başlayınca anında çalsın
  const isindi = useRef(false);
  useEffect(() => {
    if (!durum || isindi.current) return;
    isindi.current = true;
    const isler = A.KIMLER.filter(k => durum.sesler[k]).flatMap(k => [...durum.ayar.karakterler[k].girisler, ...durum.ayar.karakterler[k].tepkiler]
      .map(x => () => fetch(A.sesUrl(k, x.metin, true), { headers: headers() }).then(r => r.arrayBuffer())));
    const t0 = performance.now();
    void havuz(isler).then(() => A.iz(`giriş/tepki sesleri ısındı · ${isler.length} · ${Math.round(performance.now() - t0)} ms`));
  }, [durum]);
  useEffect(() => { localStorage.setItem(SECENEK_ANAHTAR, JSON.stringify(secenek)); d.current.kameraYer = secenek.kameraYer; }, [secenek]);
  useEffect(() => {
    const b = durum?.bolumler.find(x => x.slug === secili)?.bolum;
    if (b && asamaRef.current === 'secim') { d.current.baslik = b.baslik; d.current.katilimcilar = b.katilimcilar; d.current.bolumNo = (durum?.aktif?.bolumNo ?? 0); }
  }, [secili, durum]);

  // ---------------------------------------------------------------- Tuval döngüsü
  useEffect(() => {
    let r = 0;
    const g = tuval.current!.getContext('2d')!;
    const kare = () => {
      const m = motor.current;
      const s = d.current;
      const t = performance.now();
      s.konusan = m?.konusan ?? null;
      s.seviye = k => m?.seviye(k) ?? 0;
      s.kullaniciSeviye = dinleyici.current?.seviye ?? 0;
      // Konuşma bitince altyazı kısa süre sonra kalkar (kullanıcının sözü bir karakter başlayana kadar kalır)
      if (m?.caliyor) sessizlikBas.current = 0; else if (!sessizlikBas.current) sessizlikBas.current = t;
      if (s.altyazi && s.altyazi.kim !== 'kullanici' && sessizlikBas.current && t - sessizlikBas.current > 2600) s.altyazi = null;
      s.tepkiler = s.tepkiler.filter(o => t - o.t < 2500);
      m?.muzikDuck();
      ciz(g, s, t);
      r = requestAnimationFrame(kare);
    };
    r = requestAnimationFrame(kare);
    return () => cancelAnimationFrame(r);
  }, []);

  // ---------------------------------------------------------------- Olaylar
  const motorOlaylari = {
    basladi(o: CalOge, sure: number) {
      calanBas.current.set(o, kaydedici.current?.t() ?? 0);
      const s = d.current;
      // Altyazı cümle cümle: her cümle sesi başladığında kendi başına görünür (uzunsa sesle sayfa sayfa ilerler).
      // Aynı konuşmanın devamında ad ve belirme tekrar oynamaz.
      const onceki = s.altyazi;
      const a = altyaziAnahtar.current;
      const ayni = !!onceki && onceki.kim === o.kim && (a === 'giris' || a === o.id);
      const simdi = performance.now();
      s.altyazi = { kim: o.kim, metin: o.metin, atif: o.atif ?? null, t: ayni ? onceki!.t : simdi, bas: simdi, sure: Math.max(300, sure * 1000) };
      altyaziAnahtar.current = o.tur === 'giris' ? 'giris' : o.id;
      if (o.kesen) s.flas = { kim: o.kim, t: performance.now() };
    },
    bitti(o: CalOge, kesildi: boolean) {
      const bas = calanBas.current.get(o);
      calanBas.current.delete(o);
      const k = kaydedici.current;
      if (k && bas !== undefined) k.olay({ bas, bit: k.t(), kim: o.kim, metin: kesildi ? `${o.metin} —` : o.metin });
    },
    tepki(kim: A.Kim, metin: string, sure: number) {
      d.current.tepkiler.push({ kim, metin, t: performance.now() });
      const k = kaydedici.current;
      if (k) k.olay({ bas: k.t(), bit: k.t() + sure * 1000, kim, metin, tepki: true });
    },
    gecikme(ms: number) { setGecikmeler(g => [...g.slice(-19), Math.round(ms)]); A.iz(`ilk ses: ${Math.round(ms)} ms`); },
  };

  const olay = (o: A.SOlay) => {
    if (o.olay === 'acildi') {
      if (o.origin !== clientId) return;
      sahneId.current = o.sahne ?? null;
      const s = d.current;
      s.baslik = o.bolum.baslik; s.bolumNo = o.bolumNo; s.katilimcilar = o.katilimcilar; s.kullanici = o.kullanici; s.soru = null; s.sonSozler = false;
      for (const k of o.katilimcilar as A.Kim[]) { s.renk[k] = o.karakterler[k].renk; s.ad[k] = o.karakterler[k].ad; }
      const m = motor.current;
      if (m) {
        // Giriş ve tepki sesleri önceden (diske kalıcı): kullanıcı susar susmaz çalabilsin
        const isler = (o.katilimcilar as A.Kim[]).flatMap(k => [...o.karakterler[k].girisler, ...o.karakterler[k].tepkiler].map((x: string) => () => m.hazirla(k, x, true)));
        const t0 = performance.now();
        void havuz(isler).then(() => A.iz(`giriş/tepki sesleri hazır · ${isler.length} · ${Math.round(performance.now() - t0)} ms`));
      }
      A.iz(`sahne açıldı · ${o.slug} · bölüm ${o.bolumNo} · hafızada ${o.hafizaBolum} bölüm`);
      return;
    }
    if (!sahneId.current || o.sahne !== sahneId.current) return;
    const m = motor.current;
    switch (o.olay) {
      case 'durum': setSahneDurumu(o.durum); return;
      case 'kullanici':
        // Önceki üretimden kuyrukta kalan cümleler yeni cevabın önüne geçmesin
        if (m?.caliyor) m.durdur();
        m?.yeniTur();
        dokumEkle({ kim: 'kullanici', metin: o.metin });
        return;
      case 'giris': m?.ekle({ tur: 'giris', id: -++girisNo.current, kim: o.kim, sira: 0, metin: o.metin }); return;
      case 'konusma': konusmalar.current.set(o.id, { kim: o.kim, kesilen: o.kesilen }); return;
      case 'cumle': {
        const k = konusmalar.current.get(o.id);
        m?.ekle({ tur: 'cumle', id: o.id, kim: o.kim, sira: o.sira, metin: o.metin, atif: o.atif, kesen: !!k?.kesilen && o.sira === 0 });
        if (o.sira === 0) dokumEkle({ kim: o.kim, metin: o.metin }); else setDokum(l => { const s = [...l]; const i = s.findLastIndex(x => x.kim === o.kim && !x.tepki); if (i >= 0) s[i] = { ...s[i], metin: `${s[i].metin} ${o.metin}` }; return s; });
        return;
      }
      case 'kes_planli': m?.planliKes(o.id, son => { void A.sahneKesildi(son.id, son.sira); }); return;
      case 'tepki': m?.tepki(o.kim, o.metin, o.hedef); dokumEkle({ kim: o.kim, metin: o.metin, tepki: true }); return;
      case 'kisa_kes': { const s = m?.kisaKes(); if (s) void A.sahneKes(s); return; }
      case 'sus': { const s = m?.durdur(); if (s) void A.sahneKes(s); return; }
      case 'soru':
        d.current.soru = { no: o.no, metin: o.metin, toplam: o.toplam }; d.current.sonSozler = false;
        kaydedici.current?.isaret(o.metin);
        return;
      case 'son_sozler': d.current.sonSozler = true; kaydedici.current?.isaret('Son sözler'); return;
      case 'bilgi': bilgi(o.metin); return;
      case 'unutuldu': bilgi('Son söylenen unutuldu'); return;
      case 'hata': bilgi(`⚠ ${o.mesaj}`); A.iz('hata:', o.mesaj); return;
      case 'kapandi': void kapanis(o.ozet ?? null); return;
    }
  };
  const olayRef = useRef(olay);
  olayRef.current = olay;
  useEffect(() => { A.sahneDinle(o => olayRef.current(o)); return () => A.sahneDinle(null); }, []);

  // ---------------------------------------------------------------- Sahne aç / kapat
  const temizle = () => {
    dinleyici.current?.durdur(); dinleyici.current = null;
    motor.current?.durdur();
    void motor.current?.ctx.close().catch(() => {});
    motor.current = null;
    for (const a of akislar.current) a.getTracks().forEach(t => t.stop());
    akislar.current = [];
    d.current.kamera = null;
    sahneId.current = null;
  };
  useEffect(() => () => {
    // Panel kapanırken sahne açıksa: kayıt kapatılır, sahne arşivlenir
    if (asamaRef.current === 'sahne') { void kaydedici.current?.bitir(); void A.sahneBitir().catch(() => {}); }
    temizle();
  }, []);

  const baslat = async () => {
    const ozel = konu.split('\n').map(x => x.trim()).filter(Boolean);
    if (!secili && !ozel.length) return;
    setHata(''); setAsama('hazirlaniyor'); setDokum([]); setGecikmeler([]); setSonuc(null);
    try {
      // Yazılan konu: önce bölüm dosyası olur (ilk satır konu/soru, diğer satırlar sıradaki sorular)
      let slug = secili;
      if (ozel.length) {
        slug = (await A.ozelBolum(ozel[0], ozel.slice(1))).slug;
        d.current.baslik = ozel[0]; d.current.katilimcilar = [...A.KIMLER];
      }
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      await ctx.resume();
      const m = new SesMotoru(ctx, motorOlaylari);
      motor.current = m;
      if (import.meta.env.DEV) (window as any).__sahne = { motor: m, d: d.current };
      m.muzik(secenek.muzik);
      if (secenek.kamera) {
        const kam = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }).catch(() => null);
        if (kam && kameraVideo.current) { akislar.current.push(kam); kameraVideo.current.srcObject = kam; await kameraVideo.current.play().catch(() => {}); d.current.kamera = kameraVideo.current; }
        else bilgi('Kamera açılamadı: kullanıcı yuvası boş kalır');
      }
      const mik = secenek.kayit ? await navigator.mediaDevices.getUserMedia({ audio: mikrofonKisiti({ echoCancellation: true, noiseSuppression: true, autoGainControl: true }) }).catch(() => null) : null;
      if (mik) akislar.current.push(mik);
      const din = new CanliDinleyici({
        sessizlikMs: secenek.sessizlik,
        konusuyorMu: () => !!motor.current?.caliyor,
        sonCumleler: () => motor.current?.sonCumleler ?? [],
        onAraGir: () => {
          const s = motor.current?.durdur();
          A.iz('araya girildi', s ?? '');
          if (s) void A.sahneKes(s);
        },
        onAra: metin => {
          const s = d.current;
          if (kullaniciBas.current === null) kullaniciBas.current = kaydedici.current?.t() ?? 0;
          s.kullaniciKonusuyor = true;
          s.altyazi = { kim: 'kullanici', metin, t: s.altyazi?.kim === 'kullanici' ? s.altyazi.t : performance.now() };
          const a = araSon.current;
          if (metin !== a.metin && performance.now() - a.t > 250) { araSon.current = { metin, t: performance.now() }; void A.sahneAra(metin); }
        },
        onSoz: (metin, sustu) => {
          const s = d.current;
          s.kullaniciKonusuyor = false;
          s.altyazi = { kim: 'kullanici', metin, t: s.altyazi?.kim === 'kullanici' ? s.altyazi.t : performance.now() };
          const k = kaydedici.current;
          if (k) k.olay({ bas: kullaniciBas.current ?? Math.max(0, k.t() - 2000), bit: k.t() - (performance.now() - sustu), kim: 'kullanici', metin });
          kullaniciBas.current = null;
          if (motor.current) motor.current.sustu = sustu;
          A.sahneSoz(metin).catch(e => bilgi(e.message));
        },
        onHata: m2 => bilgi(m2),
      });
      await din.baslat();
      dinleyici.current = din;
      if (secenek.kayit) {
        const k = new Kaydedici(ctx, m, tuval.current!, mik);
        await k.baslat(slug);
        kaydedici.current = k;
        setKayitVar(true);
      } else { kaydedici.current = null; setKayitVar(false); }
      await A.sahneBaslat(slug);
      setAsama('sahne');
    } catch (e) {
      setHata((e as Error).message);
      await kaydedici.current?.bitir().catch(() => null);
      kaydedici.current = null;
      temizle();
      setAsama('secim');
    }
  };

  const kapanis = async (ozet: A.BolumOzeti | null) => {
    if (asamaRef.current === 'kapaniyor' || asamaRef.current === 'bitti') return;
    setAsama('kapaniyor');
    dinleyici.current?.durdur(); dinleyici.current = null;
    // Çalan cümle biter, kuyrukta bekleyenler atılır (en fazla 20 sn)
    motor.current?.kisaKes();
    const t0 = performance.now();
    while (motor.current?.caliyor && performance.now() - t0 < 20_000) await new Promise(r => setTimeout(r, 200));
    await new Promise(r => setTimeout(r, 1200));
    const kayit = await kaydedici.current?.bitir().catch(e => { bilgi(`kayıt: ${e.message}`); return null; }) ?? null;
    kaydedici.current = null;
    setKayitVar(false);
    temizle();
    setSonuc({ ozet, kayit });
    setAsama('bitti');
  };

  /** Klavye/düğme: çalanı sustur ve sunucu dökümünü oraya kadar kırp */
  const susVeKes = async () => {
    const m = motor.current;
    if (!m?.caliyor) return;
    const s = m.durdur();
    if (s) await A.sahneKes(s);
  };
  const sozVer = async (kim: A.Kim) => { if (!d.current.katilimcilar.includes(kim)) return; await susVeKes(); A.sahneSozVer(kim).catch(e => bilgi(e.message)); };
  const komut = async (tip: Parameters<typeof A.sahneKomut>[0]) => {
    if (tip === 'siradaki_soru' || tip === 'son_sozler') await susVeKes();
    if (tip === 'sus') { const s = motor.current?.durdur(); if (s) void A.sahneKes(s); }
    A.sahneKomut(tip).catch(e => bilgi(e.message));
  };
  const yaziGonder = () => {
    const t = yazi.trim();
    if (!t) return;
    setYazi('');
    void susVeKes().then(() => { if (motor.current) motor.current.sustu = performance.now(); d.current.altyazi = { kim: 'kullanici', metin: t, t: performance.now() }; A.sahneSoz(t).catch(e => bilgi(e.message)); });
  };
  const cik = async () => {
    if (asamaRef.current === 'sahne') { await A.sahneBitir().catch(() => null); return; } // kapandi olayı kapanışı yapar
    onClose();
  };

  // ---------------------------------------------------------------- Klavye
  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      const yaziyor = e.target instanceof HTMLElement && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const a = asamaRef.current;
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (a === 'sahne') void komut('sus'); else if (panel) setPanel(null); else if (a === 'secim' || a === 'bitti') onClose();
        return;
      }
      if (yaziyor || e.repeat) return;
      if (e.code === 'KeyL') { setGelistirici(v => !v); return; }
      if (a !== 'sahne') return;
      const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (i >= 0) { e.preventDefault(); void sozVer(A.KIMLER[i]); return; }
      if (e.code === 'KeyN') { e.preventDefault(); void komut('siradaki_soru'); }
    };
    window.addEventListener('keydown', tus, true);
    return () => window.removeEventListener('keydown', tus, true);
  });

  // ---------------------------------------------------------------- Görünüm
  const ort = gecikmeler.length ? Math.round(gecikmeler.reduce((a, b) => a + b, 0) / gecikmeler.length) : null;
  const bolumler = durum?.bolumler ?? [];
  const k = durum?.ayar.karakterler;
  return (
    <div className={`sahne${asama === 'sahne' && gelistirici ? ' yan-panel' : ''}`}>
      <canvas ref={tuval} width={G} height={Y} className="sahne-tuval" />
      <video ref={kameraVideo} className="sahne-kamera-kaynak" muted playsInline />

      {asama === 'secim' && (
        <div className="sahne-kart sahne-secim">
          <div className="sahne-kart-ust"><h2>Sahne Modu</h2><button className="sahne-x" onClick={onClose} aria-label="Kapat">✕</button></div>
          {durum?.demo && <p className="sahne-uyari">Beyin bağlı değil (demo): karakterler sabit kısa repliklerle konuşur.</p>}
          {durum && A.KIMLER.filter(x => !durum.sesler[x]).length > 0 && <p className="sahne-uyari">Sesi olmayan: {A.KIMLER.filter(x => !durum.sesler[x]).map(x => k?.[x].ad).join(', ')} (altyazı sessiz geçer).</p>}
          <label className={`sahne-konu${konu.trim() ? ' secili' : ''}`}>
            <strong>Kendi konunu yaz</strong>
            <textarea rows={2} value={konu} onChange={e => setKonu(e.target.value)} placeholder="Örn: Yapay zekâ bir gün dünyayı ele geçirebilir mi?  (Her satır bir soru; ilk satır konu olur.)" />
            <small>{konu.trim() ? 'Sahne bu konuyla açılır; ilk soru kendiliğinden masaya gelir. Bölüm listeye de kaydedilir.' : 'Boş bırakırsan aşağıdan seçtiğin bölüm açılır.'}</small>
          </label>
          <div className={`sahne-bolumler${konu.trim() ? ' pasif' : ''}`}>
            {bolumler.map(b => (
              <button key={b.slug} className={`sahne-bolum${secili === b.slug && !konu.trim() ? ' secili' : ''}`} disabled={!b.bolum} onClick={() => { setSecili(b.slug); setKonu(''); }}>
                {b.bolum ? <>
                  <strong>{b.bolum.baslik}</strong>
                  <span>{b.bolum.konu}</span>
                  <small>{b.bolum.katilimcilar.map(x => k?.[x].ad ?? x).join(' · ')} · {b.bolum.sorular.length} soru · {b.bolum.sure_hedefi_dk} dk</small>
                </> : <><strong>{b.slug}.json</strong><small className="sahne-hata">{b.hata}</small></>}
              </button>
            ))}
            {!bolumler.length && <p>Bölüm yok. <code>server/data/sahne/bolumler/</code> içine bir JSON ekleyin.</p>}
          </div>
          <div className="sahne-secenekler">
            <label><input type="checkbox" checked={secenek.kayit} onChange={e => setSecenek(s => ({ ...s, kayit: e.target.checked }))} /> Kaydet (video + ayrı sesler + altyazı)</label>
            <label><input type="checkbox" checked={secenek.kamera} onChange={e => setSecenek(s => ({ ...s, kamera: e.target.checked }))} /> Kamera</label>
            <label>Kamera yeri <select value={secenek.kameraYer} onChange={e => setSecenek(s => ({ ...s, kameraYer: e.target.value as Secenek['kameraYer'] }))}><option value="kose">köşe</option><option value="orta">orta</option></select></label>
            <label><input type="checkbox" checked={secenek.muzik} onChange={e => setSecenek(s => ({ ...s, muzik: e.target.checked }))} /> Alçak müzik yatağı</label>
            <label>Sessizlik eşiği {secenek.sessizlik} ms <input type="range" min={350} max={900} step={25} value={secenek.sessizlik} onChange={e => setSecenek(s => ({ ...s, sessizlik: +e.target.value }))} /></label>
          </div>
          {hata && <p className="sahne-hata">{hata}</p>}
          <div className="sahne-dugmeler">
            <button className="sahne-ana" disabled={!secili && !konu.trim()} onClick={() => void baslat()}>{konu.trim() ? 'Bu konuyla başlat' : 'Sahneyi başlat'}</button>
            <button onClick={() => setPanel('ayar')}>Doğallık ve hız</button>
            <button onClick={() => setPanel('hafiza')}>Hafıza</button>
          </div>
          <p className="sahne-ipucu">Sesli komutlar: "Ultron, sen ne düşünüyorsun?", "kısa kes", "sus", "sıradaki soru", "son sözler", "bunu unutma", "bunu unut", "sahneyi kapat". Tuşlar: 1/2/3 söz ver · N sıradaki soru · Esc sus · L geliştirici öğelerini gizle.</p>
        </div>
      )}

      {asama === 'hazirlaniyor' && <div className="sahne-kart sahne-kucuk">Sahne hazırlanıyor… (mikrofon{secenek.kamera ? ', kamera' : ''}{secenek.kayit ? ', kayıt' : ''})</div>}
      {asama === 'kapaniyor' && <div className="sahne-kart sahne-kucuk">Bölüm arşivleniyor{kayitVar ? ' ve kayıt dosyaları yazılıyor' : ''}…</div>}

      {asama === 'bitti' && sonuc && (
        <div className="sahne-kart sahne-sonuc">
          <div className="sahne-kart-ust"><h2>{sonuc.ozet ? `Bölüm ${sonuc.ozet.no}: ${sonuc.ozet.baslik}` : 'Sahne kapandı'}</h2><button className="sahne-x" onClick={onClose} aria-label="Kapat">✕</button></div>
          {sonuc.kayit && <p className="sahne-kayit-yolu">Kayıt: <code>server/data/sahne/kayitlar/{sonuc.kayit.klasor}/</code><br /><small>{sonuc.kayit.dosyalar.join(' · ')}</small></p>}
          {sonuc.ozet ? <OzetGoster o={sonuc.ozet} ad={x => (x === 'kullanici' ? durum?.kullanici ?? '' : k?.[x as A.Kim]?.ad ?? x)} /> : <p>Arşivlenecek kadar konuşma olmadı.</p>}
          <div className="sahne-dugmeler">
            <button className="sahne-ana" onClick={() => { setAsama('secim'); setSonuc(null); void yenile(); }}>Yeni bölüm</button>
            <button onClick={() => setPanel('hafiza')}>Hafıza</button>
            <button onClick={onClose}>Çık</button>
          </div>
        </div>
      )}

      {asama === 'sahne' && gelistirici && (
        <div className="sahne-gelistirici">
          <div className="sahne-durum">
            {kayitVar && <span className="sahne-rec">● KAYIT</span>}
            <span>{sahneDurumu || '—'}</span>
            <span>ilk ses: {gecikmeler.at(-1) ?? '—'} ms{ort !== null ? ` · ort ${ort}` : ''}</span>
          </div>
          <div className="sahne-dugmeler kucuk">
            {d.current.katilimcilar.map(x => <button key={x} style={{ borderColor: k?.[x].renk }} onClick={() => void sozVer(x)}>{A.KIMLER.indexOf(x) + 1} {k?.[x].ad}</button>)}
            <button onClick={() => void komut('siradaki_soru')}>N Sıradaki soru</button>
            <button onClick={() => void komut('son_sozler')}>Son sözler</button>
            <button onClick={() => void komut('kisa_kes')}>Kısa kes</button>
            <button onClick={() => void komut('sus')}>Esc Sus</button>
            <button onClick={() => void komut('unutma')}>📌 Unutma</button>
            <button onClick={() => void komut('unut')}>🗑 Unut</button>
            <button onClick={() => setPanel(p => (p === 'ayar' ? null : 'ayar'))}>Ayarlar</button>
            <button onClick={() => { motor.current?.muzik(!secenek.muzik); setSecenek(s => ({ ...s, muzik: !s.muzik })); }}>Müzik {secenek.muzik ? 'açık' : 'kapalı'}</button>
            <button className="sahne-kapat" onClick={() => void cik()}>Sahneyi kapat</button>
          </div>
          <form className="sahne-yazi" onSubmit={e => { e.preventDefault(); yaziGonder(); }}>
            <input value={yazi} onChange={e => setYazi(e.target.value)} placeholder="Yazarak söyle (mikrofonsuz deneme)…" />
          </form>
          <div className="sahne-dokum">
            {dokum.slice(-14).map((s, i) => (
              <div key={i} className={s.tepki ? 'tepki' : ''} style={{ color: s.kim === 'kullanici' ? '#fff' : k?.[s.kim].renk }}>
                <b>{s.kim === 'kullanici' ? durum?.kullanici : k?.[s.kim].ad}:</b> {s.metin}
              </div>
            ))}
          </div>
          <div className="sahne-bilgiler">{bilgiler.map(b => <div key={b.id}>{b.metin}</div>)}</div>
        </div>
      )}

      {panel === 'ayar' && durum && <AyarPaneli ayar={durum.ayar} kapat={() => setPanel(null)} kaydedildi={a => setDurum(x => (x ? { ...x, ayar: { ...x.ayar, ...a } } : x))} />}
      {panel === 'hafiza' && <HafizaPaneli kapat={() => setPanel(null)} ad={x => (x === 'kullanici' ? durum?.kullanici ?? '' : k?.[x as A.Kim]?.ad ?? x)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Bölüm özeti

const ALAN_ADI: Record<string, string> = { tutumlar: 'Tutumlar', kullanici: 'Kullanıcının görüşleri ve kararları', cozulmeyen: 'Çözülmeyen tartışmalar', anlar: 'Espriler, lakaplar, anlar', sonraya: 'Sonraki bölümlere', onemli: '📌 Önemli' };

function OzetGoster({ o, ad }: { o: A.BolumOzeti; ad(k: string): string }) {
  return (
    <div className="sahne-ozet">
      <small>{o.tarih} · {o.konu}</small>
      {(['tutumlar', 'kullanici', 'cozulmeyen', 'anlar', 'sonraya', 'onemli'] as const).map(alan => o[alan]?.length ? (
        <section key={alan}>
          <h4>{alan === 'kullanici' ? `${ad('kullanici')}: görüşler ve kararlar` : ALAN_ADI[alan]}</h4>
          <ul>{o[alan].map(x => <li key={x.id}>{x.kim ? <b>{ad(x.kim)}: </b> : null}{x.metin}{x.arguman ? <em> · en güçlü argüman: {x.arguman}</em> : null}</li>)}</ul>
        </section>
      ) : null)}
    </div>
  );
}

// ---------------------------------------------------------------- Ayarlar

function AyarPaneli({ ayar, kapat, kaydedildi }: { ayar: A.SahneAyar; kapat(): void; kaydedildi(a: A.SahneAyar): void }) {
  const [dog, setDog] = useState(ayar.dogallik);
  const [hiz, setHiz] = useState<Record<A.Kim, number>>(Object.fromEntries(A.KIMLER.map(k => [k, ayar.karakterler[k].hiz])) as Record<A.Kim, number>);
  const zaman = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kaydet = (p: Parameters<typeof A.ayarKaydet>[0]) => {
    if (zaman.current) clearTimeout(zaman.current);
    zaman.current = setTimeout(() => A.ayarKaydet(p).then(kaydedildi).catch(() => {}), 350);
  };
  const DOG: [keyof A.Dogallik, string][] = [['espri', 'Espri sıklığı'], ['kesme', 'Söz kesme sıklığı'], ['tepki', 'Kısa tepki sıklığı'], ['atif', 'Geçmişe atıf sıklığı']];
  return (
    <div className="sahne-kart sahne-panel">
      <div className="sahne-kart-ust"><h3>Doğallık ve hız</h3><button className="sahne-x" onClick={kapat} aria-label="Kapat">✕</button></div>
      {DOG.map(([a, ad]) => (
        <label key={a} className="sahne-kaydirici">{ad} <b>{Math.round(dog[a] * 100)}%</b>
          <input type="range" min={0} max={1} step={0.05} value={dog[a]} onChange={e => { const v = { ...dog, [a]: +e.target.value }; setDog(v); kaydet({ dogallik: v, hiz }); }} />
        </label>
      ))}
      {A.KIMLER.map(k => (
        <label key={k} className="sahne-kaydirici" style={{ color: ayar.karakterler[k].renk }}>{ayar.karakterler[k].ad} hızı <b>{hiz[k].toFixed(2)}×</b>
          <input type="range" min={0.7} max={1.2} step={0.02} value={hiz[k]} onChange={e => { const v = { ...hiz, [k]: +e.target.value }; setHiz(v); kaydet({ dogallik: dog, hiz: v }); }} />
        </label>
      ))}
      <p className="sahne-ipucu">Sınırlar sabittir: dakikada en fazla 1 planlı kesme ve 2 kısa tepki; kullanıcı konuşurken karakterler araya girmez.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Hafıza

const KARAKTER_ALANI: Record<string, string> = { gorusler: 'Görüşler', iliskiler: 'İlişkiler', sakalar: 'Süregelen şakalar', degisimler: 'Fikir değişimleri' };

function HafizaPaneli({ kapat, ad }: { kapat(): void; ad(k: string): string }) {
  const [h, setH] = useState<A.Hafiza | null>(null);
  const [hata, setHata] = useState('');
  const yukle = () => A.hafizaGetir().then(setH).catch(e => setHata(e.message));
  useEffect(() => { void yukle(); }, []);
  const sil = (yer: A.Yer, id: string) => A.hafizaSil(yer, id).then(yukle).catch(e => setHata(e.message));
  const duzenle = (yer: A.Yer, id: string, metin: string) => A.hafizaDuzenle(yer, id, metin).then(yukle).catch(e => setHata(e.message));
  const Oge = ({ yer, o }: { yer: A.Yer; o: A.Oge }) => {
    const [d, setD] = useState<string | null>(null);
    return (
      <li>
        {d === null ? <span onDoubleClick={() => setD(o.metin)} title="Düzenlemek için çift tıkla">{o.kim ? <b>{ad(o.kim)}: </b> : null}{o.metin}{o.sebep ? <em> ({o.sebep})</em> : null}</span>
          : <input autoFocus value={d} onChange={e => setD(e.target.value)} onBlur={() => { if (d.trim() && d !== o.metin) void duzenle(yer, o.id, d.trim()); setD(null); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { e.stopPropagation(); setD(null); } }} />}
        <button className="sahne-sil" onClick={() => void sil(yer, o.id)} aria-label="Sil">✕</button>
      </li>
    );
  };
  return (
    <div className="sahne-kart sahne-panel sahne-hafiza">
      <div className="sahne-kart-ust"><h3>Kalıcı hafıza</h3><button className="sahne-x" onClick={kapat} aria-label="Kapat">✕</button></div>
      {hata && <p className="sahne-hata">{hata}</p>}
      {!h ? <p>Yükleniyor…</p> : <>
        <h4>Karakterler</h4>
        {A.KIMLER.map(k => {
          const kh = h.karakterler[k];
          const bos = !kh || Object.values(kh).every(l => !l.length);
          return (
            <details key={k}>
              <summary>{ad(k)} {bos ? '(boş)' : ''}</summary>
              {kh && (Object.keys(KARAKTER_ALANI) as (keyof A.KarakterHafiza)[]).map(alan => kh[alan]?.length ? (
                <section key={alan}><h5>{KARAKTER_ALANI[alan]}</h5><ul>{kh[alan].map(o => <Oge key={o.id} yer={{ kim: k, alan }} o={o} />)}</ul></section>
              ) : null)}
            </details>
          );
        })}
        <h4>Bölümler</h4>
        {!h.bolumler.length && <p>Henüz bölüm yok.</p>}
        {[...h.bolumler].reverse().map(b => (
          <details key={b.no}>
            <summary>Bölüm {b.no}: {b.baslik} <small>{b.tarih}</small></summary>
            {(['tutumlar', 'kullanici', 'cozulmeyen', 'anlar', 'sonraya', 'onemli'] as const).map(alan => b[alan]?.length ? (
              <section key={alan}><h5>{ALAN_ADI[alan]}</h5><ul>{b[alan].map(o => <Oge key={o.id} yer={{ bolum: b.no, alan }} o={o} />)}</ul></section>
            ) : null)}
            <button className="sahne-tehlike" onClick={() => { if (confirm(`Bölüm ${b.no} hafızadan tamamen silinsin mi? (Karakterlerin bu bölümden öğrendikleri de silinir)`)) void A.bolumSil(b.no).then(yukle); }}>Bölümü hafızadan sil</button>
          </details>
        ))}
        <p className="sahne-ipucu">Çift tıkla: düzenle · ✕: sil (o maddeden türetilen benzer karakter maddeleri de silinir).</p>
      </>}
    </div>
  );
}
