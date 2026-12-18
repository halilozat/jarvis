// Sahne Modu · ses motoru. Cümleler sırayla, her karakterin kendi kanalında çalar (Ultron'un metalik halka
// modülasyonu ve yankısıyla). Giriş sesleri ve kısa tepkiler sahne açılınca önceden seslendirilir; tepkiler −12 dB.
// Araya girmede ses ~30 ms'de kesilir ve en son çalan cümle döner (sunucu dökümü oraya kadar kırpar).
// Kanallar kayıt için ayrı ayrı dinlenebilir (karakter başına WAV) ve hepsi tek bir miks çıkışında toplanır.
import { headers } from '../lib/api';
import { yankiKur } from '../ultron/ses';
import { iz, sesUrl, type Kim, KIMLER } from './api';
import { ara, planliKes as kuyruktanKes, sessizSure, type Ogeler } from './yardim';

export interface CalOge extends Ogeler { kim: Kim; kesen?: boolean; atif?: number | null }
export interface MotorOlaylari {
  /** Ses başladı (ctx zamanı, saniye cinsinden süre) */
  basladi(o: CalOge, sure: number): void;
  bitti(o: CalOge, kesildi: boolean): void;
  tepki(kim: Kim, metin: string, sure: number): void;
  /** Kullanıcı sustuktan ilk sese (ms) */
  gecikme?(ms: number): void;
}

const TEPKI_KAZANC = 0.25; // −12 dB

export class SesMotoru {
  readonly ana: GainNode;
  /** Karakterlerin miks çıkışı (kayıt buradan dinler) */
  readonly cikis: AudioNode;
  readonly bus = {} as Record<Kim, GainNode>;
  private analiz = {} as Record<Kim, AnalyserNode>;
  private yanki: ConvolverNode;
  private onbellek = new Map<string, Promise<AudioBuffer | null>>();
  private kuyruk: CalOge[] = [];
  private calan: { o: CalOge; kapi: GainNode; src: AudioBufferSourceNode | null; bitti: () => void; zaman?: ReturnType<typeof setTimeout> } | null = null;
  private calisiyor = false;
  private nesil = 0;
  private sonBitis = 0;
  private onceki: { kim: Kim; id: number } | null = null;
  private bekleyenTepki = new Map<string, { kim: Kim; metin: string }>();
  private aktifTepkiler = new Set<GainNode>();
  private kesilecek = new Set<number>();
  private muzikKazanc: GainNode | null = null;
  /** En son çalmaya başlayan cümle */
  son: { id: number; sira: number } | null = null;
  /** Son çalınan cümleler (yankı süzgeci) */
  sonCumleler: string[] = [];
  /** Kullanıcının sustuğu an (performance.now): ilk sese gecikme ölçülür */
  sustu: number | null = null;
  hizlar: Partial<Record<Kim, number>> = {};

  readonly ctx: AudioContext;
  private cb: MotorOlaylari;
  constructor(ctx: AudioContext, cb: MotorOlaylari) {
    this.ctx = ctx; this.cb = cb;
    const sinir = ctx.createDynamicsCompressor();
    sinir.threshold.value = -6; sinir.knee.value = 4; sinir.ratio.value = 12; sinir.attack.value = 0.003; sinir.release.value = 0.15;
    this.ana = ctx.createGain();
    this.ana.connect(sinir);
    this.cikis = sinir;
    sinir.connect(ctx.destination);
    this.yanki = yankiKur(ctx, this.ana);
    for (const k of KIMLER) {
      const b = ctx.createGain();
      const a = ctx.createAnalyser(); a.fftSize = 1024;
      b.connect(this.ana); b.connect(a);
      this.bus[k] = b; this.analiz[k] = a;
    }
    // Ultron kanalının yankısı (kuru ses bus'tan, ıslak kısım ayrı)
    const islak = ctx.createGain(); islak.gain.value = 0.28;
    this.bus.ultron.connect(islak); islak.connect(this.yanki);
  }

  get caliyor() { return !!this.calan || this.kuyruk.length > 0; }
  get konusan(): Kim | null { return this.calan?.o.kim ?? null; }
  get calanOge() { return this.calan?.o ?? null; }

  private buf = new Float32Array(1024);
  seviye(k: Kim): number {
    this.analiz[k].getFloatTimeDomainData(this.buf);
    let t = 0;
    for (const v of this.buf) t += v * v;
    return Math.min(1, Math.sqrt(t / this.buf.length) * 5);
  }

  /** Sesi indir ve çöz (önbellekli). Ses yoksa (seçili ses kapalı/hata) null: altyazı sessiz geçer. */
  hazirla(kim: Kim, metin: string, kalici = false): Promise<AudioBuffer | null> {
    const a = `${kim}|${metin}`;
    let p = this.onbellek.get(a);
    if (!p) {
      p = fetch(sesUrl(kim, metin, kalici), { headers: headers() })
        .then(async r => (r.status === 200 ? this.ctx.decodeAudioData(await r.arrayBuffer()) : (iz(`ses yok (${r.status}) ${kim}: ${metin.slice(0, 40)}`), null)))
        .catch(e => { iz(`ses hatası ${kim}:`, String(e?.message ?? e)); return null; });
      this.onbellek.set(a, p);
      if (this.onbellek.size > 400) this.onbellek.delete(this.onbellek.keys().next().value!);
    }
    return p;
  }

  ekle(o: CalOge) {
    if (o.tur === 'cumle' && this.kesilecek.has(o.id) && o.sira >= 1) return;
    void this.hazirla(o.kim, o.metin, o.tur === 'giris');
    this.kuyruk.push(o);
    void this.pompa();
  }

  private async pompa() {
    if (this.calisiyor) return;
    this.calisiyor = true;
    const n = this.nesil;
    try {
      while (this.kuyruk.length && n === this.nesil) {
        const o = this.kuyruk[0];
        const b = await Promise.race([this.hazirla(o.kim, o.metin, o.tur === 'giris'), new Promise<null>(r => setTimeout(() => r(null), 8000))]);
        if (n !== this.nesil) return;
        if (this.kuyruk[0] !== o) continue; // bu arada kuyruktan atıldı
        this.kuyruk.shift();
        await this.cal(o, b, n);
      }
    } finally { if (n === this.nesil) this.calisiyor = false; }
  }

  private cal(o: CalOge, b: AudioBuffer | null, n: number): Promise<void> {
    const ctx = this.ctx;
    const t = Math.max(ctx.currentTime + 0.01, this.sonBitis + ara(this.onceki, o));
    const kapi = ctx.createGain();
    let src: AudioBufferSourceNode | null = null;
    let sure = sessizSure(o.metin);
    if (b) {
      src = ctx.createBufferSource();
      src.buffer = b;
      const hiz = o.kim === 'ultron' ? 0.95 : 1;
      src.playbackRate.value = hiz;
      sure = b.duration / hiz;
      src.connect(kapi);
      if (o.kim === 'ultron') this.ultronZinciri(kapi, t, sure);
      else kapi.connect(this.bus[o.kim]);
      src.start(t);
    }
    this.onceki = { kim: o.kim, id: o.id };
    return new Promise(res => {
      let bitti = false;
      const son = (kesildi: boolean) => {
        if (bitti) return;
        bitti = true;
        if (this.calan?.o === o) { if (this.calan.zaman) clearTimeout(this.calan.zaman); this.calan = null; }
        this.sonBitis = kesildi ? ctx.currentTime : t + sure;
        this.cb.bitti(o, kesildi);
        res();
      };
      this.calan = { o, kapi, src, bitti: () => son(true) };
      const basla = () => {
        if (n !== this.nesil || bitti) return;
        if (o.tur === 'cumle') {
          this.son = { id: o.id, sira: o.sira };
          this.sonCumleler = [...this.sonCumleler.slice(-5), o.metin];
          const tk = this.bekleyenTepki.get(`${o.id}:${o.sira}`);
          if (tk) { this.bekleyenTepki.delete(`${o.id}:${o.sira}`); this.tepkiCal(tk.kim, tk.metin, Math.min(1.1, sure * 0.55)); }
        }
        if (this.sustu !== null) { this.cb.gecikme?.(performance.now() - this.sustu); this.sustu = null; }
        this.cb.basladi(o, sure);
      };
      const gecikme = Math.max(0, (t - ctx.currentTime) * 1000);
      if (gecikme > 5) setTimeout(basla, gecikme); else basla();
      if (src) src.onended = () => son(false);
      else this.calan.zaman = setTimeout(() => son(false), gecikme + sure * 1000);
    });
  }

  /** Ultron: metalik halka modülasyonu (52 Hz × 0,22) + gövde; yankı kanalın ıslak kolunda */
  private ultronZinciri(giris: AudioNode, t: number, sure: number) {
    const ctx = this.ctx;
    const gov = ctx.createGain(); gov.gain.value = 0.7;
    giris.connect(gov); gov.connect(this.bus.ultron);
    const halka = ctx.createGain(); halka.gain.value = 0;
    const osc = ctx.createOscillator(); osc.frequency.value = 52; osc.connect(halka.gain); osc.start(t); osc.stop(t + sure + 0.2);
    const hs = ctx.createGain(); hs.gain.value = 0.22;
    giris.connect(halka); halka.connect(hs); hs.connect(this.bus.ultron);
  }

  /** Kısa tepki: konuşanın altında, kendi kanalında −12 dB */
  tepkiCal(kim: Kim, metin: string, gecikme = 0.3) {
    void this.hazirla(kim, metin, true).then(b => {
      const ctx = this.ctx;
      const g = ctx.createGain(); g.gain.value = TEPKI_KAZANC;
      const sure = b ? b.duration : 0.8;
      if (b) {
        const s = ctx.createBufferSource(); s.buffer = b;
        s.connect(g); g.connect(this.bus[kim]);
        s.start(ctx.currentTime + gecikme);
        this.aktifTepkiler.add(g);
        s.onended = () => this.aktifTepkiler.delete(g);
      }
      setTimeout(() => this.cb.tepki(kim, metin, sure), gecikme * 1000);
    });
  }

  /** Sunucunun tepki olayı: hedef cümle başlayınca çalar; hedef geçtiyse ve hâlâ biri konuşuyorsa hemen */
  tepki(kim: Kim, metin: string, hedef: { id: number; sira: number }) {
    const c = this.calan?.o;
    if (c?.tur === 'cumle' && c.id === hedef.id && c.sira === hedef.sira) this.tepkiCal(kim, metin, 0.5);
    else if (this.son && (this.son.id > hedef.id || (this.son.id === hedef.id && this.son.sira > hedef.sira))) { if (this.calan) this.tepkiCal(kim, metin, 0.2); }
    else this.bekleyenTepki.set(`${hedef.id}:${hedef.sira}`, { kim, metin });
  }

  /** Planlı söz kesme: kesilen konuşmanın sonraki cümleleri atılır; çalan 2. cümleyse kısa süre sonra kesilir */
  planliKes(id: number, sonra: (son: { id: number; sira: number }) => void) {
    this.kesilecek.add(id);
    const r = kuyruktanKes(this.kuyruk, this.calan?.o ?? null, id);
    this.kuyruk = r.kuyruk;
    const c = this.calan;
    if (r.calaniKes && c) {
      const ctx = this.ctx;
      const t = ctx.currentTime + 0.45;
      c.kapi.gain.setValueAtTime(1, t); c.kapi.gain.linearRampToValueAtTime(0, t + 0.12);
      setTimeout(() => { if (this.calan === c) { try { c.src?.stop(); } catch { /* bitti */ } c.bitti(); } sonra({ id, sira: c.o.sira }); }, 600);
    } else if (this.son?.id === id) sonra(this.son);
    else sonra({ id, sira: 0 });
  }

  /** Kısa kes: çalan cümle biter, bekleyenler atılır */
  kisaKes(): { id: number; sira: number } | null {
    this.kuyruk = [];
    this.bekleyenTepki.clear();
    const c = this.calan?.o;
    return c?.tur === 'cumle' ? { id: c.id, sira: c.sira } : this.son;
  }

  /** Hemen sus (araya girme, "sus"): ~30 ms'de kısılır. Döner: en son çalmaya başlayan cümle */
  durdur(): { id: number; sira: number } | null {
    this.nesil++;
    this.calisiyor = false;
    this.kuyruk = [];
    this.bekleyenTepki.clear();
    const t = this.ctx.currentTime;
    const c = this.calan;
    if (c) {
      c.kapi.gain.cancelScheduledValues(t); c.kapi.gain.setValueAtTime(c.kapi.gain.value, t); c.kapi.gain.linearRampToValueAtTime(0, t + 0.03);
      try { c.src?.stop(t + 0.04); } catch { /* bitti */ }
      c.bitti();
    }
    for (const g of this.aktifTepkiler) { g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.03); }
    this.aktifTepkiler.clear();
    this.sonBitis = 0;
    this.onceki = null;
    const s = this.son;
    return s;
  }

  /** Yeni söz turu: kesme işaretleri sıfırlanır */
  yeniTur() { this.kesilecek.clear(); }

  /** İsteğe bağlı müzik yatağı: alçak, koyu bir pad; biri konuşurken kısılır */
  muzik(acik: boolean) {
    const ctx = this.ctx;
    if (!acik) { if (this.muzikKazanc) { this.muzikKazanc.gain.linearRampToValueAtTime(0, ctx.currentTime + 1); const g = this.muzikKazanc; setTimeout(() => g.disconnect(), 1200); this.muzikKazanc = null; } return; }
    if (this.muzikKazanc) return;
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    for (const [f, tip, s] of [[55, 'sawtooth', 0.18], [82.4, 'triangle', 0.25], [110.3, 'sine', 0.2], [164.8, 'sine', 0.08]] as const) {
      const o = ctx.createOscillator(); o.type = tip; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = s;
      o.connect(og); og.connect(lp); o.start();
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    lp.connect(g); g.connect(this.ana);
    this.muzikKazanc = g;
  }
  /** Her karede: konuşma varken müzik kısılır (ducking) */
  muzikDuck() {
    const g = this.muzikKazanc;
    if (!g) return;
    const hedef = this.calan ? 0.012 : 0.04;
    g.gain.setTargetAtTime(hedef, this.ctx.currentTime, 0.25);
  }
}
