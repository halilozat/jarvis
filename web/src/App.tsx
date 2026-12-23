import { AnimatePresence, motion } from 'framer-motion';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Core } from './components/Core';
import { Handoff, TopBar, Telemetry } from './components/Chrome';
import { Visual } from './components/Visuals';
import { AgendaPanel } from './components/dashboard/AgendaPanel';
import { buildAgenda } from './components/dashboard/agenda';
import { CompactStrip } from './components/dashboard/CompactStrip';
import { HeadlineTicker } from './components/dashboard/HeadlineTicker';
import { MarketsPanel } from './components/dashboard/MarketsPanel';
import { NewsStatsPanel } from './components/dashboard/NewsStatsPanel';
import { SystemPanel } from './components/dashboard/SystemPanel';
import { WeatherPanel } from './components/dashboard/WeatherPanel';
import { SleepLayer, WakeChecks, WakeSettings, calibBus } from './components/Wake';
import { ProfileSettings } from './components/Profile';
import { addNote, getLibrary, kitapBul, patchBook, type Kitap } from './lib/library';
import { VideoPanel, type VideoInfo } from './components/VideoPanel';
import { MuzikPanel, type MuzikInfo, type MuzikKontrol } from './components/MuzikPanel';
import { CameraPanel } from './camera/CameraPanel';
import { HomePanel, HomeToast, getHome, homeAct, type HomeState } from './components/HomePanel';
import type { Kontrol } from './hands/controller';
import type { GezegenTur } from './hands/fx';
import { matchSpaceChain, matchSpaceCommand, type SpaceCmd } from './hands/space/commands';
import { matchNewsCommand, type HaberCmd } from './hands/news/commands';
import { matchBookChat, matchBookCommand, onayCumlesi, type KitapKomut } from './lib/bookCommands';
import { tumCumleler } from './hands/space/facts';
import { labContext } from './hands/space/labContext';
import { gokContext } from './sky/baglam';
import type { GokCmd } from './sky/GokyuzuModu';
import { bekciDemo, type Analiz as BekciAnaliz } from './bekci/api';
import { toplantiBaslat, toplantiBitir, toplantiKes, toplantiOlayi } from './toplanti/api';
import { toplantiKomutu } from './toplanti/komutlar';
import { sahneOlayi } from './sahne/api';
import { sahneAcKomutu } from './sahne/yardim';
import { ultronKomutu } from './ultron/komutlar';
import { emitCamera, getCameras, getRole, isCameraEvent, onCamera, setRole, toggleCameraPanel } from './lib/camera';
import { BeyinKurulum, DEMO_ANAHTARI } from './components/BeyinKurulum';
import { MikrofonAyari } from './components/MikrofonAyari';
import { SorunGider } from './components/SorunGider';
import { type AppState, type ElevenUsage, clearConversation, setServerStt, serverStt, detectDevice, getDashboard, getHealth, getState, getVoices, metric, postAttention, postEkranDogrula, postGundem, postGuc, postAtolye, postAtolyeOnay, getAtolyeDurum, getModuller, calistirModul, kaldirModul, postGucOnay, postSleep, postWake, previewUrl, saveDevice, saveSettings, sendChat, setPhotoMode, stt, subscribe, token, clientId } from './lib/api';
import { ekKare, SnapDetector, startClapListener, type ClapListener } from './lib/clap';
import { AtolyeMuzik, ATOLYE_ASAMA } from './atolye/muzik';
import { gucKomutu } from './lib/guc';
import { ekranKomutu } from './lib/ekran';
import { dedektorKurKomutu, gundemKomutu, viralKomutu } from './lib/gundem';
import { KodAtolyesi, YeniRozet } from './atolye/KodAtolyesi';
import { kapanisCal } from './lib/kapanis';
import { MOCK as KOD_ATOLYESI } from './atolye/mock';
import { CanliAtolye, ModulKarti, ModulRozeti } from './atolye/CanliAtolye';
import { atolyeDurdurKomutu, modulEslestir, modulKaldirKomutu, onayKarari, ozellikEkleKomutu, type AtolyeOlay, type ModulBilgisi, type Oynatici } from './lib/atolye';
import { GundemPanel, type GundemDurum } from './components/GundemPanel';
import './atolye/atolye.css';
import { shrinkImage } from './lib/image';
import { recorderSupported, startRecording } from './lib/recorder';
import { mikrofonKisiti, SESSIZ } from './lib/mikrofon';
import { Markdown } from './lib/markdown';
import { createRecognizer, speechRecognitionSupported, voice } from './lib/speech';
import { DEVICE_LABEL, type CoreState, type CurrencyCode, type Dashboard, type Device, type GreetingPeriod, type Health, type JarvisReply, type Sahne, type ServerEvent, type StoredMessage, type UiMode, type VoiceOption, type VoiceSel, type WakeConfig } from './lib/types';
import { atServerTime, clockInfo, isWakePhrase, keepAwake, listenForCommand, preciseTimeout, startClockSync, syncClock, type CommandListen } from './lib/wake';

type Highlight = CurrencyCode | 'weather';
const NO_HIGHLIGHT: Highlight[] = [];

/** Anlatılan cümlede geçen konular (bir cümle hem havayı hem doları anabilir). "Türk Hava Yolları" havaya sayılmaz. */
function highlightsFor(text: string): Highlight[] {
  const t = text.toLocaleLowerCase('tr');
  const out: Highlight[] = [];
  if (/dolar/.test(t)) out.push('USD');
  if (/\beuro|avro/.test(t)) out.push('EUR');
  if (/sterlin/.test(t)) out.push('GBP');
  if (/(^|[^a-zçğıöşü])hava(?!\s*yol)|yağmur|sıcaklı/.test(t)) out.push('weather');
  return out;
}

const SUGGESTIONS = ['Jarvis, aydınlat beni', 'Devam et'];

/** Akışla gelen cevap: sahneler geldikçe dolar, oynatıcı bir sonraki sahneyi bekler. */
interface Live { id: string; scenes: Sahne[]; voice?: VoiceSel; ended: boolean; wake: (() => void) | null; base: JarvisReply }
const wakeLive = (l: Live) => { const w = l.wake; l.wake = null; w?.(); };
const waitScene = (l: Live, i: number) => new Promise<void>(res => { if (l.scenes[i] || l.ended) res(); else l.wake = res; });
/** Rozet: router → gerçekten çalışan alt model */
const brainLabel = (r: JarvisReply) => (r.router && r.model && r.router !== r.model ? `${r.router} → ${r.model}` : r.model);
const voiceGroup = (v: VoiceOption) => v.label.split(' · ').slice(1).join(' · ') || v.model;
const voiceTone = (f0: number | null) => (f0 === null ? '' : f0 < 110 ? 'derin' : f0 < 160 ? 'orta' : 'ince');

// Mark 2 (yoğun HUD) ayrı parça olarak yüklenir: Mark 1 kullanan cihaz onu indirmez.
const Mark2 = lazy(() => import('./mark2/Mark2'));
// El Kontrolü (kamera + el takibi) ayrı parça: yalnızca açılınca indirilir.
const HandControl = lazy(() => import('./hands/HandControl'));
const Kitapligim = lazy(() => import('./library/Kitapligim'));
const GokyuzuModu = lazy(() => import('./sky/GokyuzuModu'));
const BekciPanel = lazy(() => import('./bekci/BekciPanel'));
const ToplantiOdasi = lazy(() => import('./toplanti/ToplantiOdasi'));
const SahneModu = lazy(() => import('./sahne/SahneModu'));
const SavasModu = lazy(() => import('./ultron/SavasModu'));
const UltronGozu = lazy(() => import('./ultron/goz/UltronGozu'));
const UltronKayit = lazy(() => import('./ultron/UltronKayit'));
const UltronSecici = lazy(() => import('./ultron/UltronSecici'));
/** ?el=1 açılışta el kontrolünü açar, ?el=demo kamerasız sentetik ellerle gösterir */
const EL_PARAM = ((q: string | null) => (q === 'demo' ? 'demo' : q === '1' || q === 'kamera' ? 'kamera' : null))(new URLSearchParams(location.search).get('el'));
/** "Jarvis, el kontrolünü aç / kapat" — sunucuya gitmeden arayüzde karşılanır */
const EL_OPEN = /\b(el kontrol[a-zçğıöşü]*|büyü modu[a-zçğıöşü]*)\b.*\b(aç|başlat|etkinleştir)|^(el kontrolü|büyü modu)$/i;
const EL_CLOSE = /\b(el kontrol[a-zçğıöşü]*|büyü modu[a-zçğıöşü]*)\b.*\b(kapat|durdur)/i;
/** ?el=demo&kitaplik=1: kitaplık demosu (prosedürel raf) */
const KITAPLIK_DEMO = new URLSearchParams(location.search).get('kitaplik') === '1';
/** ?el=1&mod=lab (ya da mod=uzay): El Kontrolü Uzay Laboratuvarı'nda açılır · mod=gosteri: uzay gösterisi */
const MOD_PARAM = new URLSearchParams(location.search).get('mod');
const EL_UZAY = MOD_PARAM === 'uzay' || MOD_PARAM === 'lab' || MOD_PARAM === 'gosteri' || MOD_PARAM === 'ekstra';
/** ?el=1&mod=haber: El Kontrolü Haber Modu'nda açılır */
const EL_HABER = MOD_PARAM === 'haber';
/** "Jarvis, kitaplığımı aç" / "kitaplığımı göster": Kitaplığım ekranı */
/** Gece Gökyüzü Modu: ?gok=1 açık başlar · ?gok=demo örnek fotoğrafla (internetsiz) · &isaret=demo sentetik el */
const GOK_PARAM = new URLSearchParams(location.search).get('gok');
const ISARET_DEMO = new URLSearchParams(location.search).get('isaret') === 'demo';
/** "Jarvis, gökyüzünü tara" · "gece gökyüzü modunu aç" (modele gitmez) */
const GOK_AC = /g[öo]ky[üu]z[üu]n[üu]\s+tar|gece\s+g[öo]ky[üu]z[üu]|g[öo]ky[üu]z[üu]\s+modu/i;
const GOK_SIM = /(g[öo]ky[üu]z[üu]\s+)?sim[üu]lasyon(u|una)?\s*(a[çc]|ge[çc]|g[öo]ster)/i;
/** Bekçi: ?bekci=1 panel açık başlar · ?bekci=demo örnek dolandırıcı SMS'i akışa sokar (ağ isteği yok) */
const BEKCI_PARAM = new URLSearchParams(location.search).get('bekci');
/** Toplantı Odası: ?toplanti=1 canlı toplantı · ?toplanti=demo kayıtlı tartışma senaryosu (LLM yok, ses gerçek) */
const TOPLANTI_PARAM = new URLSearchParams(location.search).get('toplanti');
/** Sahne Modu: ?sahne=1 doğrudan bölüm seçimiyle açılır */
const SAHNE_PARAM = new URLSearchParams(location.search).get('sahne') === '1';
/** Ultron Paketi: ?ultron=savas|goz · ?ultron-final=A|B · ?ultron-preview=28.5 (tek kare) · ?ultron-record=war|eye|full&aspect=9:16 (kayıt) */
const ULTRON_Q = new URLSearchParams(location.search);
const ULTRON_ILK = ULTRON_Q.get('ultron');
const ULTRON_FINAL = (['A', 'B'] as const).find(f => f === ULTRON_Q.get('ultron-final')?.toUpperCase());
const ULTRON_ONIZLEME = ULTRON_Q.get('ultron-preview') != null ? Number(ULTRON_Q.get('ultron-preview')!.replace(/^t=/, '')) : null;
const ULTRON_KAYIT = (['war', 'eye', 'full'] as const).find(m => m === ULTRON_Q.get('ultron-record')) ?? null;
const KITAPLIGIM_AC = /kitapl[ıi][gğ][ıi]m[ıi]?\s+(aç|göster|getir)/i;
/** ?kitapligim=1: Kitaplığım açık başlar (deneme) */
const KITAPLIGIM_PARAM = new URLSearchParams(location.search).get('kitapligim') === '1';
/** ?atolye=1: Kod Atölyesi animasyonu sayfa açılınca başlar (çekim denemesi) */
const KOD_ATOLYESI_PARAM = new URLSearchParams(location.search).get('atolye') === '1';
/** "Jarvis, kitaplığımı tara" / "kitaplığı tarar mısın" / "rafları tara" (El Kontrolü kamerasıyla) */
// "kitaplığımı tara" ya da "şimdi kitap okuyabilirim" (çekim senaryosu)
const KITAPLIK_TARA = /(kitapl[ıi]k|kitapl[ıi][gğ][ıi](m[ıi])?|raflar[ıi](m[ıi])?)\s.*?\btar(a|ar|at)|\bkitap oku(yabilirim|yaca[gğ][ıi]m|mak istiyorum)\b/i;
/** El Kontrolü açıkken: "Jarvis, Mars yap", "Jüpiter'e çevir", "gezegeni Dünya yap", "Güneş olsun" */
const GEZEGEN_KOMUT = /(?:^|\s)(dünya|mars|jüpiter|jupiter|satürn|saturn|ay|güneş)(?:['’]?(?:y?[aeıiuü]|[dt][ae]|n[ıiuü]n))?\s+(yap|çevir|olsun|getir|dönüştür|oluştur)/i;
const GEZEGEN_ADI: Record<string, GezegenTur> = { dünya: 'dunya', mars: 'mars', jüpiter: 'jupiter', jupiter: 'jupiter', satürn: 'saturn', saturn: 'saturn', ay: 'ay', güneş: 'gunes' };
/** ?ui=mark2 ya da ?ui=mark1: ortak ayarı değiştirmeden yalnızca bu sekmede dene */
const UI_OVERRIDE = ((q: string | null) => (q === 'mark1' || q === 'mark2' ? q : null))(new URLSearchParams(location.search).get('ui'));

/** Şimdiki zaman (olay işleyicilerinde; bileşen dışında tanımlı) */
const simdi = () => Date.now();

/** Çekirdeğe sabit bir fonksiyon: her render'da yeni `bind` çekirdeğin çizim döngüsünü baştan kuruyordu. */
const coreLevel = () => voice.level();

type WakeState = 'awake' | 'sleep' | 'attention' | 'waking';
/** Açılış sekansı: 0 parlama · 0,3 halkalar · 1,2 kontroller · 2,2 paneller · 2,6 karşılama */
type Phase = 'spark' | 'rings' | 'checks' | 'panels' | 'done';
type WakeEvent = Extract<ServerEvent, { type: 'wake' }>;
type GucOlayi = Extract<ServerEvent, { type: 'guc-durum' }>;
const SEQ = { rings: 300, checks: 1200, panels: 2200, greet: 2600 };
/** Uzaktan güçle uyanınca ekran panelinin ışığı gelsin diye atölye açılışından önceki bekleme */
const EKRAN_ISINMA_MS = 1200;

/** Sunucuyla aynı kural (İstanbul saati): karşılamayı önceden yüklemek için */
function periodNow(): GreetingPeriod {
  const h = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Istanbul' }));
  return h >= 5 && h < 12 ? 'sabah' : h >= 12 && h < 18 ? 'gun' : 'aksam';
}
const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;

const photoSrc = (url: string) => (url.startsWith('/api/') && token ? `${url}&token=${encodeURIComponent(token)}` : url);

export default function App() {
  const [device, setDevice] = useState<Device>(detectDevice);
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [online, setOnline] = useState<Device[]>([]);
  const [connected, setConnected] = useState(false);
  const [mock, setMock] = useState(false);
  // Beyin (yapay zekâ sağlayıcısı): ilk açılışta ayar yoksa kurulum ekranı; Ayarlar → Beyin'den de açılır
  const [beyin, setBeyin] = useState<AppState['beyin']>();
  const [kurulum, setKurulum] = useState<null | 'ilk' | 'ayar'>(null);
  const [sorunGider, setSorunGider] = useState(false);
  const [photoMode, setMode] = useState<'haber' | 'video'>('haber');
  const [core, setCore] = useState<CoreState>('idle');
  const [telemetry, setTelemetry] = useState<string[]>([]);
  const [reply, setReply] = useState<JarvisReply | null>(null);
  const [sceneIdx, setSceneIdx] = useState(-1);
  const [model, setModel] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [interim, setInterim] = useState('');
  const [drawer, setDrawer] = useState<null | 'detay' | 'gecmis' | 'ayarlar'>(null);
  const [handoff, setHandoff] = useState<{ kind: 'out' | 'in'; from: Device | null; to: Device } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playToken = useRef(0);
  const recRef = useRef<{ stop(): void } | null>(null);
  const liveRef = useRef<Live | null>(null);
  /** Gönderme anı: "ilk sahne geldi" ve "ilk ses çalmaya başladı" ölçümü için */
  const t0Ref = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Seslendiren (tüm cihazlarda ortak; sunucuda saklanır)
  const [voiceSel, setVoiceSel] = useState<VoiceSel | null>(null);
  const [sfxOn, setSfxOn] = useState(true);
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);
  const [elevenUse, setElevenUse] = useState<ElevenUsage | null>(null);
  const [bVoices, setBVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speedDraft, setSpeedDraft] = useState<number | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  // Brifing komutunda açılış, cevap yazılmadan önce çalınır; brifing gelince o sahne atlanır.
  const openingRef = useRef<{ text: string; done: Promise<void> } | null>(null);
  const [preCaption, setPreCaption] = useState('');
  // Sabah panosu: ilk yüklemede çekilir, sonra sunucu 5 dakikada bir SSE ile yeniler.
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [dashTried, setDashTried] = useState(false);
  const [hl, setHl] = useState<Highlight[]>(NO_HIGHLIGHT);
  // Jarvis içinde açılan YouTube videosu
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const videoRef = useRef(video);
  videoRef.current = video;
  // İki alkışla uyanma
  const [uiShared, setUi] = useState<UiMode>('mark1');
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [userName, setUserName] = useState('');
  // Akıllı ev
  const [home, setHome] = useState<HomeState | null>(null);
  const [homeOpen, setHomeOpen] = useState(false);
  const [homeToast, setHomeToast] = useState<string | null>(null);
  // El kontrolü
  const [hands, setHands] = useState<null | 'kamera' | 'demo'>(EL_PARAM);
  const handsRef = useRef(hands);
  handsRef.current = hands;
  // Kitaplık: SSE ile değişince artar (El Kontrolü ve Ayarlar yeniden yükler); sesli tarama sinyali; açık kitap
  const [libKey, setLibKey] = useState(0);
  const [scanSig, setScanSig] = useState(0);
  const openBook = useRef<Kitap | null>(null);
  /** Kitaplığım ekranı */
  const [kitapligim, setKitapligim] = useState(KITAPLIGIM_PARAM);
  const [gok, setGok] = useState(GOK_PARAM !== null);
  const gokRef = useRef(gok);
  gokRef.current = gok;
  const [gokCmd, setGokCmd] = useState<{ cmd: GokCmd; n: number } | null>(null);
  const gokKomut = (cmd: GokCmd) => setGokCmd(c => ({ cmd, n: (c?.n ?? 0) + 1 }));
  const [toplanti, setToplanti] = useState<{ canli: boolean } | null>(TOPLANTI_PARAM === '1' ? { canli: true } : TOPLANTI_PARAM === 'demo' ? { canli: false } : null);
  const toplantiRef = useRef(toplanti);
  toplantiRef.current = toplanti;
  const [sahne, setSahne] = useState(SAHNE_PARAM);
  const sahneRef = useRef(sahne);
  sahneRef.current = sahne;
  const toplantiDemoBasladi = useRef(false);
  useEffect(() => {
    if (TOPLANTI_PARAM !== 'demo' || toplantiDemoBasladi.current || !connected) return;
    toplantiDemoBasladi.current = true;
    setTimeout(() => toplantiBaslat({ mod: 'tartisma', demo: true }).catch(() => {}), 1200);
  }, [connected]);
  const [ultronSecici, setUltronSecici] = useState(false);
  const [ultron, setUltron] = useState<{ mod: 'savas' | 'goz'; gecis?: boolean; komutla?: boolean } | null>(ULTRON_KAYIT ? null : ULTRON_ILK === 'savas' || ULTRON_ONIZLEME != null ? { mod: 'savas' } : ULTRON_ILK === 'goz' ? { mod: 'goz' } : null);
  const ultronRef = useRef(ultron);
  ultronRef.current = ultron;
  /** Ultron'un Gözü açıkken söylenen/yazılan her şey panele gider */
  const gozGirdi = useRef<((t: string) => void) | null>(null);
  /** Ultron'un Gözü açıkken nöbet haberleri panele gider */
  const gozNobetGirdi = useRef<((e: import('./ultron/api').NobetOlayi) => void) | null>(null);
  const toplantiKapat = () => { voice.stop(); void toplantiKes(null).catch(() => {}); setToplanti(null); };
  const [bekci, setBekci] = useState(BEKCI_PARAM !== null);
  const [bekciCanli, setBekciCanli] = useState<Record<string, BekciAnaliz>>({});
  const [bekciSecili, setBekciSecili] = useState<string | null>(null);
  const [bekciSurum, setBekciSurum] = useState(0);
  const [bekciAlarm, setBekciAlarm] = useState(false);
  const bekciAlarmT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bekciDemoBasladi = useRef(false);
  /** Sesli uyarı (haber takibindeki gibi efektte söylenir: güncel ses seçimiyle) */
  const [bekciSoz, setBekciSoz] = useState<{ metin: string; n: number } | null>(null);
  useEffect(() => {
    if (BEKCI_PARAM !== 'demo' || bekciDemoBasladi.current || !connected) return;
    bekciDemoBasladi.current = true;
    setTimeout(() => bekciDemo('sms').catch(() => {}), 1200);
  }, [connected]);
  /** Kitap sohbeti: açıkken her mesaja kitabın notu eklenir (sunucu); 20 dk sessizlikte kendiliğinden biter */
  const [kitapSohbeti, setKitapSohbeti] = useState<{ id: string; ad: string } | null>(null);
  /** Takipteki haberde gelişme: ekranın üstünde bant (haber modu kapalıyken de) */
  const [gelisme, setGelisme] = useState<{ baslik: string; ek: string; soz: string; n: number } | null>(null);
  const sohbetRef = useRef<{ id: string; ad: string; at: number } | null>(null);
  /** Jarvis'in önerdiği kitap (El Kontrolü'nde raftan çıkar) ve öneri listesinin sürümü (Kitaplığım) */
  const [oneriCmd, setOneriCmd] = useState<{ id: string; ad: string | null; n: number } | null>(null);
  const [oneriKey, setOneriKey] = useState(0);
  /** Açık kitaba sesle eklenen kayıt: El Kontrolü'nde ve Kitaplığım'da kalemle yazılır */
  const [kalemKaydi, setKalemKaydi] = useState<{ kayit: Exclude<KitapKomut, { tip: 'ad' } | { tip: 'ozetle' }>; n: number; id: string } | null>(null);
  const [planetCmd, setPlanetCmd] = useState<{ tur: GezegenTur; n: number } | null>(null);
  // Uzay modu: sesli komut (sunucuya gitmez), El Kontrolü'nün o anki modu
  const [spaceCmd, setSpaceCmd] = useState<{ cmd: SpaceCmd; n: number; zincir?: SpaceCmd[] } | null>(null);
  const [startUzay, setStartUzay] = useState(EL_UZAY);
  // Haber modu: sesli komut (yerelde eşleşir), açılışta haber modu
  const [newsCmd, setNewsCmd] = useState<{ cmd: HaberCmd; n: number } | null>(null);
  const [startHaber, setStartHaber] = useState(EL_HABER);
  const elMod = useRef<'buyu' | 'uzay' | 'haber'>(EL_HABER ? 'haber' : EL_UZAY ? 'uzay' : 'buyu');
  const homeRef = useRef(home);
  homeRef.current = home;
  useEffect(() => { getHome().then(h => h && setHome(h)); }, []);
  const [camCount, setCamCount] = useState(0);
  useEffect(() => {
    if (!cameraEnabled) return;
    getCameras().then(r => r && setCamCount(r.cameras.length));
    return onCamera(e => { if (e.type === 'cameras') setCamCount(e.cameras.length); });
  }, [cameraEnabled]);
  /** "Kamera" düğmesi: canlı kamera paneli; bağlı kamera yoksa nasıl bağlanacağını söyler */
  const openLiveCamera = () => {
    if (!cameraEnabled) return flash('Kamera özelliği kapalı: sunucuda ACCESS_TOKEN tanımlı değil.');
    if (!camCount) return flash("Henüz kamera cihazı bağlı değil efendim. Eski iPhone'da Jarvis'i açıp Ayarlar → Bu cihazın rolü → Kamera seçin.");
    toggleCameraPanel();
  };
  const ui: UiMode = UI_OVERRIDE ?? uiShared;
  const [wake, setWake] = useState<WakeConfig | null>(null);
  const [wstate, setWstate] = useState<WakeState>('awake');
  const [phase, setPhase] = useState<Phase>('done');
  const [introAt, setIntroAt] = useState<number | null>(null);
  const [panelKey, setPanelKey] = useState(0);
  /** Spotify oynatıcı (Jarvis içinde) */
  const [muzik, setMuzik] = useState<MuzikInfo | null>(null);
  /** Gündem Dedektifi kartları (null: kapalı) ve sesli özet kuyruğu (cümleler birbirini kesmesin) */
  const [gundem, setGundem] = useState<GundemDurum | null>(null);
  /** Kod Atölyesi (MOCK animasyon): n her açılışta değişir (bileşen baştan başlar) */
  const [kodAtolyesi, setKodAtolyesi] = useState<{ n: number; ctx: AudioContext | null } | null>(null);
  const kodAtolyesiRef = useRef(false);
  const [yeniRozet, setYeniRozet] = useState(0);
  // Kod Atölyesi (gerçek): oturumun sunucu olayları; n bileşen anahtarı ("yerel" → sunucu kimliği geçişinde değişmez)
  const [canli, setCanli] = useState<{ n: number; id: string; olaylar: AtolyeOlay[]; ctx: AudioContext | null } | null>(null);
  const canliRef = useRef(canli);
  canliRef.current = canli;
  const atolyeSes = useRef<Promise<void>>(Promise.resolve());
  const [moduller, setModuller] = useState<ModulBilgisi[]>([]);
  const modullerRef = useRef(moduller);
  modullerRef.current = moduller;
  const [modulRozeti, setModulRozeti] = useState<{ n: number; baslik: string; ornek?: string } | null>(null);
  const [modulKarti, setModulKarti] = useState<{ n: number; baslik: string; satirlar: string[]; modul: string } | null>(null);
  const sesKuyrugu = useRef<Promise<void>>(Promise.resolve());
  const anlatimNo = useRef(0); // Yalan Avcısı anlatımı: sırası gelmeden yenisi gelen anlatım cümlesi atlanır
  const muzikRef = useRef<MuzikKontrol | null>(null);
  /** Atölye açılışı: null kapalı; 0 karanlık + müzik, 1..4 yanan modül grupları */
  const [atolye, setAtolye] = useState<number | null>(null);
  /** Uzaktan güçle kapatıldı: uyku ekranı tamamen siyah (nefes alan nokta yok) */
  const [karanlik, setKaranlik] = useState(false);
  /** Tablette güç komutunun durumu (kart) */
  const [gucKart, setGucKart] = useState<{ eylem: 'ac' | 'kapat'; durum: GucOlayi['durum'] | 'gonderiliyor'; sureMs?: number; neden?: string; id?: string } | null>(null);
  const gucKartZaman = useRef(0);
  const atolyeSnapRef = useRef<((t: number) => void) | null>(null);
  const atolyeIptalRef = useRef<(() => void) | null>(null);
  const [entering, setEntering] = useState(false);
  const [checks, setChecks] = useState<{ health: Health | null; failed: boolean } | null>(null);
  const [glow, setGlow] = useState(false);
  const [soundHint, setSoundHint] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [heardLive, setHeardLive] = useState('');
  const [calibrating, setCalibrating] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const wstateRef = useRef(wstate);
  wstateRef.current = wstate;
  const wakeRef = useRef(wake);
  wakeRef.current = wake;
  const coreRef = useRef(core);
  coreRef.current = core;
  const calibRef = useRef(calibrating);
  calibRef.current = calibrating;
  /** Sekans zamanlayıcılarının iptal fonksiyonları */
  const seqTimers = useRef<(() => void)[]>([]);
  const healthRef = useRef<{ at: number; p: Promise<Health | null> } | null>(null);
  const pendingGreet = useRef<(() => void) | null>(null);
  const clapRef = useRef<ClapListener | null>(null);
  const commandRef = useRef<CommandListen | null>(null);
  const lastActive = useRef(Date.now());
  const cancelWakeRef = useRef<(() => void) | null>(null);

  const flash = (t: string, ms = 3200) => { setToast(t); setTimeout(() => setToast(null), ms); };

  const syncReply = (l: Live) => setReply({ ...l.base, sahneler: l.scenes.slice() });

  // ---- Video çekimi için sahne önizleme (yalnız ?sahne-onizle ile): modele ve sese gitmeden bir cevabı ekranda oynatır.
  // window.__sahneOnizle({ ses, gorsel }, ms): altyazı + görsel + konuşan çekirdek; ses ayrıca kurguda eklenir.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('sahne-onizle')) return;
    (window as any).__sahneOnizle = (sc: Sahne, ms = 3500) => {
      setReply({ id: 'onizle-' + Date.now(), sahneler: [sc], detay: '', model: null, tool_log: [], device, created_at: new Date().toISOString() });
      setSceneIdx(0);
      setCore('speaking');
      voice.mimic(ms);
      window.setTimeout(() => { setCore('idle'); setSceneIdx(1); }, ms);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Sahne oynatıcı: sahneler geldikçe çalar; sahne süresini sesin kendisi belirler ----
  const runPlayer = useCallback(async (l: Live) => {
    // Açılış komut anında çalındıysa bitmesini bekle, brifinge 2. sahneden devam et.
    const pre = openingRef.current;
    openingRef.current = null;
    let start = 0;
    if (pre) {
      const before = playToken.current;
      await waitScene(l, 0);
      if (playToken.current !== before) return;
      if (l.scenes[0]?.ses === pre.text) {
        await pre.done;
        if (playToken.current !== before) return;
        start = 1;
      }
    }
    const my = ++playToken.current;
    voice.stop();
    setPreCaption('');
    // Ses ve hız bu cevaba sabit: cevap sürerken Ayarlar'dan değişse de bu cevap tek sesle biter.
    voice.rate = l.voice?.speed ?? voice.rate;
    voice.beginReply();
    setCore('speaking');
    for (let i = start; ; i++) {
      await waitScene(l, i);
      if (playToken.current !== my) return;
      const sc = l.scenes[i];
      if (!sc) break;
      const n = l.ended ? l.scenes.length : undefined;
      // Sıradaki sahnelerin sesini önden iste (sunucu aynı anda en fazla 3 üretir, sıra korunur).
      // Önceki/sonraki cümle bağlamı: ElevenLabs tonlamayı sahneler arasında sürdürür (diğer seslerde yok sayılır)
      const ctx = (j: number) => ({ prev: l.scenes[j - 1]?.ses, next: l.scenes[j + 1]?.ses });
      l.scenes.slice(i, i + 3).forEach((s, k) => voice.preload(s.ses, l.voice, i + k + 1, n, false, ctx(i + k)));
      setSceneIdx(i);
      voice.blip();
      // Eskiden her sahneye max(2,6 sn, 45 ms × karakter) zorla bekleniyordu. Artık süreyi ses belirler;
      // yalnızca görselli sahnelerde animasyon tamamlansın diye en fazla 1,2 sn alt sınır var.
      const minMs = sc.gorsel.tip !== 'yok' ? 1200 : 0;
      await Promise.all([voice.speak(sc.ses, l.voice, i + 1, n, ctx(i)), new Promise(r => setTimeout(r, minMs))]);
      if (playToken.current !== my) return;
      // Video sahnesi: cümleden sonra video Jarvis'in içinde açılır, cevap burada biter (sesler çakışmasın)
      if (sc.gorsel.tip === 'video') {
        setVideo({ id: sc.gorsel.youtube_id, title: sc.gorsel.baslik, channel: sc.gorsel.kanal, external: !!sc.gorsel.harici, vertical: !!sc.gorsel.dikey });
        break;
      }
      // Müzik sahnesi: cümleden sonra Spotify oynatıcısı açılır
      if (sc.gorsel.tip === 'muzik') {
        const g = sc.gorsel;
        const id = g.kaynak === 'youtube' ? g.youtube_id : g.spotify_id;
        if (id) { setVideo(null); setMuzik({ kaynak: g.kaynak, id, tur: g.tur, title: g.baslik, artist: g.sanatci }); }
        break;
      }
      await new Promise(r => setTimeout(r, 80));
    }
    if (playToken.current === my) {
      setCore('idle');
      setSceneIdx(l.scenes.length); // bitti
    }
  }, []);

  /** Tamamlanmış bir cevabı (geçmişten) baştan oynatır. */
  const play = useCallback((r: JarvisReply) => {
    const l: Live = { id: r.id, scenes: r.sahneler.slice(), voice: r.voice, ended: true, wake: null, base: r };
    liveRef.current = l;
    setReply(r);
    setModel(brainLabel(r));
    return runPlayer(l);
  }, [runPlayer]);

  // ---- Anında açılış: brifing komutu gelir gelmez önbellekteki açılış cümlesi ----
  const playOpening = useCallback((text: string, v: VoiceSel) => {
    const my = playToken.current;
    setPreCaption(text);
    setCore('speaking');
    voice.blip();
    voice.rate = v.speed;
    voice.beginReply();
    const done = voice.speak(text, v).then(() => {
      if (playToken.current !== my) return;
      setPreCaption('');
      setCore('thinking'); // brifing yazılırken HUD taramaya devam eder
    });
    openingRef.current = { text, done };
  }, []);

  const stopPlayback = () => { playToken.current++; voice.stop(); setPreCaption(''); setCore('idle'); };
  const closeVideo = useCallback(() => setVideo(null), []);
  const closeMuzik = useCallback(() => setMuzik(null), []);

  // =================================================================== İki alkışla uyanma
  const clearSeq = () => { seqTimers.current.forEach(c => c()); seqTimers.current = []; };
  /** Sistem kontrolleri: dikkat anında istenir, uyanışta (15 sn içindeyse) aynı sonuç kullanılır. */
  const fetchHealth = () => {
    const h = healthRef.current;
    if (h && Date.now() - h.at < 15_000) return h.p;
    const p = getHealth();
    healthRef.current = { at: Date.now(), p };
    return p;
  };

  const enterSleep = (tamKaranlik = false) => {
    setKaranlik(tamKaranlik);
    stopPlayback();
    recRef.current?.stop();
    commandRef.current?.cancel();
    cancelWakeRef.current?.();
    clearSeq();
    atolyeIptalRef.current?.();
    pendingGreet.current = null;
    setVideo(null);
    setMuzik(null);
    setDrawer(null);
    setCalibrating(false);
    setChecks(null);
    setSoundHint(false);
    setEntering(false);
    setPhase('done');
    setIntroAt(null);
    // Ultron açık kalırsa alkış dinleyicisi susar (Ultron açıkken analiz yok): uykuda Ultron da kapanır
    setUltron(null);
    setWstate('sleep');
  };

  /** Karşılama: sesi yalnızca karşılayan cihaz çalar; diğerleri altyazı + çekirdek animasyonu. */
  const greet = (e: WakeEvent, isGreeter: boolean) => {
    const text = e.greeting.text;
    const my = ++playToken.current;
    setSceneIdx(-1);
    setPreCaption(text);
    setCore('speaking');
    const end = () => {
      if (playToken.current !== my) return;
      setPreCaption('');
      setCore('idle');
    };
    if (!isGreeter) {
      const ms = Math.max(1400, (text.length * 70) / (e.voice.speed || 1));
      voice.mimic(ms);
      seqTimers.current.push(preciseTimeout(end, ms));
      return;
    }
    const t0 = performance.now();
    const prev = voice.onPlay;
    voice.onPlay = () => { voice.onPlay = prev; metric('karşılama çalmaya başladı', performance.now() - t0, 'sekansın 2,6. saniyesinden itibaren'); };
    voice.rate = e.voice.speed;
    voice.beginReply();
    voice.speak(text, e.voice).then(() => {
      voice.onPlay = prev;
      end();
      if (e.brief && playToken.current === my) submit('Jarvis, aydınlat beni');
      // Sabah ilk uyanış: El Kontrolü haber modunda, sabah özetiyle açılır
      if (e.sabah && playToken.current === my) {
        setStartHaber(true); setStartUzay(false);
        setHands(h => h ?? (EL_PARAM === 'demo' ? 'demo' : 'kamera'));
        setNewsCmd(c => ({ cmd: { tip: 'sabah' }, n: (c?.n ?? 0) + 1 }));
      }
    });
  };

  /** Sunucunun verdiği anda (at) açılış sekansı; tüm cihazlar aynı anda. */
  const runWake = (e: WakeEvent) => {
    // Uzaktan güç: uyanış yalnızca hedef cihazda oynar (tablet komutu verir, sekans masaüstünde)
    if (e.hedef && e.hedef !== device) return;
    if (e.gucId) gucOnayla(e.gucId);
    if (e.via !== 'uzaktan') setKaranlik(false); // uzaktan: siyah ekran, açılış başlayınca kalkar
    const isGreeter = e.greeter === device;
    const asleep = wstateRef.current !== 'awake';
    if (wstateRef.current === 'waking') return; // aynı uyanış ikinci kez gelmez ama emniyet
    if (isGreeter) voice.preload(e.greeting.text, e.voice, undefined, undefined, true);
    const hp = fetchHealth();
    clearSeq();
    lastActive.current = Date.now();
    // Ses kilidi: karşılayan cihazda bağlam askıdaysa sürdürmeyi dene (iOS ekran kilidi sonrası)
    const audioOk = isGreeter ? voice.resume() : Promise.resolve(true);
    let skipGreet = false;
    const cancel = atServerTime(e.at, late => {
      const c = clockInfo();
      console.info(`[uyanış] sekans başladı · sapma ${late} ms · saat ofseti ${c.offset} ms (rtt ${c.rtt} ms)`);
      metric('uyanış başladı', late, `${DEVICE_LABEL[device]} · sapma (+geç/−erken) · ofset ${c.offset} ms · rtt ${c.rtt} ms · ${e.via}`);
      const t0 = performance.now() - Math.max(0, late); // geç başladıysak sekans zamanında yetişsin
      const at = (ms: number, fn: () => void) => seqTimers.current.push(preciseTimeout(fn, Math.max(0, ms - (performance.now() - t0))));
      // Atölye açılışı: yalnız karşılayan cihazda (müzik ve karşılama orada çalar); diğer cihazlar klasik açılır
      if (asleep && isGreeter && wakeRef.current?.stil === 'atolye') {
        audioOk.then(ok => { if (!ok) setSoundHint(true); });
        // Uzaktan güç: ekran az önce uyandı; panel ışığı gelene kadar siyah kal, sonra açılış (yoksa ilk aşamalar karanlıkta geçer)
        if (e.via === 'uzaktan') {
          const basla = () => { if (wstateRef.current === 'waking') return; atolyeBaslat(e); };
          const isinma = () => seqTimers.current.push(preciseTimeout(basla, EKRAN_ISINMA_MS));
          if (document.visibilityState === 'visible') isinma();
          else {
            const gor = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', gor); isinma(); };
            document.addEventListener('visibilitychange', gor);
            seqTimers.current.push(preciseTimeout(() => { document.removeEventListener('visibilitychange', gor); basla(); }, 3000));
          }
          return;
        }
        atolyeBaslat(e);
        return;
      }
      audioOk.then(ok => {
        if (!isGreeter) return;
        if (ok) voice.chime();
        else setSoundHint(true);
      });
      if (!asleep && !isGreeter && coreRef.current !== 'idle') skipGreet = true; // bu cihaz meşgul: araya girme
      if (asleep) {
        stopPlayback();
        setIntroAt(t0);
        setPhase('spark');
        setWstate('waking');
        setChecks(null);
        at(SEQ.rings, () => setPhase('rings'));
        at(SEQ.checks, () => {
          setPhase('checks');
          setChecks({ health: null, failed: false });
          hp.then(h => setChecks(c => (c ? { health: h, failed: !h } : c)));
        });
        at(SEQ.panels, () => { setPhase('panels'); setPanelKey(k => k + 1); setEntering(true); });
        at(SEQ.panels + 1200, () => setEntering(false));
        at(SEQ.greet + 3200, () => setChecks(null));
      } else {
        // Uyumayan cihaz: kısa bir parlama
        setGlow(true);
        at(900, () => setGlow(false));
      }
      at(SEQ.greet, () => {
        setPhase('done');
        setWstate('awake');
        if (skipGreet) return;
        audioOk.then(ok => {
          if (!isGreeter || ok || voice.unlocked) return greet(e, isGreeter);
          // iOS ses kilidi: sekans sessiz oynadı; altyazı şimdi, ses ilk dokunuşta
          setPreCaption(e.greeting.text);
          pendingGreet.current = () => { setSoundHint(false); greet(e, true); };
        });
      });
    });
    cancelWakeRef.current = cancel;
  };

  // =================================================================== Uzaktan Güç
  /** Masaüstü: uyanış olayını sayfa görünürken aldığını kanıtlar (görünür değilse 4 sn'ye kadar bekler) */
  const gucOnayla = (id: string) => {
    const t0 = performance.now();
    const gonder = () => { console.info(`[guc] onay gönderildi · ${Math.round(performance.now() - t0)} ms · ${document.visibilityState}`); postGucOnay(id); };
    console.info(`[guc] uyanış alındı · ${document.visibilityState} · odak ${document.hasFocus()}`);
    // Uyanınca fare imleci gizli (hareket edince geri gelir)
    document.body.classList.add('imlec-gizli');
    const goster = () => { document.body.classList.remove('imlec-gizli'); window.removeEventListener('mousemove', goster); };
    window.setTimeout(() => window.addEventListener('mousemove', goster), 800);
    if (document.visibilityState === 'visible') return gonder();
    const gor = () => { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', gor); gonder(); } };
    document.addEventListener('visibilitychange', gor);
    window.setTimeout(() => document.removeEventListener('visibilitychange', gor), 4000);
  };
  /** Tablet: sunucudan gelen güç durumu karta yazılır */
  const gucDurumGeldi = (e: GucOlayi) => {
    setGucKart(k => (k && k.id && k.id !== e.id ? k : { eylem: e.eylem, durum: e.durum, sureMs: e.sureMs, neden: e.neden, id: e.id }));
    window.clearTimeout(gucKartZaman.current);
    if (e.durum === 'acildi' || e.durum === 'kapatildi') gucKartZaman.current = window.setTimeout(() => setGucKart(null), 5000);
    if (e.durum === 'yanit-yok' || e.durum === 'hata') gucKartZaman.current = window.setTimeout(() => setGucKart(null), 12000);
  };
  /** Tablet: komut duyuldu → kısa sözlü onay + istek */
  const gucKomutuUygula = async (eylem: 'ac' | 'kapat') => {
    window.clearTimeout(gucKartZaman.current);
    setGucKart({ eylem, durum: 'gonderiliyor' });
    const soz = speakLine(eylem === 'ac' ? 'Açıyorum efendim.' : 'Bekleme moduna alıyorum efendim.');
    // Kapatırken cümlenin ardından kapanış sesi (HUD söner); komutu veren cihazda çalar
    if (eylem === 'kapat') void soz.then(() => voice.hazirla()).then(ctx => (ctx ? kapanisCal(ctx) : undefined)).catch(() => {});
    const r = await postGuc(eylem, device).catch(e => ({ ok: false, error: (e as Error).message, id: undefined }));
    if (!r.ok) {
      setGucKart({ eylem, durum: 'hata', neden: r.error, id: r.id });
      gucKartZaman.current = window.setTimeout(() => setGucKart(null), 12000);
    } else setGucKart(k => (k?.id ? k : { eylem, durum: eylem === 'ac' ? 'uyandiriliyor' : 'kapatiliyor', id: r.id }));
  };

  /**
   * Atölye açılışı: ekran karanlık, özgün müzik başlar; her şıklatmada (alkış algılayıcısının tek vuruşu) bir modül
   * grubu yanar. Şıklatma duyulmazsa OTO_MS (2 sn) sonra kendisi geçer; Boşluk/Enter/→ ya da ekrana dokunmak da geçirir.
   * Son grup yanınca final vuruşu ve karşılama.
   */
  const atolyeBaslat = (e: WakeEvent) => {
    const OTO_MS = 2000, ARA_MS = 450;
    setKaranlik(false);
    stopPlayback();
    setChecks(null);
    setIntroAt(null);
    setPhase('panels');
    setWstate('waking');
    setAtolye(0);
    const t0 = performance.now();
    let asama = 0, son = performance.now(), bitti = false;
    let oto = 0;
    // Müzik: ses bağlamı çalışıyorsa hemen. Askıdaysa ya da hiç açılmamışsa (sayfa yeniden yüklendi, kimse tıklamadı;
    // uzaktan açılışta olağan) önce sürdürülür/açılır, müzik o an başlar ve kaldığı aşamadan devam eder.
    let muzik: AtolyeMuzik | null = null;
    const muzikBaslat = (ctx: AudioContext | null, nasil: string) => {
      if (bitti || muzik) return;
      if (!ctx) { console.warn(`[atölye] müzik çalamadı · ${nasil}`); metric('atölye müziği', performance.now() - t0, `ÇALMADI · ${nasil}`); return; }
      muzik = new AtolyeMuzik(ctx);
      muzik.basla();
      if (asama) muzik.asamaGec(asama);
      metric('atölye müziği', performance.now() - t0, nasil);
    };
    const ilkBaglam = voice.context;
    if (ilkBaglam?.state === 'running') muzikBaslat(ilkBaglam, 'hemen');
    else void voice.hazirla().then(c => muzikBaslat(c, ilkBaglam ? `bağlam ${ilkBaglam.state} idi` : 'bağlam yoktu (sayfa yeniden yüklenmiş)'));
    // Müzik çalarken ortam seviyesi yükselir: şıklatma eşiğin altında kalmasın diye atölye boyunca hassasiyeti artır
    const algi = clapRef.current?.detector;
    const eskiHas = algi?.sens;
    if (algi) algi.sens = Math.min(algi.sens, 5);
    // Şıklatma: tiz bantta ani, kısa patlama (müzik çalarken de duyulur). Adaylar sunucu günlüğüne yazılır (ayar için).
    const siklatma = new SnapDetector(() => atolyeSnapRef.current?.(performance.now()), { onAday: b => { console.info(`[atölye] ${b}`); metric('atölye şıklatma adayı', 0, b); } });
    ekKare.f = fr => siklatma.process(fr);
    const temizle = () => {
      ekKare.f = null;
      if (algi && eskiHas != null) algi.sens = eskiHas;
      clearTimeout(oto);
      atolyeSnapRef.current = null;
      atolyeIptalRef.current = null;
      window.removeEventListener('keydown', tus, true);
      window.removeEventListener('pointerdown', dokun, true);
    };
    const ilerle = (neden: string) => {
      if (bitti) return;
      const simdi = performance.now();
      if (simdi - son < ARA_MS) return; // aynı şıklatmanın yankısı / çift algı
      son = simdi;
      asama++;
      console.info(`[atölye] aşama ${asama} · ${neden} · ${Math.round(simdi - t0)} ms`);
      setAtolye(asama);
      clearTimeout(oto);
      if (asama < ATOLYE_ASAMA) {
        muzik?.asamaGec(asama);
        oto = window.setTimeout(() => ilerle('otomatik'), OTO_MS);
        return;
      }
      // Son grup: final vuruşu, ardından karşılama
      bitti = true;
      temizle();
      muzik?.final();
      seqTimers.current.push(preciseTimeout(() => {
        setAtolye(null);
        setPhase('done');
        setWstate('awake');
        lastActive.current = Date.now();
        // Jarvis konuşmaya başlar başlamaz müzik kesilir (karşılama net duyulsun)
        muzik?.dur();
        greet(e, true);
      }, 900));
    };
    const tus = (ev: KeyboardEvent) => { if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopImmediatePropagation(); ilerle('tuş'); } };
    const dokun = () => ilerle('dokunma');
    window.addEventListener('keydown', tus, true);
    window.addEventListener('pointerdown', dokun, true);
    atolyeSnapRef.current = () => ilerle('şıklatma');
    atolyeIptalRef.current = () => { bitti = true; temizle(); muzik?.dur(); setAtolye(null); };
    // İlk şıklatma için de süre: duyulmazsa reaktör kendisi yanar
    oto = window.setTimeout(() => ilerle('otomatik'), OTO_MS);
  };

  /** Dinleyici cihaz: çift alkış duyuldu. */
  const onDoubleClap = async () => {
    const cfg = wakeRef.current;
    if (!cfg || wstateRef.current !== 'sleep' || commandRef.current) return;
    if (cfg.mode === 'clap') { postWake('çift alkış'); return; }
    postAttention(device);
    // "Uyan" (Jarvis) ya da Ultron sözü: "Ultron, gözlerini aç" → doğrudan Ultron'un Gözü, "Ultron uyan" → Savaş Modu
    const ultronSoz = (t: string) => { const k = ultronKomutu(t, null); return k && k.tip !== 'kapat' ? k : null; };
    const cmd = listenForCommand({ ms: 5000, strict: false, ctx: voice.context ?? undefined, stream: clapRef.current?.stream, onInterim: setHeardLive, eslesme: t => !!ultronSoz(t) || isWakePhrase(t, false) });
    commandRef.current = cmd;
    const r = await cmd.result;
    commandRef.current = null;
    setHeardLive('');
    console.info(`[uyanış] komut ${r.matched ? 'eşleşti' : 'gelmedi'} · ${r.via ?? '—'} · ${r.ms} ms · "${r.heard}"`);
    metric('uyanış komutu', r.ms, `${r.matched ? 'eşleşti' : 'gelmedi'} · yakalayan: ${r.via ?? '—'} · "${r.heard.slice(0, 40)}"`);
    const uk = r.matched ? ultronSoz(r.heard) : null;
    if (uk) {
      // Jarvis'in açılışı ve karşılaması atlanır: karanlıktan doğrudan Ultron'a (yalnızca bu cihazda)
      postAttention(device, true, r.heard);
      metric('uyanış komutu', r.ms, `Ultron · ${uk.tip} · "${r.heard.slice(0, 40)}"`);
      stopPlayback(); setKaranlik(false); clearSeq(); setChecks(null); setIntroAt(null); setPhase('done'); setWstate('awake');
      lastActive.current = Date.now();
      voice.unlock();
      setUltron(uk.tip === 'savas' ? { mod: 'savas' } : { mod: 'goz', komutla: true });
      return;
    }
    if (r.matched) postWake(`çift alkış + ses (${r.via === 'webspeech' ? 'Web Speech' : 'RouteLLM'})`, r.heard);
    else postAttention(device, true, r.heard);
  };

  // ---- Kod Atölyesi: eklenen modüller ve (sayfa yenilendiyse) süren oturum ----
  useEffect(() => {
    getModuller().then(setModuller).catch(() => {});
    getAtolyeDurum().then(s => {
      if (s.id && (s.durum === 'calisiyor' || s.durum === 'onay')) setCanli({ n: Date.now(), id: s.id, olaylar: s.olaylar, ctx: null });
    }).catch(() => {});
  }, []);

  // ---- Sunucu olayları ----
  useEffect(() => {
    getState()
      .then(s => {
        setMessages(s.messages);
        setOnline(s.online);
        setMock(s.mock);
        setBeyin(s.beyin);
        setServerStt(s.stt ?? true);
        let demoSecildi = false;
        try { demoSecildi = !!localStorage.getItem(DEMO_ANAHTARI); } catch { /* yok say */ }
        if (s.beyin?.kaynak === 'yok' && !demoSecildi) setKurulum('ilk');
        setMode(s.photoMode);
        voice.serverTts = s.tts;
        voice.sfx = s.sfx;
        voice.rate = s.voice.speed;
        setVoiceSel(s.voice);
        setSfxOn(s.sfx);
        setWake(s.wake);
        setUi(s.ui ?? 'mark1');
        setCameraEnabled(!!s.camera?.enabled);
        setUserName(s.userName || '');
        const last = [...s.messages].reverse().find(m => m.reply);
        if (last?.reply) { setReply(last.reply); setModel(brainLabel(last.reply)); setSceneIdx(last.reply.sahneler.length); }
      })
      .catch(e => setError(e.message));
  }, []);

  useEffect(() => {
    return subscribe(device, (e: ServerEvent) => {
      if (isCameraEvent(e)) { emitCamera(e); return; } // kamera paneli dinler
      if (e.type === 'kitaplik') { setLibKey(k => k + 1); return; }
      // Beyin değişti (başka bir cihazdan da olabilir): demo rozeti, ses tanıma yolu ve sesler yeniden okunur
      if (e.type === 'beyin') {
        getState().then(s => {
          setMock(s.mock); setBeyin(s.beyin); setServerStt(s.stt ?? true);
          voice.serverTts = s.tts; setVoiceSel(s.voice);
          setModel(null);
        }).catch(() => {});
        getDashboard().then(d => { setDash(d); setDashTried(true); }).catch(() => {});
        return;
      }
      if (e.type === 'kitap_oner') { setOneriKey(k => k + 1); const id = e.id, ad = e.ad; if (id) setOneriCmd(c => ({ id, ad, n: (c?.n ?? 0) + 1 })); return; }
      if (e.type === 'kitap_tarzi') { setOneriKey(k => k + 1); return; }
      // Bekçi: gelen mesaj analizi canlı; tehlikelide masaüstü uyarıyı seçili sesle söyler, çekirdek kırmızıya döner
      // Toplantı Odası: olaylar panele; panel yalnızca toplantıyı başlatan cihazda açılır
      // Sahne Modu: olaylar panele (panel yalnızca sahneyi başlatan cihazda açıktır)
      if (e.type === 'sahne') { sahneOlayi(e as any); return; }
      if (e.type === 'toplanti') {
        toplantiOlayi(e as any);
        if (e.olay === 'acildi' && (e.origin ? e.origin === clientId : device === 'masaustu')) {
          setToplanti(t => t ?? { canli: e.mod === 'canli' });
          setCore('idle');
        }
        return;
      }
      if (e.type === 'bekci') {
        if (e.olay === 'liste') { setBekciSurum(n => n + 1); return; }
        if (e.olay === 'goster' && e.id) { setBekci(true); setBekciSecili(e.id); return; }
        if (e.olay === 'basla' && e.id) {
          const bos = { durum: 'bekliyor' as const, not: '' };
          setBekciCanli(c => ({ ...c, [e.id!]: { id: e.id!, kaynak: (e.kaynak ?? 'sms') as BekciAnaliz['kaynak'], gonderen: e.gonderen ?? '', zaman: e.zaman ?? new Date().toISOString(), puan: 0, seviye: 'temiz', marka: null, gerekceler: [], linkler: [], adimlar: { link: bos, whois: bos, usom: bos, liste: bos, metin: bos, sandbox: bos }, model: null, sandbox: null, sureMs: 0, uyari: '', cevap: '', tiklasaydim: '', demo: e.demo, log: [] } }));
          if (e.ac) { setBekci(true); setBekciSecili(e.id); }
          return;
        }
        const a = e.analiz;
        if (!a) return;
        setBekciCanli(c => ({ ...c, [a.id]: a }));
        if (e.olay === 'sonuc') {
          if (e.ac) { setBekci(true); setBekciSecili(a.id); }
          if (a.seviye === 'tehlikeli') {
            setBekciAlarm(true);
            if (bekciAlarmT.current) clearTimeout(bekciAlarmT.current);
            bekciAlarmT.current = setTimeout(() => setBekciAlarm(false), 20_000);
          }
          if (e.ses && device === 'masaustu') setBekciSoz(s => ({ metin: a.uyari, n: (s?.n ?? 0) + 1 }));
        }
        return;
      }
      if (e.type === 'haber_takip') {
        const ek = e.yeniKume ? 'yeni gelişme' : `${e.yeniKaynaklar.length} yeni kaynak: ${e.yeniKaynaklar.slice(0, 3).join(', ')}`;
        const soz = (e.yeniKume
          ? `Efendim, takip ettiğiniz olayda yeni bir gelişme var: ${e.kume.baslik}.`
          : `Efendim, takip ettiğiniz haberi artık ${e.yeniKaynaklar.length === 1 ? `${e.yeniKaynaklar[0]} de veriyor` : `${e.yeniKaynaklar.length} yeni kaynak daha veriyor`}. Toplam ${e.kume.kaynakSayisi} kaynak.`);
        setGelisme(g => ({ baslik: e.kume.baslik, ek, soz, n: (g?.n ?? 0) + 1 }));
        return;
      }
      if (e.type === 'home') {
        setHome(e);
        if (e.last) {
          const d = e.devices.find(x => x.id === e.last!.id);
          setHomeToast(`${d?.ad ?? e.last.id} · ${e.last.ozet}`);
          setTimeout(() => setHomeToast(t => (t?.startsWith(d?.ad ?? e.last!.id) ? null : t)), 2800);
        }
        return;
      }
      const mine = 'origin' in e && e.origin === clientId;
      switch (e.type) {
        case 'presence': setOnline(e.online); break;
        case 'user':
          setMessages(m => [...m, e.message]);
          if (!mine) flash(`${DEVICE_LABEL[e.message.device]}: “${e.message.text}”`);
          break;
        case 'progress': if (mine) setTelemetry(t => [...t, e.line]); break;
        case 'opening': if (mine) playOpening(e.text, e.voice); break;
        case 'scene': {
          if (!mine) break;
          let l = liveRef.current;
          if (!l || l.id !== e.replyId) {
            const base: JarvisReply = { id: e.replyId, sahneler: [], detay: '', model: null, tool_log: [], device, created_at: new Date().toISOString(), voice: e.voice };
            l = { id: e.replyId, scenes: [], voice: e.voice, ended: false, wake: null, base };
            liveRef.current = l;
            l.scenes[e.index] = e.sahne;
            syncReply(l);
            if (t0Ref.current !== null) metric('ilk sahne geldi', performance.now() - t0Ref.current);
            runPlayer(l);
          } else {
            l.scenes[e.index] = e.sahne;
            syncReply(l);
            wakeLive(l);
          }
          break;
        }
        case 'scene_update': {
          const l = liveRef.current;
          if (mine && l?.id === e.replyId && l.scenes[e.index]) {
            l.scenes[e.index] = { ...l.scenes[e.index], gorsel: { ...l.scenes[e.index].gorsel, foto: e.foto } };
            syncReply(l);
          }
          break;
        }
        case 'scene_end': {
          const l = liveRef.current;
          if (mine && l?.id === e.replyId) { l.ended = true; wakeLive(l); }
          break;
        }
        case 'reply': {
          setMessages(m => [...m, e.message]);
          const r = e.message.reply;
          if (!r) break;
          setModel(brainLabel(r)); // cevap başına rozet
          console.info(`[beyin] ${r.router ?? '?'} → ${r.model ?? '?'}`);
          if (!mine) break;
          const l = liveRef.current;
          if (l && l.id === r.id) {
            // Akış zaten çalıyor: son hali (detay, geç gelen görseller) yerine koy.
            l.scenes = r.sahneler.slice();
            l.base = r;
            l.ended = true;
            syncReply(l);
            wakeLive(l);
          } else play(r);
          break;
        }
        case 'error': {
          if (!mine) break;
          openingRef.current = null;
          const l = liveRef.current;
          if (l) { l.ended = true; wakeLive(l); }
          setPreCaption(''); setCore('idle'); setTelemetry(t => [...t, 'hata: ' + e.error]);
          // Önceden yalnızca telemetriye yazılıyordu: kullanıcı "Jarvis cevap vermiyor" sanıyordu
          flash(e.error, 9000);
          break;
        }
        case 'handoff':
          if (e.toClient === clientId) setHandoff({ kind: 'in', from: e.from, to: e.to });
          else { stopPlayback(); setHandoff({ kind: 'out', from: e.from, to: e.to }); }
          setTimeout(() => setHandoff(null), 2200);
          break;
        case 'attention':
          if (wstateRef.current !== 'sleep') break;
          setWstate('attention');
          fetchHealth();
          // Emniyet: dinleyiciden haber gelmezse uykuya dön
          seqTimers.current.push(preciseTimeout(() => wstateRef.current === 'attention' && setWstate('sleep'), e.ms + 8000));
          break;
        case 'attention_end':
          if (wstateRef.current === 'attention') setWstate('sleep');
          break;
        case 'wake': runWake(e); break;
        case 'sleep': if (!e.hedef || e.hedef === device) enterSleep(!!e.karanlik); break;
        case 'guc-durum': if (e.kaynak === device) gucDurumGeldi(e); break;
        case 'atolye': atolyeOlayi(e); break;
        case 'atolye-moduller': setModuller(e.moduller); break;
        case 'ultron-nobet':
          // Göz açıksa Ultron söyler ve hedefe kilitlenir; kapalıysa nöbeti kuran cihazda Jarvis haber verir
          if (ultronRef.current?.mod === 'goz' && gozNobetGirdi.current) gozNobetGirdi.current(e);
          else if (!e.konusan || e.konusan === device) { flash(e.jarvis); void speakLine(e.jarvis); }
          break;
        case 'gundem': {
          const benim = e.konusan === device;
          // atlanabilir: anlatım cümlesi, sırası geldiğinde daha yenisi beklemedeyse söylenmez (ses görüntünün gerisinde kalmasın)
          const soyle = (m?: string, atlanabilir = false) => {
            if (!benim || !m) return;
            const no = ++anlatimNo.current;
            sesKuyrugu.current = sesKuyrugu.current.then(() => (atlanabilir && no < anlatimNo.current ? undefined : speakLine(m)));
          };
          if (benim && e.onyukle && voiceSel) for (const c of e.onyukle) voice.preload(c, voiceSel, undefined, undefined, true);
          setGundem(g => {
            const d: GundemDurum = g ?? { adim: e.adim, kartlar: [], mod: e.mod };
            return {
              ...d, adim: e.adim === 'anlatim' ? d.adim : e.adim, yol: e.yol ?? d.yol, mod: e.mod ?? d.mod,
              metin: e.adim === 'kart' ? d.metin : e.adim === 'bitti' ? 'bitti' : e.metin ?? d.metin,
              basliklar: e.basliklar ?? d.basliklar,
              kartlar: e.kart ? [...d.kartlar, e.kart] : e.adim === 'basladi' ? [] : d.kartlar,
              ozet: e.ozet ?? (e.adim === 'basladi' ? undefined : d.ozet),
            };
          });
          if (e.adim === 'anlatim') soyle(e.metin, true);
          if (e.adim === 'kart') soyle(e.kart?.sesli_ozet);
          if (e.adim === 'bitti') soyle(e.ozet);
          if (e.adim === 'giris-gerekli' || e.adim === 'hata') soyle(e.metin);
          break;
        }
        case 'ekran-dogrula':
          if (e.konusan === device && e.durum === 'bitti' && e.ozet) void speakLine(e.ozet);
          if (e.konusan === device && e.durum === 'hata' && e.ozet) void speakLine(`Ekranı inceleyemedim efendim. ${e.ozet}`);
          break;
        case 'settings':
          setWake(e.wake);
          if (e.ui) setUi(e.ui);
          setMode(e.photoMode);
          setVoiceSel(e.voice);
          setSfxOn(e.sfx);
          voice.sfx = e.sfx;
          // Yeni ses bir SONRAKİ cevaptan geçerli (oynatıcı her cevabın başında sabitler).
          voice.serverTts = e.voice.model !== 'browser' && !mock;
          break;
        case 'dashboard': setDash(e.data); setDashTried(true); break;
        case 'cleared': setMessages([]); setReply(null); setSceneIdx(-1); break;
        // Jarvis'in yasam_izi_tara aracı: taramayı ekranda başlat (adımları cevabın sahneleri ilerletir)
        case 'lab_cmd': if (mine && handsRef.current) setSpaceCmd(c => ({ cmd: e.cmd as SpaceCmd, n: (c?.n ?? 0) + 1 })); break;
        // Jarvis'in gokyuzu aracı: modu aç, animasyonu yeniden oynat ya da yıldızı vurgula
        case 'gok_cmd': if (mine) { if (e.cmd.tip === 'tara' && !gokRef.current) setGok(true); else setGokCmd(c => ({ cmd: e.cmd as GokCmd, n: (c?.n ?? 0) + 1 })); } break;
      }
    }, setConnected);
  }, [device, play, playOpening, runPlayer, mock]);

  // ---- Pano ----
  const loadDashboard = useCallback(() => {
    getDashboard()
      .then(setDash)
      .catch(() => { /* paneller "veri alınamadı" der */ })
      .finally(() => setDashTried(true));
  }, []);
  useEffect(loadDashboard, [loadDashboard]);

  // Sekme arka plandayken (ya da pencere başka bir pencerenin altındayken) Chrome animasyon zaman çizelgesini
  // durduruyor: giriş animasyonları %60 opaklıkta donup kalıyordu ("detaylı özeti aç" ve çipler soluk görünüyordu).
  // Sayfa görünür olunca yarıda kalan sonlu animasyonları bitir ve kaçırılmış olabilecek pano güncellemesini al.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      for (const a of document.getAnimations()) {
        const end = a.effect?.getComputedTiming().endTime;
        if (a.playState === 'running' && typeof end === 'number' && Number.isFinite(end)) a.finish();
      }
      loadDashboard();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadDashboard]);

  // İlk sesin ne zaman çalmaya başladığı (istemci ölçümü sunucu loguna da gider) ve yedeğe düşme bildirimi
  useEffect(() => {
    voice.onPlay = () => {
      if (t0Ref.current === null) return;
      const ms = performance.now() - t0Ref.current;
      t0Ref.current = null;
      console.info(`[zaman] ilk ses çalmaya başladı · ${Math.round(ms)} ms`);
      metric('ilk ses çalmaya başladı', ms);
    };
    voice.onFallback = reason => flash(`Ses alınamadı (${reason}). Başka sese geçilmedi.`);
  }, []);

  // ---- Gönderme ----
  const submit = async (text: string, image?: string) => {
    const t = text.trim();
    if (!t && !image) return;
    if (!image && EL_CLOSE.test(t)) { setInput(''); setInterim(''); setCore('idle'); closeHands(); return; }
    if (!image && EL_OPEN.test(t)) { voice.unlock(); setInput(''); setInterim(''); setCore('idle'); setHands(h => h ?? 'kamera'); return; }
    // Uzaktan güç (açıksa, her cihazdan ve her yoldan: Konuş düğmesi, yazı): "bilgisayarı kapat / aç" modele gitmez
    if (!image && wakeRef.current?.uzaktanGuc?.acik) {
      const g = gucKomutu(t);
      if (g) { voice.unlock(); setInput(''); setInterim(''); setCore('idle'); void gucKomutuUygula(g); return; }
    }
    // Kod Atölyesi (gerçek): onay bekleyen modüle cevap ("onayla" / "iptal"), çalışırken "durdur"
    const at = canliRef.current;
    if (!image && at && !atolyeBitti(at.olaylar)) {
      const k = at.olaylar.at(-1)?.adim === 'onay' ? onayKarari(t) : atolyeDurdurKomutu(t) ? 'iptal' : null;
      if (k) { voice.unlock(); setInput(''); setInterim(''); setCore('idle'); void atolyeKarar(k); return; }
    }
    // "Jarvis kendine şu özelliği ekle": gerçekten kodlar, test eder, onayla eklenir (Shift+Y / ?atolye=1: çekim animasyonu)
    if (!image && (ozellikEkleKomutu(t) || dedektorKurKomutu(t))) {
      voice.unlock(); setInput(''); setInterim(''); setCore('idle');
      void canliBaslat(t);
      return;
    }
    // Yalan Avcısı ("X'te yayılan yalanları bul"): modele gitmez
    if (!image && viralKomutu(t)) {
      voice.unlock(); setInput(''); setInterim(''); setCore('idle');
      setGundem({ adim: 'basladi', metin: 'başlıyor…', kartlar: [], mod: 'viral' });
      void speakLine("X'te yayılan yalanları arıyorum efendim.");
      postGundem('basla', device, 'viral').then(r => { if (!r.ok) { setGundem(null); void speakLine(`Yalan avı başlamadı efendim: ${r.error}`); } });
      return;
    }
    // Gündem Dedektifi ("Twitter'da gündemde ne var, hangisi doğru bak"): modele gitmez
    if (!image && gundemKomutu(t)) {
      voice.unlock(); setInput(''); setInterim(''); setCore('idle');
      setGundem({ adim: 'basladi', metin: 'başlıyor…', kartlar: [] });
      void speakLine("Twitter'da gündeme bakıyorum efendim.");
      postGundem('basla', device).then(r => { if (!r.ok) { setGundem(null); void speakLine(`Gündem Dedektifi başlamadı efendim: ${r.error}`); } });
      return;
    }
    // Ekran doğrulama ("ekrandaki haberler doğru mu?"): modele gitmez; sonucu sunucu olayıyla gelir ve söylenir
    if (!image && ekranKomutu(t)) {
      voice.unlock(); setInput(''); setInterim(''); setCore('idle');
      void speakLine('Ekrana bakıyorum efendim.');
      postEkranDogrula(device).then(r => { if (!r.ok) void speakLine(`Ekranı inceleyemedim efendim: ${r.error}`); });
      return;
    }
    // Müzik (Spotify oynatıcısı açıkken, modele gitmeden): "müziği kapat/durdur", "müziğe devam"
    if (!image && muzikRef.current) {
      const m = t.toLocaleLowerCase('tr');
      if (/(müzi[ğk]i|şarkıyı|spotify'?ı)\s*(kapat|durdur|kes|sustur)/.test(m)) { setInput(''); setInterim(''); setCore('idle'); setMuzik(null); return; }
      if (/(müziğe|şarkıya)\s*devam|devam ettir/.test(m)) { voice.unlock(); setInput(''); setInterim(''); setCore('idle'); muzikRef.current.devam(); return; }
    }
    // Kitap sohbeti: "Tutunamayanlar hakkında sohbet edelim", "okuduğum kitap hakkında konuşalım", "sohbeti bitir"
    const sk = !image ? matchBookChat(t) : null;
    let sohbetIlk = false;
    if (sk?.tip === 'bitir' && sohbetRef.current) {
      setInput(''); setInterim(''); sohbetRef.current = null; setKitapSohbeti(null);
      speakLine('Güzel sohbetti efendim. Kitabın tadını çıkarın.');
      return;
    }
    if (sk?.tip === 'basla') {
      voice.unlock(); setInput(''); setInterim('');
      const list = (await getLibrary().catch(() => null))?.kitaplar ?? [];
      // Adı söylendiyse o kitap; yoksa açık kitap; yoksa en son üzerinde çalışılan "okunuyor" kitap
      const sonAt = (b: Kitap) => b.kayitlar?.at(-1)?.at ?? '';
      const b = sk.kitap ? kitapBul(list, sk.kitap) : openBook.current ?? [...list].filter(x => x.ad && x.durum === 'okunuyor').sort((x, y) => sonAt(y).localeCompare(sonAt(x)))[0] ?? null;
      if (!b?.ad) { speakLine(sk.kitap ? `${sk.kitap} kitaplığınızda yok efendim. Önce ekleyeyim mi?` : 'Hangi kitap hakkında konuşalım efendim?'); return; }
      sohbetRef.current = { id: b.id, ad: b.ad, at: simdi() };
      setKitapSohbeti({ id: b.id, ad: b.ad });
      sohbetIlk = true;
    }
    // 20 dakika sessizlik: kitap sohbeti kendiliğinden biter
    if (sohbetRef.current && !sohbetIlk && simdi() - sohbetRef.current.at > 20 * 60_000) { sohbetRef.current = null; setKitapSohbeti(null); }
    // Ultron Paketi: Savaş Modu / Ultron'un Gözü / Jarvis'i geri getir (modele gitmez). Göz açıkken sözler Ultron'a gider.
    const uk = !image ? ultronKomutu(t, ultronRef.current?.mod ?? null) : null;
    if (uk) {
      voice.unlock(); voice.stop(); setInput(''); setInterim(''); setCore('idle');
      setUltron(uk.tip === 'kapat' ? null : uk.tip === 'savas' ? { mod: 'savas' } : { mod: 'goz', komutla: true });
      return;
    }
    if (!image && ultronRef.current?.mod === 'goz' && gozGirdi.current) { setInput(''); setInterim(''); setCore('idle'); gozGirdi.current(t); return; }
    // Gece Gökyüzü: aç / yeniden tara / simülasyon (modele gitmez). Diğer gökyüzü soruları gokyuzu aracıyla modele gider.
    if (!image && (GOK_AC.test(t) || (gokRef.current && GOK_SIM.test(t)))) {
      voice.unlock(); setInput(''); setInterim('');
      if (GOK_SIM.test(t)) { setGok(true); gokKomut({ tip: 'simulasyon' }); speakLine('Gökyüzünü konumunuza ve saate göre çiziyorum efendim. Bu bir simülasyon.'); return; }
      if (gokRef.current) { gokKomut({ tip: 'tara' }); speakLine('Gökyüzünü yeniden tarıyorum efendim.'); }
      else { setGok(true); speakLine('Gece gökyüzü modu açık efendim. Bir fotoğraf seçin ya da çekin.'); }
      return;
    }
    if (!image && sahneAcKomutu(t)) { voice.unlock(); voice.stop(); setInput(''); setInterim(''); setSahne(true); return; }
    // Toplantı Odası: aç / tartışın / bitir / dur (modele gitmez). Karar sorularını sunucu tanır.
    const tk = !image ? toplantiKomutu(t, !!toplantiRef.current) : null;
    if (tk) {
      voice.unlock(); setInput(''); setInterim('');
      if (tk.tip === 'ac') { setToplanti({ canli: true }); toplantiBaslat({ mod: 'canli' }).catch(e => flash(e.message)); }
      else if (tk.tip === 'tartis') { setToplanti({ canli: false }); toplantiBaslat({ mod: 'tartisma', konu: tk.konu }).catch(e => flash(e.message)); }
      else if (tk.tip === 'bitir') toplantiBitir().catch(e => flash(e.message));
      else { voice.stop(); void toplantiKes(null); }
      return;
    }
    if (!image && KITAPLIGIM_AC.test(t)) { voice.unlock(); setInput(''); setInterim(''); setKitapligim(true); return; }
    // Kitaplık taraması El Kontrolü'nün kamerasıyla yapılır (kapalıysa açılır)
    if (!image && KITAPLIK_TARA.test(t)) {
      voice.unlock(); setInput(''); setInterim('');
      setHands(h => h ?? (KITAPLIK_DEMO ? 'demo' : 'kamera'));
      setScanSig(n => n + 1);
      speakLine('Kitaplığınızı tarıyorum efendim.');
      return;
    }
    // Haber modu: "haber modunu aç", "günümü özetle" ve "… hakkında haber getir" her yerden; diğerleri haber modundayken (modele gitmez)
    const nc = !image ? matchNewsCommand(t) : null;
    // Haber merkezi komutları (yayın, son dakika, manşetler, dünyada bugün, basın özeti, dünya basını) da her yerden; haber modu açılır
    const herYerden = ['haber', 'sabah', 'ara', 'yayin', 'sonDakika', 'mansetler', 'dunyaBugun', 'basin', 'dunya'];
    if (nc && (herYerden.includes(nc.tip) || (handsRef.current && elMod.current === 'haber'))) {
      setInput(''); setInterim(''); setCore('idle');
      runNewsCmd(nc);
      return;
    }
    // Zincir: "Dünya'yı Mars'ın yerine koy, sonra yaşam izi tara" (uzay modundayken; komutlar sırayla)
    const zincir = !image && handsRef.current && elMod.current === 'uzay' ? matchSpaceChain(t) : null;
    if (zincir) {
      setInput(''); setInterim(''); setCore('idle');
      runSpaceCmd(zincir[0], zincir);
      return;
    }
    // Uzay modu komutları: "uzay modunu aç" her yerden; diğerleri El Kontrolü uzay modundayken (modele gitmez, anında)
    const sc = !image ? matchSpaceCommand(t) : null;
    if (sc && (sc.tip === 'mod' || sc.tip === 'lab' || sc.tip === 'gosteri' || sc.tip === 'ekstra' || (handsRef.current && elMod.current === 'uzay'))) {
      setInput(''); setInterim(''); setCore('idle');
      runSpaceCmd(sc);
      return;
    }
    // Gezegen dönüştür (yalnızca El Kontrolü açıkken; modele gitmez, anında)
    const gm = !image && handsRef.current ? GEZEGEN_KOMUT.exec(t) : null;
    if (gm) {
      setInput(''); setInterim(''); setCore('idle');
      setPlanetCmd(c => ({ tur: GEZEGEN_ADI[gm[1].toLocaleLowerCase('tr')], n: (c?.n ?? 0) + 1 }));
      return;
    }
    // Açık kitap (El Kontrolü ya da Kitaplığım): "okundu listesine ekle", "120. sayfadayım", "şu alıntıyı ekle: …",
    // "not al: …", "bu kitabın adı …", "bunu özetle". Modele gitmez; El Kontrolü'nde kalem yazar, Jarvis kısa onay verir.
    const kk = !image && openBook.current ? matchBookCommand(t) : null;
    if (kk && openBook.current) {
      voice.unlock(); setInput(''); setInterim('');
      const b = openBook.current;
      if (kk.tip === 'ozetle') { readBook(b); return; }
      if (kk.tip === 'ad') {
        patchBook(b.id, { ad: kk.ad }).then(() => speakLine(onayCumlesi(kk, null))).catch(e => flash(`Kitap adlandırılamadı: ${e.message}`));
        return;
      }
      setKalemKaydi(c => ({ kayit: kk, n: (c?.n ?? 0) + 1, id: b.id }));
      const istek = kk.tip === 'not' || kk.tip === 'alinti' ? addNote(b.id, kk.metin, kk.tip)
        : kk.tip === 'durum' ? patchBook(b.id, { durum: kk.durum })
          : patchBook(b.id, { sayfa: kk.sayfa, ...(kk.toplam ? { toplamSayfa: kk.toplam } : {}), ...(b.durum === 'okunacak' ? { durum: 'okunuyor' as const } : {}) });
      istek.then(r => { if (openBook.current?.id === r.kitap.id) openBook.current = r.kitap; speakLine(onayCumlesi(kk, b.ad)); })
        .catch(e => flash(`Kaydedilemedi: ${e.message}`));
      return;
    }
    // Kod Atölyesi'nin eklediği modüller (modele gitmez): "… modülünü kaldır" ve modül komutları
    if (!image && modullerRef.current.length) {
      const kaldir = modulKaldirKomutu(modullerRef.current, t);
      if (kaldir) {
        voice.unlock(); setInput(''); setInterim(''); setCore('idle');
        kaldirModul(kaldir.ad).then(ok => {
          if (ok) setModuller(m => m.filter(x => x.ad !== kaldir.ad));
          void speakLine(ok ? `${kaldir.baslik} modülünü kaldırdım efendim.` : 'Modülü kaldıramadım efendim.');
        });
        return;
      }
      const mod = modulEslestir(modullerRef.current, t);
      if (mod) {
        voice.unlock(); stopPlayback(); setInput(''); setInterim(''); setCore('thinking');
        calistirModul(mod.ad, t).then(r => {
          if (!r.ok || !r.yanit) { setCore('idle'); void speakLine(`${mod.baslik} modülü bir hata verdi efendim.`); return; }
          if (r.yanit.kart) {
            const n = Date.now();
            setModulKarti({ n, ...r.yanit.kart, modul: mod.baslik });
            setTimeout(() => setModulKarti(k => (k?.n === n ? null : k)), 15_000);
          }
          void speakLine(r.yanit.soz);
        }).catch(() => { setCore('idle'); void speakLine(`${mod.baslik} modülüne ulaşamadım efendim.`); });
        return;
      }
    }
    voice.unlock(); // kullanıcı hareketi içinde sesi aç
    stopPlayback();
    setVideo(null); // yeni soru: açık video kapanır
    muzikRef.current?.durdur(); // Jarvis konuşurken müzik durur (oynatıcıdan devam ettirilebilir)
    setInput('');
    setInterim('');
    setTelemetry([]);
    setCore('thinking');
    setSceneIdx(-1);
    t0Ref.current = performance.now();
    try {
      // Uzay Laboratuvarı açıksa ekrandaki durum da gider ("neden dondu?" gibi sorular için)
      const ks = sohbetRef.current;
      if (ks) ks.at = simdi();
      await sendChat(t, device, image, handsRef.current && elMod.current === 'uzay' ? labContext() : null, ks ? { id: ks.id, ilk: sohbetIlk } : null, gokRef.current ? gokContext() : null);
    } catch (e: any) {
      setCore('idle');
      setTelemetry(['hata: ' + e.message]);
    }
  };

  // Web Speech API yalnızca yedek (iPhone'da güvenilir değil).
  const startWebSpeech = () => {
    const rec = createRecognizer({
      onInterim: setInterim,
      onFinal: t => submit(t),
      onEnd: () => setCore(c => (c === 'listening' ? 'idle' : c)),
      onError: m => { setTelemetry([`mikrofon: ${m}`]); setCore('idle'); },
    });
    if (!rec) { setCore('idle'); flash('Bu tarayıcıda ses tanıma yok, yazarak sorabilirsiniz.'); return; }
    recRef.current = rec;
    setInterim('');
    setCore('listening');
    rec.start();
  };

  // Asıl yol: mikrofon kaydı → beynin ses tanıma modeliyle yazıya çevirme. Konuşma bitince (sessizlik) kendiliğinden durur.
  /** Uzay komutunu çalıştır: El Kontrolü kapalıysa ve komut "uzay modunu aç" ise uzay modunda açılır */
  const runSpaceCmd = (cmd: SpaceCmd, zincir?: SpaceCmd[]) => {
    voice.unlock();
    if (!handsRef.current) {
      if ((cmd.tip === 'mod' || cmd.tip === 'lab') && !cmd.ac) return;
      setStartUzay(true);
      setHands(EL_PARAM === 'demo' ? 'demo' : 'kamera');
    }
    setSpaceCmd(c => ({ cmd, n: (c?.n ?? 0) + 1, zincir }));
  };

  /** Haber komutunu çalıştır: El Kontrolü kapalıysa haber modunda açılır */
  const runNewsCmd = (cmd: HaberCmd) => {
    voice.unlock();
    if (!handsRef.current) {
      if (cmd.tip === 'haber' && !cmd.ac) return;
      setStartHaber(true); setStartUzay(false);
      setHands(EL_PARAM === 'demo' ? 'demo' : 'kamera');
    }
    setNewsCmd(c => ({ cmd, n: (c?.n ?? 0) + 1 }));
  };

  /**
   * Uzay modunda mikrofon: Chrome'un konuşma tanıması ara sonuçlarıyla. Komut cümle biterken yakalanır (STT'yi
   * beklemez); komut değilse cümle bitince normal Jarvis'e gider. Desteklenmiyorsa her zamanki yol.
   */
  const startSpaceListen = () => {
    let handled = false;
    let wait: ReturnType<typeof setTimeout> | null = null;
    const fire = (c: SpaceCmd, zincir?: SpaceCmd[]) => { handled = true; if (wait) clearTimeout(wait); rec?.stop(); setInterim(''); setCore('idle'); runSpaceCmd(c, zincir); };
    const rec = createRecognizer({
      // Ara sonuçta komut yakalanınca 450 ms beklenir: cümle "…, sonra …" diye sürerse zincir olarak çalışır
      onInterim: t => {
        setInterim(t);
        if (handled) return;
        if (wait) { clearTimeout(wait); wait = null; }
        // Haber modunda haber komutları
        if (elMod.current === 'haber') {
          const nc = matchNewsCommand(t);
          if (nc) wait = setTimeout(() => { handled = true; rec?.stop(); setInterim(''); setCore('idle'); runNewsCmd(nc); }, 450);
          return;
        }
        const z = matchSpaceChain(t);
        if (z) { wait = setTimeout(() => fire(z[0], z), 450); return; }
        // Cümlede "sonra" geçiyorsa ama henüz tam bir zincir değilse: devamını (ya da son sonucu) bekle
        if (/(^|\s)(sonra|ardından|ardindan)(\s|$)/i.test(t)) return;
        const c = matchSpaceCommand(t);
        if (c) wait = setTimeout(() => fire(c), 450);
      },
      onFinal: t => {
        if (handled) return;
        if (wait) { clearTimeout(wait); wait = null; }
        submit(t);
      },
      onEnd: () => setCore(c => (c === 'listening' ? 'idle' : c)),
      onError: m => { setTelemetry([`mikrofon: ${m}`]); setCore('idle'); },
    });
    if (!rec) return false;
    recRef.current = rec;
    setInterim('');
    setCore('listening');
    rec.start();
    return true;
  };

  const toggleMic = async () => {
    voice.unlock();
    if (core === 'listening') { recRef.current?.stop(); return; }
    if (handsRef.current && elMod.current !== 'buyu' && speechRecognitionSupported()) {
      stopPlayback();
      if (startSpaceListen()) return;
    }
    stopPlayback();
    setVideo(null); // mikrofon videonun sesini duymasın
    muzikRef.current?.durdur(); // mikrofon müziği duymasın
    // Beyin ses tanıma sunmuyorsa (Claude, OpenRouter, demo) kayıt sunucuya gitmez: tarayıcının ses tanıması
    if (!recorderSupported() || !serverStt) return startWebSpeech();
    setInterim('');
    setCore('listening');
    // Hazır komutlar (uzaktan güç): kayıt sürerken tarayıcının ses tanıması "bilgisayarımı kapat/aç"ı duyar duymaz
    // uygular; sunucudaki yazıya çevirme (~2 sn) beklenmez. Tanıma yoksa ya da eşleşmezse normal yol devam eder.
    let hizli: 'ac' | 'kapat' | null = null;
    const hizliKontrol = (t: string) => {
        const g = gucKomutu(t);
        if (!g || hizli) return;
        hizli = g;
        console.info(`[guc] hızlı algı: "${t}" → ${g}`);
        try { hizliTanima?.stop(); } catch { /* */ }
        recRef.current?.stop();
        setInterim('');
        setCore('idle');
        void gucKomutuUygula(g);
    };
    const hizliTanima = wakeRef.current?.uzaktanGuc?.acik ? createRecognizer({ onInterim: hizliKontrol, onFinal: hizliKontrol, onEnd: () => {}, onError: () => {} }) : null;
    try { hizliTanima?.start(); } catch { /* başka tanıma sürüyor */ }
    // Erken yazıya çevirme: konuşma 0,5 sn susunca o ana kadarki kayıt hemen sunucuya gider (tam sessizlik 1,4 sn
    // beklenmez). Kayıt bitince yeni konuşma olmadıysa bu sonuç kullanılır; güç komutuysa kayıt beklenmeden uygulanır.
    let erken: { p: Promise<string>; t0: number } | null = null;
    const kayitT0 = performance.now();
    try {
      // Dokunuşla açılan ses bağlamını kullan (unlock onu sürdürüyor): ayrı açılan bağlam telefonda askıda doğup
      // sessizlik algısını kör ediyordu, kayıt her seferinde 6 sn sürüyordu
      recRef.current = await startRecording({
        ctx: voice.context ?? undefined,
        onSessizlik: parca => {
          const p = stt(parca);
          const bu = { p, t0: performance.now() };
          erken = bu;
          p.then(t => {
            if (erken !== bu || hizli || !wakeRef.current?.uzaktanGuc?.acik) return;
            const g = gucKomutu(t);
            if (!g) return;
            metric('güç komutu (erken yazı)', performance.now() - bu.t0, `"${t.slice(0, 40)}"`);
            hizliKontrol(t);
          }).catch(() => {});
        },
        onStop: async (blob, bilgi) => {
          recRef.current = null;
          try { hizliTanima?.stop(); } catch { /* */ }
          if (hizli) return; // komut zaten uygulandı
          if (!blob) {
            setCore(c => (c === 'listening' ? 'idle' : c));
            // Önceden sessizce boşa dönüyordu ("mikrofon açık ama dinlemiyor"): kayıt kendiliğinden bittiyse nedenini söyle
            if (bilgi?.kendiliginden) flash(bilgi.tepe < SESSIZ
              ? 'Sizi duyamadım efendim: mikrofondan hiç ses gelmiyor. Bilgisayarın ses ayarlarında doğru mikrofonun seçili ve açık olduğunu kontrol edin.'
              : 'Sizi duyamadım efendim: mikrofon sesi çok düşük geliyor. Mikrofona yakın konuşun ya da bilgisayarın ses ayarlarından giriş seviyesini artırın.', 7000);
            return;
          }
          setInterim('anlıyorum…');
          try {
            const e = bilgi?.erkenGecerli ? erken : null;
            const tStop = performance.now();
            const text = e ? await e.p.catch(() => stt(blob)) : await stt(blob);
            metric('ses → yazı', performance.now() - tStop, `${e ? 'erken kayıt' : 'tam kayıt'} · kayıt ${Math.round(tStop - kayitT0)} ms`);
            if (hizli) return;
            setInterim('');
            if (text) submit(text);
            else { setCore('idle'); flash('Sizi duyamadım efendim.'); }
          } catch (err: any) {
            setInterim('');
            setCore('idle');
            flash(`Ses yazıya çevrilemedi: ${err.message}`);
          }
        },
      });
    } catch {
      // Mikrofon izni yok ya da kayıt başlamadı: Web Speech yedeğini dene.
      setCore('idle');
      startWebSpeech();
    }
  };

  /** Modele gitmeden tek bir cümleyi seçili sesle söyle (altyazıyla). delay: önce çalan efekt sesi bitsin. */
  /** Hazır cümleyi seçili sesle söyle. Söz cümle bitince (ya da başka bir ses onu kesince) çözülür. */
  const speakLine = (text: string, delay = 0): Promise<void> => {
    if (!voiceSel) return Promise.resolve();
    const my = ++playToken.current;
    setSceneIdx(-1);
    setPreCaption(text);
    setCore('speaking');
    voice.rate = voiceSel.speed;
    voice.beginReply();
    return new Promise<void>(resolve => {
      // Ses hiç başlamazsa da takılı kalmasın
      const guard = setTimeout(resolve, delay + 4000 + text.length * 120);
      setTimeout(() => {
        if (playToken.current !== my) { clearTimeout(guard); resolve(); return; }
        voice.speak(text, voiceSel).then(() => {
          clearTimeout(guard);
          resolve();
          if (playToken.current !== my) return;
          setPreCaption('');
          setCore('idle');
        }, () => { clearTimeout(guard); resolve(); });
      }, delay);
    });
  };

  // ---- Kod Atölyesi (gerçek): sunucu kodlar, ekran canlı gösterir, onayla eklenir
  const atolyeBitti = (o: AtolyeOlay[]) => ['etkin', 'iptal', 'hata', 'vazgecti'].includes(o.at(-1)?.adim ?? '');
  const atolyeYenile = () => getAtolyeDurum().then(s => {
    if (!s.id) return;
    setCanli(a => ({ n: a && (a.id === s.id || a.id === 'yerel') ? a.n : Date.now(), id: s.id!, olaylar: s.olaylar, ctx: a?.ctx ?? null }));
  }).catch(() => {});
  const atolyeOlayi = (e: AtolyeOlay) => {
    if (e.adim === 'etkin' && Array.isArray(e.moduller)) setModuller(e.moduller as ModulBilgisi[]);
    setCanli(a => {
      if (!a || a.id !== e.id) {
        // Yeni oturum: yerel açılış panelini devral; başka bir oturumun ortasına bağlandıysak hepsini çek
        if (e.sira === 0) return { n: a?.id === 'yerel' ? a.n : Date.now(), id: e.id, olaylar: [e], ctx: a?.ctx ?? null };
        void atolyeYenile();
        return a;
      }
      if (e.sira < a.olaylar.length) return a;
      if (e.sira > a.olaylar.length) { void atolyeYenile(); return a; }
      return { ...a, olaylar: [...a.olaylar, e] };
    });
  };
  const canliBaslat = async (istek: string) => {
    const a = canliRef.current;
    if (a && !atolyeBitti(a.olaylar)) {
      void speakLine(a.olaylar.at(-1)?.adim === 'onay' ? 'Önceki modül onayınızı bekliyor efendim.' : 'Şu an başka bir özelliği kodluyorum efendim.');
      return;
    }
    const ctx = await voice.hazirla().catch(() => null); // klavye sesi (sesli komutta kullanıcı hareketi yok)
    setModulRozeti(null);
    setCanli({ n: Date.now(), id: 'yerel', olaylar: [], ctx });
    void speakLine('Hemen kodluyorum efendim.');
    const r = await postAtolye(istek, device);
    if (!r.ok) {
      setCanli(x => (x?.id === 'yerel' ? null : x));
      void speakLine(`Kod Atölyesi başlamadı efendim. ${r.error ?? ''}`);
    }
  };
  const atolyeKarar = async (k: 'onayla' | 'iptal') => {
    const r = await postAtolyeOnay(k);
    if (!r.ok) void speakLine(`${r.error ?? 'Olmadı'} efendim.`);
  };
  // Oynatıcının sözleri: yalnızca komutu veren cihaz söyler, sırayla
  const atolyeSoz = (m: string) => {
    if (canliRef.current?.olaylar[0]?.konusan !== device) return;
    atolyeSes.current = atolyeSes.current.then(() => speakLine(m));
  };
  const atolyeKapandi = (d: Oynatici) => {
    setCanli(null);
    if (d.asama !== 'etkin') return;
    const n = Date.now();
    setModulRozeti({ n, baslik: d.baslik, ornek: d.ornekler[0] });
    setTimeout(() => setModulRozeti(r => (r?.n === n ? null : r)), 4500);
  };

  // ---- Kod Atölyesi (MOCK): holografik editör animasyonu → bitince "YENİ" rozeti ve "Dedektör hazır efendim."
  const kodAtolyesiBaslat = async () => {
    if (kodAtolyesiRef.current) return;
    kodAtolyesiRef.current = true;
    const ctx = await voice.hazirla().catch(() => null); // klavye sesi için (sesli komutta kullanıcı hareketi yok)
    setYeniRozet(0);
    setKodAtolyesi({ n: Date.now(), ctx });
    void speakLine(KOD_ATOLYESI.baslangicSozu);
  };
  const kodAtolyesiBitti = () => {
    kodAtolyesiRef.current = false;
    setKodAtolyesi(null);
    const n = Date.now();
    setYeniRozet(n);
    setTimeout(() => setYeniRozet(v => (v === n ? 0 : v)), KOD_ATOLYESI.rozetMs);
    void speakLine(KOD_ATOLYESI.bitisSozu);
  };
  // Cümlelerin sesi açılışta hazırlansın (beklemeden çalsın); ?atolye=1 ise ses hazır olunca başla
  const kodAtolyesiParam = useRef(KOD_ATOLYESI_PARAM);
  useEffect(() => {
    if (!voiceSel) return;
    for (const c of [KOD_ATOLYESI.baslangicSozu, KOD_ATOLYESI.bitisSozu]) voice.preload(c, voiceSel, undefined, undefined, true);
    if (kodAtolyesiParam.current) { kodAtolyesiParam.current = false; setTimeout(() => void kodAtolyesiBaslat(), 900); }
  }, [voiceSel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Takipteki haberde gelişme: bant çıkınca Jarvis söyler
  const gelismeN = gelisme?.n ?? 0;
  useEffect(() => { if (gelisme) void speakLine(gelisme.soz); }, [gelismeN]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (bekciSoz) void speakLine(bekciSoz.metin); }, [bekciSoz?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Yüz kilidi: seçili sesle tek cümle. Sesi sunucuda önceden hazır (server/src/scripted.ts YUZ_KILIDI ile aynı metin).
   *  En fazla dakikada bir; Jarvis başka bir şey anlatıyorsa araya girmez. */
  const faceGreetAt = useRef(0);
  const onFaceLock = () => {
    const now = Date.now();
    if (now - faceGreetAt.current < 60_000 || coreRef.current !== 'idle' || !voiceSel) return;
    faceGreetAt.current = now;
    // Kilit sesinin (iki bip) bitmesini bekle, sonra konuş
    speakLine('Yüz tanındı. Hoş geldiniz efendim, tam yetki verildi.', 350);
  };

  /** Kitap açıkken 👍 ya da "bunu özetle": özeti seçili sesle oku */
  const readBook = (k: Kitap) => {
    if (k.ozet) speakLine(k.ozet);
    else speakLine(k.ad ? `${k.ad} için henüz bir özetim yok efendim.` : 'Bu kitabın adını bilmiyorum efendim.');
  };
  /** El Kontrolü kapandı: bir sonraki açılış büyü modunda, bekleyen uzay komutu yok */
  const closeHands = () => { setHands(null); setSpaceCmd(null); setNewsCmd(null); setStartUzay(false); setStartHaber(false); elMod.current = 'buyu'; };

  /** El Kontrolü modu değişti. Uzaya geçince Jarvis'in bütün uzay cümleleri önceden yüklenir (komutta ses beklemez). */
  const onElMod = (m: 'buyu' | 'uzay' | 'haber') => {
    elMod.current = m;
    if (m === 'uzay' && voiceSel) for (const line of tumCumleler()) voice.preload(line, voiceSel, undefined, undefined, true);
  };

  const onScanDone = (r: { bulunan: number; belirsiz: number; tamamlanan?: number; tahmini?: number; hata?: string }) => {
    if (r.hata) speakLine('Kitaplığı tarayamadım efendim. Ayrıntı ekranda.');
    else speakLine(`${r.bulunan} kitap tanıdım efendim${r.tamamlanan ? `, ${r.tamamlanan} tanesini bölüm listelerinden tamamladım` : ''}${r.tahmini ? `, ${r.tahmini} kayıtlı kitabı tahmini yerlerine koydum` : ''}${r.belirsiz ? `. ${r.belirsiz} sırt hâlâ belirsiz` : ''}.`);
  };

  /** El kontrolünde basılı tutma tamamlandı */
  const onHandAction = (k: Kontrol) => {
    const e = k.eylem;
    if (e.tip === 'komut') submit(e.metin);
    else if (e.tip === 'sustur') stopPlayback();
    else if (e.tip === 'isik') {
      const d = homeRef.current?.devices.find(x => x.id === e.id);
      homeAct(e.id, { islem: d?.tur === 'isik' && d.acik ? 'kapat' : 'ac' });
    }
  };
  const toggleHands = () => { voice.unlock(); if (handsRef.current) closeHands(); else setHands('kamera'); };

  // Kamera / galeri: Jarvis'in "gözü"
  const onPhoto = async (f: File | undefined) => {
    if (!f) return;
    try {
      const img = await shrinkImage(f);
      submit(input.trim() || 'Bu ne?', img);
    } catch (e: any) {
      flash(e.message);
    }
  };

  // ---- Ayarlar → Ses ----
  useEffect(() => {
    if (drawer !== 'ayarlar') return;
    getVoices().then(r => { setVoices(r.voices); setElevenUse(r.eleven); }).catch(() => setVoices([]));
    const load = () => setBVoices(voice.browserVoices());
    load();
    if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = load;
  }, [drawer]);

  const chooseVoice = async (sel: VoiceSel, label: string) => {
    try {
      await saveSettings({ voice: sel });
      flash(`Seslendiren: ${label} · tüm cihazlarda güncellendi`);
    } catch (e: any) {
      flash(e.message);
    }
  };
  const previewVoice = (id: string) => {
    previewRef.current?.pause();
    voice.stop();
    const a = new Audio(previewUrl(id));
    previewRef.current = a;
    a.play().catch(() => flash('Önizleme çalınamadı'));
  };
  // Hız kaydırıcısı: bırakınca kaydet (tüm cihazlarda bir sonraki cevaptan geçerli)
  useEffect(() => {
    if (speedDraft === null || !voiceSel || speedDraft === voiceSel.speed) return;
    const t = setTimeout(() => {
      saveSettings({ voice: { ...voiceSel, speed: speedDraft } })
        .then(() => flash(`Konuşma hızı ${speedDraft.toLocaleString('tr-TR')}× · tüm cihazlarda güncellendi`))
        .catch(e => flash(e.message));
    }, 450);
    return () => clearTimeout(t);
  }, [speedDraft, voiceSel]);

  // Masaüstünde boşluk tuşu = bas-konuş (yazı alanı odakta değilken). Çekim kolaylığı: W = test uyanışı, S = uyku.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sahneRef.current) return; // Sahne Modu kendi tuşlarını kullanır
      if (e.key === 'Escape') { if (videoRef.current) setVideo(null); else stopPlayback(); return; }
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyY' && e.shiftKey && !e.repeat) { voice.unlock(); void kodAtolyesiBaslat(); return; }
      if (e.code === 'KeyW' && !e.repeat) { postWake('test (W)'); return; }
      if (e.code === 'KeyS' && !e.repeat) { voice.unlock(); postSleep(); return; }
      if (e.code === 'KeyH' && !e.repeat && !gokRef.current) { toggleHands(); return; }
      if (e.code === 'KeyK' && !e.repeat && !handsRef.current && !gokRef.current) { setKitapligim(v => !v); return; }
      if (toplantiRef.current) return; // Toplantı Odası kendi tuşlarını kullanır
      if (e.code === 'KeyB' && !e.repeat && !handsRef.current && !gokRef.current) { setBekci(v => !v); return; }
      if (wstate !== 'awake') return;
      if (e.code === 'Space') { e.preventDefault(); toggleMic(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- Uyanış: saat senkronu (bağlanınca ve dakikada bir), ekranı açık tutma ----
  useEffect(() => startClockSync(), []);
  useEffect(() => { if (connected) syncClock(); }, [connected]);
  useEffect(() => keepAwake(), []);

  // İlk dokunuş/tuş: ses bağlamını aç (alkış dinleyicisi ve karşılama buna bağlı). Bekleyen karşılama varsa çal.
  useEffect(() => {
    const onGesture = () => {
      lastActive.current = Date.now();
      voice.unlock();
      if (voice.context) setAudioReady(true);
      setSoundHint(false);
      const g = pendingGreet.current;
      if (g) { pendingGreet.current = null; g(); }
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => { window.removeEventListener('pointerdown', onGesture, true); window.removeEventListener('keydown', onGesture, true); };
  }, []);

  // Boşta kalınca uyku (yalnızca bu cihaz). Jarvis konuşurken/düşünürken, çekmece ya da kalibrasyon açıkken saymaz.
  useEffect(() => {
    const id = setInterval(() => {
      const mins = wakeRef.current?.idleMinutes ?? 0;
      if (!mins || wstateRef.current !== 'awake') return;
      if (coreRef.current !== 'idle' || calibRef.current || drawerRef.current || videoRef.current || handsRef.current) { lastActive.current = Date.now(); return; }
      if (Date.now() - lastActive.current > mins * 60_000) {
        console.info(`[uyanış] ${mins} dk boşta: uyku modu`);
        enterSleep();
      }
    }, 5000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const drawerRef = useRef(drawer);
  drawerRef.current = drawer;

  // Karşılayan cihaz: şimdiki dönemin karşılamasını önden yükle (uyanışta ağ beklemesi olmasın)
  useEffect(() => {
    if (!wake || !voiceSel || device !== wake.greeter) return;
    voice.preload(wake.greetings[periodNow()], voiceSel, undefined, undefined, true);
  }, [wake, voiceSel, device]);

  // ---- Alkış dinleyicisi: yalnızca dinleyici cihazda, uykudayken (ya da kalibrasyonda) ----
  const listening = !!wake && device === wake.listener && (calibrating || atolye != null || (wake.enabled && wake.mode !== 'voice' && (wstate === 'sleep' || wstate === 'attention')));
  useEffect(() => {
    if (!listening) { setMicError(null); return; }
    const ctx = voice.context;
    if (!ctx || ctx.state !== 'running') { setMicError('Alkışı dinlemek için ekrana bir kez dokunun.'); metric('alkış dinleyici', 0, `başlamadı: ses bağlamı ${ctx?.state ?? 'yok'} (dokunuş gerek)`); return; }
    setMicError(null);
    let alive = true;
    // Tanı: dinleyicinin ne duyduğu sunucu loguna düşer (en fazla saniyede bir; uzaktan sorun ayıklamak için)
    let sonTani = 0;
    // ms alanı: bir önceki olaydan bu yana geçen süre (çift alkış aralığı 200–700 ms olmalı)
    const tani = (olay: string) => { const n = performance.now(); const ara = n - sonTani; sonTani = n; metric('alkış dinleyici', ara > 99_999 ? 0 : ara, olay); };
    let sonDurak = '';
    let quietUntil = 0;
    // Jarvis konuşurken, komut dinlenirken ve ses bittikten sonraki 600 ms boyunca analiz yok (kendi sesi tetiklemesin)
    const paused = () => {
      if (voice.isPlaying()) { quietUntil = performance.now() + 600; return true; }
      const neden = commandRef.current ? 'komut dinleniyor' : ultronRef.current ? 'Ultron açık' : performance.now() < quietUntil ? '' : (wstateRef.current === 'attention' && !calibRef.current) ? 'dikkat' : '';
      if (neden && neden !== sonDurak) { sonDurak = neden; metric('alkış dinleyici', 0, `duraklatıldı: ${neden}`); }
      if (!neden) sonDurak = '';
      return !!neden || performance.now() < quietUntil;
    };
    const cfg = wakeRef.current!;
    startClapListener(ctx, { sens: cfg.sens, rhythm: cfg.rhythmOn ? cfg.rhythm : null }, {
      onFrame: f => calibBus.sink?.onFrame?.(f),
      onClap: t => {
        calibBus.sink?.onClap?.(t); atolyeSnapRef.current?.(t);
        if (wstateRef.current !== 'sleep' || calibRef.current) return;
        tani('tek alkış');
        // Uykudayken tek alkış yeter: hemen komut dinlenir ("uyan", "Ultron, gözlerini aç"…). İkinci alkış gerekmez.
        if (!commandRef.current) onDoubleClap();
      },
      onReject: r => { calibBus.sink?.onReject?.(r); if (wstateRef.current === 'sleep') tani(`reddedildi: ${r}`); },
      onPattern: t => {
        calibBus.sink?.onPattern?.(t);
        console.info('[uyanış] çift alkış');
        metric('alkış dinleyici', 0, `çift alkış · durum ${wstateRef.current}${commandRef.current ? ' · komut sürüyor' : ''}`);
        if (!calibRef.current) onDoubleClap();
      },
    }, paused)
      .then(l => {
        if (!alive) { l.stop(); return; }
        clapRef.current = l;
        // Tanı: tarayıcı mikrofona gürültü bastırma/yankı engelleme uyguladıysa alkışın tiz kısmı silinir
        const a = l.stream.getAudioTracks()[0]?.getSettings?.() ?? {};
        metric('alkış dinleyici', 0, `açık · hassasiyet ${cfg.sens} · ${a.sampleRate ?? '?'} Hz · gürültü bastırma ${a.noiseSuppression ?? '?'} · yankı ${a.echoCancellation ?? '?'} · kazanç ${a.autoGainControl ?? '?'}`);
      })
      .catch(err => { console.warn('[uyanış] mikrofon açılamadı', err); setMicError('Mikrofon açılamadı: izin verin ya da dinleyici cihazı değiştirin.'); });
    return () => { alive = false; clapRef.current?.stop(); clapRef.current = null; commandRef.current?.cancel(); };
  }, [listening, audioReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tanı: uykuya geçince bu cihazın alkış dinleyip dinlemediği sunucu loguna düşer
  useEffect(() => {
    if (wstate !== 'sleep') return;
    metric('uyku durumu', 0, `cihaz ${device} · dinleyici ${wake?.listener ?? '—'} · mod ${wake?.mode ?? '—'} · açık ${wake?.enabled ?? '—'} · dinliyor ${listening} · ses ${voice.context?.state ?? 'yok'} · Ultron ${ultron?.mod ?? 'kapalı'}`);
  }, [wstate, listening, audioReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Eşik ve ritim değişince dinleyiciyi yeniden başlatmadan uygula
  useEffect(() => {
    const d = clapRef.current?.detector;
    if (!d || !wake) return;
    d.sens = wake.sens;
    d.rhythm = wake.rhythmOn ? wake.rhythm : null;
  }, [wake]);

  // ---- Yalnızca "uyan Jarvis" modu: uykudayken döngüde dinle (konuşma duyulmazsa istek gitmez) ----
  const voiceLoop = !!wake && wake.enabled && wake.mode === 'voice' && device === wake.listener && wstate === 'sleep';
  useEffect(() => {
    if (!voiceLoop) return;
    const ctx = voice.context;
    if (!ctx || ctx.state !== 'running') { setMicError('Dinlemek için ekrana bir kez dokunun.'); return; }
    let alive = true;
    let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: mikrofonKisiti({ echoCancellation: true, noiseSuppression: true }) });
      } catch {
        setMicError('Mikrofon açılamadı.');
        return;
      }
      while (alive) {
        const cmd = listenForCommand({ ms: 8000, strict: true, ctx, stream: stream! });
        commandRef.current = cmd;
        const r = await cmd.result;
        commandRef.current = null;
        if (!alive) break;
        if (r.heard) console.info(`[uyanış] duyulan: "${r.heard}" · ${r.matched ? 'eşleşti' : 'eşleşmedi'}`);
        if (r.matched) { postWake(`ses (${r.via === 'webspeech' ? 'Web Speech' : 'RouteLLM'})`, r.heard); break; }
        await new Promise(res => setTimeout(res, 250));
      }
    })();
    return () => { alive = false; commandRef.current?.cancel(); stream?.getTracks().forEach(t => t.stop()); };
  }, [voiceLoop, audioReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Uzaktan güç: onay cümlelerinin sesi önceden hazır (komutta anında çalsın)
  useEffect(() => {
    if (!wake?.uzaktanGuc?.acik || !voiceSel) return;
    for (const t of ['Açıyorum efendim.', 'Bekleme moduna alıyorum efendim.']) voice.preload(t, voiceSel, undefined, undefined, true);
  }, [wake?.uzaktanGuc?.acik, voiceSel]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Uzaktan güç: dinleyen cihaz (tablet) "bilgisayarı aç / kapat" komutlarını sürekli dinler ----
  const gucDinle = !!wake?.uzaktanGuc?.acik && device === wake.uzaktanGuc.dinleyen && core === 'idle' && wstate === 'awake' && !ultron && !voiceLoop && !hands && !toplanti && !sahne;
  useEffect(() => {
    if (!gucDinle) return;
    const ctx = voice.context;
    if (!ctx || ctx.state !== 'running') return;
    let alive = true;
    let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: mikrofonKisiti({ echoCancellation: true, noiseSuppression: true }) });
      } catch {
        flash('Uzaktan güç: mikrofon açılamadı (izin verin).');
        return;
      }
      while (alive) {
        const cmd = listenForCommand({ ms: 8000, strict: false, ctx, stream: stream!, eslesme: t => gucKomutu(t) !== null });
        commandRef.current = cmd;
        const r = await cmd.result;
        if (commandRef.current === cmd) commandRef.current = null;
        if (!alive) break;
        const eylem = r.matched ? gucKomutu(r.heard) : null;
        if (r.heard) console.info(`[guc] duyulan: "${r.heard}" · ${eylem ?? 'komut değil'}`);
        if (eylem) { await gucKomutuUygula(eylem); await new Promise(res => setTimeout(res, 2500)); }
        await new Promise(res => setTimeout(res, 250));
      }
    })();
    return () => { alive = false; commandRef.current?.cancel(); stream?.getTracks().forEach(t => t.stop()); };
  }, [gucDinle, audioReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveWake = (patch: Partial<WakeConfig>) => {
    saveSettings({ wake: patch }).catch(e => flash(e.message));
  };

  const scene = reply && sceneIdx >= 0 && sceneIdx < reply.sahneler.length ? reply.sahneler[sceneIdx] : null;
  const photo = scene?.gorsel.foto ?? null;
  const done = !!reply && sceneIdx >= reply.sahneler.length;
  const caption = core === 'listening' ? interim || 'dinliyorum…' : scene?.ses ?? preCaption;
  const showCta = core === 'idle' && !caption;

  // Görselsiz yorum sahnesinde bir önceki görsel ekranda kalır; çekirdek her sahnede büyüyüp küçülmez.
  const visualIdx = useMemo(() => {
    if (!reply || sceneIdx < 0 || sceneIdx >= reply.sahneler.length) return -1;
    for (let i = sceneIdx; i >= 0; i--) if (reply.sahneler[i].gorsel.tip !== 'yok' && reply.sahneler[i].gorsel.tip !== 'video' && reply.sahneler[i].gorsel.tip !== 'muzik') return i;
    return -1;
  }, [reply, sceneIdx]);
  const visualScene = visualIdx >= 0 ? reply!.sahneler[visualIdx] : null;
  const agenda = useMemo(() => (reply ? buildAgenda(reply) : []), [reply]);
  const speakingReply = core === 'speaking' && !!reply && sceneIdx >= 0 && !done;
  const showAgenda = speakingReply && agenda.length > 0;

  // Bağlamsal vurgu: anlatılan sahne doları/euroyu/havayı anıyorsa ilgili panel 1,5 sn parlar.
  useEffect(() => {
    if (core !== 'speaking' || !scene) return;
    const targets = highlightsFor(scene.ses);
    if (!targets.length) return;
    setHl(targets);
    const t = setTimeout(() => setHl(NO_HIGHLIGHT), 1500);
    return () => { clearTimeout(t); setHl(NO_HIGHLIGHT); };
  }, [scene, core]);

  const dashLoading = !dash && !dashTried;
  // Uyurken ve açılış sekansının ilk 2,2 sn'sinde arayüz gizli (yer kaplamaya devam eder: çekirdek kıpırdamaz)
  const uiHidden = wstate === 'sleep' || wstate === 'attention' || (wstate === 'waking' && phase !== 'panels');
  const showSleep = wstate === 'sleep' || wstate === 'attention' || (wstate === 'waking' && phase === 'spark');
  const demo = !!dash?.demo;

  return (
    <div className={`app dev-${device} state-${core} w-${wstate}${uiHidden ? ' hide-ui' : ''}${entering ? ' ui-enter' : ''}${glow ? ' wake-glow' : ''}${bekciAlarm ? ' bekci-alarm' : ''}${atolye != null ? ` atolye a-${atolye}` : ''}`}>
      {/* El Kontrolü tam ekranken arkadaki arayüz hiç çizilmez: Mark 2'nin küresi ve halkaları görünmese de her karede
          çiziliyordu; bir MacBook'ta El Kontrolü 48 FPS'te kalıyordu (gizleyince 64). Kapanınca geri gelir. */}
      {hands ? null : ui === 'mark2' ? (
        <Suspense fallback={null}>
          <Mark2
            device={device}
            online={online}
            connected={connected}
            mock={mock}
            onDemo={() => setKurulum('ayar')}
            model={model}
            dash={dash}
            core={core}
            level={coreLevel}
            introAt={(wstate === 'awake' || wstate === 'waking') ? introAt : null}
            reply={reply}
            sceneIdx={sceneIdx}
            visualScene={visualScene}
            visualKey={reply ? reply.id + visualIdx : ''}
            photo={speakingReply ? photo : null}
            photoSrc={photoSrc}
            speakingReply={speakingReply}
            agenda={agenda}
            caption={caption}
            telemetry={telemetry}
            hl={hl}
            checks={checks && <WakeChecks health={checks.health} failed={checks.failed} />}
            panelKey={panelKey}
            input={input}
            setInput={setInput}
            onSubmit={t => submit(t)}
            onMic={toggleMic}
            onCamera={() => { voice.unlock(); fileRef.current?.click(); }}
            onLiveCamera={openLiveCamera}
            home={home}
            onHome={() => setHomeOpen(o => !o)}
            onHands={toggleHands}
            onLibrary={() => setKitapligim(true)}
            onSky={() => setGok(true)}
            onBekci={() => setBekci(true)}
            onToplanti={() => { voice.unlock(); setToplanti({ canli: false }); }}
            onUltron={() => { voice.unlock(); setUltronSecici(true); }}
            onStop={stopPlayback}
            onDrawer={d => setDrawer(drawer === d ? null : d)}
            onSleep={() => { voice.unlock(); postSleep(); }}
          />
        </Suspense>
      ) : (
        <>
        {/* Arka plan: sahne fotoğrafı (yavaş yakınlaşma) */}
        <div className="backdrop">
          <AnimatePresence>
            {photo && (
              <motion.div key={photo.url} className="photo" initial={{ opacity: 0, scale: 1.12 }} animate={{ opacity: 1, scale: 1.0 }} exit={{ opacity: 0 }} transition={{ opacity: { duration: 0.9 }, scale: { duration: 9, ease: 'linear' } }}>
                <img src={photoSrc(photo.url)} alt="" onError={e => ((e.target as HTMLImageElement).style.display = 'none')} />
              </motion.div>
            )}
          </AnimatePresence>
          <div className="grid-bg" />
          <div className="vignette" />
          <div className="scanlines" />
        </div>

        <TopBar me={device} online={online} model={model} connected={connected} mock={mock} onDemo={() => setKurulum('ayar')} />
        <CompactStrip data={dash} />

        <main className="stage">
          {/* Sol sütun: hava + sistem */}
          <aside className="dash-col left" key={'l' + panelKey}>
            <WeatherPanel index={0} data={dash?.weather ?? null} loading={dashLoading} demo={demo} highlight={hl.includes('weather')} />
            <SystemPanel index={1} sys={dash?.system ?? null} news={dash?.news ?? null} online={online} demo={demo} loading={dashLoading} />
          </aside>

          {/* Orta: çekirdek; konuşurken yanında büyük sahne görseli */}
          {/* Görselli düzen: cevapta en az bir görsel varsa (akış listesinden bağımsız; yeni görsel tipleri de sayılır) */}
          <div className={'focus' + (speakingReply && reply!.sahneler.some(s => s.gorsel.tip !== 'yok' && s.gorsel.tip !== 'video' && s.gorsel.tip !== 'muzik') ? ' has-visual' : '')}>
            <div className="core-wrap">
              {/* Uyurken çekirdek çizilmez (pil); uyanışta halkalar sırayla çizilerek gelir */}
              {(wstate === 'awake' || wstate === 'waking') && <Core state={core} level={coreLevel} introAt={introAt} />}
              <div className="core-label">{wstate === 'waking' ? 'başlatılıyor' : core === 'idle' ? 'hazır' : core === 'listening' ? 'dinliyor' : core === 'thinking' ? 'düşünüyor' : 'konuşuyor'}</div>
              <Telemetry lines={core === 'thinking' || core === 'speaking' ? telemetry : []} />
              {checks && <WakeChecks health={checks.health} failed={checks.failed} />}
            </div>
            <div className="visual-wrap">
              <AnimatePresence mode="wait">
                {speakingReply && visualScene && (
                  <motion.div key={reply!.id + visualIdx} className="visual-slot">
                    <Visual g={visualScene.gorsel} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            {photo && <div className="photo-credit">{photo.kind === 'temsili' ? 'temsili görsel · yapay zeka' : `foto · ${photo.credit}`}</div>}
          </div>

          <div className="caption">
            <AnimatePresence mode="wait">
              {caption && (
                <motion.p key={caption} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
                  {caption}
                </motion.p>
              )}
            </AnimatePresence>
            {reply && sceneIdx >= 0 && !done && (
              <div className="scene-dots">{reply.sahneler.map((_, i) => <span key={i} className={i === sceneIdx ? 'on' : i < sceneIdx ? 'past' : ''} />)}</div>
            )}
            {/* Bekleme düğmeleri sahne görselleriyle aynı mode="wait" grubunda değil: görselin çıkışını beklemezler. */}
            <AnimatePresence>
              {showCta && (
                <motion.div key="cta" className="cta" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.35 }}>
                  {!reply && <div className="cta-hint">{speechRecognitionSupported() ? 'Mikrofona dokun ya da yaz.' : 'Bir şey yaz.'}</div>}
                  <div className="chips">
                    {done && reply?.detay && <button className="detail-cta" onClick={() => setDrawer('detay')}>detaylı özeti aç ↗</button>}
                    {SUGGESTIONS.map(s => <button key={s} onClick={() => submit(s)}>{s}</button>)}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Sağ sütun: piyasalar + gündem; konuşurken gündem "Bugünün akışı"na dönüşür */}
          <aside className="dash-col right" key={'r' + panelKey}>
            <MarketsPanel index={2} data={dash?.markets ?? null} loading={dashLoading} demo={demo} highlight={hl} />
            <AnimatePresence mode="wait" initial={false}>
              {showAgenda ? (
                <AgendaPanel key={'agenda-' + reply!.id} reply={reply!} items={agenda} sceneIdx={sceneIdx} />
              ) : (
                <NewsStatsPanel key="news" index={3} data={dash?.news ?? null} loading={dashLoading} demo={demo} />
              )}
            </AnimatePresence>
          </aside>
        </main>

        <HeadlineTicker headlines={dash?.news.headlines ?? null} loading={dashLoading} demo={demo} />

        <footer className="dock">
          <button className="icon-btn" onClick={() => setDrawer(drawer ? null : 'gecmis')} aria-label="Menü">☰</button>
          <form className="ask" onSubmit={e => { e.preventDefault(); submit(input); }}>
            <input value={input} onChange={e => setInput(e.target.value)} placeholder="Jarvis'e sor…" enterKeyHint="send" />
          </form>
          <button className="icon-btn cam" onClick={() => setKitapligim(true)} aria-label="Kitaplığım" title="Kitaplığım (K)">
            <svg viewBox="0 0 24 24"><path d="M4 4h3v16H4zM9 4h3v16H9z" /><path d="M14.5 5.2l2.9-.8 3.6 15-2.9.8z" /></svg>
          </button>
          <button className="icon-btn cam" onClick={() => { voice.unlock(); setToplanti({ canli: false }); }} aria-label="Toplantı Odası" title="Toplantı Odası">
            <svg viewBox="0 0 24 24"><circle cx="7.5" cy="10" r="3.5" /><circle cx="16.5" cy="10" r="3.5" /><path d="M2.5 20c.8-3 2.6-4.5 5-4.5s4.2 1.5 5 4.5M11.5 20c.8-3 2.6-4.5 5-4.5s4.2 1.5 5 4.5" /></svg>
          </button>
          <button className="icon-btn cam" onClick={() => { voice.unlock(); voice.stop(); setSahne(true); }} aria-label="Sahne Modu" title="Sahne Modu">
            <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="12" rx="2" /><circle cx="8" cy="11" r="2" /><circle cx="16" cy="11" r="2" /><path d="M8 21h8M12 17v4" /></svg>
          </button>
          <button className="icon-btn cam" onClick={() => setBekci(true)} aria-label="Bekçi" title="Bekçi (B)">
            <svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></svg>
          </button>
          {/* Yazılı: yalnızca simgeyken bulunamıyordu ("Ultron nerede?" yorumları) */}
          <button className="icon-btn cam ultron-btn" onClick={() => { voice.unlock(); setUltronSecici(true); }} aria-label="Ultron" title="Ultron: Savaş Modu ve Ultron'un Gözü">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M5.3 5.3l2.9 2.9M15.8 15.8l2.9 2.9M5.3 18.7l2.9-2.9M15.8 8.2l2.9-2.9" /></svg>
            <span>Ultron</span>
          </button>
          <button className="icon-btn cam" onClick={() => setGok(true)} aria-label="Gece gökyüzü" title="Gece gökyüzü">
            <svg viewBox="0 0 24 24"><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z" /><path d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8zM5 15.5l.6 1.4 1.4.6-1.4.6L5 19.5l-.6-1.4-1.4-.6 1.4-.6z" /></svg>
          </button>
          <button className="icon-btn cam" onClick={() => setHomeOpen(o => !o)} aria-label="Akıllı ev" title="Akıllı ev">
            <svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7M5 10v10h14V10" /><path d="M10 20v-5h4v5" /></svg>
          </button>
          <button className="icon-btn cam" onClick={toggleHands} aria-label="El kontrolü" title="El kontrolü (H)">
            <svg viewBox="0 0 24 24"><path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V13M8 11.5a1.5 1.5 0 0 0-3 0V14a7 7 0 0 0 7 7h1a6 6 0 0 0 6-6V9.5a1.5 1.5 0 0 0-3 0" /></svg>
          </button>
          <button className="icon-btn cam live" onClick={openLiveCamera} aria-label="Canlı kamera" title="Canlı kamera">
            <svg viewBox="0 0 24 24"><rect x="3" y="7" width="13" height="10" rx="2" /><path d="M16 11l5-3v8l-5-3z" /></svg>
          </button>
          <button className="icon-btn cam" onClick={() => { voice.unlock(); fileRef.current?.click(); }} aria-label="Fotoğraf" title="Fotoğraf gönder">
            <svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </button>
          <button className={'mic ' + (core === 'listening' ? 'live' : '')} onClick={toggleMic} aria-label="Konuş">
            <svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
          {core === 'speaking' && <button className="icon-btn" onClick={stopPlayback} aria-label="Durdur">■</button>}
        </footer>
        </>
      )}

      <AnimatePresence>
        {drawer && (
          <motion.aside className="drawer" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 28, stiffness: 260 }}>
            <div className="drawer-tabs">
              {(['detay', 'gecmis', 'ayarlar'] as const).map(t => (
                <button key={t} className={drawer === t ? 'on' : ''} onClick={() => setDrawer(t)}>{t === 'detay' ? 'Detay' : t === 'gecmis' ? 'Geçmiş' : 'Ayarlar'}</button>
              ))}
              <button className="close" onClick={() => setDrawer(null)}>✕</button>
            </div>
            <div className="drawer-body">
              {drawer === 'detay' && (reply?.detay ? <Markdown text={reply.detay} /> : <p className="muted">Henüz detay yok.</p>)}
              {drawer === 'gecmis' && (
                <ul className="history">
                  {messages.length === 0 && <p className="muted">Konuşma boş.</p>}
                  {messages.map((m, i) => (
                    <li key={i} className={m.role}>
                      <span className="who">{m.role === 'user' ? `sen · ${DEVICE_LABEL[m.device]}` : 'jarvis'}</span>
                      <span className="txt">{m.text}</span>
                      {m.reply && <button className="replay" onClick={() => { voice.unlock(); setDrawer(null); play(m.reply!); }}>▶ burada oynat</button>}
                    </li>
                  ))}
                </ul>
              )}
              {drawer === 'ayarlar' && (
                <div className="settings">
                  <label>Beyin (yapay zekâ servisi)</label>
                  <div className="beyin-row">
                    <span>{mock ? 'Demo modu · hazır cevaplar ve ücretsiz gerçek veriler' : `${beyin?.ad ?? '—'}${beyin?.kaynak === 'env' ? ' · .env' : ''}`}</span>
                    <button className="lib-btn" onClick={() => { setDrawer(null); setKurulum('ayar'); }}>{mock ? 'Beyin ekle' : 'Değiştir'}</button>
                  </div>
                  <p className="muted small">Google Gemini ve Groq ücretsiz; OpenAI, Claude, OpenRouter ve Abacus kendi hesabınızla. {serverStt ? '' : 'Bu beyinde ses tanıma yok: mikrofon tarayıcının ses tanımasını kullanır.'}</p>
                  <label>Sorun gider</label>
                  <button className="lib-btn" onClick={() => { setDrawer(null); setSorunGider(true); }}>🩺 Sorun gider</button>
                  <p className="muted small">Jarvis cevap vermiyor, sizi duymuyor ya da konuşmuyorsa: beyin, mikrofon, ses tanıma ve hoparlörü sırayla dener, hatayı söyler ve yorumlara yapıştırabileceğiniz bir rapor verir.</p>
                  <label>Mikrofon</label>
                  <MikrofonAyari flash={flash} />
                  <label>Ekran (tüm cihazlarda)</label>
                  <div className="seg">
                    <button className={ui === 'mark1' ? 'on' : ''} onClick={() => saveSettings({ ui: 'mark1' }).catch(e => flash(e.message))}>Mark 1 · sade</button>
                    <button className={ui === 'mark2' ? 'on' : ''} onClick={() => saveSettings({ ui: 'mark2' }).catch(e => flash(e.message))}>Mark 2 · yoğun HUD</button>
                  </div>
                  <p className="muted small">Mark 2 geniş ekran için tasarlandı; telefonda sade bir düzene geçer.</p>
                  <ProfileSettings flash={flash} />
                  <label>Kitaplık</label>
                  <button className="lib-btn" onClick={() => { setDrawer(null); setKitapligim(true); }}>📚 Kitaplığım'ı aç</button>
                  <p className="muted small">Kitaplar, 6 bölümün fotoğrafları, notlar, alıntılar ve telefonda kitaplık kamerası. Kısayol: <b>K</b> · sesle: "Jarvis, kitaplığımı aç".</p>
                  <label>Bu cihazın rolü</label>
                  <div className="seg">
                    <button className={getRole() === 'ekran' ? 'on' : ''} onClick={() => setRole('ekran')}>Ekran</button>
                    <button className={getRole() === 'kamera' ? 'on' : ''} disabled={!cameraEnabled} onClick={() => setRole('kamera')}>Kamera (Jarvis'in gözü)</button>
                  </div>
                  <p className="muted small">
                    {cameraEnabled
                      ? 'Kamera rolünde bu cihaz Jarvis arayüzü yerine kamera ekranını açar; görüntüsü diğer ekranlarda canlı izlenir ve Jarvis istenince ona bakar.'
                      : 'Kamera özelliği kapalı: sunucuda ACCESS_TOKEN tanımlı değil. Görüntü taşıyan bir özellik olduğu için erişim anahtarı olmadan açılmaz (README → Kamera cihazı).'}
                  </p>
                  <label>Bu cihaz</label>
                  <div className="seg">
                    {(['masaustu', 'tablet', 'telefon'] as Device[]).map(d => (
                      <button key={d} className={device === d ? 'on' : ''} onClick={() => { saveDevice(d); setDevice(d); }}>{DEVICE_LABEL[d]}</button>
                    ))}
                  </div>
                  <label>Fotoğraf modu</label>
                  <div className="seg">
                    <button className={photoMode === 'haber' ? 'on' : ''} onClick={() => setPhotoMode('haber')}>Haber fotoğrafı</button>
                    <button className={photoMode === 'video' ? 'on' : ''} onClick={() => setPhotoMode('video')}>Video (stok)</button>
                  </div>
                  <p className="muted small">Video modu, çekimde telifsiz stok fotoğraf kullanır.</p>
                  <label>Seslendiren</label>
                  {voices === null ? <p className="muted small">yükleniyor…</p> : voices.length === 0 ? (
                    <p className="muted small">Doğrulanmış ses yok. Sunucuda <code>npm run voices</code> çalıştırın.</p>
                  ) : (
                    [...new Set(voices.map(voiceGroup))].map(group => (
                      <div key={group} className="vgroup">
                        <div className="vgroup-title">{group}</div>
                        {voices.filter(v => voiceGroup(v) === group).map(v => {
                          const on = voiceSel?.model === v.model && voiceSel?.voice === v.voice;
                          return (
                            <div key={v.id} className={'vrow' + (on ? ' on' : '')}>
                              <button className="vpick" onClick={() => voiceSel && chooseVoice({ model: v.model, voice: v.voice, speed: voiceSel.speed }, v.label)}>
                                <span className="vmark">{on ? '●' : '○'}</span>
                                <span className="vname">{v.label.split(' · ')[0]}</span>
                                <span className="vmeta">{voiceTone(v.f0)}{v.wpm ? ` · ${v.wpm} kel/dk` : ''}</span>
                              </button>
                              <button className="vplay" onClick={() => previewVoice(v.id)}>▶ dinle</button>
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                  {elevenUse && (
                    <p className="muted small">
                      ElevenLabs kullanımı: {elevenUse.used.toLocaleString('tr-TR')} / {elevenUse.limit.toLocaleString('tr-TR')} karakter
                      {elevenUse.resetAt ? ` · ${new Date(elevenUse.resetAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} yenilenir` : ''}
                      {elevenUse.tier ? ` · ${elevenUse.tier}` : ''}
                    </p>
                  )}
                  <label>Konuşma hızı · {(speedDraft ?? voiceSel?.speed ?? 1.08).toLocaleString('tr-TR')}×</label>
                  <input className="range" type="range" min={0.9} max={1.3} step={0.02} value={speedDraft ?? voiceSel?.speed ?? 1.08} onChange={e => setSpeedDraft(Number(e.target.value))} />
                  <label>Jarvis efekti (sahne geçiş sesi)</label>
                  <div className="seg">
                    <button className={sfxOn ? 'on' : ''} onClick={() => saveSettings({ sfx: true })}>Açık</button>
                    <button className={!sfxOn ? 'on' : ''} onClick={() => saveSettings({ sfx: false })}>Kapalı</button>
                  </div>
                  <label>Tarayıcı sesi (çevrimdışı yedek)</label>
                  {bVoices.length === 0 ? <p className="muted small">Bu cihazda Türkçe tarayıcı sesi yok.</p> : (
                    <div className="vgroup">
                      {bVoices.map(b => {
                        const on = voiceSel?.model === 'browser' && voice.browserVoiceName === b.name;
                        return (
                          <div key={b.name} className={'vrow' + (on ? ' on' : '')}>
                            <button className="vpick" onClick={() => { voice.browserVoiceName = b.name; if (voiceSel) chooseVoice({ model: 'browser', voice: b.name, speed: voiceSel.speed }, `${b.name} (tarayıcı)`); }}>
                              <span className="vmark">{on ? '●' : '○'}</span>
                              <span className="vname">{b.name}</span>
                              <span className="vmeta">{b.localService ? 'cihazda' : 'çevrimiçi'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <p className="muted small">Tarayıcı sesleri her cihazda farklıdır; seçim tüm cihazları tarayıcı sesine geçirir, ses adı bu cihazda saklanır.</p>
                  {wake && (
                    <WakeSettings
                      cfg={wake}
                      device={device}
                      calibrating={calibrating}
                      onCalibrate={on => { voice.unlock(); setAudioReady(true); setCalibrating(on); }}
                      onSave={saveWake}
                      onSleep={() => { voice.unlock(); postSleep(); }}
                      onTestWake={() => postWake('test (ayarlar)')}
                      onLiveSens={v => { const d = clapRef.current?.detector; if (d) d.sens = v; }}
                    />
                  )}
                  {micError && calibrating && <p className="muted small">{micError}</p>}
                  <button className="danger" onClick={() => clearConversation()}>Konuşmayı temizle</button>
                </div>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {cameraEnabled && <CameraPanel />}

      <AnimatePresence>{homeOpen && home && <HomePanel home={home} onClose={() => setHomeOpen(false)} />}</AnimatePresence>
      <AnimatePresence>{homeToast && !homeOpen && <HomeToast key={homeToast} text={homeToast} />}</AnimatePresence>
      {kurulum && <BeyinKurulum ilk={kurulum === 'ilk'} flash={flash} onClose={() => setKurulum(null)} />}
      {sorunGider && <SorunGider flash={flash} tarayiciSesi={voiceSel?.model === 'browser'} onClose={() => setSorunGider(false)} />}

      {hands && (
        <Suspense fallback={null}>
          <HandControl demo={hands === 'demo'} caption={caption} core={core} onAction={onHandAction} onClose={closeHands} userName={userName} onFaceLock={onFaceLock}
            kitaplik={KITAPLIK_DEMO} libraryKey={libKey} scanSignal={scanSig} onScanDone={onScanDone}
            onBookRead={readBook} onBookOpen={k => { openBook.current = k; }} planetCmd={planetCmd}
            uzay={startUzay} uzaySahne={MOD_PARAM === 'gosteri' ? 'gosteri' : MOD_PARAM === 'ekstra' ? 'ekstra' : 'lab'} spaceCmd={spaceCmd}
            sahneIlerleme={{ i: sceneIdx, bitti: done }}
            onPreload={lines => { if (voiceSel) for (const l of lines) voice.preload(l, voiceSel, undefined, undefined, true); }} listening={core === 'listening'}
            onSay={t => speakLine(t)} onMic={toggleMic} onModeChange={onElMod}
            haber={startHaber} newsCmd={newsCmd} onSus={stopPlayback} kalemKaydi={kalemKaydi} oneriCmd={oneriCmd} />
        </Suspense>
      )}

      {gelisme && (
        <div className="haber-gelisme" role="status" key={gelisme.n} onAnimationEnd={e => { if (e.animationName === 'hg-git') setGelisme(null); }}>
          <span>★ SON GELİŞME · TAKİP</span><b>{gelisme.baslik}</b><em>{gelisme.ek}</em>
          <button onClick={() => setGelisme(null)} aria-label="Kapat">✕</button>
        </div>
      )}
      {kitapSohbeti && (
        <div className="kitap-sohbeti" role="status">
          <span>📖 KİTAP SOHBETİ</span><b>{kitapSohbeti.ad}</b>
          <button onClick={() => { sohbetRef.current = null; setKitapSohbeti(null); }} aria-label="Kitap sohbetini bitir">✕</button>
        </div>
      )}
      {ultronSecici && (
        <Suspense fallback={null}>
          <UltronSecici onKapat={() => setUltronSecici(false)} onSec={mod => { voice.unlock(); setUltronSecici(false); setUltron({ mod }); }} />
        </Suspense>
      )}
      {ultron?.mod === 'savas' && (
        <Suspense fallback={null}>
          <SavasModu final={ULTRON_FINAL} onizleme={ULTRON_ONIZLEME} onBitti={s => setUltron(s === 'goz' ? { mod: 'goz', gecis: true } : null)} />
        </Suspense>
      )}
      {ultron?.mod === 'goz' && (
        <Suspense fallback={null}>
          <UltronGozu gecis={!!ultron.gecis} komutla={!!ultron.komutla} girdi={gozGirdi} nobetGirdi={gozNobetGirdi} cihaz={device} onKapat={() => setUltron(null)} onMic={toggleMic} dinliyor={core === 'listening'} />
        </Suspense>
      )}
      {ULTRON_KAYIT && (
        <Suspense fallback={null}>
          <UltronKayit mod={ULTRON_KAYIT} />
        </Suspense>
      )}
      {sahne && (
        <Suspense fallback={null}>
          <SahneModu onClose={() => setSahne(false)} />
        </Suspense>
      )}
      {toplanti && (
        <Suspense fallback={null}>
          <ToplantiOdasi device={device} canli={toplanti.canli} onClose={toplantiKapat} flash={flash} />
        </Suspense>
      )}

      {bekci && (
        <Suspense fallback={null}>
          <BekciPanel canli={bekciCanli} secili={bekciSecili} onSec={setBekciSecili} onClose={() => setBekci(false)} flash={flash} surum={bekciSurum} />
        </Suspense>
      )}

      {gok && (
        <Suspense fallback={null}>
          <GokyuzuModu demo={GOK_PARAM === 'demo'} sentetikEl={ISARET_DEMO} cmd={gokCmd} caption={caption} core={core} listening={core === 'listening'}
            onMic={toggleMic} onSor={t => submit(t)} onClose={() => setGok(false)} flash={flash} />
        </Suspense>
      )}

      {kitapligim && (
        <Suspense fallback={null}>
          <Kitapligim version={libKey} oneriVersion={oneriKey} flash={flash} onClose={() => setKitapligim(false)} kalemKaydi={kalemKaydi}
            onOpenBook={k => { openBook.current = k; }} />
        </Suspense>
      )}

      <AnimatePresence>{video && <VideoPanel key={video.id} video={video} onClose={closeVideo} />}</AnimatePresence>
      {gundem && <GundemPanel d={gundem} onClose={() => setGundem(null)} onDurdur={() => void postGundem('durdur', device)} />}
      {kodAtolyesi && <KodAtolyesi key={kodAtolyesi.n} kose={!!hands} ctx={kodAtolyesi.ctx} onBitti={kodAtolyesiBitti} />}
      {yeniRozet > 0 && <YeniRozet key={yeniRozet} kose={!!hands} />}
      {canli && <CanliAtolye key={canli.n} kose={!!hands} ctx={canli.ctx} olaylar={canli.olaylar} onSoz={atolyeSoz} onKarar={k => void atolyeKarar(k)} onKapandi={atolyeKapandi} />}
      {modulRozeti && <ModulRozeti key={modulRozeti.n} kose={!!hands} baslik={modulRozeti.baslik} ornek={modulRozeti.ornek} />}
      {modulKarti && <ModulKarti key={modulKarti.n} baslik={modulKarti.baslik} satirlar={modulKarti.satirlar} modul={modulKarti.modul} />}
      <AnimatePresence>{muzik && <MuzikPanel key={muzik.kaynak + muzik.tur + muzik.id} ref={muzikRef} muzik={muzik} onClose={closeMuzik} />}</AnimatePresence>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      <Handoff info={handoff} />
      {atolye === 0 && <div className="atolye-nokta" />}
      {atolye != null && atolye > 0 && <div key={'af' + atolye} className="atolye-flas" />}

      {showSleep && karanlik && <div className="uyku-karanlik" />}
      {gucKart && (
        <div className={'guc-kart ' + gucKart.durum} role="status">
          <b>MASAÜSTÜ</b>
          <span>{gucKart.durum === 'gonderiliyor' ? (gucKart.eylem === 'ac' ? 'UYANDIRILIYOR…' : 'KAPATILIYOR…')
            : gucKart.durum === 'uyandiriliyor' ? 'UYANDIRILIYOR…'
            : gucKart.durum === 'acildi' ? `AÇILDI ✓ (${((gucKart.sureMs ?? 0) / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} sn)`
            : gucKart.durum === 'kapatiliyor' ? 'BEKLEME MODUNA ALINIYOR…'
            : gucKart.durum === 'kapatildi' ? 'BEKLEME MODUNDA ✓'
            : gucKart.durum === 'yanit-yok' ? 'Masaüstü cevap vermedi' : 'Komut uygulanamadı'}</span>
          {gucKart.neden && <em>{gucKart.neden}</em>}
        </div>
      )}
      {showSleep && !karanlik && (
        <SleepLayer
          mode={wstate === 'waking' ? 'waking' : wstate === 'attention' ? 'attention' : 'sleep'}
          heard={heardLive}
          hint={micError}
          onDoubleTap={() => postWake('çift dokunma')}
        />
      )}

      <AnimatePresence>
        {toast && <motion.div className="toast" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{toast}</motion.div>}
        {error && <motion.div className="toast err">{error}</motion.div>}
        {soundHint && <motion.div key="sound" className="toast sound-hint" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>Sesi açmak için ekrana dokunun</motion.div>}
      </AnimatePresence>
    </div>
  );
}
