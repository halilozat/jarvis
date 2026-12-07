// Gündem Dedektifi · kullanıcının AÇIK Chrome'u (oturumu açık profil). AppleScript ile yeni bir pencere açar ve
// sayfada JavaScript çalıştırır. Bunun için Chrome'da bir kez: Görünüm → Geliştirici → "Apple Events'ten
// JavaScript'e izin ver" açılmalı; macOS ilk seferde Otomasyon izni sorar.
// SALT OKUNUR: yalnızca gündem başlığına ve "Popüler" sekmesine tıklar (öğe sayfada da denetlenir); beğeni, retweet,
// yanıt, takip, yer işareti, paylaşım ve form öğelerine dokunmaz. Şifre ya da kod girmez; oturum yoksa durur.
// Yalnızca kendi açtığı pencerede çalışır; kullanıcının diğer pencere ve sekmelerine dokunmaz.
import { execFile } from 'node:child_process';
import { ekranDeps } from '../ekranDogrula.js';
import { bekle, fotoAl, GUNDEM_ADRES, rastgeleBekleme, sayfaKodu, trendAyikla, type Baslik, type GundemAyar, type GundemSurucu, type Tweet } from './tarayici.js';

export const KURULUM_UYARISI = "Chrome'da Görünüm → Geliştirici → 'Apple Events'ten JavaScript'e izin ver' açık olmalı efendim.";

function osa(betik: string, ...argv: string[]): Promise<string> {
  return new Promise((ok, red) => execFile('osascript', ['-e', betik, ...argv], { timeout: 25_000, maxBuffer: 20_000_000 }, (e, out, err) => {
    if (!e) return ok(String(out).replace(/\n$/, ''));
    const m = String(err || e.message).trim();
    if (/-1743|not allowed|izin verilmedi|yetkili değil/i.test(m)) return red(new Error("macOS, Jarvis'in Chrome'u yönetmesine izin vermedi: Sistem Ayarları → Gizlilik ve Güvenlik → Otomasyon → (Jarvis'i çalıştıran uygulama) → Google Chrome"));
    if (/javascript/i.test(m) && /apple ?(events|script|olay)/i.test(m)) return red(new Error(KURULUM_UYARISI));
    red(new Error(`Chrome: ${m.slice(0, 200)}`));
  }));
}

export class MevcutChrome implements GundemSurucu {
  private pencere: number | null = null;
  constructor(private ayar: GundemAyar, private log: (s: string) => void = s => console.log(`[gündem] ${s}`)) {}

  /** Sayfada JS çalıştır; dönüş JSON ile gelir */
  async js<T = unknown>(govde: string): Promise<T> {
    if (this.pencere == null) throw new Error('Chrome penceresi yok');
    const kod = sayfaKodu(govde, this.ayar.kullanici_adi_bulaniklastirma);
    const out = await osa('on run argv\ntell application "Google Chrome" to execute active tab of window id (item 1 of argv as integer) javascript (item 2 of argv)\nend run', String(this.pencere), kod);
    if (out === 'missing value' || out === '') return undefined as T;
    const v = JSON.parse(out);
    if (v && typeof v === 'object' && '__hata' in v) throw new Error(`sayfa: ${v.__hata}`);
    return v as T;
  }

  private async url(): Promise<string> {
    return osa('on run argv\ntell application "Google Chrome" to get URL of active tab of window id (item 1 of argv as integer)\nend run', String(this.pencere));
  }

  private async yukleniyor(): Promise<boolean> {
    return (await osa('on run argv\ntell application "Google Chrome" to get loading of active tab of window id (item 1 of argv as integer)\nend run', String(this.pencere)).catch(() => 'false')) === 'true';
  }

  /** Koşul sağlanana kadar bekle (en fazla ms) */
  private async bekleKosul(kosul: string, ms: number): Promise<boolean> {
    const son = Date.now() + ms;
    while (Date.now() < son) {
      if (await this.js<boolean>(`return !!(${kosul});`).catch(() => false)) return true;
      await bekle(400);
    }
    return false;
  }

  async ac() {
    // Kurulum denetimi önce: ayar kapalıysa pencere açmadan söyle
    const [g, y] = this.ayar.pencere;
    const id = await osa(`tell application "Google Chrome"
      activate
      set w to make new window
      set bounds of w to {0, 25, ${g}, ${25 + y + 90}}
      set URL of active tab of w to "about:blank"
      return id of w
    end tell`);
    this.pencere = Number(id);
    try { await this.js('return 1;'); } catch (e) {
      await this.kapat();
      throw e;
    }
    this.log(`mevcut Chrome'da pencere açıldı (#${id})`);
  }

  async kapat() {
    if (this.pencere == null) return;
    await osa('on run argv\ntell application "Google Chrome" to close (window id (item 1 of argv as integer))\nend run', String(this.pencere)).catch(() => {});
    this.pencere = null;
  }

  async canli() {
    if (this.pencere == null) return false;
    return (await osa('on run argv\ntell application "Google Chrome" to exists window id (item 1 of argv as integer)\nend run', String(this.pencere)).catch(() => 'false')) === 'true';
  }

  async oneGetir() {
    await osa('on run argv\ntell application "Google Chrome"\nactivate\nset index of window id (item 1 of argv as integer) to 1\nend tell\nend run', String(this.pencere));
  }

  async tempo() { await bekle(rastgeleBekleme(this.ayar.bekleme_araligi_ms)); }

  async git(adres: string) {
    await osa('on run argv\ntell application "Google Chrome" to set URL of active tab of window id (item 1 of argv as integer) to (item 2 of argv)\nend run', String(this.pencere), adres);
    await bekle(800);
    for (let i = 0; i < 60 && (await this.yukleniyor()); i++) await bekle(250);
    await bekle(2000); // X içeriği yüklendikten sonra çizer
    await this.js('return 1;').catch(() => {}); // stil
  }

  async gundemeGit() { await this.git(GUNDEM_ADRES); }

  async yenile() {
    await osa('on run argv\ntell application "Google Chrome" to reload active tab of window id (item 1 of argv as integer)\nend run', String(this.pencere)).catch(() => {});
    await bekle(3000);
  }

  async oturumVar(): Promise<boolean> {
    if (/\/(login|i\/flow\/login|i\/flow\/signup)/.test(await this.url().catch(() => ''))) return false;
    await this.bekleKosul('document.querySelector(\'[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="AppTabBar_Home_Link"], [data-testid="loginButton"], a[href="/login"]\')', 10_000);
    return this.js<boolean>(`
      const giris = document.querySelectorAll('[data-testid="loginButton"], a[href="/login"]').length;
      const menu = document.querySelectorAll('[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="AppTabBar_Home_Link"]').length;
      return menu > 0 && giris === 0;`);
  }

  async hataSayfasi(): Promise<boolean> {
    return this.js<boolean>(`return /bir şeyler ters gitti|something went wrong|rate limit|çok fazla istek|try reloading/i.test((document.body.innerText || '').slice(0, 4000));`).catch(() => false);
  }

  async basliklariOku(n = 15): Promise<Baslik[]> {
    await this.bekleKosul('document.querySelector(\'[data-testid="trend"]\')', 12_000);
    const ham = await this.js<string[][]>(`return [...document.querySelectorAll('[data-testid="trend"]')].slice(0, ${n}).map(e => (e.innerText || '').split('\\n').map(s => s.trim()).filter(Boolean));`).catch(() => []);
    const liste: Baslik[] = [];
    (ham ?? []).forEach((metin, i) => { const b = trendAyikla(metin, i); if (b) liste.push(b); });
    return liste;
  }

  /** Başlığa tıkla (yalnız gündem öğesi; sayfada denetlenir), aramada "Popüler" sekmesinde olduğundan emin ol */
  async basligiAc(b: Baslik) {
    const bulundu = await this.js<boolean>(`
      const el = [...document.querySelectorAll('[data-testid="trend"]')][${b.sira}];
      if (!el) return false; J.vurgula(el); return true;`);
    await this.tempo();
    const tik = bulundu ? await this.js<string>(`
      const el = [...document.querySelectorAll('[data-testid="trend"]')][${b.sira}];
      if (!el) return 'yok';
      if (!el.matches('[data-testid="trend"]') || J.yasakMi(el)) return 'red';
      el.click(); return 'ok';`) : 'yok';
    if (tik === 'red') throw new Error('güvenlik: gündem öğesine tıklama reddedildi');
    // Tıklama sayfayı açmadıysa aramayı doğrudan aç (aynı sonuç sayfası)
    const acildi = tik === 'ok' && (await this.bekleUrl(/\/search\?/, 8000));
    if (!acildi) await this.git(`https://x.com/search?q=${encodeURIComponent(b.baslik)}&src=trend_click&vertical=trends`);
    await bekle(2000);
    await this.js('return 1;').catch(() => {});
    if (new URL(await this.url()).searchParams.get('f')) {
      await this.tempo();
      const r = await this.js<string>(`
        const t = [...document.querySelectorAll('[role="tab"]')].find(x => /^(Popüler|Top)$/.test((x.innerText || '').trim()));
        if (!t) return 'yok'; if (J.yasakMi(t)) return 'red'; t.click(); return 'ok';`).catch(() => 'yok');
      if (r === 'red') throw new Error('güvenlik: Popüler sekmesine tıklama reddedildi');
      if (r === 'ok') await bekle(2000);
    }
  }

  private async bekleUrl(re: RegExp, ms: number) {
    const son = Date.now() + ms;
    while (Date.now() < son) { if (re.test(await this.url().catch(() => ''))) return true; await bekle(300); }
    return false;
  }

  async tweetleriOku(n: number): Promise<Tweet[]> {
    await this.bekleKosul('document.querySelector(\'article[data-testid="tweet"]\')', 12_000);
    const out: Tweet[] = [];
    for (let i = 0; i < n; i++) {
      const t = await this.js<{ metin: string; foto: string | null } | null>(`
        const a = document.querySelectorAll('article[data-testid="tweet"]')[${i}];
        if (!a) return null;
        J.vurgula(a);
        const m = a.querySelector('[data-testid="tweetText"]');
        const img = a.querySelector('[data-testid="tweetPhoto"] img');
        return { metin: m ? m.innerText.trim() : '', foto: img ? img.src : null };`).catch(() => null);
      if (!t) break;
      await this.tempo();
      const gorsel = t.foto ? await fotoAl(t.foto) : null;
      if (t.metin || gorsel) out.push({ metin: t.metin.slice(0, 600), gorsel, gorselMime: 'image/jpeg' });
    }
    await this.js('J.vurgula(null); return 1;').catch(() => {});
    return out;
  }

  /** Görüntüyle okuma yedeği: pencere ana ekranda açıldı; Jarvis Ekran ana ekranı yakalar */
  async ekranGoruntusu(): Promise<string> {
    await this.oneGetir().catch(() => {});
    await bekle(400);
    const y = await ekranDeps.yardimci('/yakala', { ekran: 'ana' });
    return y.jpeg;
  }
}
