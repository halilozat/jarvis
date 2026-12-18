// Sahne Modu · tek çekim kayıt. Video: sahne tuvali (1920×1080, 30 fps) + karakterlerin miksi ve kullanıcının
// mikrofonu, MediaRecorder ile webm; parçalar 2 sn'de bir sunucuya yazılır (uzun kayıt belleği doldurmaz).
// Sesler ayrı ayrı: her karakterin kanalı ve kullanıcının mikrofonu AudioWorklet ile 16 bit PCM olarak dinlenir,
// sunucu kapanışta WAV yapar. Altyazı (.srt/.txt) ve bölüm işaretleri (chapters.txt) olaylardan üretilir.
import { iz, kayitBaslat, kayitBitir, kayitParca, type Kim, KIMLER } from './api';
import type { SesMotoru } from './oynatici';
import { isaretEkle, pcm16, type Isaret } from './yardim';

const TAP = `class SahneTap extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(8192); this.n = 0; }
  process(inputs) {
    const k = inputs[0];
    for (let i = 0; i < 128; i++) {
      let v = 0;
      for (let c = 0; c < k.length; c++) v += k[c][i] || 0;
      this.b[this.n++] = k.length ? v / k.length : 0;
      if (this.n === this.b.length) { this.port.postMessage(this.b.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('sahne-tap', SahneTap);`;

type Iz = 'kullanici' | Kim;
export interface DokumOlayi { bas: number; bit: number; kim: string; metin: string; tepki?: boolean }

export class Kaydedici {
  klasor = '';
  private t0 = 0;
  private kaydedici: MediaRecorder | null = null;
  private zincir: Record<string, Promise<void>> = {};
  private pcm: Partial<Record<Iz, Int16Array[]>> = {};
  private dugumler: AudioNode[] = [];
  private zaman: ReturnType<typeof setInterval> | null = null;
  olaylar: DokumOlayi[] = [];
  isaretler: Isaret[] = [];
  hatalar = 0;

  private ctx: AudioContext;
  private motor: SesMotoru;
  private tuval: HTMLCanvasElement;
  private mikrofon: MediaStream | null;
  constructor(ctx: AudioContext, motor: SesMotoru, tuval: HTMLCanvasElement, mikrofon: MediaStream | null) {
    this.ctx = ctx; this.motor = motor; this.tuval = tuval; this.mikrofon = mikrofon;
  }

  /** Kayıt başından beri geçen süre (ms) */
  t() { return this.t0 ? performance.now() - this.t0 : 0; }
  get acik() { return !!this.kaydedici; }

  private yukle(ad: string, veri: Blob | ArrayBuffer) {
    this.zincir[ad] = (this.zincir[ad] ?? Promise.resolve()).then(() => kayitParca(this.klasor, ad, veri)).catch(e => { this.hatalar++; iz('kayıt yükleme hatası:', ad, String(e?.message ?? e)); });
  }

  async baslat(slug: string) {
    const { klasor } = await kayitBaslat(slug);
    this.klasor = klasor;
    const ctx = this.ctx;
    // Video sesi: karakter miksi + kullanıcının mikrofonu (hoparlöre gitmez)
    const videoSes = ctx.createMediaStreamDestination();
    this.motor.cikis.connect(videoSes);
    let mikNode: AudioNode | null = null;
    if (this.mikrofon) {
      mikNode = ctx.createMediaStreamSource(this.mikrofon);
      const g = ctx.createGain(); g.gain.value = 1;
      mikNode.connect(g); g.connect(videoSes);
      this.dugumler.push(mikNode, g);
    }
    // Ayrı ses izleri (PCM)
    const url = URL.createObjectURL(new Blob([TAP], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const sessiz = ctx.createGain(); sessiz.gain.value = 0; sessiz.connect(ctx.destination);
    const dinle = (ad: Iz, kaynak: AudioNode) => {
      const n = new AudioWorkletNode(ctx, 'sahne-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' });
      n.port.onmessage = e => (this.pcm[ad] ??= []).push(pcm16(e.data as Float32Array));
      kaynak.connect(n); n.connect(sessiz);
      this.dugumler.push(n);
    };
    for (const k of KIMLER) dinle(k, this.motor.bus[k]);
    if (mikNode) dinle('kullanici', mikNode);
    this.dugumler.push(sessiz);
    this.zaman = setInterval(() => this.pcmGonder(), 2000);

    const s = this.tuval.captureStream(30);
    for (const tr of videoSes.stream.getAudioTracks()) s.addTrack(tr);
    const tur = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) ?? '';
    const r = new MediaRecorder(s, { mimeType: tur || undefined, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
    r.ondataavailable = e => { if (e.data.size) this.yukle('video.webm', e.data); };
    r.start(2000);
    this.kaydedici = r;
    this.t0 = performance.now();
    iz(`kayıt başladı · ${klasor} · ${tur} · ${ctx.sampleRate} Hz`);
    return klasor;
  }

  private pcmGonder() {
    for (const ad of Object.keys(this.pcm) as Iz[]) {
      const l = this.pcm[ad];
      if (!l?.length) continue;
      this.pcm[ad] = [];
      const n = l.reduce((a, b) => a + b.length, 0);
      const o = new Int16Array(n);
      let i = 0;
      for (const p of l) { o.set(p, i); i += p.length; }
      this.yukle(`${ad}.pcm`, o.buffer);
    }
  }

  olay(o: DokumOlayi) { if (this.acik) this.olaylar.push({ ...o, bas: Math.max(0, Math.round(o.bas)), bit: Math.max(0, Math.round(o.bit)) }); }
  isaret(baslik: string) { if (this.acik) this.isaretler = isaretEkle(this.isaretler, this.t(), baslik); }

  async bitir(): Promise<{ klasor: string; dosyalar: string[] } | null> {
    const r = this.kaydedici;
    if (!r) return null;
    this.kaydedici = null;
    await new Promise<void>(res => { r.onstop = () => res(); try { r.stop(); } catch { res(); } });
    if (this.zaman) clearInterval(this.zaman);
    await new Promise(res => setTimeout(res, 120)); // son worklet mesajları
    this.pcmGonder();
    for (const d of this.dugumler) try { d.disconnect(); } catch { /* yok say */ }
    await Promise.all(Object.values(this.zincir));
    const s = await kayitBitir({ klasor: this.klasor, sr: this.ctx.sampleRate, olaylar: this.olaylar, isaretler: this.isaretler });
    iz(`kayıt bitti · ${s.klasor} · ${s.dosyalar.join(', ')}${this.hatalar ? ` · ${this.hatalar} yükleme hatası` : ''}`);
    return s;
  }
}
