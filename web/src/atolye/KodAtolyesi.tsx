// Kod Atölyesi · holografik kod editörü animasyonu (MOCK). "Kendine yalan haber dedektörü ekle" / Shift+Y / ?atolye=1.
// İçeriğin tamamı ./mock.ts'den gelir; bu bileşen yalnızca zamanlamayı ve görünümü bilir. Her kare geçen süreden
// hesaplanır (aynı süre → aynı görüntü). El Kontrolü açıkken sağ alt köşeye küçülür ve tıklamaları geçirir
// (pointer-events: none); el takibine ve kitap seçimine dokunmaz.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Sfx } from '../hands/sfx';
import { loadAyar, saveAyar } from '../hands/settings';
import { MOCK } from './mock';
import './kodAtolyesi.css';

// ---- Sözdizimi renklendirme (küçük, TypeScript'e yetecek kadar)
type Tok = { m: string; c?: string };
const ANAHTAR = new Set(['import', 'from', 'export', 'const', 'let', 'function', 'return', 'if', 'else', 'for', 'of', 'async', 'await', 'type', 'interface', 'new', 'true', 'false', 'null', 'undefined']);
const LEX = /(\/\*.*?\*\/|\/\*.*$|\/\/.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\/(?![/*\s])(?:[^/\\]|\\.)+\/[gimsuy]*)|(\b\d+(?:[.,_]\d+)*\b)|([A-Za-zÇĞİÖŞÜçğıöşü_$][\wÇĞİÖŞÜçğıöşü$]*)|(\s+|.)/g;

function renklendir(satir: string): Tok[] {
  const out: Tok[] = [];
  for (const m of satir.matchAll(LEX)) {
    const [s, yorum, metin, re, sayi, ad] = m;
    const sonra = satir[(m.index ?? 0) + s.length];
    const c = yorum ? 'yo' : metin ? 'st' : re ? 're' : sayi ? 'sa' : ad ? (ANAHTAR.has(ad) ? 'an' : /^[A-ZÇĞİÖŞÜ]/.test(ad) ? 'ti' : sonra === '(' ? 'fn' : undefined) : undefined;
    out.push({ m: s, c });
  }
  return out;
}

/** Satırın ilk n harfi, renkleriyle */
function kirp(toklar: Tok[], n: number) {
  const out: Tok[] = [];
  for (const t of toklar) {
    if (n <= 0) break;
    out.push(t.m.length <= n ? t : { m: t.m.slice(0, n), c: t.c });
    n -= t.m.length;
  }
  return out;
}

// ---- Zaman çizelgesi (mock.ts'den)
const KALAN_PAY = 0.18; // her dosyanın son %18'i "… +N satır" hızlı geçişi
const YAZI_MS = MOCK.sureMs - MOCK.terminalMs;
const DOSYA_MS = YAZI_MS / MOCK.dosyalar.length;
const TUS_ARALIK = 38; // ms: klavye sesi en fazla bu sıklıkta

function durum(t: number) {
  t = Math.max(0, t);
  const i = Math.min(MOCK.dosyalar.length - 1, Math.max(0, Math.floor(t / DOSYA_MS)));
  const yerel = Math.min(1, Math.max(0, (t - i * DOSYA_MS) / DOSYA_MS));
  const yazim = Math.min(1, yerel / (1 - KALAN_PAY));
  const gecis = yerel <= 1 - KALAN_PAY ? 0 : (yerel - (1 - KALAN_PAY)) / KALAN_PAY;
  return { i, yazim, gecis, bitti: t >= YAZI_MS };
}

export function KodAtolyesi(p: { kose: boolean; ctx: AudioContext | null; onBitti: () => void }) {
  const [t, setT] = useState(0);
  const bittiRef = useRef(p.onBitti);
  bittiRef.current = p.onBitti;
  const kodlar = useMemo(() => MOCK.dosyalar.map(d => d.satirlar.map(renklendir)), []);
  const harfler = useMemo(() => MOCK.dosyalar.map(d => d.satirlar.reduce((n, s) => n + s.length + 1, 0)), []);

  // Klavye sesi: El Kontrolü'nün "Efekt sesleri" ayarına (M) uyar
  const sfx = useMemo(() => new Sfx(), []);
  const kose = useRef(p.kose);
  kose.current = p.kose;
  useEffect(() => {
    if (p.ctx) sfx.baglan(p.ctx); else sfx.unlock();
    // El Kontrolü kapalıyken M tuşunu burada karşıla (açıkken onun kendi M'si aynı ayarı değiştirir)
    const tus = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || kose.current || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const a = loadAyar();
      saveAyar({ ...a, ses: !a.ses });
    };
    window.addEventListener('keydown', tus);
    return () => { window.removeEventListener('keydown', tus); if (p.ctx) sfx.birak(); else sfx.stop(); };
  }, [sfx, p.ctx]);

  // Kare döngüsü
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0, sonTus = 0, sonHarf = 0, sesAcik = loadAyar().ses, sesOkuma = 0, kapandi = false;
    sfx.setOn(sesAcik);
    const kare = (now: number) => {
      const gecen = Math.max(0, now - t0); // rAF zaman damgası t0'dan biraz önce olabilir
      setT(gecen);
      if (now - sesOkuma > 250) {
        sesOkuma = now;
        const s = loadAyar().ses;
        if (s !== sesAcik) { sesAcik = s; sfx.setOn(s); }
      }
      // Yazılan harf ilerledikçe tuş sesi (dosya değişince sayaç sıfırlanır)
      const d = durum(gecen);
      if (!d.bitti) {
        const h = Math.floor(d.yazim * harfler[d.i]) + d.i * 1e6;
        if (h > sonHarf && d.yazim < 1 && now - sonTus > TUS_ARALIK * (0.7 + Math.random() * 0.8)) {
          sfx.tus(Math.random() < 0.12);
          sonTus = now;
        }
        sonHarf = h;
      }
      if (gecen >= MOCK.sureMs + MOCK.kapanisMs) {
        if (!kapandi) { kapandi = true; bittiRef.current(); }
        return;
      }
      raf = requestAnimationFrame(kare);
    };
    raf = requestAnimationFrame(kare);
    return () => cancelAnimationFrame(raf);
  }, [sfx, harfler]);

  const d = durum(t);
  const dosya = MOCK.dosyalar[d.i];
  const toklar = kodlar[d.i];
  // Bu dosyada kaç harf yazıldı → tam satırlar + yarım satır
  let kalanHarf = Math.floor(d.yazim * harfler[d.i]);
  const gorunen: { no: number; toklar: Tok[]; aktif: boolean }[] = [];
  for (let s = 0; s < toklar.length && kalanHarf > 0; s++) {
    const uz = dosya.satirlar[s].length;
    const yarim = kalanHarf <= uz;
    gorunen.push({ no: s + 1, toklar: yarim ? kirp(toklar[s], kalanHarf) : toklar[s], aktif: yarim || s === toklar.length - 1 });
    kalanHarf -= uz + 1;
  }
  if (gorunen.length && !gorunen.at(-1)!.aktif) gorunen.at(-1)!.aktif = true;
  const atlanan = Math.round(d.gecis * dosya.kalan);
  const yuzde = Math.min(100, Math.round((t / MOCK.sureMs) * 100));
  const termT = t - YAZI_MS;
  const termSatir = d.bitti ? MOCK.terminal.slice(0, Math.min(MOCK.terminal.length, Math.floor(termT / (MOCK.terminalMs / (MOCK.terminal.length + 0.5))) + 1)) : [];
  const kapaniyor = t >= MOCK.sureMs;

  return (
    <div className={`kod-atolye ${p.kose ? 'kose' : 'tam'}${kapaniyor ? ' kapaniyor' : ''}`} aria-hidden>
      <div className="ka-cerceve">
        <header className="ka-ust">
          <span className="ka-baslik">MODÜL: {MOCK.modul} · {yuzde >= 100 ? 'KURULDU' : 'KURULUYOR'} %{yuzde}</span>
          <div className="ka-cubuk"><i style={{ width: `${yuzde}%` }} /></div>
        </header>

        <nav className="ka-agac">
          <div className="ka-kok">▾ {MOCK.klasor}/</div>
          {MOCK.dosyalar.map((f, i) => {
            const tamam = d.bitti || i < d.i || (i === d.i && d.gecis >= 1);
            const simdi = !d.bitti && i === d.i && !tamam;
            return (
              <div key={f.ad} className={`ka-dosya${tamam ? ' tamam' : ''}${simdi ? ' simdi' : ''}`}>
                <span className="ka-ikon">{tamam ? '✓' : simdi ? '◉' : '·'}</span>{f.ad}
              </div>
            );
          })}
        </nav>

        <main className="ka-editor">
          <div className="ka-sekme"><span>{dosya.ad}</span>{d.bitti ? <em>kaydedildi</em> : d.gecis > 0 ? <em>hızlandırılıyor…</em> : <em>yazılıyor</em>}</div>
          <div className="ka-satirlar">
            {gorunen.map(s => (
              <div key={s.no} className={`ka-satir${s.aktif && !d.bitti && d.gecis === 0 ? ' aktif' : ''}`}>
                <span className="ka-no">{s.no}</span>
                <code>
                  {s.toklar.map((k, j) => <span key={j} className={k.c}>{k.m}</span>)}
                  {s.aktif && d.gecis === 0 && !d.bitti && <span className="ka-imlec" />}
                </code>
              </div>
            ))}
            {d.gecis > 0 && (
              <div className="ka-satir atla">
                <span className="ka-no">{dosya.satirlar.length + atlanan}</span>
                <code><span className="yo">{`… +${atlanan} satır`}</span>{!d.bitti && d.gecis < 1 && <span className="ka-imlec" />}</code>
              </div>
            )}
          </div>
        </main>

        <footer className="ka-terminal">
          <div className="ka-komut">{MOCK.komut}</div>
          {d.bitti
            ? termSatir.map((s, i) => <div key={i} className={`ka-cikti${s.startsWith('✓') ? ' ok' : ''}${s.startsWith('●') ? ' etkin' : ''}`}>{s}</div>)
            : <div className="ka-cikti soluk">› {dosya.ad} {d.gecis > 0 ? 'derleniyor' : 'yazılıyor'}<span className="ka-imlec" /></div>}
        </footer>
      </div>
    </div>
  );
}

/** Bitişte 4 sn: yalan haber modülü "YENİ" rozetiyle parlar */
export function YeniRozet(p: { kose: boolean }) {
  return (
    <div className={`ka-rozet ${p.kose ? 'kose' : 'tam'}`} aria-hidden>
      <span className="ka-rozet-ikon">⚠</span>
      <span className="ka-rozet-ad">YALAN AVCISI<small>“X'teki yalan haberleri bul”</small></span>
      <b>YENİ</b>
    </div>
  );
}
