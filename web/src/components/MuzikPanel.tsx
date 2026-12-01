import { motion } from 'framer-motion';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { reportVideoBlocked } from '../lib/api';

export interface MuzikInfo { kaynak: 'spotify' | 'youtube'; id: string; tur: 'track' | 'album' | 'playlist' | 'artist'; title: string; artist: string }
export interface MuzikKontrol { durdur(): void; devam(): void }

// Spotify IFrame API (resmî gömme oynatıcı). Tarayıcıda Spotify'a giriş yapılmışsa tam parça, değilse 30 sn önizleme.
type Denetleyici = { play(): void; pause(): void; resume(): void; destroy(): void; addListener(e: string, f: (x: any) => void): void };
type IFrameAPI = { createController(el: HTMLElement, o: { uri: string; width?: string | number; height?: string | number }, cb: (c: Denetleyici) => void): void };
let apiSoz: Promise<IFrameAPI> | null = null;
function spotifyApi(): Promise<IFrameAPI> {
  if (apiSoz) return apiSoz;
  apiSoz = new Promise(ok => {
    (window as any).onSpotifyIframeApiReady = (api: IFrameAPI) => ok(api);
    const s = document.createElement('script');
    s.src = 'https://open.spotify.com/embed/iframe-api/v1';
    s.async = true;
    document.body.appendChild(s);
  });
  return apiSoz;
}

const ETIKET: Record<MuzikInfo['tur'], string> = { track: 'ŞARKI', album: 'ALBÜM', playlist: 'ÇALMA LİSTESİ', artist: 'SANATÇI' };

/** Jarvis içinde müzik: sağ altta yüzen küçük oynatıcı (Spotify ya da YouTube). Parça bitince kendiliğinden kapanır. */
export const MuzikPanel = forwardRef<MuzikKontrol, { muzik: MuzikInfo; onClose(): void }>(function MuzikPanel({ muzik, onClose }, ref) {
  const kutu = useRef<HTMLDivElement>(null);
  const yt = useRef<HTMLIFrameElement>(null);
  const den = useRef<Denetleyici | null>(null);
  const ytKomut = (func: string) => yt.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*');
  useImperativeHandle(ref, () => ({
    durdur: () => (muzik.kaynak === 'youtube' ? ytKomut('pauseVideo') : den.current?.pause()),
    devam: () => (muzik.kaynak === 'youtube' ? ytKomut('playVideo') : den.current?.resume()),
  }), [muzik.kaynak]);

  // Spotify
  useEffect(() => {
    if (muzik.kaynak !== 'spotify') return;
    let canli = true;
    const yer = document.createElement('div');
    kutu.current?.appendChild(yer);
    spotifyApi().then(api => {
      if (!canli) return;
      api.createController(yer, { uri: `spotify:${muzik.tur}:${muzik.id}`, width: '100%', height: muzik.tur === 'track' ? 152 : 352 }, c => {
        if (!canli) { c.destroy(); return; }
        den.current = c;
        let basladi = false;
        c.addListener('ready', () => c.play());
        c.addListener('playback_update', (e: any) => {
          const d = e?.data;
          if (!d) return;
          if (!d.isPaused && d.position > 0) basladi = true;
          if (muzik.tur === 'track' && basladi && d.duration > 0 && d.position >= d.duration - 400 && d.isPaused) setTimeout(onClose, 1200);
        });
      });
    });
    return () => { canli = false; try { den.current?.destroy(); } catch { /* */ } den.current = null; };
  }, [muzik.kaynak, muzik.id, muzik.tur, onClose]);

  // YouTube: oynatıcı olaylarını dinle (bitti → kapan; sahibi gömmeyi kapattıysa bildir ve kapan)
  useEffect(() => {
    if (muzik.kaynak !== 'youtube') return;
    const dinle = () => yt.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
    const mesaj = (e: MessageEvent) => {
      if (e.source !== yt.current?.contentWindow) return;
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        const durum = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
        if (durum === 0) setTimeout(onClose, 1200);
        if (d?.event === 'onError' && [100, 101, 150, 153].includes(Number(d.info))) { reportVideoBlocked(muzik.id, Number(d.info)); onClose(); }
      } catch { /* yok say */ }
    };
    window.addEventListener('message', mesaj);
    const t = setInterval(dinle, 800);
    return () => { window.removeEventListener('message', mesaj); clearInterval(t); };
  }, [muzik.kaynak, muzik.id, onClose]);

  const ytSrc = `https://www.youtube-nocookie.com/embed/${muzik.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  return (
    <motion.div className="video-panel muzik-panel" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.35 }}>
      <div className="vp-frame muzik">
        <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
        <header className="vp-head">
          <span className="vp-tag">♪ {muzik.kaynak === 'spotify' ? 'SPOTIFY' : 'MÜZİK'} · {ETIKET[muzik.tur]}</span>
          <span className="vp-title">{muzik.title}</span>
          <span className="vp-ch">{muzik.artist}</span>
          <button className="vp-close" onClick={onClose} aria-label="Müziği kapat">✕</button>
        </header>
        {muzik.kaynak === 'spotify' ? (
          <div className={'muzik-oynatici' + (muzik.tur === 'track' ? '' : ' uzun')} ref={kutu} />
        ) : (
          <div className="muzik-oynatici yt">
            <iframe ref={yt} src={ytSrc} title={muzik.title} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
          </div>
        )}
      </div>
    </motion.div>
  );
});
