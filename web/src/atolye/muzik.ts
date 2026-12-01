// Atölye açılışı · özgün müzik (Web Audio ile üretilir; dosya ya da telifli parça yok).
// 112 BPM, Re minör, i–VI–III–VII (Dm–B♭–F–C). Her aşamada bir katman eklenir: 0 drone, 1 bas, 2 davul (kick),
// 3 arpej, 4 tam (final vuruşu). Alkış/şıklatma algılayıcısı müziği şıklatma sanmasın diye tiz ve keskin vuruş yok:
// tüm atakların yükselme süresi ≥ 15 ms (algılayıcı < 10 ms arar), kick ise alçak frekanslı (2–8 kHz oranı düşük).

const BPM = 112;
const VURUS = 60 / BPM;
// Akorlar (Hz): kök (bas) + üçlü ses (pad/arpej)
const AKORLAR: { kok: number; notalar: number[] }[] = [
  { kok: 73.42, notalar: [293.66, 349.23, 440.0] },   // Dm
  { kok: 58.27, notalar: [233.08, 293.66, 349.23] },  // B♭
  { kok: 87.31, notalar: [349.23, 440.0, 523.25] },   // F
  { kok: 65.41, notalar: [261.63, 329.63, 392.0] },   // C
];

export class AtolyeMuzik {
  private ctx: AudioContext;
  private ana: GainNode;
  private sikis: DynamicsCompressorNode;
  private tavan: BiquadFilterNode[] = [];
  private padFiltre: BiquadFilterNode;
  private basFiltre: BiquadFilterNode;
  private yanki: ConvolverNode;
  private asama = 0;
  private t0 = 0;
  private sonraki = 0; // bir sonraki 8'lik notanın zamanı
  private adim = 0;    // 8'lik sayacı
  private zamanlayici: number | null = null;
  private padlar: { o: OscillatorNode[]; g: GainNode }[] = [];
  private bitti = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.sikis = ctx.createDynamicsCompressor();
    this.sikis.threshold.value = -16; this.sikis.ratio.value = 8; this.sikis.attack.value = 0.01; this.sikis.release.value = 0.2;
    this.ana = ctx.createGain(); this.ana.gain.value = 0;
    // Tavan: açılış boyunca 2 kHz üstü boş kalsın (şıklatma o bantta aranır); finalde açılır. 24 dB/oktav.
    this.tavan = [0, 1].map(() => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.7; return f; });
    this.ana.connect(this.tavan[0]); this.tavan[0].connect(this.tavan[1]); this.tavan[1].connect(this.sikis); this.sikis.connect(ctx.destination);
    this.yanki = ctx.createConvolver(); this.yanki.buffer = this.yankiTampon(2.6);
    const yg = ctx.createGain(); yg.gain.value = 0.28; this.yanki.connect(yg); yg.connect(this.ana);
    this.padFiltre = ctx.createBiquadFilter(); this.padFiltre.type = 'lowpass'; this.padFiltre.frequency.value = 380; this.padFiltre.Q.value = 0.7;
    this.padFiltre.connect(this.ana); this.padFiltre.connect(this.yanki);
    this.basFiltre = ctx.createBiquadFilter(); this.basFiltre.type = 'lowpass'; this.basFiltre.frequency.value = 220; this.basFiltre.Q.value = 4;
    this.basFiltre.connect(this.ana);
  }

  private yankiTampon(sn: number) {
    const { ctx } = this; const n = Math.floor(sn * ctx.sampleRate);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    let s = 1234567;
    const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = r() * Math.pow(1 - i / n, 2.4); }
    return b;
  }

  /** Müziği başlat: karanlıkta alçak drone, 2 sn'de yükselir */
  basla() {
    const { ctx } = this;
    this.t0 = ctx.currentTime + 0.05;
    this.ana.gain.setValueAtTime(0, this.t0);
    this.ana.gain.linearRampToValueAtTime(0.42, this.t0 + 2);
    this.sonraki = this.t0;
    this.padKur();
    this.zamanlayici = window.setInterval(() => this.planla(), 25);
  }

  private padKur() {
    const { ctx } = this;
    // Üç ses × iki akortsuz testere: akor değişince frekanslar yumuşakça kayar
    for (let i = 0; i < 3; i++) {
      const g = ctx.createGain(); g.gain.value = 0.07; g.connect(this.padFiltre);
      const o = [-6, 6].map(cent => { const x = ctx.createOscillator(); x.type = 'sawtooth'; x.detune.value = cent; x.connect(g); x.start(this.t0); return x; });
      this.padlar.push({ o, g });
    }
    // Alt drone (kök, bir oktav aşağı)
    const dg = ctx.createGain(); dg.gain.value = 0.16; dg.connect(this.ana);
    const d = ctx.createOscillator(); d.type = 'sine'; d.connect(dg); d.start(this.t0);
    this.padlar.push({ o: [d], g: dg });
  }

  private planla() {
    const { ctx } = this;
    while (this.sonraki < ctx.currentTime + 0.2) {
      this.nota(this.sonraki, this.adim);
      this.sonraki += VURUS / 2;
      this.adim++;
    }
  }

  private nota(t: number, adim: number) {
    const olcu = Math.floor(adim / 8), ici = adim % 8;
    const akor = AKORLAR[olcu % 4];
    if (ici === 0) {
      // Akor değişimi (pad + drone)
      this.padlar.slice(0, 3).forEach((p, i) => p.o.forEach(o => o.frequency.setTargetAtTime(akor.notalar[i], t, 0.08)));
      this.padlar[3]?.o[0].frequency.setTargetAtTime(akor.kok, t, 0.08);
    }
    if (this.asama >= 1) this.bas(t, akor.kok * (ici === 7 ? 2 : 1), ici % 2 === 0 ? 0.32 : 0.22);
    if (this.asama >= 2 && ici % 2 === 0) this.kick(t, ici === 0 || ici === 4 ? 0.7 : 0.45);
    if (this.asama >= 3) {
      const sira = [0, 1, 2, 1, 0, 2, 1, 2];
      this.arpej(t, akor.notalar[sira[ici]] * 2, 0.07);
      this.arpej(t + VURUS / 4, akor.notalar[sira[(ici + 3) % 8]] * 2, 0.05);
    }
  }

  private bas(t: number, f: number, v: number) {
    const { ctx } = this;
    const g = ctx.createGain(); g.connect(this.basFiltre);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.018); g.gain.setTargetAtTime(0, t + VURUS / 2 * 0.7, 0.04);
    for (const [tip, carpan, kazanc] of [['sawtooth', 1, 1], ['sine', 0.5, 1.2]] as const) {
      const o = ctx.createOscillator(); o.type = tip; o.frequency.value = f * carpan;
      const og = ctx.createGain(); og.gain.value = kazanc; o.connect(og); og.connect(g);
      o.start(t); o.stop(t + VURUS / 2 + 0.2);
    }
  }

  private kick(t: number, v: number) {
    const { ctx } = this;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g); g.connect(this.ana); o.start(t); o.stop(t + 0.42);
  }

  private arpej(t: number, f: number, v: number) {
    const { ctx } = this;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 1700;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(lp); lp.connect(g); g.connect(this.ana); g.connect(this.yanki); o.start(t); o.stop(t + 0.28);
  }

  /** Güç açılma sesi (her şıklatmadan sonra): aşağı süpürülen testere + alçak gümleme. Atak 20 ms (şıklatma sanılmasın). */
  private yanis(t: number, guc: number) {
    const { ctx } = this;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(520 + guc * 120, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.5);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(250, t + 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(lp); lp.connect(g); g.connect(this.ana); g.connect(this.yanki); o.start(t); o.stop(t + 0.65);
    const s = ctx.createOscillator(), sg = ctx.createGain();
    s.type = 'sine'; s.frequency.setValueAtTime(90, t); s.frequency.exponentialRampToValueAtTime(38, t + 0.5);
    sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(0.5, t + 0.012); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    s.connect(sg); sg.connect(this.ana); s.start(t); s.stop(t + 0.75);
  }

  /** Yeni aşama: katman ekle, filtreleri aç, güç açılma sesi */
  asamaGec(n: number) {
    if (this.bitti) return;
    const t = this.ctx.currentTime + 0.01;
    this.asama = n;
    this.yanis(t, n);
    const pad = [380, 800, 1200, 1600, 1800][Math.min(4, n)]; // 2 kHz üstü boş kalsın: şıklatma orada aranır
    const bas = [220, 420, 700, 1100, 1600][Math.min(4, n)];
    this.padFiltre.frequency.setTargetAtTime(pad, t, 0.25);
    this.basFiltre.frequency.setTargetAtTime(bas, t, 0.25);
    this.ana.gain.setTargetAtTime(0.42 + n * 0.04, t, 0.3);
  }

  /** Final: büyük akor vuruşu, sonra karşılama için kısılır ve sn içinde söner */
  final(sonme = 7) {
    if (this.bitti) return;
    const { ctx } = this;
    const t = ctx.currentTime + 0.01;
    this.asama = 4;
    // Büyük vuruş: alçak gümleme + açık akor
    this.yanis(t, 5);
    const akor = AKORLAR[0];
    [akor.kok, akor.kok * 2, ...akor.notalar, akor.notalar[0] * 2].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = i < 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(i < 2 ? 0.14 : 0.06, t + 0.03); g.gain.setTargetAtTime(0, t + 0.8, 1.4);
      o.connect(g); g.connect(this.padFiltre); o.start(t); o.stop(t + sonme);
    });
    this.padFiltre.frequency.setTargetAtTime(5200, t, 0.1);
    this.tavan.forEach(f => f.frequency.setTargetAtTime(16000, t, 0.05));
    // Karşılama konuşurken müzik geride kalsın, sonra sönsün
    this.ana.gain.setTargetAtTime(0.24, t + 0.9, 0.4);
    this.ana.gain.setTargetAtTime(0, t + 2.5, sonme / 4);
    window.setTimeout(() => this.dur(), (sonme + 1.5) * 1000);
  }

  /** Hemen sustur (uyku, iptal) */
  dur() {
    if (this.bitti) return;
    this.bitti = true;
    if (this.zamanlayici != null) clearInterval(this.zamanlayici);
    const t = this.ctx.currentTime;
    try { this.ana.gain.cancelScheduledValues(t); this.ana.gain.setValueAtTime(this.ana.gain.value, t); this.ana.gain.linearRampToValueAtTime(0, t + 0.12); } catch { /* */ }
    window.setTimeout(() => { this.padlar.forEach(p => p.o.forEach(o => { try { o.stop(); } catch { /* */ } })); try { this.sikis.disconnect(); } catch { /* */ } }, 600);
  }
}

/** Mark II ve Mark I'de her aşamada yanan modül grupları (CSS sınıfı .a-1 … .a-4 ile) */
export const ATOLYE_ASAMA = 4;
