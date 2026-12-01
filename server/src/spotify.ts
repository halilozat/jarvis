// Spotify araması (resmî Web API, istemci kimlik bilgileri akışı). Çalma Jarvis'in içindeki Spotify oynatıcısında olur
// (open.spotify.com/embed): tarayıcıda Spotify'a giriş yapılmışsa parçanın tamamı, değilse 30 sn önizleme çalar.
// Anahtarlar .env'de: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET (developer.spotify.com → Dashboard → uygulama).

export type SpotifyTur = 'track' | 'album' | 'playlist' | 'artist';
export interface SpotifyOge { spotify_id: string; tur: SpotifyTur; baslik: string; sanatci: string; yil?: string }

const ID = () => (process.env.SPOTIFY_CLIENT_ID || '').trim();
const SECRET = () => (process.env.SPOTIFY_CLIENT_SECRET || '').trim();
export const spotifyKurulu = () => !!(ID() && SECRET());

let belirtec: { deger: string; bitis: number } | null = null;
async function erisim(): Promise<string> {
  if (belirtec && Date.now() < belirtec.bitis - 60_000) return belirtec.deger;
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${ID()}:${SECRET()}`).toString('base64') },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Spotify yetki HTTP ${r.status}`);
  const j: any = await r.json();
  belirtec = { deger: j.access_token, bitis: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return belirtec.deger;
}

const TURLER: SpotifyTur[] = ['track', 'album', 'playlist', 'artist'];

/** Şarkı/albüm/çalma listesi/sanatçı arar. Anahtar yoksa null. */
export async function spotifyAra(sorgu: string, tur: SpotifyTur = 'track'): Promise<SpotifyOge[] | null> {
  if (!spotifyKurulu()) return null;
  if (!TURLER.includes(tur)) tur = 'track';
  const p = new URLSearchParams({ q: sorgu, type: tur, market: 'TR', limit: '5' });
  const r = await fetch(`https://api.spotify.com/v1/search?${p}`, { headers: { Authorization: `Bearer ${await erisim()}` }, signal: AbortSignal.timeout(10_000) });
  if (r.status === 401) belirtec = null;
  if (!r.ok) throw new Error(`Spotify arama HTTP ${r.status}`);
  const j: any = await r.json();
  const liste: any[] = (j[`${tur}s`]?.items ?? []).filter(Boolean);
  return liste.map(x => ({
    spotify_id: String(x.id),
    tur,
    baslik: String(x.name ?? ''),
    sanatci: tur === 'playlist' ? String(x.owner?.display_name ?? '') : tur === 'artist' ? '' : (x.artists ?? []).map((a: any) => a.name).join(', '),
    ...(x.album?.release_date || x.release_date ? { yil: String(x.album?.release_date || x.release_date).slice(0, 4) } : {}),
  }));
}

/** Spotify kimliği: 22 karakter base62 */
export const spotifyIdGecerli = (id: string) => /^[0-9A-Za-z]{22}$/.test(id);
