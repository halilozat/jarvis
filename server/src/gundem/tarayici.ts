// Gündem Dedektifi · tarayıcı (Playwright, görünür Chrome, Jarvis'e özel kalıcı profil). SALT OKUNUR:
// yalnızca gündem başlığına ve "Popüler" sekmesine tıklar; beğeni, retweet, yanıt, takip, yer işareti, paylaşım ve
// form öğelerine dokunmaz (güvenliTikla bunları reddeder). Şifre ya da kod girmez; oturum yoksa durur.
// Tempo: her geçişte ayarlardaki aralıkta bekler, kaydırma parça parça (çekimde izlenebilsin, X'e yük olmasın).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import type { BrowserContext, Locator, Page } from 'playwright-core';

export interface GundemAyar {
  kontrol_edilecek_baslik_sayisi: number; baslik_basina_tweet: number; siyasi_filtre: boolean;
  kullanici_adi_bulaniklastirma: boolean; bekleme_araligi_ms: [number, number]; pencere: [number, number];
  profil_klasoru: string; tarayici_kanali: string;
  /** "mevcut": kullanıcının açık Chrome'u (oturumu açık; AppleScript). "ayri": Jarvis'e özel Chrome profili (Playwright) */
  tarayici?: 'mevcut' | 'ayri';
}
export interface Baslik { sira: number; baslik: string; kategori: string; gonderi: string | null }
export interface Tweet { metin: string; gorsel: string | null /* base64 */; gorselMime?: 'image/png' | 'image/jpeg' }

/** Akışın kullandığı tarayıcı sürücüsü (Playwright ya da mevcut Chrome) */
export interface GundemSurucu {
  ac(): Promise<void>;
  kapat(): Promise<void>;
  /** Pencere hâlâ açık mı */
  canli(): Promise<boolean>;
  oneGetir(): Promise<void>;
  git(adres: string): Promise<void>;
  gundemeGit(): Promise<void>;
  yenile(): Promise<void>;
  oturumVar(): Promise<boolean>;
  hataSayfasi(): Promise<boolean>;
  basliklariOku(n?: number): Promise<Baslik[]>;
  basligiAc(b: Baslik): Promise<void>;
  tweetleriOku(n: number): Promise<Tweet[]>;
  /** base64 jpeg (görüntüyle okuma yedeği) */
  ekranGoruntusu(): Promise<string>;
  /** Sayfada JS gövdesi çalıştır (sayfaKodu yardımcılarıyla: J.vurgula, J.damga, J.yasakMi); dönüş JSON */
  js<T = unknown>(govde: string): Promise<T>;
}

/**
 * Sayfada çalışan yardımcılar + gövde. Dönüş JSON metni (AppleScript ve Playwright aynı kodu çalıştırır).
 * J.stil: okuma çerçevesi, kullanıcı adı bulanıklığı, damga stili · J.vurgula · J.yasakMi · J.damga · J.tweetBul
 */
export function sayfaKodu(govde: string, bulanik: boolean): string {
  const ortak = `
  const J = window.__jarvis || (window.__jarvis = {});
  J.stil = () => {
    if (document.getElementById('jarvis-stil')) return;
    const s = document.createElement('style'); s.id = 'jarvis-stil';
    s.textContent = \`.jarvis-okunuyor { outline: 3px solid #5ff2ff !important; outline-offset: 4px; border-radius: 14px;
      box-shadow: 0 0 0 6px rgba(95,242,255,.15), 0 0 32px rgba(95,242,255,.75) !important; transition: box-shadow .3s; }
      ${bulanik ? '[data-testid="User-Name"], [data-testid="Tweet-User-Avatar"], [data-testid^="UserAvatar-Container"] { filter: blur(8px) !important; }' : ''}
      [data-testid="sidebarColumn"] { visibility: hidden !important; } /* öneriler/gündem sütunu: çekimde dikkat dağıtmasın */
      .jarvis-damgali { position: relative !important; }
      .jarvis-damga { position: absolute; z-index: 50; top: 14px; right: 18px; pointer-events: none; text-align: center;
        padding: 10px 18px 8px; border: 5px solid currentColor; border-radius: 12px; background: rgba(10,10,14,.82);
        font-family: -apple-system, 'Helvetica Neue', sans-serif; transform: rotate(-9deg) scale(1); transform-origin: 70% 30%;
        box-shadow: 0 0 0 3px rgba(0,0,0,.35), 0 0 40px currentColor; animation: jarvisDamga .42s cubic-bezier(.2,1.6,.4,1) both; }
      .jarvis-damga b { display: block; font-size: 38px; line-height: 1; font-weight: 900; letter-spacing: .06em; }
      .jarvis-damga span { display: block; margin-top: 6px; font-size: 13px; font-weight: 700; letter-spacing: .04em; color: #fff; max-width: 260px; }
      .jarvis-damga.yanlis { color: #ff3347; } .jarvis-damga.yaniltici { color: #ffa31a; } .jarvis-damga.dogru { color: #2bd96b; }
      @keyframes jarvisDamga { 0% { transform: rotate(-9deg) scale(3.2); opacity: 0; } 100% { transform: rotate(-9deg) scale(1); opacity: 1; } }\`;
    document.head.appendChild(s);
  };
  J.vurgula = el => {
    document.querySelectorAll('.jarvis-okunuyor').forEach(e => e.classList.remove('jarvis-okunuyor'));
    if (el) { el.classList.add('jarvis-okunuyor'); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  };
  J.yasakMi = el => {
    const re = new RegExp(${JSON.stringify(YASAK.source)}, 'i');
    const kim = x => (x && x.getAttribute('data-testid')) || '';
    if (re.test(kim(el)) || el.closest('form') || el.matches('input,textarea,[contenteditable="true"]')) return true;
    return [...el.querySelectorAll('[data-testid]')].some(x => re.test(kim(x))) && !el.matches('[data-testid="trend"]');
  };
  J.tweetBul = id => [...document.querySelectorAll('article[data-testid="tweet"]')].find(a => [...a.querySelectorAll('a[href*="/status/"]')].some(l => l.getAttribute('href').split('/status/')[1]?.split(/[/?]/)[0] === id)) || null;
  J.damga = (a, tur, ust, alt) => {
    a.querySelectorAll('.jarvis-damga').forEach(x => x.remove());
    a.classList.add('jarvis-damgali');
    const d = document.createElement('div'); d.className = 'jarvis-damga ' + tur;
    const b = document.createElement('b'); b.textContent = ust; d.appendChild(b);
    if (alt) { const s = document.createElement('span'); s.textContent = alt; d.appendChild(s); }
    a.appendChild(d);
  };
  J.stil();`;
  return `(function(){ try { ${ortak} return JSON.stringify((function(){ ${govde} })()); } catch (e) { return JSON.stringify({ __hata: String(e && e.message || e) }); } })()`;
}

/** Tweet görseli (X'in herkese açık görsel sunucusu): JPEG, küçük boy */
export async function fotoAl(src: string): Promise<string | null> {
  try {
    const u = new URL(src);
    if (!/(^|\.)twimg\.com$/.test(u.hostname)) return null;
    u.searchParams.set('format', 'jpg');
    u.searchParams.set('name', 'small');
    const r = await fetch(u, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    return Buffer.from(await r.arrayBuffer()).toString('base64');
  } catch { return null; }
}

export const GUNDEM_ADRES = 'https://x.com/explore/tabs/trending';
/** Asla tıklanmayacak öğeler (etkileşim ve gönderim) */
export const YASAK = /^(like|unlike|retweet|unretweet|reply|bookmark|removeBookmark|share|follow|unfollow|tweetButton|tweetButtonInline|sendDMFromProfile|caret|confirmationSheetConfirm)$|-follow$|-unfollow$/i;

/**
 * Gündem öğesinin satırlarından başlık. X'in tipik düzeni (Türkçe ya da İngilizce arayüz):
 * ["1", "·", "Trending in Turkey", "#Başlık", "6,261 posts"] · ["Türkiye tarihinde gündemde", "Başlık", "12,3 B gönderi"]
 */
export function trendAyikla(satirlar: string[], sira: number): Baslik | null {
  const s = satirlar.map(x => x.trim()).filter(x => x && !/^[\d\s·.,]+$/.test(x)); // sıra no ve tek "·"
  const gonderi = s.find(x => /\b(gönderi|posts?|tweets?)\b/i.test(x)) ?? null;
  const KATEGORI = /trending|gündem|\s·\s|^(politics|sports?|news|entertainment|business|technology|gaming|music|siyaset|spor|haber(ler)?|eğlence|iş dünyası|teknoloji|oyun|müzik)\b|konusunda|only on x|yalnızca x/i;
  const kategori = s.find(x => x !== gonderi && KATEGORI.test(x)) ?? '';
  const baslik = s.find(x => x !== kategori && x !== gonderi && !/^(daha fazla|more|show more)$/i.test(x) && !/^(trending with|şununla birlikte)/i.test(x)) ?? '';
  return baslik ? { sira, baslik, kategori, gonderi } : null;
}

export const bekle = (ms: number) => new Promise(r => setTimeout(r, ms));
export const rastgeleBekleme = (a: [number, number], r = Math.random) => Math.round(a[0] + r() * (a[1] - a[0]));

export class GundemTarayici implements GundemSurucu {
  private ctx: BrowserContext | null = null;
  private ogeler: Locator | null = null;
  page: Page | null = null;
  constructor(private ayar: GundemAyar, private log: (s: string) => void = s => console.log(`[gündem] ${s}`)) {}

  async ac() {
    const { chromium } = await import('playwright-core');
    const dir = this.ayar.profil_klasoru.replace(/^~/, homedir());
    mkdirSync(dir, { recursive: true });
    this.ctx = await chromium.launchPersistentContext(dir, {
      headless: false, channel: this.ayar.tarayici_kanali || 'chrome',
      viewport: { width: this.ayar.pencere[0], height: this.ayar.pencere[1] },
      args: [`--window-size=${this.ayar.pencere[0]},${this.ayar.pencere[1] + 90}`], locale: 'tr-TR',
    });
    this.page = this.ctx.pages()[0] ?? (await this.ctx.newPage());
  }
  async kapat() { await this.ctx?.close().catch(() => {}); this.ctx = null; this.page = null; }
  async canli() { return !!this.page && !this.page.isClosed(); }
  async js<T = unknown>(govde: string): Promise<T> {
    const out = await this.page!.evaluate(sayfaKodu(govde, this.ayar.kullanici_adi_bulaniklastirma)) as string;
    const v = out ? JSON.parse(out) : undefined;
    if (v && typeof v === 'object' && '__hata' in v) throw new Error(`sayfa: ${v.__hata}`);
    return v as T;
  }
  async oneGetir() { await this.page!.bringToFront(); }
  async yenile() { await this.page!.reload().catch(() => {}); }

  async tempo() { await bekle(rastgeleBekleme(this.ayar.bekleme_araligi_ms)); }

  /** Görsel ayarlar: okunan öğe için Jarvis çerçevesi, (açıksa) kullanıcı adı ve avatar bulanıklığı */
  async stilEkle() {
    const css = `
      .jarvis-okunuyor { outline: 3px solid #5ff2ff !important; outline-offset: 4px; border-radius: 14px;
        box-shadow: 0 0 0 6px rgba(95,242,255,.15), 0 0 32px rgba(95,242,255,.75) !important; transition: box-shadow .3s; }
      ${this.ayar.kullanici_adi_bulaniklastirma ? `[data-testid="User-Name"], [data-testid="Tweet-User-Avatar"], [data-testid^="UserAvatar-Container"] { filter: blur(8px) !important; }` : ''}`;
    await this.page!.addStyleTag({ content: css }).catch(() => {});
  }

  async vurgula(l: Locator | null) {
    await this.page!.evaluate(() => document.querySelectorAll('.jarvis-okunuyor').forEach(e => e.classList.remove('jarvis-okunuyor'))).catch(() => {});
    if (l) await l.evaluate(e => { e.classList.add('jarvis-okunuyor'); e.scrollIntoView({ behavior: 'smooth', block: 'center' }); }).catch(() => {});
  }

  /** Yumuşak, parça parça kaydırma */
  async kaydir(px: number) {
    const adim = Math.sign(px) * 120;
    for (let k = 0; Math.abs(k) < Math.abs(px); k += adim) { await this.page!.mouse.wheel(0, adim); await bekle(90); }
  }

  /** Yalnız izin verilen öğeye tıklar: kendisi ya da içindeki bir düğme etkileşim düğmesiyse reddeder */
  async guvenliTikla(l: Locator) {
    const yasak = await l.evaluate((e, kalip) => {
      const re = new RegExp(kalip, 'i');
      const kim = (x: Element | null) => (x?.getAttribute('data-testid') ?? '');
      if (re.test(kim(e)) || e.closest('form') || e.matches('input,textarea,[contenteditable="true"]')) return true;
      return [...e.querySelectorAll('[data-testid]')].some(x => re.test(kim(x))) && !e.matches('[data-testid="trend"]');
    }, YASAK.source).catch(() => true);
    if (yasak) throw new Error('güvenlik: etkileşim öğesine tıklama reddedildi');
    await l.click();
  }

  /** Oturum açık mı? (giriş sayfasına yönlendirildiyse ya da giriş düğmesi görünüyorsa hayır) */
  async oturumVar(): Promise<boolean> {
    const p = this.page!;
    if (/\/(login|i\/flow\/login|i\/flow\/signup)/.test(p.url())) return false;
    const giris = await p.locator('[data-testid="loginButton"], a[href="/login"]').count().catch(() => 0);
    const menu = await p.locator('[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="AppTabBar_Home_Link"]').count().catch(() => 0);
    return menu > 0 && giris === 0;
  }

  /** "Bir şeyler ters gitti" / hız sınırı sayfası */
  async hataSayfasi(): Promise<boolean> {
    const t = await this.page!.locator('body').innerText().catch(() => '');
    return /bir şeyler ters gitti|something went wrong|rate limit|çok fazla istek|try reloading/i.test(t.slice(0, 4000));
  }

  async git(adres: string) {
    await this.page!.goto(adres, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await this.page!.waitForTimeout(2500);
    await this.stilEkle();
  }

  async gundemeGit() { await this.git(GUNDEM_ADRES); }

  /** Gündem başlıkları (DOM); seçici bulunamazsa boş döner (çağıran görüntüyle okumaya geçer) */
  async basliklariOku(n = 15): Promise<Baslik[]> {
    const p = this.page!;
    const ogeler = p.locator('[data-testid="trend"]');
    await ogeler.first().waitFor({ timeout: 12_000 }).catch(() => {});
    const liste: Baslik[] = [];
    const say = Math.min(n, await ogeler.count().catch(() => 0));
    for (let i = 0; i < say; i++) {
      const b = trendAyikla((await ogeler.nth(i).innerText().catch(() => '')).split('\n'), i);
      if (b) liste.push(b);
    }
    this.ogeler = ogeler;
    return liste;
  }

  async ekranGoruntusu(): Promise<string> { return (await this.page!.screenshot({ type: 'jpeg', quality: 80 })).toString('base64'); }

  /** Başlığa tıkla, aramada "Popüler" sekmesinde olduğundan emin ol, ilk n tweeti (ve görselini) oku */
  async basligiAc(b: Baslik) {
    const o = (this.ogeler ?? this.page!.locator('[data-testid="trend"]')).nth(b.sira);
    await this.vurgula(o);
    await this.tempo();
    await this.guvenliTikla(o);
    await this.page!.waitForURL(/\/search\?/, { timeout: 15_000 }).catch(() => {});
    await this.page!.waitForTimeout(2000);
    await this.stilEkle();
    // Popüler (Top) sekmesi: adreste f=live ya da başka bir sekme varsa Popüler'e geç
    const url = new URL(this.page!.url());
    if (url.searchParams.get('f')) {
      const sekme = this.page!.locator('[role="tab"]').filter({ hasText: /^(Popüler|Top)$/ }).first();
      if (await sekme.count()) { await this.tempo(); await this.guvenliTikla(sekme); await this.page!.waitForTimeout(2000); }
    }
  }

  async tweetleriOku(n: number): Promise<Tweet[]> {
    const p = this.page!;
    const tw = p.locator('article[data-testid="tweet"]');
    await tw.first().waitFor({ timeout: 12_000 }).catch(() => {});
    const out: Tweet[] = [];
    for (let i = 0; i < Math.min(n, await tw.count().catch(() => 0)); i++) {
      const t = tw.nth(i);
      await this.vurgula(t);
      await this.tempo();
      const metin = (await t.locator('[data-testid="tweetText"]').first().innerText().catch(() => '')).trim();
      let gorsel: string | null = null;
      const foto = t.locator('[data-testid="tweetPhoto"]').first();
      if (await foto.count()) gorsel = (await foto.screenshot({ type: 'png' }).catch(() => null))?.toString('base64') ?? null;
      if (metin || gorsel) out.push({ metin: metin.slice(0, 600), gorsel, gorselMime: 'image/png' });
      if (i < n - 1) await this.kaydir(320);
    }
    await this.vurgula(null);
    return out;
  }
}
