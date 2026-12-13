// Ultron'un Gözü · ajan hissi: kilitlenince tarama sahnesi (uydu görüntüsüne yaklaşma, ızgara, tarama çizgisi, sorgu satırları)
// ve en yakın web kamerası penceresi. Görüntü: NASA GIBS (VIIRS NOAA-20 günlük gerçek renk; yoksa Blue Marble). Kamera: Windy Webcams.
// Satırlar yalnızca gerçekten yapılan sorguları söyler (kaynak adları dosyadan gelir); süs için uydurma veri yok.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Kamera, KameraCevap } from '../api';
import { efekt } from './efekt';

const Z = 8; // ~1,4° karo: hedefin yeri kaba ızgarada kalır
const GUN = () => new Date(Date.now() - 36 * 3600_000).toISOString().slice(0, 10); // dünkü tam geçiş
const gibs = (x: number, y: number) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${GUN()}/GoogleMapsCompatible_Level9/${Z}/${y}/${x}.jpg`;
const mermer = (x: number, y: number) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/${Z}/${y}/${x}.jpeg`;

/** Web Mercator karo konumu (kesirli) */
export function karo(lat: number, lon: number, z = Z) {
  const n = 2 ** z, la = Math.max(-85, Math.min(85, lat)) * (Math.PI / 180);
  return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n };
}
const yon = (lat: number, lon: number) => `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'K' : 'G'} ${Math.abs(lon).toFixed(4)}°${lon >= 0 ? 'D' : 'B'}`;

export interface TaramaIstegi { no: number; lat: number | null; lon: number | null; satirlar: string[]; etiket: string }

/** Kilit tarama sahnesi: ~2,5 sn. Satırlar tek tek gelir (cıvıltı), sonunda kilit sesi; görüntü kırmızı taramadan gerçek renge açılır. */
export function TaramaPaneli({ t, en }: { t: TaramaIstegi; en?: boolean }) {
  const [n, setN] = useState(0);
  const [bitti, setBitti] = useState(false);
  useEffect(() => {
    setN(0); setBitti(false);
    efekt.tarama();
    const zaman: number[] = [];
    t.satirlar.forEach((_, i) => zaman.push(window.setTimeout(() => { setN(i + 1); efekt.sorgu(); }, 260 + i * 330)));
    zaman.push(window.setTimeout(() => { setBitti(true); efekt.kilit(); }, 380 + t.satirlar.length * 330));
    return () => zaman.forEach(clearTimeout);
  }, [t.no]); // eslint-disable-line react-hooks/exhaustive-deps

  const mozaik = useMemo(() => {
    if (t.lat == null || t.lon == null) return null;
    const k = karo(t.lat, t.lon), tx = Math.floor(k.x), ty = Math.floor(k.y), m = 2 ** Z;
    const kareler: { x: number; y: number; sol: number; ust: number }[] = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const y = ty + j; if (y < 0 || y >= m) continue;
      kareler.push({ x: (((tx + i) % m) + m) % m, y, sol: (i + 1) * 256, ust: (j + 1) * 256 });
    }
    return { kareler, px: (k.x - (tx - 1)) * 256, py: (k.y - (ty - 1)) * 256 };
  }, [t.lat, t.lon]);

  return (
    <section className={`ug-tara${bitti ? ' bitti' : ''}${en ? ' kisa' : ''}`} key={t.no}>
      <div className="ug-tara-goruntu">
        {mozaik ? (
          <div className="ug-tara-mozaik" style={{ left: `calc(50% - ${mozaik.px}px)`, top: `calc(50% - ${mozaik.py}px)`, transformOrigin: `${mozaik.px}px ${mozaik.py}px` }}>
            {mozaik.kareler.map(k => (
              <img key={`${k.x}-${k.y}`} src={gibs(k.x, k.y)} alt="" draggable={false} style={{ left: k.sol, top: k.ust }}
                onError={e => { const im = e.currentTarget; if (!im.dataset.yedek) { im.dataset.yedek = '1'; im.src = mermer(k.x, k.y); } }} />
            ))}
          </div>
        ) : <div className="ug-tara-radar"><i /><i /><i /></div>}
        <div className="ug-tara-izgara" />
        <div className="ug-tara-cizgi" />
        <div className="ug-tara-arti"><i /><i /></div>
        <span className="ug-tara-ust">{bitti ? 'GÖRÜNTÜ NETLEŞTİ' : 'TARANIYOR'} · {t.etiket}</span>
        {t.lat != null && t.lon != null && <span className="ug-tara-alt">{yon(t.lat, t.lon)}</span>}
        {mozaik && <span className="ug-tara-atif">NASA GIBS · VIIRS</span>}
      </div>
      <ol className="ug-tara-satir">
        {t.satirlar.slice(0, n).map((s, i) => <li key={i} className={i === t.satirlar.length - 1 && bitti ? 'son' : ''}>› {s}{i < t.satirlar.length - 1 || bitti ? <b> OK</b> : <i className="ug-imlec" />}</li>)}
      </ol>
    </section>
  );
}

export type KameraDurum = { durum: 'yukleniyor' } | { durum: 'tamam'; k: Kamera } | { durum: 'yok' | 'anahtar' | 'hata'; hata?: string };
export const kameraDurumu = (c: KameraCevap | null): KameraDurum => (c?.kamera ? { durum: 'tamam', k: c.kamera } : { durum: c?.sebep ?? 'hata', hata: c?.hata } as KameraDurum);

/** Görünüm: canlı video (YouTube ya da Windy canlı oynatıcı), anlık fotoğraf ya da zaman atlamalı */
type Gorunum = 'canli' | 'foto' | 'zaman';
const ilkGorunum = (k: Kamera): Gorunum => (k.canliOynatici ? 'canli' : 'foto');
const tarih = (t: number | null) => (t ? new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

function Ekran({ k, g, onYuklendi, onTikla }: { k: Kamera; g: Gorunum; onYuklendi?(): void; onTikla?(): void }) {
  // Windy yayın sayfası kendi sekmesini açmasın diye kum havuzunda (açılır pencere izni yok); YouTube resmî gömme oynatıcısı olduğu gibi
  if (g === 'canli' && k.canliOynatici) return k.kaynak === 'youtube'
    ? <iframe src={k.canliOynatici} title={k.ad} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" onLoad={onYuklendi} />
    : <iframe src={k.canliOynatici} title={k.ad} allow="autoplay; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation" onLoad={onYuklendi} />;
  if (g === 'zaman' && k.oynatici) return <iframe src={k.oynatici} title={k.ad} allow="autoplay; fullscreen" onLoad={onYuklendi} />;
  return k.resim ? <img src={k.resim} alt={k.ad} onLoad={onYuklendi} onClick={onTikla} title={onTikla ? 'Büyütmek için tıkla' : 'Küçültmek için tıkla'} className={onTikla ? 'tikla' : ''} /> : null;
}
function Dugmeler({ k, g, setG, ekstra }: { k: Kamera; g: Gorunum; setG(g: Gorunum): void; ekstra?: React.ReactNode }) {
  const yt = k.kaynak === 'youtube';
  return (
    <div className="ug-kam-dugme">
      {!yt && k.canliOynatici && g !== 'canli' && <button onClick={() => setG('canli')}>● CANLI</button>}
      {!yt && k.resim && g !== 'foto' && <button onClick={() => setG('foto')}>FOTOĞRAF</button>}
      {!yt && k.oynatici && g !== 'zaman' && <button onClick={() => setG('zaman')}>ZAMAN ATLAMALI</button>}
      <a href={k.sayfa} target="_blank" rel="noopener noreferrer">{yt ? "YOUTUBE'DA AÇ ↗" : "WINDY'DE AÇ ↗"}</a>
      {ekstra}
    </div>
  );
}
function Atif({ k }: { k: Kamera }) {
  if (k.kaynak === 'youtube') return <small>Canlı yayın: YouTube · {k.kanal ?? 'kanal'}{k.konum === 'baslik' ? ' · konum başlıktan tahmini' : ''}</small>;
  return <small>Webcams provided by <a href="https://www.windy.com/" target="_blank" rel="noopener noreferrer">windy.com</a> — <a href="https://www.windy.com/webcams/add" target="_blank" rel="noopener noreferrer">add a webcam</a></small>;
}
const altSatir = (k: Kamera) => [k.sehir, k.ulke].filter(Boolean).join(' · ') + (k.t ? ` · ${tarih(k.t)}` : '');
const etiket = (k: Kamera, g: Gorunum) => (g === 'canli' ? (k.kaynak === 'youtube' ? 'CANLI YAYIN' : 'CANLI KAMERA') : g === 'zaman' ? 'ZAMAN ATLAMALI' : 'ANLIK FOTOĞRAF');

/** En yakın kamera: önce statik, sonra canlı video (varsa) ya da son fotoğraf. Tıkla/⤢ → uygulama içinde büyür. */
export function KameraPenceresi({ d, onKapat }: { d: KameraDurum; onKapat?(): void }) {
  const [g, setG] = useState<Gorunum>('foto');
  const [yuklendi, setYuklendi] = useState(false);
  const [buyuk, setBuyuk] = useState(false);
  const onceki = useRef<string | null>(null);
  const kutu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!buyuk) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); setBuyuk(false); } };
    window.addEventListener('keydown', f, true);
    return () => window.removeEventListener('keydown', f, true);
  }, [buyuk]);
  useEffect(() => { if (d.durum === 'yukleniyor') efekt.statik(); }, [d.durum]);
  useEffect(() => {
    const k = d.durum === 'tamam' ? d.k : null;
    if ((k?.id ?? null) !== onceki.current) { onceki.current = k?.id ?? null; setG(k ? ilkGorunum(k) : 'foto'); setYuklendi(false); setBuyuk(false); }
  }, [d]);
  const buyut = (x: boolean) => { setBuyuk(x); efekt.tamam(); };
  if (d.durum === 'anahtar') return <div className="ug-kam yok"><b>KAMERA AĞI BAĞLI DEĞİL</b><span>WINDY_WEBCAMS_API_KEY ya da YOUTUBE_API_KEY tanımlı değil.</span></div>;
  if (d.durum === 'yok') return <div className="ug-kam yok"><b>250 KM İÇİNDE KAMERA YOK</b><span>{d.hata ?? 'Bu bölgede açık kamera ya da canlı yayın bulunamadı.'}</span></div>;
  if (d.durum === 'hata') return <div className="ug-kam yok"><b>KAMERA AĞINA ULAŞILAMADI</b><span>{d.hata ?? 'Bağlantı hatası.'}</span></div>;
  const k = d.durum === 'tamam' ? d.k : null;
  return (
    <div className={`ug-kam${k && yuklendi ? ' acik' : ''}`}>
      <div className="ug-kam-ekran">
        <div className="ug-kam-statik" />
        {k && <Ekran k={k} g={buyuk && g !== 'foto' ? 'foto' : g} onYuklendi={() => setYuklendi(true)} onTikla={() => buyut(true)} />}{/* büyükteyken küçükte ikinci akış açılmaz */}
        {g !== 'canli' && <div className="ug-kam-tarama" />}
        <span className="ug-kam-rec">● {k ? etiket(k, g) : 'BAĞLANTI KURULUYOR'}</span>
        {k?.km != null && <span className="ug-kam-km">{k.km.toLocaleString('tr-TR')} KM</span>}
        {k && yuklendi && <button className="ug-kam-buyut" onClick={() => buyut(true)} aria-label="Büyüt" title="Büyüt">⤢</button>}
      </div>
      {k && buyuk && <KameraBuyuk k={k} g={g} setG={setG} onKucult={() => buyut(false)} kaynak={kutu} />}
      <div ref={kutu} hidden />
      {k && (
        <div className="ug-kam-bilgi">
          <b>{k.ad}</b>
          <span>{altSatir(k)}</span>
          <Dugmeler k={k} g={g} setG={setG} ekstra={onKapat && <button onClick={onKapat} className="gelistirici">✕</button>} />
          <Atif k={k} />
        </div>
      )}
    </div>
  );
}

/** Büyük kamera görünümü: sahnenin üstünde; fotoğrafa ya da boşluğa tıklayınca küçülür (videoda boşluk, KÜÇÜLT ya da Esc). */
function KameraBuyuk({ k, g, setG, onKucult, kaynak }: { k: Kamera; g: Gorunum; setG(g: Gorunum): void; onKucult(): void; kaynak: React.RefObject<HTMLDivElement | null> }) {
  const sahne = kaynak.current?.closest('.ug-sahne') ?? document.querySelector('.ug-sahne');
  if (!sahne) return null;
  return createPortal(
    <div className="ug-kam-buyuk" onClick={onKucult}>
      <div className="ug-kam-buyuk-ekran" onClick={e => { if (g !== 'foto') e.stopPropagation(); }}>
        <Ekran k={k} g={g} />
        {g === 'foto' && <div className="ug-kam-tarama" />}
        <span className="ug-kam-rec">● {etiket(k, g)}</span>
        {k.km != null && <span className="ug-kam-km">{k.km.toLocaleString('tr-TR')} KM</span>}
      </div>
      <div className="ug-kam-buyuk-alt" onClick={e => e.stopPropagation()}>
        <div><b>{k.ad}</b><span>{altSatir(k)}</span></div>
        <Dugmeler k={k} g={g} setG={setG} ekstra={<button onClick={onKucult}>KÜÇÜLT ⤡</button>} />
        <Atif k={k} />
      </div>
    </div>,
    sahne,
  );
}
