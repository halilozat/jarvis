import { useEffect, useRef, useState } from 'react';
import { KonusmaEsigi, mikrofonKisiti, mikrofonlar, mikrofonSec, rmsOlc, seciliMikrofon, SESSIZ } from '../lib/mikrofon';

/** Göstergede tam dolu çubuğun RMS karşılığı (konuşma ~0,05–0,15) */
const OLCEK = 0.12;
const yuzde = (rms: number) => `${Math.min(100, (rms / OLCEK) * 100).toFixed(1)}%`;

/**
 * Ayarlar → Mikrofon: cihaz seçimi ve canlı seviye göstergesi. Göstergedeki çizgi, kaydın "konuşma var" dediği eşiktir
 * (recorder.ts ile aynı hesap): çubuk çizgiyi geçmiyorsa Jarvis sizi duymaz.
 */
export function MikrofonAyari({ flash }: { flash: (t: string) => void }) {
  const [liste, setListe] = useState<MediaDeviceInfo[]>([]);
  const [secili, setSecili] = useState(seciliMikrofon());
  const [deniyor, setDeniyor] = useState(false);
  const [olcum, setOlcum] = useState({ rms: 0, esik: 0.035, duyuyor: false, tepe: 0, sure: 0 });
  const kapat = useRef<(() => void) | null>(null);

  const yenile = () => mikrofonlar().then(setListe).catch(() => setListe([]));
  useEffect(() => {
    void yenile();
    navigator.mediaDevices?.addEventListener?.('devicechange', yenile);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', yenile);
      kapat.current?.();
    };
  }, []);

  const durdur = () => { kapat.current?.(); kapat.current = null; setDeniyor(false); };

  const baslat = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return flash('Bu tarayıcı mikrofona erişemiyor (güvenli bağlantı gerekiyor: https ya da localhost).');
    let akis: MediaStream;
    try {
      // Kayıtla aynı ayarlar: göstergedeki seviye Jarvis'in duyduğu seviye olsun
      akis = await navigator.mediaDevices.getUserMedia({ audio: mikrofonKisiti({ echoCancellation: true, noiseSuppression: true }) });
    } catch (e) {
      const ad = (e as Error).name;
      return flash(ad === 'NotAllowedError' ? 'Mikrofon izni verilmedi. Adres çubuğundaki kilit simgesinden mikrofona izin verin.'
        : ad === 'NotFoundError' ? 'Mikrofon bulunamadı. Bir mikrofon takılı mı?'
        : ad === 'NotReadableError' ? 'Mikrofon başka bir uygulama tarafından kullanılıyor olabilir (Zoom, Discord…).'
        : `Mikrofon açılamadı: ${(e as Error).message}`);
    }
    void yenile(); // izinden sonra cihaz adları gelir
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    ctx.createMediaStreamSource(akis).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const esik = new KonusmaEsigi();
    const t0 = performance.now();
    let tepe = 0, sonSes = -Infinity, raf = 0, sonCizim = 0;
    const tik = () => {
      an.getByteTimeDomainData(buf);
      const rms = rmsOlc(buf);
      tepe = Math.max(tepe, rms);
      const simdi = performance.now();
      if (esik.adim(rms)) sonSes = simdi;
      if (simdi - sonCizim > 50) { // saniyede ~20 çizim yeter
        sonCizim = simdi;
        setOlcum({ rms, esik: esik.esik, duyuyor: simdi - sonSes < 600, tepe, sure: simdi - t0 });
      }
      raf = requestAnimationFrame(tik);
    };
    raf = requestAnimationFrame(tik);
    kapat.current = () => { cancelAnimationFrame(raf); akis.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}); };
    setDeniyor(true);
  };

  const sec = (id: string) => {
    mikrofonSec(id);
    setSecili(id);
    if (deniyor) { durdur(); void baslat(); }
    flash('Mikrofon seçildi. Alkışla uyandırma yeni mikrofona sayfa yenilenince geçer.');
  };

  const durum = !deniyor ? null
    : olcum.duyuyor ? { sinif: 'ok', metin: 'Duyuyorum ✓' }
    : olcum.sure > 2500 && olcum.tepe < SESSIZ ? { sinif: 'hata', metin: 'Hiç ses gelmiyor: bu mikrofon kapalı ya da yanlış mikrofon seçili.' }
    : olcum.sure > 2500 ? { sinif: 'uyari', metin: 'Konuşun… Çubuk çizgiyi geçmiyorsa ses çok düşük: mikrofona yaklaşın ya da bilgisayarın ses ayarlarından giriş seviyesini artırın.' }
    : { sinif: '', metin: 'Bir şey söyleyin…' };

  return (
    <div className="mik">
      <div className="mik-row">
        <select value={liste.some(m => m.deviceId === secili) ? secili : ''} onChange={e => sec(e.target.value)} aria-label="Mikrofon">
          <option value="">Sistemin varsayılan mikrofonu</option>
          {liste.filter(m => m.deviceId && m.deviceId !== 'default').map((m, i) => (
            <option key={m.deviceId} value={m.deviceId}>{m.label || `Mikrofon ${i + 1}`}</option>
          ))}
        </select>
        <button className="lib-btn" onClick={() => (deniyor ? durdur() : void baslat())}>{deniyor ? 'Durdur' : '🎙 Dene'}</button>
      </div>
      {liste.length > 0 && liste.every(m => !m.label) && <p className="muted small">Mikrofonların adlarını görmek için bir kez "Dene"ye basıp izin verin.</p>}
      {deniyor && (
        <>
          <div className="mik-olcer" aria-hidden="true">
            <div className={'mik-dolu' + (olcum.duyuyor ? ' ok' : '')} style={{ width: yuzde(olcum.rms) }} />
            <div className="mik-esik" style={{ left: yuzde(olcum.esik) }} title="Bu çizgiyi geçince Jarvis duyar" />
          </div>
          <p className={'small mik-durum ' + (durum?.sinif ?? '')} role="status">{durum?.metin}</p>
        </>
      )}
      <p className="muted small">Çizgi, Jarvis'in sizi duymaya başladığı seviyedir. Tarayıcının kendi ses tanıması (sunucuda ses tanıması olmayan beyinlerde) her zaman sistemin varsayılan mikrofonunu kullanır.</p>
    </div>
  );
}
