// Uzaktan Güç birim testleri (gerçek komut çalıştırmaz): komut seçimi, kapak, macOS dışı, onay zaman aşımı,
// hız sınırı ve olay kimliğiyle yeniden bağlanma. Çalıştır: npm run test:guc:birim
import { EventEmitter } from 'node:events';
import { GucDenetleyici, HizSiniri, OnayTakibi, tarayiciAdi, type GucOlay } from './guc.js';
import { OlayTamponu } from './olaylar.js';

let gecti = 0, kaldi = 0;
const ok = (kosul: boolean, ad: string) => { if (kosul) { gecti++; console.log(`✓ ${ad}`); } else { kaldi++; console.log(`✗ ${ad}`); } };

function sahte(o: { kapak?: boolean; koruyucu?: string; hata?: string } = {}) {
  const komutlar: string[] = [];
  const surecler: (EventEmitter & { kill(): void; pid: number; olduruldu: boolean })[] = [];
  const calistir = async (dosya: string, arg: string[]) => {
    komutlar.push([dosya, ...arg].join(' '));
    if (o.hata && dosya.endsWith(o.hata)) throw new Error('başarısız');
    if (dosya.endsWith('ioreg')) return { stdout: `| "AppleClamshellState" = ${o.kapak ? 'Yes' : 'No'}\n` };
    if (dosya.endsWith('defaults')) { if (o.koruyucu == null) throw new Error('yok'); return { stdout: o.koruyucu + '\n' }; }
    return { stdout: '' };
  };
  const baslat = (dosya: string, arg: string[]) => {
    komutlar.push([dosya, ...arg].join(' '));
    const p = Object.assign(new EventEmitter(), { pid: 1000 + surecler.length, olduruldu: false, kill() { p.olduruldu = true; p.emit('exit', 0); return true; } });
    surecler.push(p);
    return p as any;
  };
  return { komutlar, surecler, d: new GucDenetleyici({ platform: 'darwin', calistir, baslat, tarayici: 'Google Chrome' }) };
}

// ---- Komut seçimi
{
  const { komutlar, d } = sahte();
  await d.ekraniKapat();
  ok(komutlar.at(-1) === '/usr/bin/pmset displaysleepnow', 'kapat → pmset displaysleepnow');
  komutlar.length = 0;
  await d.ekraniAc();
  ok(komutlar[0].startsWith('/usr/sbin/ioreg -r -k AppleClamshellState'), 'aç → önce kapak kontrolü (ioreg)');
  ok(komutlar[1] === '/usr/bin/caffeinate -u -t 3', 'aç → caffeinate -u -t 3 ile ekran uyanır');
  ok(komutlar[2] === '/usr/bin/open -a Google Chrome', 'aç → tarayıcı öne gelir (open -a)');
}
{
  const { komutlar, d } = sahte({ kapak: true });
  let hata = '';
  await d.ekraniAc().catch(e => (hata = e.message));
  ok(/kapağı kapalı/.test(hata), 'kapak kapalı → "Mac\'in kapağı kapalı" hatası');
  ok(!komutlar.some(k => k.includes('caffeinate -u')), 'kapak kapalı → uyandırma denenmez');
}
{
  const { d } = sahte({ koruyucu: '0' });
  ok((await d.ekranKoruyucuSuresi()) === 0, 'ekran koruyucu: 0 (hiçbir zaman) okunur');
  const { d: d2 } = sahte();
  ok((await d2.ekranKoruyucuSuresi()) === null, 'ekran koruyucu anahtarı yoksa null (uyarı)');
}
// ---- Uyku engeli: caffeinate -i -w <pid>; ölürse yeniden başlar; kaldırılınca başlamaz
{
  const { komutlar, surecler, d } = sahte();
  d.uykuyuEngelle();
  ok(komutlar.at(-1) === `/usr/bin/caffeinate -i -w ${process.pid}`, 'uyku engeli: caffeinate -i -w <sunucu pid>');
  ok(d.uykuEngelliMi, 'uyku engeli etkin');
  surecler[0].emit('exit', 1);
  await new Promise(r => setTimeout(r, 650));
  ok(surecler.length === 2 && d.uykuEngelliMi, 'caffeinate ölünce yeniden başlatılır');
  d.uykuEngeliKaldir();
  ok(!d.uykuEngelliMi && surecler[1].olduruldu, 'uyku engeli kaldırılınca süreç öldürülür');
  await new Promise(r => setTimeout(r, 650));
  ok(surecler.length === 2, 'kaldırıldıktan sonra yeniden başlatılmaz');
}
// ---- macOS dışı
{
  const d = new GucDenetleyici({ platform: 'linux', calistir: async () => ({ stdout: '' }) });
  ok(!d.destekli && /macOS/.test(d.nedenDevreDisi || ''), 'macOS dışında devre dışı ve nedeni yazılı');
  let hata = '';
  await d.ekraniKapat().catch(e => (hata = e.message));
  ok(!!hata, 'macOS dışında kapat hata verir');
}
// ---- Tarayıcı adı yalnızca güvenli karakterler
ok(tarayiciAdi('Safari') === 'Safari' && tarayiciAdi('Arc') === 'Arc', 'tarayıcı adı: Safari / Arc');
ok(tarayiciAdi('Chrome"; rm -rf ~') === 'Google Chrome' && tarayiciAdi('') === 'Google Chrome', 'tarayıcı adı: tehlikeli ya da boş → Google Chrome');

// ---- Onay zaman aşımı
{
  let simdi = 0;
  const olaylar: GucOlay[] = [];
  const bekleyen: { f: () => void; t: number; iptal?: boolean }[] = [];
  const takip = new OnayTakibi(o => olaylar.push(o), () => 'sayfa kapalı', 4000, () => simdi,
    (f, ms) => { const z = { f, t: simdi + ms }; bekleyen.push(z); return z as any; }, z => { (z as any).iptal = true; });
  takip.basla('a1', 'tablet', 0);
  simdi = 840;
  ok(takip.onayla('a1') && olaylar[0]?.durum === 'acildi' && olaylar[0].sureMs === 840, 'onay 840 ms → "açıldı" ve süre');
  ok(!takip.onayla('a1'), 'aynı kimlik ikinci kez onaylanmaz');
  takip.basla('b2', 'tablet', 1000);
  simdi = 5000; bekleyen.filter(z => !z.iptal && z.t <= simdi).forEach(z => z.f());
  ok(olaylar[1]?.durum === 'yanit-yok' && olaylar[1].neden === 'sayfa kapalı', '4 sn içinde onay yok → "yanıt yok" + neden');
  ok(!takip.onayla('b2'), 'zaman aşımından sonra onay kabul edilmez');
}
// ---- Hız sınırı
{
  let simdi = 0;
  const h = new HizSiniri(10, 60_000, () => simdi);
  let izin = 0; for (let i = 0; i < 12; i++) if (h.izinVer()) izin++;
  ok(izin === 10, 'dakikada en fazla 10 istek');
  simdi = 61_000;
  ok(h.izinVer(), 'bir dakika sonra yeniden izin');
}
// ---- Olay kimliğiyle yeniden bağlanma
{
  let simdi = 0;
  const t = new OlayTamponu(60_000, 100, () => simdi);
  t.ekle({ type: 'presence' });
  const v2 = t.ekle({ type: 'sleep' });
  ok(/^id: 2\ndata: /.test(v2), 'olaylar kimlikli gönderilir');
  t.ekle({ type: 'chunk' });
  simdi = 1000;
  t.ekle({ type: 'wake' });
  const kacan = t.sonrakiler(2);
  ok(kacan.length === 1 && kacan[0].includes('"wake"'), 'kopan istemci son kimlikten sonraki uyanışı alır (önemsiz olaylar hariç)');
  ok(t.sonrakiler(0).length === 0, 'ilk bağlantıda tekrar gönderim yok');
  simdi = 70_000;
  ok(t.sonrakiler(2).length === 0, '60 sn\'den eski olay tekrar gönderilmez');
}

console.log(`\n${gecti}/${gecti + kaldi} geçti`);
if (kaldi) process.exit(1);
