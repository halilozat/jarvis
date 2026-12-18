// Kurulum sihirbazı · hata teşhisi (saf, testli). npm ve Jarvis'in çıktısındaki bilinen hataları tanır ve ne
// yapılacağını söyler: sihirbaz "duzelt" adımını uygulayıp yeniden dener; "dur" olanlarda kullanıcıya ne yapacağını
// anlatır. Bilinmeyen hatada son satırları ve günlük dosyasını gösterir.

/**
 * @typedef {{ kod: string, aciklama: string, duzelt?: 'legacy' | 'ag' | 'cache' | 'temizle' | 'butunluk' | 'install' | 'port' | 'yeniden_kur', dur?: boolean, cozum?: string }} Teshis
 */

/** @type {[RegExp, Teshis][]} */
const KURALLAR = [
  [/ENOSPC|no space left on device/i, { kod: 'disk', dur: true, aciklama: 'Diskte yer kalmadı.', cozum: 'En az 2 GB yer açıp kurulumu yeniden başlatın.' }],
  [/ENAMETOOLONG|path too long|MAX_PATH/i, { kod: 'uzun_yol', dur: true, aciklama: 'Klasör yolu Windows için çok uzun.', cozum: 'jarvis klasörünü kısa bir yere taşıyın (ör. C:\\jarvis) ve kurulumu oradan başlatın.' }],
  [/SELF_SIGNED_CERT|UNABLE_TO_GET_ISSUER_CERT|CERT_HAS_EXPIRED|unable to verify the first certificate/i, { kod: 'sertifika', dur: true, aciklama: 'Ağınız (iş/okul ağı ya da bir güvenlik programı) internet bağlantısının sertifikasını değiştiriyor.', cozum: 'Ev ağından ya da telefonun internet paylaşımından deneyin. İş ağındaysanız BT ekibinden npm için proxy/sertifika ayarını isteyin.' }],
  [/ERESOLVE|peer dep|Could not resolve dependency/i, { kod: 'eresolve', duzelt: 'legacy', aciklama: 'Paket sürümleri arasında uyumsuzluk bildirildi.' }],
  [/EINTEGRITY|integrity checksum failed|sha512-.* integrity/i, { kod: 'butunluk', duzelt: 'butunluk', aciklama: 'İndirilen bir paket bozuk geldi (önbellek).' }],
  [/npm ci` can only install|package-lock\.json.*(not in sync|out of sync)|Missing: .* from lock file|requires a package-lock/i, { kod: 'kilit', duzelt: 'install', aciklama: 'Paket kilit dosyası güncel değil.' }],
  [/EACCES[^\n]*(\.npm|npm-cache|_cacache)|EPERM[^\n]*(\.npm|npm-cache|_cacache)|cache folder contains root-owned files/i, { kod: 'cache_izin', duzelt: 'cache', aciklama: 'npm\'in önbellek klasörüne yazma izni yok.' }],
  [/EPERM|EBUSY|ENOTEMPTY|operation not permitted, (unlink|rename|rmdir)|resource busy or locked/i, { kod: 'kilitli_dosya', duzelt: 'temizle', aciklama: 'Bir dosya başka bir program tarafından kilitlenmiş (çoğu zaman OneDrive, antivirüs ya da açık bir editör).' }],
  [/EACCES|permission denied/i, { kod: 'izin', duzelt: 'temizle', aciklama: 'Klasöre yazma izni yok.' }],
  [/ETIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|socket hang up|network (request|connectivity)|fetch failed|getaddrinfo/i, { kod: 'ag', duzelt: 'ag', aciklama: 'İnternet bağlantısı koptu ya da paket sunucusuna ulaşılamadı.' }],
  [/Exit handler never called|npm ERR! cb\(\) never called|code E5\d\d|503 Service Unavailable|502 Bad Gateway/i, { kod: 'npm_kesildi', duzelt: 'ag', aciklama: 'npm indirme sırasında yarıda kesildi (çoğunlukla bağlantı ya da paket sunucusu sorunu).' }],
  [/You installed esbuild for another platform|Cannot find module '@rolldown\/binding|Cannot find native binding|@esbuild\/[a-z0-9-]+.*(not found|could not be found)|wrong platform/i, { kod: 'platform', duzelt: 'temizle', aciklama: 'Paketler başka bir bilgisayar için kurulmuş (node_modules kopyalanmış).' }],
  [/EADDRINUSE|address already in use/i, { kod: 'port', duzelt: 'port', aciklama: 'Jarvis\'in kullandığı port başka bir program tarafından kullanılıyor.' }],
  [/Cannot find module|ERR_MODULE_NOT_FOUND|command not found: (tsx|vite)|'(tsx|vite)' is not recognized/i, { kod: 'eksik_paket', duzelt: 'yeniden_kur', aciklama: 'Bazı paketler eksik ya da yarım kurulmuş.' }],
  [/Unsupported engine|requires Node|SyntaxError: Unexpected token|ERR_REQUIRE_ESM|Node\.js v1[0-8]\./i, { kod: 'node_eski', dur: true, aciklama: 'Node.js sürümü bu Jarvis için eski.', cozum: 'Kurulumu KUR-Mac.command / KUR-Windows.bat ile başlatın: uygun Node.js\'i Jarvis klasörüne kendisi kurar.' }],
];

/**
 * @param {string} cikti npm ya da Jarvis çıktısı
 * @returns {Teshis}
 */
export function teshis(cikti) {
  for (const [re, t] of KURALLAR) if (re.test(cikti)) return t;
  return { kod: 'bilinmiyor', aciklama: 'Tanınmayan bir hata oluştu.' };
}

/** Node sürümü Jarvis için uygun mu (Vite 8: ^20.19 || >=22.12) */
export function nodeUygun(surum) {
  const [a, b] = String(surum).replace(/^v/, '').split('.').map(Number);
  return (a === 20 && b >= 19) || (a === 22 && b >= 12) || a > 22;
}

/** Günlükte kişisel yol görünmesin: ev klasörü "~" olur, anahtar benzeri değerler gizlenir */
export function temizle(metin, ev) {
  let s = String(metin);
  if (ev) s = s.split(ev).join('~');
  return s.replace(/((?:API_KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)[A-Z_]*\s*[=:]\s*)\S+/gi, '$1***').replace(/\b(sk|gsk|xai|AIza)[-_A-Za-z0-9]{16,}\b/g, '***');
}

/** Vite çıktısından arayüz adresi ("Local:   http://localhost:5174/") */
export function adresBul(cikti) {
  const m = /Local:\s+(https?:\/\/[^\s]+)/.exec(String(cikti).replace(/\x1b\[[0-9;]*m/g, ''));
  return m ? m[1] : null;
}

/** .env içinde bir değeri ayarla (varsa değiştir, yoksa ekle); yorumlara dokunmaz */
export function envAyarla(metin, anahtar, deger) {
  const satir = `${anahtar}=${deger}`;
  const re = new RegExp(`^${anahtar}=.*$`, 'm');
  return re.test(metin) ? metin.replace(re, satir) : `${metin.replace(/\s*$/, '')}\n${satir}\n`;
}

/** .env'den bir değeri oku */
export function envOku(metin, anahtar) {
  const m = new RegExp(`^${anahtar}=(.*)$`, 'm').exec(metin);
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
}
