// Gündem Dedektifi: X gündemindeki başlıkların doğrulama kartları (sırayla, animasyonla gelir). Yatay ve dikey (9:16) düzen.
export type GundemSonuc = 'dogru' | 'yanlis' | 'yaniltici' | 'dogrulanamadi';
export interface GundemKart {
  baslik: string; iddia: string; sonuc: GundemSonuc; guven: number; aciklama: string; gorsel_notu: string | null;
  kaynaklar: { ad: string; url: string }[]; sesli_ozet: string;
}
export interface GundemDurum { adim: string; metin?: string; basliklar?: string[]; kartlar: GundemKart[]; ozet?: string; yol?: 'claude' | 'jarvis'; mod?: 'gundem' | 'viral' }

const ETIKET: Record<GundemSonuc, string> = { dogru: '✅ Doğru', yanlis: '❌ Yanlış', yaniltici: '⚠️ Yanıltıcı', dogrulanamadi: '❓ Doğrulanamadı' };

export function GundemPanel({ d, onClose, onDurdur }: { d: GundemDurum; onClose(): void; onDurdur(): void }) {
  const suruyor = !['bitti', 'hata', 'giris-gerekli'].includes(d.adim);
  const bekleyen = (d.basliklar ?? []).filter(b => !d.kartlar.some(k => k.baslik === b));
  return (
    <div className={'gd-panel' + (d.mod === 'viral' ? ' viral' : '')} role="dialog" aria-label={d.mod === 'viral' ? 'Yalan Avcısı' : 'Gündem Dedektifi'}>
      <header className="gd-ust">
        <b>{d.mod === 'viral' ? 'YALAN AVCISI' : 'GÜNDEM DEDEKTİFİ'}</b>
        <span className={'gd-durum' + (suruyor ? ' canli' : '')}>{d.metin ?? (suruyor ? 'çalışıyor…' : '')}</span>
        <span className="gd-sp" />
        {suruyor && <button className="gd-btn" onClick={onDurdur}>■ durdur</button>}
        <button className="gd-btn" onClick={onClose} aria-label="Kapat">✕</button>
      </header>
      <div className="gd-kartlar">
        {d.kartlar.map((k, i) => (
          <article key={k.baslik + i} className={'gd-kart ' + k.sonuc} style={{ animationDelay: '0.05s' }}>
            <h3>{k.baslik}</h3>
            {k.iddia && <p className="gd-iddia">“{k.iddia}”</p>}
            <div className="gd-etiket">{ETIKET[k.sonuc]}</div>
            <div className="gd-guven" aria-label={`Güven %${k.guven}`}><i style={{ width: `${k.guven}%` }} /><span>güven %{k.guven}</span></div>
            <p className="gd-aciklama">{k.aciklama}</p>
            {k.gorsel_notu && <p className="gd-gorsel"><em>Görsel ipucu:</em> {k.gorsel_notu}</p>}
            {k.kaynaklar.length > 0 && (
              <ul className="gd-kaynak">{k.kaynaklar.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.ad || new URL(s.url).hostname}</a></li>)}</ul>
            )}
          </article>
        ))}
        {suruyor && bekleyen.map(b => (
          <article key={'b' + b} className="gd-kart bekliyor"><h3>{b}</h3><div className="gd-etiket">{d.mod === 'viral' ? '… X\'te aranacak' : '… kontrol sırada'}</div></article>
        ))}
      </div>
      {d.ozet && <footer className="gd-ozet">{d.ozet}</footer>}
      {d.mod === 'viral' && <footer className="gd-not">Hükümler doğrulama kuruluşlarının: Teyit, Malumatfuruş · Jarvis yalnızca X'te hâlâ yayan tweetleri bulur</footer>}
      {d.mod !== 'viral' && d.yol === 'jarvis' && <footer className="gd-not">Kaynaklar: Teyit, Malumatfuruş, doğrulama yazıları, Google Haberler · Claude web araması için .env'e ANTHROPIC_API_KEY</footer>}
    </div>
  );
}
