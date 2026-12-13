// Ultron Karargâhı · arayüz parçaları. Her parça kendi küçük zamanlayıcısıyla yaşar (ana bileşen saniyede bir yeniden
// çizilmez). Sayılar yalnızca katman özetlerinden ve kilitli hedefin verisinden gelir.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GozVeri, Gecis } from '../api';
import type { Filtre, GorselKatman } from './kure';
import { ATIFLAR, dosyaAlanlari, KAYNAKLAR, LENSLER, ondalik, sayacDegeri, type Dosya, type Lens, type Olay, type Sayac } from './karargah';
import { SATIRLAR, satirDurumu } from './satirlar';

const saatSn = (t: number) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const sayi = (x: number) => x.toLocaleString('tr-TR');

/** Daktilo: toplam karakter sayısı kadar ilerleyen tek sayaç (bir kart için bir zamanlayıcı). Bittikten sonra metin değişirse anında gösterir. */
export function useDaktilo(toplam: number, anahtar: string, hiz = 14) {
  const [n, setN] = useState(0);
  const bitti = useRef(false);
  useEffect(() => { bitti.current = false; setN(0); }, [anahtar]);
  useEffect(() => {
    if (bitti.current) { setN(toplam); return; }
    const id = window.setInterval(() => setN(x => { const y = Math.min(toplam, x + 2); if (y >= toplam) { bitti.current = true; window.clearInterval(id); } return y; }), hiz);
    return () => window.clearInterval(id);
  }, [toplam, anahtar, hiz]);
  return bitti.current ? toplam : n;
}
/** Tek satırlık daktilo */
export function Daktilo({ metin, anahtar }: { metin: string; anahtar: string }) {
  const n = useDaktilo(metin.length, anahtar, 28);
  return <>{metin.slice(0, n)}{n < metin.length && <i className="ug-imlec" />}</>;
}

// ---------------------------------------------------------------- Üst şerit

/** Canlı sayaç: değer değişince kısa süre parlar (span yeniden doğar). Kaynak ve zaman ipucunda. */
export function SayacKutusu({ s, veri, buyuk }: { s: Sayac; veri: GozVeri | null; buyuk?: boolean }) {
  const d = sayacDegeri(s, veri);
  const ipucu = d.kaynak ? `${d.kaynak}${d.zaman ? ` · ${new Date(d.zaman).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}` : ''}` : 'Bu veri katmanı bağlı değil';
  return (
    <div className={`ug-sayac ${d.durum}${buyuk ? ' buyuk' : ''}`} title={ipucu}>
      <span className="ad">{s.ad}</span>
      {d.deger != null
        ? <b key={d.deger} className="dg">{sayi(d.deger)}</b>
        : <b className="dg yok">{d.durum === 'bagli-degil' ? 'BAĞLI DEĞİL' : d.durum === 'yukleniyor' ? '…' : 'VERİ YOK'}</b>}
      {!buyuk && <span className="kn">{d.kaynak ?? '—'}{d.durum === 'eski' ? ' · ESKİ' : ''}</span>}
    </div>
  );
}

/** UTC ve yerel saat (kendi saniyelik zamanlayıcısı) */
export function Saatler() {
  const [t, setT] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setT(Date.now()), 1000); return () => clearInterval(id); }, []);
  const d = new Date(t);
  const utc = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}`;
  return (
    <div className="ug-saatler">
      <div><span>UTC</span><b>{utc}</b></div>
      <div><span>YEREL</span><b>{saatSn(t)}</b></div>
    </div>
  );
}

// ---------------------------------------------------------------- Sol panel: lensler, katmanlar, görünüm

export function SolPanel({ veri, acik, lens, filtre, konum, onLens, onKatman, onFiltre, onKonum, onKaynaklar, onPalet }: {
  veri: GozVeri | null; acik: Record<GorselKatman, boolean>; lens: Lens; filtre: Filtre; konum: boolean;
  onLens(l: Lens): void; onKatman(k: GorselKatman, a: boolean): void; onFiltre(f: Filtre): void; onKonum(): void; onKaynaklar(): void; onPalet(): void;
}) {
  return (
    <aside className="ug-sol ug-panelkutu">
      <h3>LENS</h3>
      <div className="ug-lensler">
        {LENSLER.map(l => <button key={l.id} className={lens === l.id ? 'on' : ''} onClick={() => onLens(l.id)}>{l.ad}</button>)}
      </div>
      <h3>KATMANLAR</h3>
      <div className="ug-katmanlar">
        {SATIRLAR.map(s => {
          const d = satirDurumu(s, veri);
          return (
            <button key={s.id} className={`ug-katman ${d.durum}${acik[s.gorsel] ? '' : ' kapali'}`} onClick={() => onKatman(s.gorsel, !acik[s.gorsel])} title={d.etiket}>
              <span className="ik">{s.ikon}</span>
              <span className="ad">{s.ad}</span>
              <span className="dg">{d.deger}</span>
              <span className="anahtar" aria-hidden />
            </button>
          );
        })}
        <div className="ug-katman yok sahte" title="AISSTREAM_API_KEY tanımlı değil"><span className="ik">⛴</span><span className="ad">Gemiler</span><span className="dg">BAĞLI DEĞİL</span></div>
      </div>
      <h3>GÖRÜNÜM</h3>
      <div className="ug-filtreler">
        {(['normal', 'termal', 'gece', 'crt'] as const).map((m, i) => (
          <button key={m} className={filtre === m ? 'on' : ''} onClick={() => onFiltre(m)} title={`Kısayol ${i + 1}`}>{m === 'normal' ? 'NORMAL' : m === 'termal' ? 'TERMAL' : m === 'gece' ? 'GECE GÖRÜŞÜ' : 'CRT'}</button>
        ))}
      </div>
      <div className="ug-arac gelistirici">
        <button onClick={onKonum} className={konum ? 'on' : ''} title="Yalnızca bu panelin sorularında kullanılır; saklanmaz">{konum ? '◉ KONUM' : '○ KONUM'}</button>
        <button onClick={onKaynaklar}>KAYNAKLAR</button>
        <button onClick={onPalet} title="Komut paleti">⌘K</button>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- Olay akışı ve alt bant

export function OlayAkisi({ olaylar, onSec, baslik = true }: { olaylar: Olay[]; onSec(o: Olay): void; baslik?: boolean }) {
  return (
    <section className="ug-olaylar ug-panelkutu">
      {baslik && <h3>OLAY AKIŞI <em>canlı</em></h3>}
      {!olaylar.length && <p className="ug-bos">Son 24 saatte bildirilecek olay yok.</p>}
      <ol>
        {olaylar.map(o => (
          <li key={o.id} className={o.tur === 'Deprem' ? 'deprem' : 'haber'} onClick={() => onSec(o)} title={o.kaynak}>
            <time>{saatSn(o.t)}</time><span className="tur">{o.tur}</span><span className="mt">{o.metin}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AltBant({ basliklar }: { basliklar: { metin: string; kaynak: string }[] }) {
  const sure = Math.max(40, basliklar.reduce((a, b) => a + b.metin.length + b.kaynak.length, 0) / 9);
  if (!basliklar.length) return null;
  const parca = basliklar.map((b, i) => <span key={i}><em>{b.kaynak}</em>{b.metin}</span>);
  return (
    <div className="ug-bant">
      <b>BAŞLIKLAR</b>
      <div className="ug-bant-ic"><div className="ug-bant-ak" style={{ animationDuration: `${sure}s` }}>{parca}{parca}</div></div>
    </div>
  );
}

// ---------------------------------------------------------------- Dosya kartı

const ONCELIK = ['TİP', 'KALKIŞ', 'VARIŞ', 'BÜYÜKLÜK', 'DERİNLİK', 'ZAMAN', 'İRTİFA', 'HIZ', 'IŞINIM GÜCÜ', 'UZAKLIK', 'KONUM', 'TESPİT'];
/** en: dikeyde kart küreyi örtmesin diye en önemli N alan (sıra korunur) */
export function DosyaKarti({ dosya, kod, onKapat, not, cocuk, en }: { dosya: Dosya; kod?: string; onKapat(): void; not?: string | null; cocuk?: React.ReactNode; en?: number }) {
  const hepsi = dosyaAlanlari(dosya);
  const secili = en && hepsi.length > en ? new Set([...hepsi].sort((a, b) => (ONCELIK.indexOf(a[0]) + 1 || 99) - (ONCELIK.indexOf(b[0]) + 1 || 99)).slice(0, en).map(x => x[0])) : null;
  const alanlar = secili ? hepsi.filter(([e]) => secili.has(e)) : hepsi;
  const toplam = dosya.baslik.length + alanlar.reduce((a, [e, d]) => a + e.length + d.length, 0);
  const n = useDaktilo(toplam, dosya.id);
  let kalan = n;
  const yaz = (s: string) => { const g = s.slice(0, Math.max(0, kalan)); kalan -= s.length; return g; };
  return (
    <section className={`ug-dosya ${dosya.vurgu} ${dosya.tur}`} key={dosya.id}>
      <header>
        <span className="sinif">{dosya.sinif}</span>
        <span className="dosya-no">{kod ?? 'DOSYA'}</span>
        <button onClick={onKapat} aria-label="Kapat" className="gelistirici">✕</button>
      </header>
      <h2>{yaz(dosya.baslik)}{n < toplam && kalan < 0 && <i className="ug-imlec" />}</h2>
      <dl>
        {alanlar.map(([e, d]) => {
          const ee = yaz(e), dd = yaz(d);
          return ee ? <div key={e}><dt>{ee}</dt><dd>{dd}</dd></div> : null;
        })}
      </dl>
      {cocuk}
      {not && <p className="ug-not">{not}</p>}
      <footer><span>KAYNAK · {dosya.kaynak}</span><time>{saatSn(dosya.zaman)}</time></footer>
    </section>
  );
}

// ---------------------------------------------------------------- Uzay İstasyonu geçiş kartı

const YONLER = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
const yonAdi = (az: number) => YONLER[Math.round((((az % 360) + 360) % 360) / 45) % 8];
function geriSayim(ms: number) {
  if (ms <= 0) return 'ŞİMDİ';
  const s = Math.round(ms / 1000);
  if (s >= 3600) return `${Math.floor(s / 3600)} sa ${Math.floor((s % 3600) / 60)} dk`;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
export function GecisKarti({ g, onKapat }: { g: Gecis; onKapat(): void }) {
  const [simdi, setSimdi] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setSimdi(Date.now()), 1000); return () => clearInterval(id); }, []);
  const gor = g.gorunur && g.gorBas != null;
  const bas = gor ? g.gorBas! : g.bas, bit = gor ? g.gorBit! : g.bit;
  if (simdi > bit + 60_000) return null;
  return (
    <section className="ug-dosya soluk gecis">
      <header><span className="sinif">{gor ? 'GÖRÜNÜR GEÇİŞ' : 'GÖRÜNMEZ GEÇİŞ'}</span><span className="dosya-no">UZAY İSTASYONU</span><button onClick={onKapat} aria-label="Kapat" className="gelistirici">✕</button></header>
      <div className="ug-sayac-buyuk">{simdi >= bas && simdi <= bit ? 'GÖKYÜZÜNDE' : geriSayim(bas - simdi)}</div>
      <div className="ug-gk">
        <GokHaritasi g={g} simdi={simdi} />
        <dl>
          <div><dt>SAAT</dt><dd>{new Date(bas).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</dd></div>
          <div><dt>YÖN</dt><dd>{yonAdi(gor ? g.gorBasAz! : g.basAz)} → {yonAdi(gor ? g.gorBitAz! : g.bitAz)}</dd></div>
          <div><dt>EN YÜKSEK</dt><dd>{gor ? g.gorTepeAci : g.tepeAci}°</dd></div>
          <div><dt>SÜRE</dt><dd>{Math.max(1, Math.round((bit - bas) / 60_000))} dk</dd></div>
        </dl>
      </div>
      <footer><span>KAYNAK · CelesTrak TLE · SGP4</span><time>{saatSn(simdi)}</time></footer>
    </section>
  );
}
/** Gökyüzü haritası: ufuk çemberi, tepe merkez; geçişin yolu (görünür kısmı parlak), istasyonun şimdiki yeri */
function GokHaritasi({ g, simdi }: { g: Gecis; simdi: number }) {
  const R = 56;
  const xy = (az: number, el: number) => { const r = ((90 - Math.max(0, el)) / 90) * R, a = (az * Math.PI) / 180; return [R + 8 + r * Math.sin(a), R + 8 - r * Math.cos(a)]; };
  const yol = g.yol ?? [];
  const parca = (gor: number) => { let d = '', onceki = false; for (const [az, el, v] of yol) { const ic = v === gor; if (ic) d += `${onceki ? 'L' : 'M'}${xy(az, el).join(',')} `; onceki = ic; } return d; };
  const i = Math.floor((simdi - g.bas) / 10_000);
  const su = i >= 0 && i < yol.length ? yol[i] : null;
  const bas = yol.find(p => p[2]) ?? yol[0];
  return (
    <svg className="ug-gok" viewBox={`0 0 ${2 * R + 16} ${2 * R + 16}`} aria-hidden>
      <circle cx={R + 8} cy={R + 8} r={R} className="c0" /><circle cx={R + 8} cy={R + 8} r={(R * 2) / 3} className="c1" /><circle cx={R + 8} cy={R + 8} r={R / 3} className="c1" />
      <line x1={R + 8} y1={8} x2={R + 8} y2={2 * R + 8} className="c1" /><line x1={8} y1={R + 8} x2={2 * R + 8} y2={R + 8} className="c1" />
      <text x={R + 8} y={6} className="yk">K</text><text x={2 * R + 13} y={R + 11} className="yk">D</text><text x={R + 8} y={2 * R + 16} className="yk">G</text><text x={3} y={R + 11} className="yk">B</text>
      <path d={parca(0)} className="p0" /><path d={parca(1)} className="p1" />
      {bas && <circle cx={xy(bas[0], bas[1])[0]} cy={xy(bas[0], bas[1])[1]} r={3} className="bas" />}
      {su && <circle cx={xy(su[0], su[1])[0]} cy={xy(su[0], su[1])[1]} r={4.5} className="su" />}
    </svg>
  );
}

// ---------------------------------------------------------------- Deprem alarmı

export function AlarmKarti({ a }: { a: { mag: number; yer: string; t: number; derinlik: number; km: number | null } }) {
  return (
    <section className="ug-alarm">
      <b>⚠ DEPREM</b>
      <h2>M {ondalik(a.mag)}</h2>
      <p>{a.yer}</p>
      <p className="alt">{saatSn(a.t)} · derinlik {ondalik(a.derinlik)} km{a.km != null ? ` · ${sayi(a.km)} km uzakta` : ''}</p>
      <footer>KAYNAK · AFAD / Kandilli</footer>
    </section>
  );
}

// ---------------------------------------------------------------- Komut paleti

export interface PaletOgesi { id: string; grup: string; ad: string; ipucu?: string; sona?: boolean; calistir(): void }
const sadeles = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
export function KomutPaleti({ ogeler, dinamik, onKapat }: { ogeler: PaletOgesi[]; dinamik(q: string): PaletOgesi[]; onKapat(): void }) {
  const [q, setQ] = useState('');
  const [sec, setSec] = useState(0);
  const liste = useMemo(() => {
    const s = sadeles(q.trim());
    const sabit = s ? ogeler.filter(o => sadeles(`${o.grup} ${o.ad} ${o.ipucu ?? ''}`).includes(s)) : ogeler;
    const d = dinamik(q.trim());
    return [...d.filter(o => !o.sona), ...sabit, ...d.filter(o => o.sona)].slice(0, 40);
  }, [q, ogeler, dinamik]);
  useEffect(() => setSec(0), [q]);
  const kutu = useRef<HTMLOListElement>(null);
  useEffect(() => { kutu.current?.children[sec]?.scrollIntoView({ block: 'nearest' }); }, [sec]);
  const calistir = (o?: PaletOgesi) => { if (!o) return; onKapat(); o.calistir(); };
  return (
    <div className="ug-palet-arka" onMouseDown={e => { if (e.target === e.currentTarget) onKapat(); }}>
      <div className="ug-palet" role="dialog" aria-label="Komut paleti">
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Katman, lens, filtre, uçuş kodu, şehir… ya da “ajan: görev”"
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSec(x => Math.min(liste.length - 1, x + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSec(x => Math.max(0, x - 1)); }
            else if (e.key === 'Enter') { e.preventDefault(); calistir(liste[sec]); }
            else if (e.key === 'Escape') { e.preventDefault(); onKapat(); }
          }} />
        <ol ref={kutu}>
          {liste.map((o, i) => (
            <li key={o.id} className={i === sec ? 'sec' : ''} onMouseEnter={() => setSec(i)} onClick={() => calistir(o)}>
              <em>{o.grup}</em><span>{o.ad}</span>{o.ipucu && <small>{o.ipucu}</small>}
            </li>
          ))}
          {!liste.length && <li className="bos">Eşleşen komut yok.</li>}
        </ol>
        <footer>↑ ↓ seç · Enter çalıştır · Esc kapat</footer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Ajan görevi (Abacus AI Agent)

export interface Ajan { gorev: string; durum: 'GÖNDERİLDİ' | 'ÇALIŞIYOR' | 'RAPOR GELDİ'; bas: number; bit: number | null; rapor: string | null; not: string | null; /** Kart başlığındaki ajan adı (yoksa Abacus AI Agent) */ kim?: string }
export function AjanKarti({ ajan, url, onAc, onRapor, onKapat }: { ajan: Ajan; url: string | null; onAc(): void; onRapor(r: string): void; onKapat(): void }) {
  const [simdi, setSimdi] = useState(Date.now());
  const [yaz, setYaz] = useState('');
  const [acik, setAcik] = useState(false);
  useEffect(() => { if (ajan.bit) return; const id = setInterval(() => setSimdi(Date.now()), 1000); return () => clearInterval(id); }, [ajan.bit]);
  const s = Math.round(((ajan.bit ?? simdi) - ajan.bas) / 1000);
  const adimlar = ['GÖNDERİLDİ', 'ÇALIŞIYOR', 'RAPOR GELDİ'] as const;
  const i = adimlar.indexOf(ajan.durum);
  return (
    <section className={`ug-ajan${ajan.rapor ? ' bitti' : ''}`}>
      <header><span className="nabiz" /><b>AJAN SAHADA</b><span className="kim">{ajan.kim ?? 'Abacus AI Agent'}</span><button onClick={onKapat} aria-label="Kapat" className="gelistirici">✕</button></header>
      <p className="gorev">“{ajan.gorev}”</p>
      <ol className="adimlar">{adimlar.map((a, j) => <li key={a} className={j < i ? 'gecti' : j === i ? 'su' : ''}>{a}</li>)}</ol>
      <div className="sure"><span>GEÇEN SÜRE</span><b>{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</b></div>
      {ajan.not && !ajan.rapor && <p className="ug-not gelistirici">{ajan.not}</p>}
      {ajan.rapor
        ? <div className="rapor"><span>RAPOR</span><p>{ajan.rapor}</p></div>
        : (
          !ajan.kim && <div className="ajan-arac gelistirici">
            {url && ajan.durum === 'GÖNDERİLDİ' && <button onClick={onAc}>AJAN SAYFASINI AÇ</button>}
            {!acik ? <button onClick={() => setAcik(true)}>RAPOR YAPIŞTIR</button> : (
              <form onSubmit={e => { e.preventDefault(); if (yaz.trim()) onRapor(yaz.trim()); }}>
                <textarea autoFocus value={yaz} onChange={e => setYaz(e.target.value)} placeholder="Ajanın raporunu buraya yapıştır" rows={4} />
                <button type="submit">KARTA EKLE</button>
              </form>
            )}
          </div>
        )}
    </section>
  );
}

// ---------------------------------------------------------------- Kaynaklar

export function KaynaklarPaneli({ onKapat }: { onKapat(): void }) {
  return (
    <div className="ug-palet-arka" onMouseDown={e => { if (e.target === e.currentTarget) onKapat(); }}>
      <div className="ug-kaynaklar" role="dialog" aria-label="Kaynaklar">
        <header><h2>KAYNAKLAR VE LİSANSLAR</h2><button onClick={onKapat} aria-label="Kapat">✕</button></header>
        <table>
          <thead><tr><th>KATMAN</th><th>KAYNAK</th><th>LİSANS</th></tr></thead>
          <tbody>{KAYNAKLAR.map(k => <tr key={k.katman}><td>{k.katman}</td><td>{k.url ? <a href={k.url} target="_blank" rel="noreferrer">{k.kaynak}</a> : k.kaynak}</td><td>{k.lisans}</td></tr>)}</tbody>
        </table>
        <h3>ATIFLAR</h3>
        <ul>{ATIFLAR.map(a => <li key={a.ad}><a href={a.url} target="_blank" rel="noreferrer">{a.ad}</a><span>{a.not}</span></li>)}</ul>
        <p className="ug-not">Gemi ve kamera katmanları henüz bağlı değil; bu yüzden sayaçlarında sayı yok. Afet verisi bilgilendirme amaçlıdır, resmî uyarıların yerini tutmaz. Konum dışarıya yalnızca kaba (yaklaşık 50 km) gider.</p>
      </div>
    </div>
  );
}
