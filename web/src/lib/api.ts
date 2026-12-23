import type { Dashboard, Device, Health, ServerEvent, StoredMessage, UiMode, VoiceOption, VoiceSel, WakeConfig } from './types';

function safeGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* yok say */ } }

// ?token=... bir kez açılınca saklanır
const urlToken = new URLSearchParams(location.search).get('token');
if (urlToken) {
  safeSet('jarvis.token', urlToken);
  history.replaceState(null, '', location.pathname);
}
/** Erişim anahtarı yalnızca ASCII olabilir: başlığa Türkçe harf (ş, ğ…) girince tarayıcı her isteği göndermeden reddediyor
 *  ("Failed to execute 'fetch' … non ISO-8859-1 code point") ve uygulama tamamen kilitleniyordu. */
export const tokenGecerli = (t: string) => /^[\x21-\x7E]+$/.test(t);
const kayitliToken = safeGet('jarvis.token') || '';
// Eskiden kaydedilmiş bozuk anahtar silinir: sunucu 401 verir ve anahtar ekranı yeniden açılır
if (kayitliToken && !tokenGecerli(kayitliToken)) { try { localStorage.removeItem('jarvis.token'); } catch { /* yok say */ } }
export const token = tokenGecerli(kayitliToken) ? kayitliToken : '';

export const clientId = (() => {
  let id = sessionStorage.getItem('jarvis.client');
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem('jarvis.client', id);
  }
  return id;
})();

export function detectDevice(): Device {
  const saved = safeGet('jarvis.device') as Device | null;
  if (saved) return saved;
  const ua = navigator.userAgent;
  const touch = navigator.maxTouchPoints > 1;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch) || (/Android/.test(ua) && !/Mobile/.test(ua))) return 'tablet';
  if (/iPhone|Android.*Mobile|Mobile/.test(ua) || Math.min(innerWidth, innerHeight) < 500) return 'telefon';
  return 'masaustu';
}
export function saveDevice(d: Device) { safeSet('jarvis.device', d); }

export const headers = (): HeadersInit => ({ 'Content-Type': 'application/json', ...(token ? { 'x-jarvis-token': token } : {}) });

export interface AppState {
  messages: StoredMessage[];
  photoMode: 'haber' | 'video';
  lastDevice: Device | null;
  tts: boolean;
  voice: VoiceSel;
  sfx: boolean;
  wake: WakeConfig;
  ui: UiMode;
  camera?: { enabled: boolean; vision: string };
  userName?: string;
  mock: boolean;
  model: string;
  online: Device[];
  /** Sunucuda ses tanıma var mı (yoksa tarayıcının ses tanıması) */
  stt?: boolean;
  beyin?: { saglayici: string; ad: string; kaynak: 'dosya' | 'env' | 'demo' | 'yok' };
}

/** Beyin ses tanıma sunmuyorsa (Claude, OpenRouter, demo …) mikrofon doğrudan tarayıcının ses tanımasını kullanır */
export let serverStt = true;
export const setServerStt = (v: boolean) => { serverStt = v; };

// ---------- Beyin (yapay zekâ sağlayıcısı) ----------
export type Rol = 'chat' | 'vision' | 'stt' | 'tts';
export interface SaglayiciBilgi {
  id: string; ad: string; aciklama: string; ucretsiz: boolean; baseUrl: string; anahtarAdresi: string;
  stt: boolean; tts: boolean; adresGirilir: boolean; varsayilan: Partial<Record<Rol, string>>;
}
export interface BeyinDurumu {
  saglayicilar: SaglayiciBilgi[];
  aktif: {
    saglayici: string; ad: string; kaynak: 'dosya' | 'env' | 'demo' | 'yok'; demo: boolean; anahtar: string; adres: string;
    modeller: Record<Rol, string>; yetenek: { stt: boolean; tts: boolean; gorselUretim: boolean };
  };
  kurulumGerekli: boolean;
}
export interface BeyinIstek { saglayici: string; anahtar?: string; adres?: string; modeller?: Partial<Record<Rol, string>> }
export interface BeyinTestSonucu { ok: boolean; hata?: string; ms?: number; modeller: string[]; secilen: Partial<Record<Rol, string>>; cevap?: string }
const beyinJson = async <T,>(r: Response): Promise<T> => {
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !('ok' in j)) throw new Error(j.error || j.hata || 'beyin ayarı kaydedilemedi');
  return j as T;
};
export const getBeyin = () => fetch('/api/beyin', { headers: headers() }).then(r => beyinJson<BeyinDurumu>(r));
export const testBeyin = (b: BeyinIstek) => fetch('/api/beyin/test', { method: 'POST', headers: headers(), body: JSON.stringify(b) }).then(r => beyinJson<BeyinTestSonucu>(r));
export const saveBeyin = (b: BeyinIstek) => fetch('/api/beyin', { method: 'POST', headers: headers(), body: JSON.stringify(b) }).then(r => beyinJson<BeyinDurumu>(r));
export const demoBeyin = () => fetch('/api/beyin/demo', { method: 'POST', headers: headers() }).then(r => beyinJson<BeyinDurumu>(r));
export const resetBeyin = () => fetch('/api/beyin', { method: 'DELETE', headers: headers() }).then(r => beyinJson<BeyinDurumu>(r));

// ---------- Sorun Gider ----------
export interface SunucuOlayi { t: string; tur: 'uyari' | 'hata'; metin: string }
export interface TaniBilgisi {
  surum: { sha: string | null; kaynak: 'git' | 'zip' | null };
  sistem: { platform: string; arch: string; node: string };
  /** Erişim anahtarı yokken başka cihazdan bakılınca null (yalnızca bu bilgisayardan okunur) */
  olaylar: SunucuOlayi[] | null;
}
export async function getTani(): Promise<TaniBilgisi> {
  const r = await fetch('/api/tani', { headers: headers() });
  if (r.status === 401) throw new Error('Erişim anahtarı geçersiz (401).');
  if (r.status === 404) throw new Error('Sunucu bu ekrandan eski bir sürüm: güncelleme dosyasını (GUNCELLE) çalıştırıp Jarvis\'i yeniden başlatın.');
  if (!r.ok) throw new Error(`Sunucu HTTP ${r.status} verdi.`);
  return r.json();
}

export async function getState(): Promise<AppState> {
  const r = await fetch('/api/state', { headers: headers() });
  if (!r.ok) throw new Error(r.status === 401 ? 'yetkisiz — adresi ?token=... ile aç' : 'sunucuya ulaşılamadı');
  return r.json();
}

/** image: kamera/fotoğraf (data URL). lab: Uzay Laboratuvarı açıksa ekrandaki durum. Cevap SSE ile sahne sahne gelir. */
export async function sendChat(text: string, device: Device, image?: string, lab?: object | null, kitapSohbeti?: { id: string; ilk: boolean } | null, gok?: object | null) {
  const r = await fetch('/api/chat', { method: 'POST', headers: headers(), body: JSON.stringify({ text, device, client: clientId, image, ...(lab ? { lab } : {}), ...(kitapSohbeti ? { kitapSohbeti } : {}), ...(gok ? { gok } : {}) }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'hata');
}

export interface ElevenUsage { used: number; limit: number; resetAt: string | null; tier: string }
export async function getVoices(): Promise<{ voices: VoiceOption[]; current: VoiceSel; tested: number; eleven: ElevenUsage | null }> {
  const r = await fetch('/api/voices', { headers: headers() });
  if (!r.ok) throw new Error('ses listesi alınamadı');
  return r.json();
}
export const previewUrl = (id: string) => `/api/voices/preview?id=${encodeURIComponent(id)}${token ? `&token=${encodeURIComponent(token)}` : ''}`;

/** Ses seçimi tüm cihazlarda ortaktır: sunucuda saklanır ve SSE ile herkese yayılır. */
export async function saveSettings(patch: { voice?: VoiceSel; sfx?: boolean; wake?: Partial<WakeConfig>; ui?: UiMode }) {
  const r = await fetch('/api/settings', { method: 'POST', headers: headers(), body: JSON.stringify(patch) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'kaydedilemedi');
}

/** Mikrofon kaydını sunucudaki ses tanımayla (beynin STT modeli) yazıya çevirir. */
export async function stt(audio: Blob): Promise<string> {
  const r = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': audio.type || 'audio/webm', ...(token ? { 'x-jarvis-token': token } : {}) }, body: audio });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'ses yazıya çevrilemedi');
  return (await r.json()).text ?? '';
}

/** İstemcide ölçülen süreler sunucu loguna düşsün (ör. ilk sesin çalmaya başlaması). */
export function metric(event: string, ms: number, detail?: string) {
  fetch('/api/metrics', { method: 'POST', headers: headers(), body: JSON.stringify({ event, ms, detail }), keepalive: true }).catch(() => {});
}

// ---------- Profil (Hakkımda) ve hafıza ----------
export interface MemoryItem { id: string; text: string; at: string }
export interface ProfileData { profile: { text: string; updated_at: string | null }; memory: MemoryItem[] }
async function json<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'kaydedilemedi');
  return r.json();
}
export const getProfile = () => fetch('/api/profile', { headers: headers() }).then(r => json<ProfileData>(r));
export const saveProfile = (text: string) => fetch('/api/profile', { method: 'POST', headers: headers(), body: JSON.stringify({ text }) }).then(r => json<{ profile: ProfileData['profile'] }>(r));
export const addMemory = (text: string) => fetch('/api/memory', { method: 'POST', headers: headers(), body: JSON.stringify({ text }) }).then(r => json<{ memory: MemoryItem[] }>(r));
export const deleteMemory = (id: string) => fetch(`/api/memory/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers() }).then(r => json<{ memory: MemoryItem[] }>(r));

/** Oynatıcı "sahibi bu sitede oynatılmasını engelledi" dedi: sunucu bir daha Jarvis içinde önermesin */
export const reportVideoBlocked = (id: string, code: number) => post('/api/video-blocked', { id, code });

// ---------- İki alkışla uyanma ----------
const post = (url: string, body: object = {}) => fetch(url, { method: 'POST', headers: headers(), body: JSON.stringify(body) }).then(r => r.ok);
/** Dinleyici çift alkışı duydu (tüm cihazlar "dikkat"); end: komut gelmedi, uykuya dön. heard: sunucu loguna */
export const postAttention = (device: Device, end = false, heard?: string) => post('/api/attention', { device, end, heard });
/** Tüm cihazlarda senkron uyanış. via: "alkış + ses", "test (W)"… */
export const postWake = (via: string, heard?: string) => post('/api/wake', { via, heard });
export const postSleep = () => post('/api/sleep');
export async function getHealth(): Promise<Health | null> {
  try {
    const r = await fetch('/api/health', { headers: headers() });
    return r.ok ? r.json() : null;
  } catch {
    return null;
  }
}
export async function serverTime(): Promise<number> {
  const r = await fetch('/api/time', { headers: headers(), cache: 'no-store' });
  return (await r.json()).now;
}

export async function getDashboard(): Promise<Dashboard> {
  const r = await fetch('/api/dashboard', { headers: headers() });
  if (!r.ok) throw new Error('pano alınamadı');
  return r.json();
}

export async function setPhotoMode(photoMode: 'haber' | 'video') {
  await fetch('/api/settings', { method: 'POST', headers: headers(), body: JSON.stringify({ photoMode }) });
}

export async function clearConversation() {
  await fetch('/api/clear', { method: 'POST', headers: headers() });
}

/** Önceki/sonraki cümle: ElevenLabs tonlamayı cümleler arasında sürdürsün diye */
export interface TtsCtx { prev?: string; next?: string }

/** v: cevaba sabitlenmiş ses; i/n yalnızca sunucu logu için ("sahne 3/6"). */
export function ttsUrl(text: string, voice?: VoiceSel, i?: number, n?: number, ctx: TtsCtx = {}) {
  const q = new URLSearchParams({ text });
  if (ctx.prev) q.set('prev', ctx.prev);
  if (ctx.next) q.set('next', ctx.next);
  if (voice) q.set('v', `${voice.model}:${voice.voice}`);
  if (i !== undefined) q.set('i', String(i));
  if (n !== undefined) q.set('n', String(n));
  if (token) q.set('token', token);
  return `/api/tts?${q}`;
}

export function subscribe(device: Device, onEvent: (e: ServerEvent) => void, onStatus: (ok: boolean) => void, role: 'screen' | 'camera' = 'screen') {
  let es: EventSource | null = null;
  let closed = false;
  let sonId = '';
  const open = () => {
    // Yeniden bağlanırken son görülen olay kimliği: sunucu kaçırılan önemli olayları (uyanış, uyku, güç) tekrar gönderir
    es = new EventSource(`/api/events?client=${clientId}&device=${device}&role=${role}${sonId ? `&son=${sonId}` : ''}${token ? `&token=${encodeURIComponent(token)}` : ''}`);
    es.onopen = () => onStatus(true);
    es.onmessage = m => { if (m.lastEventId) sonId = m.lastEventId; try { onEvent(JSON.parse(m.data)); } catch { /* yok say */ } };
    es.onerror = () => {
      onStatus(false);
      es?.close();
      if (!closed) setTimeout(open, 1500);
    };
  };
  open();
  return () => { closed = true; es?.close(); };
}

// ---------- Uzaktan Güç (tabletten masaüstünün ekranını kapat / aç) ----------
export interface GucDurumu {
  destekli: boolean; neden: string | null; acik: boolean; hedef: Device; dinleyen: Device;
  uykuEngeli: boolean; kapakKapali: boolean; ekranKoruyucuSn: number | null; hedefBagli: boolean; dinleyenBagli: boolean;
  tarayici: string; sonSureMs: number | null; sonDurum: string | null;
}
export async function postGuc(eylem: 'ac' | 'kapat', kaynak: Device): Promise<{ ok: boolean; id?: string; error?: string }> {
  const r = await fetch('/api/guc', { method: 'POST', headers: headers(), body: JSON.stringify({ eylem, kaynak }) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { ok: false, id: j.id, error: j.error || `HTTP ${r.status}` };
}
export const postGucOnay = (id: string) => fetch('/api/guc/onay', { method: 'POST', headers: headers(), body: JSON.stringify({ id }), keepalive: true }).catch(() => {});
export async function getGucDurum(): Promise<GucDurumu> {
  const r = await fetch('/api/guc/durum', { headers: headers() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// ---------- Ekrandaki gönderilerin doğruluk kontrolü (Mac'te Jarvis Ekran uygulaması) ----------
export async function postEkranDogrula(kaynak: Device): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch('/api/ekran/dogrula', { method: 'POST', headers: headers(), body: JSON.stringify({ kaynak, ekran: 'fare' }) });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error || `HTTP ${r.status}` };
}

// ---------- Gündem Dedektifi (X gündemi doğrulama) ----------
export async function postGundem(eylem: 'basla' | 'durdur', kaynak: Device, mod: 'gundem' | 'viral' = 'gundem'): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(`/api/gundem/${eylem}`, { method: 'POST', headers: headers(), body: JSON.stringify({ kaynak, mod }) });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error || `HTTP ${r.status}` };
}

// ---- Kod Atölyesi (gerçek): "kendine şu özelliği ekle" → sunucu kodlar, test eder; onayla eklenir
export async function postAtolye(istek: string, kaynak: Device): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch('/api/atolye/basla', { method: 'POST', headers: headers(), body: JSON.stringify({ istek, kaynak }) });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error || `HTTP ${r.status}` };
}
export async function postAtolyeOnay(karar: 'onayla' | 'iptal'): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch('/api/atolye/onay', { method: 'POST', headers: headers(), body: JSON.stringify({ karar }) });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error || `HTTP ${r.status}` };
}
export async function getAtolyeDurum(): Promise<{ id: string | null; durum: 'calisiyor' | 'onay' | 'bitti' | 'yok'; olaylar: import('./atolye').AtolyeOlay[] }> {
  const r = await fetch('/api/atolye/durum', { headers: headers() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
export async function getModuller(): Promise<import('./atolye').ModulBilgisi[]> {
  const r = await fetch('/api/moduller', { headers: headers() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).moduller;
}
export async function calistirModul(ad: string, metin: string): Promise<{ ok: boolean; yanit?: { soz: string; kart?: { baslik: string; satirlar: string[] } }; hata?: string }> {
  const r = await fetch(`/api/moduller/${encodeURIComponent(ad)}/calistir`, { method: 'POST', headers: headers(), body: JSON.stringify({ metin }) });
  return r.json().catch(() => ({ ok: false, hata: `HTTP ${r.status}` }));
}
export async function kaldirModul(ad: string): Promise<boolean> {
  const r = await fetch(`/api/moduller/${encodeURIComponent(ad)}`, { method: 'DELETE', headers: headers() });
  return r.ok;
}
