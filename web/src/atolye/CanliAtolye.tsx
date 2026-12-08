// Kod Atölyesi (gerçek): Jarvis'in kendine yazdığı modül ekranda canlı. Sunucu olayları (plan, dosya, test, onay)
// lib/atolye.ts oynatıcısıyla sırayla oynatılır: dosyalar harf harf yazılır, test çıktısı terminale düşer.
// Görünüm mock Kod Atölyesi'yle aynı (kodAtolyesi.css). El Kontrolü açıkken köşeye küçülür ve tıklamaları geçirir.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Sfx } from '../hands/sfx';
import { loadAyar } from '../hands/settings';
import { asamaYazisi, ilerle, yeniOynatici, yuzde, type AtolyeOlay, type Oynatici } from '../lib/atolye';
import { renklendir } from './renk';
import './kodAtolyesi.css';

const TUS_ARALIK = 38;
const SON_SATIR = 60; // editörde en fazla bu kadar satır (gerisi yukarı kayar)

export function CanliAtolye(p: {
  olaylar: AtolyeOlay[];
  kose: boolean;
  ctx: AudioContext | null;
  /** Oynatıcı söylenecek bir cümleye geldi */
  onSoz: (metin: string) => void;
  onKarar: (karar: 'onayla' | 'iptal') => void;
  /** Son durum oynatıldı ve kapanış bitti */
  onKapandi: (d: Oynatici) => void;
}) {
  const [d, setD] = useState<Oynatici>(yeniOynatici);
  const olaylarRef = useRef(p.olaylar);
  olaylarRef.current = p.olaylar;
  const cb = useRef(p);
  cb.current = p;
  const [kapaniyor, setKapaniyor] = useState(false);

  const sfx = useMemo(() => new Sfx(), []);
  useEffect(() => {
    if (p.ctx) sfx.baglan(p.ctx); else sfx.unlock();
    return () => { if (p.ctx) sfx.birak(); else sfx.stop(); };
  }, [sfx, p.ctx]);

  // Kare döngüsü: oynatıcıyı ilerlet, klavye sesi, sözler
  useEffect(() => {
    let raf = 0, son = performance.now(), sonTus = 0, sesOkuma = 0, durum = yeniOynatici(), kapanis = 0;
    sfx.setOn(loadAyar().ses);
    const kare = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - son));
      son = now;
      if (now - sesOkuma > 400) { sesOkuma = now; sfx.setOn(loadAyar().ses); }
      const r = ilerle(durum, olaylarRef.current, dt);
      if (r.d !== durum) { durum = r.d; setD(durum); }
      if (r.harf > 0 && now - sonTus > TUS_ARALIK * (0.7 + Math.random() * 0.8)) { sfx.tus(Math.random() < 0.12); sonTus = now; }
      for (const s of r.soz) cb.current.onSoz(s);
      if (durum.bitti && !kapanis) {
        // Etkin: kısa bir an "ETKİN" görünsün; iptal/hata: okunacak kadar beklesin
        kapanis = now + (durum.asama === 'etkin' ? 1600 : 3500);
      }
      if (kapanis && now >= kapanis) {
        setKapaniyor(true);
        setTimeout(() => cb.current.onKapandi(durum), 700);
        return;
      }
      raf = requestAnimationFrame(kare);
    };
    raf = requestAnimationFrame(kare);
    return () => cancelAnimationFrame(raf);
  }, [sfx]);

  const dosya = d.aktif;
  const kod = dosya ? d.icerik[dosya].slice(0, d.gorunen[dosya] ?? 0) : '';
  const yaziyor = !!dosya && (d.gorunen[dosya] ?? 0) < (d.icerik[dosya]?.length ?? 0);
  const satirlar = dosya ? kod.split("\n") : [];
  const ilk = Math.max(0, satirlar.length - SON_SATIR);
  const y = yuzde(d);
  const bekleyen = d.asama === 'onay';
  const sonSatir = d.terminal.slice(-6);

  return (
    <div className={`kod-atolye canli ${p.kose ? 'kose' : 'tam'}${kapaniyor ? ' kapaniyor' : ''}`} aria-hidden={!bekleyen}>
      <div className="ka-cerceve">
        <header className="ka-ust">
          <span className="ka-baslik">MODÜL: {(d.baslik || 'YENİ YETENEK').toLocaleUpperCase('tr')} · {asamaYazisi(d.asama)} %{y}</span>
          <div className="ka-cubuk"><i style={{ width: `${y}%` }} /></div>
        </header>

        <nav className="ka-agac">
          <div className="ka-kok">▾ {d.ad || 'yeni-modul'}/</div>
          {d.dosyalar.map(f => {
            const tamam = !!d.icerik[f] && (d.gorunen[f] ?? 0) >= d.icerik[f].length && f !== (yaziyor ? dosya : '');
            const simdi = f === dosya && yaziyor;
            return (
              <div key={f} className={`ka-dosya${tamam ? ' tamam' : ''}${simdi ? ' simdi' : ''}`}>
                <span className="ka-ikon">{tamam ? '✓' : simdi ? '◉' : '·'}</span>{f}
              </div>
            );
          })}
          {d.istek && <div className="ka-istek">“{d.istek}”</div>}
        </nav>

        <main className="ka-editor">
          <div className="ka-sekme">
            <span>{dosya ?? '—'}</span>
            <em>{yaziyor ? 'yazılıyor' : d.asama === 'test' ? 'test ediliyor' : dosya ? 'kaydedildi' : d.dusunuyor ? 'planlanıyor…' : ''}</em>
          </div>
          <div className="ka-satirlar">
            {satirlar.slice(ilk).map((s, i) => {
              const no = ilk + i + 1;
              const aktif = yaziyor && no === satirlar.length;
              return (
                <div key={no} className={`ka-satir${aktif ? ' aktif' : ''}`}>
                  <span className="ka-no">{no}</span>
                  <code>
                    {renklendir(s).map((k, j) => <span key={j} className={k.c}>{k.m}</span>)}
                    {aktif && <span className="ka-imlec" />}
                  </code>
                </div>
              );
            })}
          </div>
        </main>

        <footer className="ka-terminal">
          {sonSatir.map((s, i) => <div key={d.terminal.length - sonSatir.length + i} className={`ka-cikti ${s.tur}`}>{s.metin}</div>)}
          {d.dusunuyor && !yaziyor && !d.bitti && !bekleyen && <div className="ka-cikti soluk">› düşünüyor<span className="ka-imlec" /></div>}
          {bekleyen && (
            <div className="ka-onay">
              <span>Etkinleştirmek için <b>“onayla”</b>, atmak için <b>“iptal”</b> deyin{d.ornekler[0] ? <> · örnek: <i>“{d.ornekler[0]}”</i></> : null}</span>
              {!p.kose && <>
                <button onClick={() => p.onKarar('onayla')}>ONAYLA</button>
                <button className="iptal" onClick={() => p.onKarar('iptal')}>İPTAL</button>
              </>}
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}

/** Eklenen modül: 4 sn "YENİ" rozeti */
export function ModulRozeti(p: { kose: boolean; baslik: string; ornek?: string }) {
  return (
    <div className={`ka-rozet ${p.kose ? 'kose' : 'tam'}`} aria-hidden>
      <span className="ka-rozet-ikon">◆</span>
      <span className="ka-rozet-ad">{p.baslik.toLocaleUpperCase('tr')}{p.ornek && <small>“{p.ornek}”</small>}</span>
      <b>YENİ</b>
    </div>
  );
}

/** Modülün cevabındaki kart */
export function ModulKarti(p: { baslik: string; satirlar: string[]; modul: string }) {
  return (
    <div className="modul-karti" aria-live="polite">
      <div className="mk-ust"><span>{p.baslik}</span><small>modül · {p.modul}</small></div>
      {p.satirlar.slice(0, 8).map((s, i) => <div key={i} className="mk-satir">{s}</div>)}
    </div>
  );
}
