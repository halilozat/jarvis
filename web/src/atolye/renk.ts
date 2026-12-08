// Kod Atölyesi: küçük TypeScript sözdizimi renklendirici (mock ve canlı editör ortak)
export type Tok = { m: string; c?: string };
const ANAHTAR = new Set(['import', 'from', 'export', 'const', 'let', 'function', 'return', 'if', 'else', 'for', 'of', 'async', 'await', 'type', 'interface', 'new', 'true', 'false', 'null', 'undefined']);
const LEX = /(\/\*.*?\*\/|\/\*.*$|\/\/.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\/(?![/*\s])(?:[^/\\]|\\.)+\/[gimsuy]*)|(\b\d+(?:[.,_]\d+)*\b)|([A-Za-zÇĞİÖŞÜçğıöşü_$][\wÇĞİÖŞÜçğıöşü$]*)|(\s+|.)/g;

export function renklendir(satir: string): Tok[] {
  const out: Tok[] = [];
  for (const m of satir.matchAll(LEX)) {
    const [s, yorum, metin, re, sayi, ad] = m;
    const sonra = satir[(m.index ?? 0) + s.length];
    const c = yorum ? 'yo' : metin ? 'st' : re ? 're' : sayi ? 'sa' : ad ? (ANAHTAR.has(ad) ? 'an' : /^[A-ZÇĞİÖŞÜ]/.test(ad) ? 'ti' : sonra === '(' ? 'fn' : undefined) : undefined;
    out.push({ m: s, c });
  }
  return out;
}

