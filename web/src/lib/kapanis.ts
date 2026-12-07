// Kapanış sesi ("Jarvis bilgisayarımı kapat"): HUD sönüyormuş gibi üç alçalan bip, aşağı kayan ton, sönen uğultu ve
// sonda tok bir "tık". Dosya yok: örnekler burada hesaplanır. Aynı fonksiyon hem uygulamada (Web Audio) hem de video için
// WAV üretiminde kullanılır, ikisi birebir aynıdır. Saf fonksiyon: Node'da da çalışır.

export const KAPANIS_SN = 2.4;

/** Mono örnekler (-1..1). Aynı tohumla her seferinde aynı ses. */
export function kapanisOrnekleri(oran = 44_100): Float32Array {
  const n = Math.round(KAPANIS_SN * oran);
  const out = new Float32Array(n);
  let tohum = 7;
  const gurultu = () => { tohum = (tohum * 16807) % 2147483647; return (tohum / 2147483647) * 2 - 1; };
  const zarf = (t: number, bas: number, atak: number, sure: number) => {
    const x = t - bas;
    if (x < 0 || x > sure) return 0;
    return x < atak ? x / atak : Math.exp(-4 * (x - atak) / (sure - atak)) * (1 - (x - atak) / (sure - atak));
  };

  // 1) Üç alçalan HUD bipi
  const bipler = [[1320, 0.0], [990, 0.09], [660, 0.18]] as const;
  // 2) Aşağı kayan ana ton (faz biriktirilir: frekans değişse de tık olmaz)
  let faz1 = 0, faz2 = 0, faz3 = 0;
  // 3) Sönen uğultu (alçak geçirgen gürültü, kesim frekansı düşer)
  let lp = 0;

  for (let i = 0; i < n; i++) {
    const t = i / oran;
    let s = 0;
    for (const [f, b] of bipler) s += Math.sin(2 * Math.PI * f * (t - b)) * zarf(t, b, 0.004, 0.08) * 0.16;

    const k = Math.min(1, Math.max(0, (t - 0.2) / 1.6)); // 0.2 sn → 1.8 sn kayış
    if (t >= 0.2 && t < 2.0) {
      const f1 = 520 * Math.pow(55 / 520, k);
      faz1 += (2 * Math.PI * f1) / oran;
      faz2 += (2 * Math.PI * f1 * 1.5 * 0.997) / oran;
      faz3 += (2 * Math.PI * f1 * 0.5) / oran;
      const a = Math.min(1, (t - 0.2) / 0.05) * Math.pow(1 - k, 1.4);
      s += (Math.sin(faz1) * 0.26 + Math.sin(faz2) * 0.09 + Math.sin(faz3) * 0.18) * a;
    }

    if (t < 2.0) {
      const kesim = 2600 * Math.pow(80 / 2600, Math.min(1, t / 1.9));
      const al = 1 - Math.exp((-2 * Math.PI * kesim) / oran);
      lp += al * (gurultu() - lp);
      s += lp * 0.35 * Math.min(1, t / 0.15) * Math.pow(Math.max(0, 1 - t / 2.0), 1.6);
    }

    // 4) Son: tok vuruş + kısa röle tıkı
    const tv = t - 1.92;
    if (tv >= 0 && tv < 0.4) {
      s += Math.sin(2 * Math.PI * (90 * tv - 40 * tv * tv)) * Math.exp(-tv * 14) * 0.42;
      if (tv < 0.012) s += gurultu() * (1 - tv / 0.012) * 0.3;
    }
    out[i] = s;
  }

  // Tepe 0.89'a normalize (bozulmasın), başı ve sonu yumuşak
  let tepe = 0;
  for (const v of out) tepe = Math.max(tepe, Math.abs(v));
  const g = tepe > 0 ? 0.89 / tepe : 1;
  for (let i = 0; i < n; i++) out[i] *= g * Math.min(1, (n - i) / (0.05 * oran));
  return out;
}

/** Uygulamada çal: hazır (çalışan) ses bağlamıyla. Bitince çözülür. */
export function kapanisCal(ctx: AudioContext): Promise<void> {
  const ornek = kapanisOrnekleri(ctx.sampleRate);
  const buf = ctx.createBuffer(1, ornek.length, ctx.sampleRate);
  buf.copyToChannel(ornek as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  return new Promise(ok => { src.onended = () => ok(); src.start(); });
}
