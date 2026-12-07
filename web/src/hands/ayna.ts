// El Kontrolü · kamera başına ayna ayarı. Ön kamera aynalı gösterilir (elini sağa götürünce ekranda da sağa gider);
// arka kamera (iPhone Süreklilik Kamerası rafa bakıyor) aynasız: aynalarsak sırt yazıları ve el hareketi ters görünür.
// Ayar kameranın deviceId'siyle bu cihazda saklanır. Geometri (makeMapper vb.) etkin değeri `ayna.acik`tan okur.

/** Etkin kameranın ayna durumu (ekrandaki görüntü). HandControl kamera değişince günceller. */
export const ayna = { acik: true };

/** Adında arka kamera izi olan kamera aynasız başlar */
export function aynaVarsayilan(etiket: string): boolean {
  return !/(iphone|continuity|s[üu]reklilik|\bback\b|\barka\b)/i.test(etiket || '');
}

const anahtar = (deviceId: string) => `jarvis.el.ayna.${deviceId}`;

/** Kayıtlı ayar; yoksa adına göre varsayılan */
export function aynaOku(deviceId: string | undefined, etiket: string): boolean {
  if (deviceId) {
    try {
      const v = localStorage.getItem(anahtar(deviceId));
      if (v === '1') return true;
      if (v === '0') return false;
    } catch { /* gizli pencere */ }
  }
  return aynaVarsayilan(etiket);
}

export function aynaYaz(deviceId: string | undefined, acik: boolean) {
  if (!deviceId) return;
  try { localStorage.setItem(anahtar(deviceId), acik ? '1' : '0'); } catch { /* yalnızca bu oturum */ }
}

/** Adres zorlaması: ?ayna=0 / ?ayna=1 (demo ve çekim). Yoksa null. */
export function aynaAdres(search: string): boolean | null {
  const v = new URLSearchParams(search).get('ayna');
  return v === '0' ? false : v === '1' ? true : null;
}
