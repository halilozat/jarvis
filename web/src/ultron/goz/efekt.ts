// Ultron'un Gözü · arayüz ses efektleri. Hepsi Web Audio ile anında sentezlenir (ses dosyası yok, lisans derdi yok).
// Jarvis'in paylaşılan ses bağlamını kullanır; bağlam yoksa sessizce hiçbir şey yapmaz. Seviyeler konuşmanın altında kalır.
import { voice } from '../../lib/speech';

let ana: GainNode | null = null;
let kapali = false;
let gurultu: AudioBuffer | null = null;
let sonTik = 0;

function baglam(): AudioContext | null {
  if (kapali) return null;
  const ctx = voice.context;
  if (!ctx) return null;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  if (!ana || ana.context !== ctx) { ana = ctx.createGain(); ana.gain.value = 0.32; ana.connect(ctx.destination); }
  return ctx;
}
function gurultuTampon(ctx: AudioContext) {
  if (gurultu && gurultu.sampleRate === ctx.sampleRate) return gurultu;
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (gurultu = b);
}
/** Tek ton: frekans (Hz), süre (sn), ses, dalga; isteğe bağlı frekans kayması */
function ton(ctx: AudioContext, f: number, sure: number, ses: number, tip: OscillatorType = 'sine', bas = 0, fBit?: number) {
  const t = ctx.currentTime + bas;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = tip; o.frequency.setValueAtTime(f, t);
  if (fBit) o.frequency.exponentialRampToValueAtTime(fBit, t + sure);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(ses, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
  o.connect(g); g.connect(ana!); o.start(t); o.stop(t + sure + 0.02);
}
/** Süzülmüş gürültü patlaması (vızıltı, statik, tık) */
function gurultuPatla(ctx: AudioContext, sure: number, ses: number, filtre: BiquadFilterType, f0: number, f1 = f0, q = 1, bas = 0) {
  const t = ctx.currentTime + bas;
  const s = ctx.createBufferSource(); s.buffer = gurultuTampon(ctx); s.loop = true;
  const bq = ctx.createBiquadFilter(); bq.type = filtre; bq.Q.value = q; bq.frequency.setValueAtTime(f0, t); bq.frequency.exponentialRampToValueAtTime(f1, t + sure);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(ses, t + Math.min(0.05, sure / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
  s.connect(bq); bq.connect(g); g.connect(ana!); s.start(t, Math.random() * 0.5); s.stop(t + sure + 0.02);
}

/** Kokpit motor uğultusu: alçak gürültü + gövde titreşimi + hafif türbin ıslığı. Döngüde çalar, kapanınca söner. */
let motorDugum: { g: GainNode; dur: () => void } | null = null;
function motorAc(ctx: AudioContext) {
  if (motorDugum) return;
  const t = ctx.currentTime, g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 1.6); g.connect(ana!);
  const kaynaklar: AudioScheduledSourceNode[] = [];
  // Kabin uğultusu: alçak geçiren gürültü
  const n = ctx.createBufferSource(); n.buffer = gurultuTampon(ctx); n.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.7;
  const ng = ctx.createGain(); ng.gain.value = 0.5; n.connect(lp); lp.connect(ng); ng.connect(g); kaynaklar.push(n);
  // Gövde titreşimi: 52 Hz, yavaşça dalgalanır
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 52;
  const og = ctx.createGain(); og.gain.value = 0.07; o.connect(og); og.connect(g); kaynaklar.push(o);
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.23; const lg = ctx.createGain(); lg.gain.value = 0.03; lfo.connect(lg); lg.connect(og.gain); kaynaklar.push(lfo);
  // Türbin ıslığı: çok hafif, hafif titrek
  const w = ctx.createOscillator(); w.type = 'sine'; w.frequency.value = 2350;
  const wv = ctx.createOscillator(); wv.frequency.value = 3.1; const wvg = ctx.createGain(); wvg.gain.value = 6; wv.connect(wvg); wvg.connect(w.frequency); kaynaklar.push(wv);
  const wg = ctx.createGain(); wg.gain.value = 0.006; w.connect(wg); wg.connect(g); kaynaklar.push(w);
  kaynaklar.forEach(k => k.start(t));
  motorDugum = {
    g,
    dur: () => { const t2 = ctx.currentTime; g.gain.cancelScheduledValues(t2); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t2); g.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.9); kaynaklar.forEach(k => k.stop(t2 + 1)); },
  };
}

export const efekt = {
  /** Ses efektlerini aç/kapat (S tuşu) */
  sustur(x: boolean) { kapali = x; if (x && motorDugum) { motorDugum.dur(); motorDugum = null; } },
  /** Kokpit: girişte kabin çanı + motor uğultusu başlar; çıkışta söner */
  motor(acik: boolean) {
    if (!acik) { motorDugum?.dur(); motorDugum = null; return; }
    const ctx = baglam(); if (!ctx) return;
    ton(ctx, 1175, 0.9, 0.06, 'sine', 0.1); ton(ctx, 880, 1.2, 0.06, 'sine', 0.55);
    motorAc(ctx);
  },
  get kapali() { return kapali; },
  /** Hedef tarama: yükselen süpürme + radar tıkları (~1,3 sn) */
  tarama() {
    const ctx = baglam(); if (!ctx) return;
    ton(ctx, 220, 1.25, 0.05, 'sawtooth', 0, 1760);
    gurultuPatla(ctx, 1.2, 0.05, 'bandpass', 600, 4200, 6);
    for (let i = 0; i < 6; i++) ton(ctx, 1400 + i * 90, 0.05, 0.08, 'square', i * 0.2);
  },
  /** Kilit: iki tonlu onay + alçak darbe */
  kilit() {
    const ctx = baglam(); if (!ctx) return;
    ton(ctx, 70, 0.35, 0.35, 'sine', 0, 40);
    ton(ctx, 880, 0.09, 0.12, 'square', 0.02);
    ton(ctx, 1320, 0.16, 0.12, 'square', 0.12);
  },
  /** Kaynak sorgusu satırı: kısa veri cıvıltısı */
  sorgu() {
    const ctx = baglam(); if (!ctx) return;
    for (let i = 0; i < 3; i++) ton(ctx, 2200 + Math.random() * 1400, 0.025, 0.05, 'square', i * 0.035);
  },
  /** Onay tiki */
  tamam() { const ctx = baglam(); if (!ctx) return; ton(ctx, 1760, 0.06, 0.07, 'sine'); },
  /** Daktilo tıkı (en fazla 30 ms'de bir) */
  tik() {
    const now = performance.now(); if (now - sonTik < 30) return; sonTik = now;
    const ctx = baglam(); if (!ctx) return;
    gurultuPatla(ctx, 0.018, 0.06, 'highpass', 3000, 3000, 0.7);
  },
  /** Lens değişimi / küre dönüşü: vızıltı */
  vizilti() {
    const ctx = baglam(); if (!ctx) return;
    gurultuPatla(ctx, 0.7, 0.09, 'bandpass', 300, 2600, 2.5);
    ton(ctx, 110, 0.6, 0.06, 'triangle', 0, 220);
  },
  /** Kamera görüntüsü alınırken statik */
  statik() {
    const ctx = baglam(); if (!ctx) return;
    gurultuPatla(ctx, 0.8, 0.07, 'highpass', 1200, 900, 0.5);
    ton(ctx, 60, 0.8, 0.05, 'sawtooth');
  },
  /** Yeni olay: yumuşak ping */
  ping() { const ctx = baglam(); if (!ctx) return; ton(ctx, 1046, 0.25, 0.06, 'sine'); ton(ctx, 1568, 0.3, 0.04, 'sine', 0.06); },
  /** Deprem alarmı: üç kesik uyarı */
  alarm() { const ctx = baglam(); if (!ctx) return; for (let i = 0; i < 3; i++) { ton(ctx, 740, 0.16, 0.12, 'square', i * 0.32); ton(ctx, 554, 0.14, 0.1, 'square', i * 0.32 + 0.16); } },
  /** Ajan gönderimi: yükselen sinyal + morse benzeri tıklar */
  gonder() {
    const ctx = baglam(); if (!ctx) return;
    ton(ctx, 330, 0.5, 0.07, 'sawtooth', 0, 990);
    [0, 0.08, 0.16, 0.36, 0.44].forEach(b => ton(ctx, 1900, 0.045, 0.08, 'square', 0.5 + b));
  },
};
