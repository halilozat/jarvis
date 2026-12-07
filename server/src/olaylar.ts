// SSE olay kimlikleri ve kaçırılan olayların yeniden gönderimi. Bağlantı koparsa (ekran kapalıyken Wi‑Fi, uyku) istemci
// son gördüğü kimlikle yeniden bağlanır; önemli olaylar (uyanış, uyku, güç durumu, ayarlar) kaçırılmaz.

export const TEKRAR_TURLERI = new Set(['wake', 'sleep', 'attention_end', 'guc-durum', 'settings']);

export class OlayTamponu {
  private sayac = 0;
  private son: { id: number; t: number; tur: string; veri: string }[] = [];
  constructor(private sureMs = 60_000, private boyut = 100, private simdi: () => number = Date.now) {}

  /** Olayı kimlikle biçimler (SSE satırları) ve önemliyse tampona alır */
  ekle(olay: { type?: string }): string {
    const id = ++this.sayac;
    const veri = `id: ${id}\ndata: ${JSON.stringify(olay)}\n\n`;
    const tur = String(olay.type ?? '');
    if (TEKRAR_TURLERI.has(tur)) {
      this.son.push({ id, t: this.simdi(), tur, veri });
      if (this.son.length > this.boyut) this.son.shift();
    }
    return veri;
  }

  /** Verilen kimlikten sonraki ve süresi geçmemiş önemli olaylar (sırayla) */
  sonrakiler(sonId: number): string[] {
    if (!Number.isFinite(sonId) || sonId <= 0) return [];
    const t = this.simdi();
    return this.son.filter(o => o.id > sonId && t - o.t <= this.sureMs).map(o => o.veri);
  }
  get sonId() { return this.sayac; }
}
