// Ultron'un Gözü · özgün müzik (Web Audio ile üretilir; dosya ya da telifli parça yok).
// 84 BPM, Do minör / Frig renk. Uyanışta her aşama bir katman ekler: 0 alçak gümbürtü, 1 "braam" ve pad, 2 kalp atışı,
// 3 alçak davul, 4 güçlenen davul, final vuruşu ve iki ölçü ostinato. Sonra arka plan döngüsüne geçer: Cm–Ab–Db–G, kısık; Ultron konuşurken daha da kısılır.
// Uyanış boyunca alkış/şıklatma algılayıcısı müziği şıklatma sanmasın diye 1,5 kHz üstü kesilir (24 dB/oktav) ve
// bütün atakların yükselme süresi ≥ 15 ms'dir (algılayıcı < 10 ms arar); kalp atışı alçak frekanslıdır.

const BPM = 84;
const SEKIZLIK = 60 / BPM / 2;
const AKORLAR: { kok: number; notalar: number[] }[] = [
  { kok: 65.41, notalar: [130.81, 155.56, 196.0] },  // Cm
  { kok: 51.91, notalar: [103.83, 130.81, 155.56] }, // Ab
  { kok: 69.3, notalar: [138.59, 174.61, 207.65] },  // Db (Frig)
  { kok: 49.0, notalar: [123.47, 146.83, 196.0] },   // G
];
/** Ostinato (Do üzerinde, Frig): sekizlikler */
const OSTINATO = [130.81, 130.81, 138.59, 130.81, 98.0, 130.81, 155.56, 138.59];
const ARKA_SES = 0.055; // giriş bittikten sonra: zar zor duyulan bir zemin
const TOREN_SES = 0.27; // uyanış boyunca: şıklatmaları bastırmasın

export class UltronMuzik {
  private ctx: AudioContext;
  private ana: GainNode;
  private sikis: DynamicsCompressorNode;
  private tavan: BiquadFilterNode[];
  private yanki: ConvolverNode;
  private padFiltre: BiquadFilterNode;
  private gurFiltre: BiquadFilterNode;
  private padlar: OscillatorNode[][] = [];
  private kaynaklar: AudioScheduledSourceNode[] = [];
  private asamaNo = 0;
  private arka = false;
  private sonraki = 0;
  private adim = 0;
  private ostinatoBitis = Infinity;
  /** Vuruş anları (ses saati): hoparlörden mikrofona dönen vuruş şıklatma sanılmasın */
  private vuruslar: number[] = [];
  private vurusKaydet(t: number) { this.vuruslar.push(t); if (this.vuruslar.length > 24) this.vuruslar.shift(); }
  /**
   * Aday, müziğin kendi vuruşunun hoparlörden dönen yankısı mı: adayın başladığı an bir vuruşun 0–150 ms sonrasına düşüyor mu.
   * Dar pencere: vuruşlar sıklaşınca bile gerçek şıklatmaların çoğu geçer. @param yasMs adayın başlangıcından bu yana geçen süre
   */
  vurusYakin(yasMs = 100) {
    const bas = this.ctx.currentTime - yasMs / 1000;
    return this.vuruslar.some(t => bas - t >= -0.02 && bas - t <= 0.15);
  }
  private zamanlayici: number | null = null;
  private bitti = false;
  private kisik = false;
  private susturuldu = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.sikis = ctx.createDynamicsCompressor();
    this.sikis.threshold.value = -18; this.sikis.ratio.value = 6; this.sikis.attack.value = 0.015; this.sikis.release.value = 0.3;
    this.ana = ctx.createGain(); this.ana.gain.value = 0;
    this.tavan = [0, 1].map(() => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.7; return f; });
    this.ana.connect(this.tavan[0]); this.tavan[0].connect(this.tavan[1]); this.tavan[1].connect(this.sikis); this.sikis.connect(ctx.destination);
    this.yanki = ctx.createConvolver(); this.yanki.buffer = this.yankiTampon(3.4);
    const yg = ctx.createGain(); yg.gain.value = 0.34; this.yanki.connect(yg); yg.connect(this.ana);
    this.padFiltre = ctx.createBiquadFilter(); this.padFiltre.type = 'lowpass'; this.padFiltre.frequency.value = 300; this.padFiltre.Q.value = 0.8;
    this.padFiltre.connect(this.ana); this.padFiltre.connect(this.yanki);
    this.gurFiltre = ctx.createBiquadFilter(); this.gurFiltre.type = 'lowpass'; this.gurFiltre.frequency.value = 130; this.gurFiltre.Q.value = 5;
    this.gurFiltre.connect(this.ana);
  }

  private yankiTampon(sn: number) {
    const { ctx } = this; const n = Math.floor(sn * ctx.sampleRate);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    let s = 7654321;
    const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = r() * Math.pow(1 - i / n, 2.8); }
    return b;
  }
  private gurultu(sn: number) {
    const { ctx } = this; const n = Math.floor(sn * ctx.sampleRate);
    const b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let son = 0;
    for (let i = 0; i < n; i++) { son = (son + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = son * 3.5; } // kahverengi gürültü
    return b;
  }

  /**
   * Başlat. uyanis: true → karanlıkta alçak gümbürtüyle başlar ve aşamaları bekler; false → doğrudan arka plan döngüsü.
   */
  basla(uyanis: boolean) {
    const { ctx } = this;
    const t = ctx.currentTime + 0.05;
    this.sonraki = t;
    // Gümbürtü: Do1 alt ton + iki akortsuz testere (alçak geçiren, filtre yavaşça nefes alır) + kahverengi gürültü
    const alt = ctx.createOscillator(); alt.type = 'sine'; alt.frequency.value = 32.7;
    const ag = ctx.createGain(); ag.gain.value = 0.32; alt.connect(ag); ag.connect(this.ana); alt.start(t); this.kaynaklar.push(alt);
    for (const cent of [-9, 9]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 65.41; o.detune.value = cent;
      const g = ctx.createGain(); g.gain.value = 0.16; o.connect(g); g.connect(this.gurFiltre); o.start(t); this.kaynaklar.push(o);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 55;
    lfo.connect(lg); lg.connect(this.gurFiltre.frequency); lfo.start(t); this.kaynaklar.push(lfo);
    const n = ctx.createBufferSource(); n.buffer = this.gurultu(4); n.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 110;
    const ng = ctx.createGain(); ng.gain.value = 0.22; n.connect(nf); nf.connect(ng); ng.connect(this.ana); n.start(t); this.kaynaklar.push(n);
    this.padKur(t);
    if (uyanis) {
      this.ana.gain.setValueAtTime(0, t); this.ana.gain.linearRampToValueAtTime(TOREN_SES, t + 2.5);
    } else {
      this.arka = true; this.asamaNo = 4; this.ostinatoBitis = 0;
      this.tavan.forEach(f => f.frequency.setValueAtTime(6000, t));
      this.padFiltre.frequency.setValueAtTime(900, t);
      this.padSes(t, 0.06);
      this.ana.gain.setValueAtTime(0, t); this.ana.gain.linearRampToValueAtTime(this.hedefSes(), t + 3);
    }
    this.zamanlayici = window.setInterval(() => this.planla(), 25);
  }

  private padGain: GainNode[] = [];
  private padKur(t: number) {
    const { ctx } = this;
    // Pad: üç ses × iki akortsuz testere; başta sessiz, 1. aşamada yavaşça gelir
    for (let i = 0; i < 3; i++) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(this.padFiltre);
      const o = [-7, 7].map(cent => { const x = ctx.createOscillator(); x.type = 'sawtooth'; x.frequency.value = AKORLAR[0].notalar[i]; x.detune.value = cent; x.connect(g); x.start(t); this.kaynaklar.push(x); return x; });
      this.padlar.push(o); this.padGain.push(g);
    }
  }
  private padSes(t: number, v: number, sure = 2.2) { this.padGain.forEach(g => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v, t, sure / 3); }); }
  private hedefSes() { return this.susturuldu ? 0 : this.arka ? (this.kisik ? ARKA_SES * 0.35 : ARKA_SES) : TOREN_SES + this.asamaNo * 0.025; }

  private planla() {
    const { ctx } = this;
    while (this.sonraki < ctx.currentTime + 0.2) {
      this.nota(this.sonraki, this.adim);
      this.sonraki += SEKIZLIK;
      this.adim++;
    }
  }

  private nota(t: number, adim: number) {
    const ici = adim % 8;
    // Arka plan döngüsünde akor her iki ölçüde bir değişir; uyanışta Do minörde kalır
    if (this.arka && adim % 16 === 0) {
      const a = AKORLAR[Math.floor(adim / 16) % 4];
      this.padlar.forEach((p, i) => p.forEach(o => o.frequency.setTargetAtTime(a.notalar[i], t, 0.6)));
    }
    // Kalp atışı: "lup-dup" (ölçünün başında), yalnızca uyanışta; arka planda susar (kafa şişirmesin)
    if (this.asamaNo >= 2 && !this.arka && ici === 0) { this.kalp(t, 0.62); this.kalp(t + 0.19, 0.43); }
    // Uyanışta 3. aşama: yalnızca alçak davul (tiz atak yok; şıklatma algılayıcısı dinliyor). Ostinato finalden sonra.
    if (this.asamaNo >= 3 && !this.arka && [0, 3, 6].includes(ici)) this.davul(t, ici === 0 ? 0.5 : this.asamaNo >= 4 ? 0.44 : 0.34);
    if (this.arka && t < this.ostinatoBitis) this.ostinato(t, OSTINATO[ici], 0.07);
  }

  private kalp(t: number, v: number) {
    const { ctx } = this; this.vurusKaydet(t);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(78, t); o.frequency.exponentialRampToValueAtTime(36, t + 0.2);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); // yumuşak atak: hoparlörden tık gibi dönmesin
    o.connect(g); g.connect(this.ana); o.start(t); o.stop(t + 0.45);
  }

  private davul(t: number, v: number) {
    const { ctx } = this; this.vurusKaydet(t);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.25);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.045); g.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
    o.connect(g); g.connect(this.ana); g.connect(this.yanki); o.start(t); o.stop(t + 0.57);
  }

  private ostinato(t: number, f: number, v: number) {
    const { ctx } = this;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(260, t + 0.22);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.018); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(lp); lp.connect(g); g.connect(this.ana); g.connect(this.yanki); o.start(t); o.stop(t + 0.34);
  }

  /** "Braam": alçak testere yığını, filtre açılıp kapanır; altında gümleme. guc 1..3 */
  private braam(t: number, guc: number) {
    const { ctx } = this; this.vurusKaydet(t);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(120, t); lp.frequency.exponentialRampToValueAtTime(500 + guc * 260, t + 0.35); lp.frequency.exponentialRampToValueAtTime(150, t + 3.2);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11 + guc * 0.03, t + 0.06); g.gain.setTargetAtTime(0, t + 0.6, 1.1);
    lp.connect(g); g.connect(this.ana); g.connect(this.yanki);
    for (const f of [32.7, 65.41, 98.0, 130.81, 155.56]) for (const cent of [-12, 12]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cent;
      o.connect(lp); o.start(t); o.stop(t + 5);
    }
    const s = ctx.createOscillator(), sg = ctx.createGain();
    s.type = 'sine'; s.frequency.setValueAtTime(64, t); s.frequency.exponentialRampToValueAtTime(28, t + 1.2);
    sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(0.55, t + 0.02); sg.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    s.connect(sg); sg.connect(this.ana); s.start(t); s.stop(t + 1.7);
  }

  /** Uyanış aşaması: 1 göz (braam + pad), 2 küre büyür (kalp atışı), 3 üst şerit (davul), 4 sol panel (davul güçlenir) */
  asama(n: number) {
    if (this.bitti || this.arka) return;
    const t = this.ctx.currentTime + 0.02;
    this.asamaNo = n;
    this.braam(t, n);
    if (n === 1) { this.padSes(t, 0.05, 3); this.padFiltre.frequency.setTargetAtTime(520, t, 0.6); }
    if (n === 2) this.padFiltre.frequency.setTargetAtTime(760, t, 0.6);
    if (n === 3) this.padFiltre.frequency.setTargetAtTime(1000, t, 0.6);
    if (n === 4) this.padFiltre.frequency.setTargetAtTime(1250, t, 0.6);
    this.gurFiltre.frequency.setTargetAtTime(130 + n * 70, t, 0.4);
    if (!this.susturuldu) this.ana.gain.setTargetAtTime(this.hedefSes(), t, 0.3);
  }

  /** Final: büyük vuruş + çan, tavan açılır (algılama bitti), sonra kısık arka plan döngüsüne geçer */
  final() {
    if (this.bitti || this.arka) return;
    const { ctx } = this;
    const t = ctx.currentTime + 0.02;
    this.asamaNo = 4;
    this.braam(t, 3);
    this.tavan.forEach(f => f.frequency.setTargetAtTime(7000, t, 0.05));
    // Çan: yüksek geçiren gürültü + metalik iki ton (atak 25 ms), uzun sönüm
    const n = ctx.createBufferSource(); n.buffer = this.gurultu(3);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.5, t + 0.025); ng.gain.setTargetAtTime(0, t + 0.1, 0.7);
    n.connect(hp); hp.connect(ng); ng.connect(this.ana); ng.connect(this.yanki); n.start(t); n.stop(t + 3);
    for (const [f, v] of [[523.25, 0.05], [784.0, 0.035], [1046.5, 0.02]] as const) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.025); g.gain.setTargetAtTime(0, t + 0.2, 1.2);
      o.connect(g); g.connect(this.ana); g.connect(this.yanki); o.start(t); o.stop(t + 5);
    }
    this.padFiltre.frequency.setTargetAtTime(1400, t, 0.3);
    this.padFiltre.frequency.setTargetAtTime(900, t + 3, 1.5);
    this.gurFiltre.frequency.setTargetAtTime(160, t + 1, 1);
    // Ostinato iki ölçü daha sürer; sonra arka plan döngüsü (kısık)
    this.ostinatoBitis = t + SEKIZLIK * 16;
    this.arka = true;
    this.adim = Math.ceil(this.adim / 16) * 16; // akor değişimi ölçü başına otursun
    if (!this.susturuldu) { this.ana.gain.setTargetAtTime(0.32, t, 0.1); this.ana.gain.setTargetAtTime(this.hedefSes(), t + 2.2, 1.6); }
  }

  /** Ultron konuşurken müzik geri çekilir */
  konusma(konusuyor: boolean) {
    if (this.bitti || !this.arka || konusuyor === this.kisik) return;
    this.kisik = konusuyor;
    const t = this.ctx.currentTime;
    this.ana.gain.cancelScheduledValues(t);
    this.ana.gain.setTargetAtTime(this.hedefSes(), t, konusuyor ? 0.12 : 0.8);
  }

  /** Sustur / geri aç (M tuşu, "müziği kapat") */
  sustur(x: boolean) {
    if (this.bitti || x === this.susturuldu) return;
    this.susturuldu = x;
    const t = this.ctx.currentTime;
    this.ana.gain.cancelScheduledValues(t);
    this.ana.gain.setTargetAtTime(this.hedefSes(), t, x ? 0.15 : 1);
  }
  get sessiz() { return this.susturuldu; }

  /** Kapat: kısa sönüş, sonra her şey durur */
  dur(sure = 0.8) {
    if (this.bitti) return;
    this.bitti = true;
    if (this.zamanlayici != null) clearInterval(this.zamanlayici);
    const t = this.ctx.currentTime;
    try { this.ana.gain.cancelScheduledValues(t); this.ana.gain.setValueAtTime(this.ana.gain.value, t); this.ana.gain.linearRampToValueAtTime(0, t + sure); } catch { /* */ }
    window.setTimeout(() => { this.kaynaklar.forEach(k => { try { k.stop(); } catch { /* */ } }); try { this.sikis.disconnect(); } catch { /* */ } }, sure * 1000 + 200);
  }
}
