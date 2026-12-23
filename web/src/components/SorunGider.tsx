import { useEffect, useRef, useState } from 'react';
import { getBeyin, getTani, stt, testBeyin, type BeyinDurumu, type TaniBilgisi } from '../lib/api';
import { seciliMikrofon, SESSIZ } from '../lib/mikrofon';
import { recorderSupported, startRecording } from '../lib/recorder';

// Ayarlar → Sorun gider: Jarvis'in çalışması için gerekenleri sırayla dener ve sonunda yapıştırılabilir bir rapor verir.
// YouTube yorumlarında kullanıcılar hatayı tarif edemiyor, ekran görüntüsü atamıyordu ("hangi hata?" döngüsü).
// Rapor anahtar, mikrofon adı ya da kişisel bilgi içermez; sunucu uyarıları sunucuda temizlenir (tani.ts).

type Durum = 'bekliyor' | 'calisiyor' | 'ok' | 'uyari' | 'hata' | 'atlandi';
type AdimId = 'sunucu' | 'tarayici' | 'beyin' | 'mikrofon' | 'tanima' | 'ses';
interface Adim { id: AdimId; ad: string; durum: Durum; not?: string; oneri?: string }

const ADIMLAR: Adim[] = [
  { id: 'sunucu', ad: 'Sunucu bağlantısı', durum: 'bekliyor' },
  { id: 'tarayici', ad: 'Tarayıcı', durum: 'bekliyor' },
  { id: 'beyin', ad: 'Beyin (yapay zekâ)', durum: 'bekliyor' },
  { id: 'mikrofon', ad: 'Mikrofon', durum: 'bekliyor' },
  { id: 'tanima', ad: 'Ses tanıma', durum: 'bekliyor' },
  { id: 'ses', ad: 'Ses çıkışı', durum: 'bekliyor' },
];
const ISARET: Record<Durum, string> = { bekliyor: '·', calisiyor: '…', ok: '✓', uyari: '!', hata: '✗', atlandi: '–' };
const GITHUB_SORUN = 'https://github.com/halilozat/jarvis/issues/new';

function tarayiciAdi(): string {
  if ((navigator as unknown as { brave?: unknown }).brave) return 'Brave';
  const ua = navigator.userAgent;
  const kaliplar: [RegExp, string][] = [[/Edg\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/Firefox\/(\d+)/, 'Firefox'], [/Chrome\/(\d+)/, 'Chrome'], [/Version\/(\d+).*Safari/, 'Safari']];
  for (const [re, ad] of kaliplar) { const m = re.exec(ua); if (m) return `${ad} ${m[1]}`; }
  return 'bilinmiyor';
}
function isletimSistemi(): string {
  const ua = navigator.userAgent;
  return /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'bilinmiyor';
}
const sesTanimaVar = () => !!((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

/** Tarayıcının sesleri (ilk açılışta boş gelir, voiceschanged beklenir) */
function tarayiciSesleri(): Promise<SpeechSynthesisVoice[]> {
  if (typeof speechSynthesis === 'undefined') return Promise.resolve([]);
  const v = speechSynthesis.getVoices();
  if (v.length) return Promise.resolve(v);
  return new Promise(r => {
    const bitir = () => r(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', bitir, { once: true });
    setTimeout(bitir, 1500);
  });
}

/** Kısa "ding" (hoparlör testi) */
function ding(ctx: AudioContext) {
  const t = ctx.currentTime;
  for (const [f, bas] of [[880, 0], [1320, 0.16]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + bas);
    g.gain.exponentialRampToValueAtTime(0.25, t + bas + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + bas + 0.45);
    o.connect(g).connect(ctx.destination);
    o.start(t + bas);
    o.stop(t + bas + 0.5);
  }
}

interface Bilgi {
  tani?: TaniBilgisi | null;
  beyin?: BeyinDurumu | null;
  tarayiciSesi: boolean;
  turkceSes?: boolean;
}

function raporYaz(adimlar: Adim[], b: Bilgi): string {
  const a = b.beyin?.aktif;
  const satirlar = [
    `Jarvis sorun raporu (${new Date().toLocaleString('tr-TR')})`,
    `Sürüm: ${b.tani?.surum.sha ?? 'bilinmiyor'}${b.tani?.surum.kaynak ? ` (${b.tani.surum.kaynak})` : ''}` +
      (b.tani ? ` · Sunucu: ${b.tani.sistem.platform} ${b.tani.sistem.arch} · Node ${b.tani.sistem.node}` : ''),
    `Tarayıcı: ${tarayiciAdi()} · ${isletimSistemi()} · güvenli bağlantı: ${window.isSecureContext ? 'evet' : 'HAYIR'}`,
    a ? `Beyin: ${a.demo ? 'demo modu' : `${a.ad} · sohbet: ${a.modeller.chat || '—'} · ses tanıma: ${a.yetenek.stt ? a.modeller.stt || '—' : 'tarayıcı'}`}` : 'Beyin: bilinmiyor',
    `Mikrofon: ${seciliMikrofon() ? 'Ayarlar\'dan seçilmiş' : 'sistemin varsayılanı'} · Ses: ${b.tarayiciSesi ? 'tarayıcı sesi' : 'sunucu sesi'}${b.turkceSes === false ? ' · tarayıcıda Türkçe ses YOK' : ''}`,
    '',
    ...adimlar.map(s => `${ISARET[s.durum]} ${s.ad}: ${s.not ?? ''}`.trimEnd()),
  ];
  const olaylar = b.tani?.olaylar?.slice(-8) ?? [];
  if (olaylar.length) {
    satirlar.push('', 'Son sunucu uyarıları:');
    for (const o of olaylar) satirlar.push(`[${new Date(o.t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}] ${o.metin}`);
  } else if (b.tani?.olaylar === null) satirlar.push('', '(Sunucu uyarıları yalnızca Jarvis\'in çalıştığı bilgisayardan görülebilir.)');
  return satirlar.join('\n');
}

export function SorunGider({ flash, tarayiciSesi, onClose }: { flash: (t: string) => void; tarayiciSesi: boolean; onClose(): void }) {
  const [adimlar, setAdimlar] = useState<Adim[]>(ADIMLAR);
  const [calisiyor, setCalisiyor] = useState(false);
  const [seviye, setSeviye] = useState(0);
  const [soru, setSoru] = useState(false);
  const [rapor, setRapor] = useState('');
  const cevap = useRef<((duydu: boolean | null) => void) | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const alan = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const tus = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', tus);
    return () => { window.removeEventListener('keydown', tus); cevap.current?.(null); ctxRef.current?.close().catch(() => {}); };
  }, [onClose]);

  const guncelle = (id: AdimId, p: Partial<Adim>) => setAdimlar(l => l.map(s => (s.id === id ? { ...s, ...p } : s)));

  const calistir = async () => {
    if (calisiyor) return;
    setCalisiyor(true);
    setRapor('');
    const son: Record<AdimId, Partial<Adim>> = {} as Record<AdimId, Partial<Adim>>;
    const yaz = (id: AdimId, p: Partial<Adim>) => { son[id] = { ...son[id], ...p }; guncelle(id, p); };
    setAdimlar(ADIMLAR);
    // Ses bağlamı dokunuşla açılır: adımlar arasındaki beklemelerden sonra açılırsa tarayıcı askıda başlatır
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctxRef.current?.close().catch(() => {});
    const ctx = new AC();
    ctxRef.current = ctx;
    const b: Bilgi = { tarayiciSesi };

    // 1) Sunucu
    yaz('sunucu', { durum: 'calisiyor' });
    try {
      b.tani = await getTani();
      const hata = b.tani.olaylar?.filter(o => o.tur === 'hata').length ?? 0;
      yaz('sunucu', { durum: 'ok', not: `çalışıyor · sürüm ${b.tani.surum.sha ?? 'bilinmiyor'}${hata ? ` · son ${hata} sunucu hatası raporda` : ''}` });
    } catch (e) {
      const m = (e as Error).message;
      const ulasilamadi = e instanceof TypeError;
      yaz('sunucu', ulasilamadi
        ? { durum: 'hata', not: 'Sunucuya ulaşılamadı.', oneri: 'Jarvis\'in açık bıraktığınız terminal penceresi kapanmış olabilir. BASLAT dosyasıyla yeniden açın.' }
        : { durum: /eski bir sürüm/.test(m) ? 'uyari' : 'hata', not: m });
      b.tani = null;
    }

    // 2) Tarayıcı
    const brave = !!(navigator as unknown as { brave?: unknown }).brave;
    if (!window.isSecureContext) yaz('tarayici', { durum: 'hata', not: `${tarayiciAdi()} · ${isletimSistemi()} · güvenli bağlantı yok`, oneri: 'Adres "http://" ve bir IP ile başlıyorsa tarayıcı mikrofonu vermez. Bu bilgisayarda localhost adresini kullanın; telefondan https gerekir (README → Telefondan kullanım).' });
    else if (!recorderSupported()) yaz('tarayici', { durum: 'hata', not: `${tarayiciAdi()} · ses kaydı desteklenmiyor`, oneri: 'Chrome ya da Edge kullanın.' });
    else if (brave || !sesTanimaVar()) yaz('tarayici', { durum: 'uyari', not: `${tarayiciAdi()} · ${isletimSistemi()} · canlı ses tanıma yok`, oneri: 'Toplantı Odası ve bazı beyinler tarayıcının ses tanımasını kullanır; en iyi sonuç için Chrome ya da Edge.' });
    else yaz('tarayici', { durum: 'ok', not: `${tarayiciAdi()} · ${isletimSistemi()}` });

    // 3) Beyin: kayıtlı anahtarla gerçek bir soru (anahtar boş gider; sunucu kayıtlı olanı kullanır)
    yaz('beyin', { durum: 'calisiyor' });
    b.beyin = await getBeyin().catch(() => null);
    const a = b.beyin?.aktif;
    if (!a) yaz('beyin', { durum: 'hata', not: 'Beyin bilgisi alınamadı.' });
    else if (a.demo) yaz('beyin', { durum: 'uyari', not: 'Demo modu: anahtar girilmemiş.', oneri: 'Ayarlar → Beyin\'den ücretsiz bir Gemini ya da Groq anahtarı ekleyin.' });
    else {
      const modeller = Object.fromEntries(Object.entries(a.modeller).filter(([, v]) => !!v));
      const r = await testBeyin({ saglayici: a.saglayici, adres: a.adres || undefined, modeller }).catch(e => ({ ok: false, hata: (e as Error).message, ms: undefined }));
      yaz('beyin', r.ok
        ? { durum: 'ok', not: `${a.ad} · ${a.modeller.chat} · ${r.ms ?? '?'} ms` }
        : { durum: 'hata', not: `${a.ad}: ${r.hata ?? 'bilinmeyen hata'}` });
    }

    // 4) Mikrofon: 5 sn içinde konuşma
    let kayit: Blob | null = null;
    if (!recorderSupported() || !window.isSecureContext) yaz('mikrofon', { durum: 'atlandi', not: 'Tarayıcı mikrofona erişemiyor.' });
    else {
      yaz('mikrofon', { durum: 'calisiyor', not: 'Şimdi "Merhaba Jarvis" deyin…' });
      const s = await new Promise<{ blob: Blob | null; tepe: number; hata?: Error }>(bitti => {
        startRecording({ noSpeechMs: 5000, silenceMs: 1000, maxMs: 7000, onLevel: setSeviye, onStop: (blob, i) => bitti({ blob, tepe: i?.tepe ?? 0 }) })
          .catch(e => bitti({ blob: null, tepe: 0, hata: e as Error }));
      });
      setSeviye(0);
      kayit = s.blob;
      const ad = s.hata?.name;
      if (s.hata) yaz('mikrofon', { durum: 'hata', not: ad === 'NotAllowedError' ? 'Mikrofon izni verilmedi.' : ad === 'NotFoundError' ? 'Mikrofon bulunamadı.' : ad === 'NotReadableError' ? 'Mikrofon başka bir uygulamada kullanılıyor.' : `Mikrofon açılamadı (${s.hata.message}).`,
        oneri: ad === 'NotAllowedError' ? 'Adres çubuğundaki kilit simgesinden mikrofona izin verin.' : ad === 'NotReadableError' ? 'Zoom, Discord gibi uygulamaları kapatıp tekrar deneyin.' : 'Bir mikrofon takılı mı? Ayarlar → Mikrofon\'dan seçin.' });
      else if (!s.blob && s.tepe < SESSIZ) yaz('mikrofon', { durum: 'hata', not: 'Hiç ses gelmiyor.', oneri: 'Yanlış mikrofon seçili ya da mikrofon kapalı. Ayarlar → Mikrofon\'dan doğru mikrofonu seçip "Dene" ile bakın.' });
      else if (!s.blob) yaz('mikrofon', { durum: 'uyari', not: 'Ses geliyor ama konuşma sayılacak kadar yüksek değil.', oneri: 'Mikrofona yaklaşın ya da bilgisayarın ses ayarlarından giriş seviyesini artırın.' });
      else yaz('mikrofon', { durum: 'ok', not: 'Konuşma algılandı.' });
    }

    // 5) Ses tanıma
    if (!kayit) yaz('tanima', { durum: 'atlandi', not: 'Mikrofondan konuşma alınamadığı için denenmedi.' });
    else if (a && !a.demo && a.yetenek.stt) {
      yaz('tanima', { durum: 'calisiyor' });
      try {
        const metin = await stt(kayit);
        yaz('tanima', metin ? { durum: 'ok', not: `Duyduğum: "${metin.slice(0, 80)}"` } : { durum: 'uyari', not: 'Ses gönderildi ama boş yazı döndü.', oneri: 'Daha yüksek ve net konuşup tekrar deneyin.' });
      } catch (e) {
        yaz('tanima', { durum: 'hata', not: (e as Error).message });
      }
    } else yaz('tanima', sesTanimaVar()
      ? { durum: 'ok', not: 'Bu beyinde sunucu ses tanıması yok; tarayıcının ses tanıması kullanılıyor.' }
      : { durum: 'hata', not: 'Bu beyinde sunucu ses tanıması yok ve bu tarayıcı da ses tanımıyor.', oneri: 'Chrome ya da Edge kullanın, ya da Gemini/Groq beynine geçin.' });

    // 6) Ses çıkışı
    yaz('ses', { durum: 'calisiyor', not: 'Kısa bir "ding" çaldı. Duydunuz mu?' });
    b.turkceSes = (await tarayiciSesleri()).some(v => v.lang.toLowerCase().startsWith('tr'));
    await ctx.resume().catch(() => {});
    ding(ctx);
    setSoru(true);
    const duydu = await new Promise<boolean | null>(r => { cevap.current = r; });
    cevap.current = null;
    setSoru(false);
    if (duydu === null) return; // pencere kapandı
    if (!duydu) yaz('ses', { durum: 'hata', not: 'Test sesi duyulmadı.', oneri: 'Hoparlör ya da kulaklık sesi kapalı, yanlış çıkış seçili ya da bu sekmenin sesi kapatılmış olabilir.' });
    else if (tarayiciSesi && !b.turkceSes) yaz('ses', { durum: 'uyari', not: 'Hoparlör çalışıyor ama tarayıcıda Türkçe ses yok.', oneri: 'Jarvis tarayıcı sesiyle konuşuyor. Windows: Ayarlar → Saat ve dil → Konuşma → Ses ekle → Türkçe.' });
    else yaz('ses', { durum: 'ok', not: 'Hoparlör çalışıyor.' });

    setRapor(raporYaz(ADIMLAR.map(s => ({ ...s, ...son[s.id] })), b));
    setCalisiyor(false);
  };

  const kopyala = async () => {
    try { await navigator.clipboard.writeText(rapor); }
    catch {
      // Güvenli olmayan bağlantıda pano API'si yok: eski yol
      alan.current?.select();
      document.execCommand('copy');
    }
    flash('Rapor kopyalandı. Yorumunuza ya da GitHub\'daki sorun kaydına yapıştırabilirsiniz.');
  };

  const sesTekrar = () => { const c = ctxRef.current; if (c) { void c.resume(); ding(c); } };

  return (
    <div className="bk" role="dialog" aria-label="Sorun gider">
      <div className="bk-box sg">
        <div className="bk-head">
          <div className="tg-title">JARVIS · SORUN GİDER</div>
          <button className="bk-x" onClick={onClose} aria-label="Kapat">✕</button>
        </div>
        <p className="bk-lead">
          Jarvis'in çalışması için gerekenleri sırayla dener: sunucu, tarayıcı, beyin, mikrofon, ses tanıma ve hoparlör. Mikrofon adımında
          sizden "Merhaba Jarvis" demeniz istenir. Sonunda yorumlara ya da GitHub'a yapıştırabileceğiniz bir rapor çıkar; rapor anahtarınızı içermez.
        </p>
        <ol className="sg-adimlar">
          {adimlar.map(s => (
            <li key={s.id} className={'sg-adim ' + s.durum}>
              <span className="sg-isaret" aria-hidden="true">{ISARET[s.durum]}</span>
              <div>
                <div className="sg-ad">{s.ad}</div>
                {s.not && <div className="sg-not">{s.not}</div>}
                {s.oneri && <div className="sg-oneri">→ {s.oneri}</div>}
                {s.id === 'mikrofon' && s.durum === 'calisiyor' && <div className="mik-olcer"><div className="mik-dolu ok" style={{ width: `${Math.round(seviye * 100)}%` }} /></div>}
                {s.id === 'ses' && soru && (
                  <div className="sg-soru">
                    <button className="lib-btn" onClick={() => cevap.current?.(true)}>Evet, duydum</button>
                    <button className="lib-btn" onClick={() => cevap.current?.(false)}>Hayır</button>
                    <button className="lib-btn" onClick={sesTekrar}>Tekrar çal</button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
        {!calisiyor && <button className="lib-btn sg-basla" onClick={() => void calistir()}>{rapor ? 'Yeniden dene' : 'Başlat'}</button>}
        {rapor && (
          <div className="sg-rapor">
            <textarea ref={alan} readOnly value={rapor} rows={10} onFocus={e => e.currentTarget.select()} />
            <div className="sg-soru">
              <button className="lib-btn" onClick={() => void kopyala()}>📋 Raporu kopyala</button>
              <a className="lib-btn" href={GITHUB_SORUN} target="_blank" rel="noreferrer">GitHub'da sorun bildir</a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
