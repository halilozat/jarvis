// Ultron Paketi · uygulama genelindeki sesli/yazılı komutlar (modele gitmez).
// "Savaş modunu başlat", "Ultron uyan" → Savaş Modu · "Ultron, dünyayı göster", "Ultron'un gözünü aç", "Ultron, gözlerini aç" → Ultron'un Gözü
// "Jarvis'i geri getir" → Ultron kapanır. Göz açıkken diğer sözler doğrudan Ultron'a gider (sunucu niyeti çözer).
export type UltronKomut = { tip: 'savas' } | { tip: 'goz' } | { tip: 'kapat' };
const sade = (s: string) => s.toLocaleLowerCase('tr').replace(/[’'`]/g, "'").replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Ses tanımanın "Ultron"u yanlış duyduğu biçimler ("Ultra uyan", "Altron'un gözü"…) düzeltilir */
const ULTRON_YANLIS = /(^| )(?:ultra|ultran|ultrun|ultrom|ultro|altron|oltron|ultrone|ultrın)(?=$| |')/g;
export function ultronKomutu(metin: string, acik: 'savas' | 'goz' | null): UltronKomut | null {
  const t = sade(metin).replace(ULTRON_YANLIS, '$1ultron');
  if (/jarvis.?i geri getir|jarvis geri gel|ultron.?u kapat|ultron.?dan [çc][ıi]k/.test(t)) return acik ? { tip: 'kapat' } : null;
  if (/sava[şs] modu(nu)? (ba[şs]lat|a[çc])|ultron uyan|ultron.?u uyand[ıi]r/.test(t)) return { tip: 'savas' };
  // "Ultron, gözlerini aç" da açar. Göz zaten açıkken bu sözler Göz'e gider ("gözlerini aç" orada kamera duvarıdır).
  if (/ultron.{0,12}(d[üu]nyay[ıi] g[öo]ster|g[öo]z(ler)?[üuiı]n[üuiı] a[çc])|ultron.?un g[öo]z(ler)?[üuiı]n[üuiı] a[çc]|ultron.?un g[öo]z[üu]/.test(t)) return acik === 'goz' ? null : { tip: 'goz' };
  return null;
}
