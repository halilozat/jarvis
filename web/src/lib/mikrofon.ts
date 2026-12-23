// Mikrofon seçimi (Ayarlar → Mikrofon) ve konuşma eşiği. Seçim bu cihazda saklanır; uygulamadaki her mikrofon açılışı
// mikrofonKisiti() ile seçili cihazı ister. `ideal` kullanılır: seçili cihaz çıkarılmışsa tarayıcı varsayılana döner.
// Windows'ta kamera ya da kulaklık mikrofonunun varsayılan kalması "mikrofon açık ama dinlemiyor" yorumlarının bir nedeniydi.

const ANAHTAR = 'jarvis.mikrofon';

export function seciliMikrofon(): string {
  try { return localStorage.getItem(ANAHTAR) || ''; } catch { return ''; }
}

export function mikrofonSec(id: string) {
  try {
    if (id) localStorage.setItem(ANAHTAR, id);
    else localStorage.removeItem(ANAHTAR);
  } catch { /* yok say */ }
}

/** getUserMedia ses kısıtı: verilen ayarlar + seçili mikrofon */
export function mikrofonKisiti(ek: MediaTrackConstraints = {}): MediaTrackConstraints {
  const id = seciliMikrofon();
  return id ? { ...ek, deviceId: { ideal: id } } : ek;
}

/** Mikrofon listesi. İzin verilmeden önce adlar boş gelir (tarayıcı gizliliği). */
export async function mikrofonlar(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const d = await navigator.mediaDevices.enumerateDevices();
  return d.filter(x => x.kind === 'audioinput');
}

/** Ses seviyesi (RMS, 0..1) */
export function rmsOlc(buf: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
  return Math.sqrt(sum / buf.length);
}

/** Konuşma eşiğinin alt ve üst sınırı (RMS) */
export const ESIK_EN_AZ = 0.012;
export const ESIK_EN_COK = 0.035;
/** Bunun altı "hiç ses gelmiyor" (kapalı ya da yanlış mikrofon) */
export const SESSIZ = 0.002;

/**
 * Konuşma eşiği ortam gürültüsüne göre: gürültü tabanının 3 katı, 0,012–0,035 arası. Sabit 0,035 sessiz laptop/USB
 * mikrofonlarında (yankı ve gürültü bastırma açıkken) hiç aşılmıyordu. Taban seviyenin en düşüğünü izler ve yavaş
 * yükselir (konuşmayı gürültü sanmasın); sayısal sessizlik (bağlam yeni açılınca gelen sıfırlar) taban sayılmaz.
 * Kayıt (recorder.ts) ve Ayarlar'daki seviye göstergesi aynı hesabı kullanır: göstergedeki çizgi kaydın eşiğidir.
 */
export class KonusmaEsigi {
  private taban = -1;
  get esik() { return this.taban < 0 ? ESIK_EN_COK : Math.min(ESIK_EN_COK, Math.max(ESIK_EN_AZ, this.taban * 3)); }
  /** Yeni ölçüm; konuşma var mı */
  adim(rms: number): boolean {
    if (rms > 0.0005) this.taban = this.taban < 0 || rms < this.taban ? rms : this.taban + (rms - this.taban) * 0.01;
    return rms > this.esik;
  }
}
