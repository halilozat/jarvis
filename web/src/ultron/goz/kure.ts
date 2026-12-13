// Ultron'un Gözü · Three.js dünya küresi ve veri katmanları. Koyu, turuncu ışıltılı küre; kıyılar ve ülke sınırları
// ince çizgi; atmosferde turuncu hale. Katmanlar: deprem halkaları (büyüklükle orantılı, dışa yayılır; Türkiye'dekiler
// daha parlak), uçuşlar (nokta + yön izi), yangınlar (titreyen), uydular (yörünge + nokta), siber nabız (Türkiye).
// render(t) deterministik: kamera geçişleri ve açılış zamanı t'ye bağlı (kayıt modu aynı kareyi üretir).
import * as THREE from 'three';
import { UyduGoruntu } from './goruntu';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as sat from './uydu';
import { LAND } from '../../data/world';
import { BORDERS } from '../../data/borders';
import { CITIES } from '../../data/cities';
import { tohumlu, yumusak } from '../zaman';
import type { GozVeri, KatmanAd } from '../api';

export type GorselKatman = 'deprem' | 'ucus' | 'yangin' | 'uydu' | 'haber' | 'siber' | 'hava' | 'askeri' | 'kamera';
export const GORSEL_KATMANLAR: GorselKatman[] = ['deprem', 'ucus', 'askeri', 'yangin', 'uydu', 'haber', 'siber', 'hava', 'kamera'];
export type Filtre = 'normal' | 'termal' | 'gece' | 'crt';
const RAD = Math.PI / 180;
/** (enlem, boylam) → küre üstünde nokta (lon 0 → +z, kameraya bakar) */
export const vek = (lat: number, lon: number, r = 1) => new THREE.Vector3(Math.cos(lat * RAD) * Math.sin(lon * RAD) * r, Math.sin(lat * RAD) * r, Math.cos(lat * RAD) * Math.cos(lon * RAD) * r);
/** Uydu irtifası → görsel yarıçap (sıkıştırılmış ölçek: LEO yakın, GEO çerçevenin içinde) */
export const uyduR = (km: number) => 1.04 + 0.33 * Math.log10(1 + km / 400);

export interface UyduIz { ad: string; grup: 'istasyon' | 'turk'; rec: sat.SatRec; donem: number }
export interface Etiket { id: string; lat: number; lon: number; r: number; metin: string; tur: 'uydu' | 'haber' | 'siber' | 'deprem' | 'askeri' | 'ucak' | 'rota' }
/** Kilitlenen hedef. Uçak: son konum + ölü hesap (hız, yön); ISS: SGP4 ile her kare */
export interface Hedef { tur: 'ucak' | 'iss' | 'uydu' | 'nokta'; ad?: string; hex?: string; lat: number; lon: number; irtifa: number | null; hiz: number | null; yon: number | null; t: number; rota?: { kalkis: { lat: number; lon: number; sehir: string }; varis: { lat: number; lon: number; sehir: string } } | null }
/** Tıklanabilir uçak (ekranda en yakını seçilir) */
export interface Secilebilir { hex: string; lat: number; lon: number; irtifa: number }
/** Küreye tıklanınca bulunan nesne */
export type Nesne =
  | { tur: 'ucak'; hex: string }
  | { tur: 'deprem'; id: string; lat: number; lon: number; mag: number; yer: string; t: number; derinlik: number; tr: boolean }
  | { tur: 'yangin'; lat: number; lon: number; frp: number }
  | { tur: 'uydu'; ad: string }
  | { tur: 'kamera'; id: string; ad: string; lat: number; lon: number };

/** Uçağın son konumundan, hız ve yönle bugünkü tahmini konumu (büyük daire üzerinde) */
export function oluHesap(h: { lat: number; lon: number; hiz: number | null; yon: number | null; t: number }, simdi: number): { lat: number; lon: number } {
  const dt = Math.max(0, Math.min(120, (simdi - h.t) / 1000));
  if (!h.hiz || h.yon == null || !dt) return { lat: h.lat, lon: h.lon };
  const d = (h.hiz / 3.6) * dt / 6_371_000, th = h.yon * RAD, p1 = h.lat * RAD, l1 = h.lon * RAD;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(th));
  const l2 = l1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 / RAD, lon: ((l2 / RAD + 540) % 360) - 180 };
}
/** Büyük daire noktaları (rota yayı) */
function buyukDaire(a: { lat: number; lon: number }, b: { lat: number; lon: number }, n = 96, r = 1.006): THREE.Vector3[] {
  const va = vek(a.lat, a.lon).normalize(), vb = vek(b.lat, b.lon).normalize();
  const om = Math.acos(Math.max(-1, Math.min(1, va.dot(vb))));
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const v = om < 1e-6 ? va.clone() : va.clone().multiplyScalar(Math.sin((1 - f) * om) / Math.sin(om)).add(vb.clone().multiplyScalar(Math.sin(f * om) / Math.sin(om)));
    out.push(v.normalize().multiplyScalar(r + Math.sin(f * Math.PI) * 0.03));
  }
  return out;
}

const FILTRE_FS = `uniform sampler2D tDiffuse; uniform int uMod; uniform float uZaman; varying vec2 vUv;
vec3 termal(float t){ vec3 c = mix(vec3(0.0,0.0,0.04), vec3(0.22,0.0,0.5), smoothstep(0.0,0.18,t));
  c = mix(c, vec3(0.85,0.04,0.28), smoothstep(0.18,0.42,t)); c = mix(c, vec3(1.0,0.48,0.0), smoothstep(0.42,0.68,t));
  c = mix(c, vec3(1.0,0.93,0.35), smoothstep(0.68,0.88,t)); return mix(c, vec3(1.0), smoothstep(0.88,1.0,t)); }
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
vec3 crt(vec2 uv){ vec2 d = uv - 0.5; float r2 = dot(d, d); vec2 u = 0.5 + d * (1.0 + 0.12 * r2);
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec3(0.0);
  vec3 c = vec3(texture2D(tDiffuse, u + vec2(0.0016, 0.0)).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u - vec2(0.0016, 0.0)).b);
  float sc = 0.78 + 0.22 * sin(u.y * 1400.0); float mask = 0.9 + 0.1 * sin(u.x * 2400.0);
  float flick = 0.97 + 0.03 * sin(uZaman * 60.0); float vig = smoothstep(0.85, 0.25, length(d * vec2(1.0, 0.9)));
  return c * sc * mask * flick * vig * 1.25; }
void main(){ vec4 c = texture2D(tDiffuse, vUv);
  if (uMod == 0) { gl_FragColor = c; return; }
  if (uMod == 3) { gl_FragColor = vec4(crt(vUv), 1.0); return; }
  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  if (uMod == 1) { gl_FragColor = vec4(termal(pow(clamp(l * 1.7, 0.0, 1.0), 0.65)), 1.0); return; }
  float n = (rnd(floor(vUv * vec2(960.0, 540.0)) + floor(uZaman * 24.0)) - 0.5) * 0.16;
  float v = smoothstep(0.98, 0.32, length((vUv - 0.5) * vec2(1.0, 0.8)));
  float g = clamp(pow(clamp(l * 2.4, 0.0, 1.0), 0.75) + n + 0.03, 0.0, 1.0) * v;
  float sc = 0.88 + 0.12 * sin(vUv.y * 1100.0);
  gl_FragColor = vec4(vec3(0.18, 1.0, 0.32) * g * sc, 1.0); }`;

/** "boylam,enlem,..." halkaları → çizgi parçaları geometrisi */
function cizgiGeo(halkalar: string[], r: number) {
  const p: number[] = [];
  for (const s of halkalar) {
    const k = s.split(',').map(Number);
    for (let i = 0; i + 3 < k.length; i += 2) { const a = vek(k[i + 1], k[i], r), b = vek(k[i + 3], k[i + 2], r); p.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
}
/** Yakınlaşınca görünen büyük dünya şehirleri (genel bilgi koordinatları) */
const DUNYA_SEHIR: [string, number, number][] = [
  ['Londra', 51.51, -0.13], ['Paris', 48.86, 2.35], ['Berlin', 52.52, 13.4], ['Roma', 41.9, 12.5], ['Madrid', 40.42, -3.7], ['Viyana', 48.21, 16.37],
  ['Atina', 37.98, 23.73], ['Sofya', 42.7, 23.32], ['Bükreş', 44.43, 26.1], ['Belgrad', 44.79, 20.45], ['Varşova', 52.23, 21.01], ['Kiev', 50.45, 30.52],
  ['Moskova', 55.76, 37.62], ['Tiflis', 41.72, 44.79], ['Erivan', 40.18, 44.51], ['Bakü', 40.41, 49.87], ['Tahran', 35.69, 51.39], ['Bağdat', 33.31, 44.36],
  ['Şam', 33.51, 36.29], ['Beyrut', 33.89, 35.5], ['Kudüs', 31.77, 35.21], ['Amman', 31.95, 35.93], ['Kahire', 30.04, 31.24], ['Riyad', 24.71, 46.68],
  ['Dubai', 25.2, 55.27], ['Lefkoşa', 35.19, 33.38], ['Tunus', 36.81, 10.18], ['Cezayir', 36.75, 3.06], ['Rabat', 34.02, -6.84], ['Lagos', 6.52, 3.38],
  ['Nairobi', -1.29, 36.82], ['Johannesburg', -26.2, 28.05], ['Delhi', 28.61, 77.21], ['Mumbai', 19.08, 72.88], ['Pekin', 39.9, 116.4], ['Şanghay', 31.23, 121.47],
  ['Tokyo', 35.68, 139.69], ['Seul', 37.57, 126.98], ['Singapur', 1.35, 103.82], ['Cakarta', -6.2, 106.85], ['Sidney', -33.87, 151.21], ['New York', 40.71, -74.01],
  ['Washington', 38.91, -77.04], ['Los Angeles', 34.05, -118.24], ['Meksiko', 19.43, -99.13], ['São Paulo', -23.55, -46.63], ['Buenos Aires', -34.6, -58.38],
  ['Toronto', 43.65, -79.38], ['Taşkent', 41.3, 69.24], ['Astana', 51.17, 71.45], ['Bişkek', 42.87, 74.59], ['Aşkabat', 37.95, 58.38],
];
/** Halkaların yakınlaşınca küçülmesi için ortak çarpan (her karede kamera uzaklığından) */
const BUYUT = { value: 1 };
const HALKA_VS = `uniform float uBuyut; attribute float aMag; attribute float aFaz; attribute float aTr; varying vec2 vUv; varying float vMag; varying float vFaz; varying float vTr;
void main(){ vUv = uv; vMag = aMag; vFaz = aFaz; vTr = aTr; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * uBuyut, 1.0); }`;
const HALKA_FS = `uniform float uZaman, uOpak; uniform vec3 uRenk, uRenkTr; varying vec2 vUv; varying float vMag; varying float vFaz; varying float vTr;
void main(){ float r = length(vUv - 0.5) * 2.0; float ph = fract(uZaman * (0.35 + vMag * 0.04) + vFaz);
  float halka = smoothstep(0.09, 0.0, abs(r - ph)) * (1.0 - ph); float merkez = smoothstep(0.16, 0.0, r);
  vec3 c = mix(uRenk, uRenkTr, vTr); float a = (halka * 0.9 + merkez) * uOpak * (0.55 + 0.45 * vTr + vMag * 0.05);
  gl_FragColor = vec4(c * a, 1.0); }`;
const NOKTA_VS = `attribute float aTohum; attribute float aBoy; uniform float uZaman, uOlcek, uTitre; varying float vT;
void main(){ vT = aTohum; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  float tit = 1.0 + uTitre * 0.5 * sin(uZaman * (9.0 + aTohum * 7.0) + aTohum * 40.0);
  gl_PointSize = aBoy * uOlcek * tit / max(1.9, -mv.z); }`;
const NOKTA_FS = `uniform vec3 uRenk, uRenk2; uniform float uOpak, uZaman, uTitre; varying float vT;
void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, r);
  float tit = mix(1.0, 0.55 + 0.45 * sin(uZaman * 13.0 + vT * 60.0), uTitre);
  gl_FragColor = vec4(mix(uRenk, uRenk2, vT) * a * uOpak * tit, 1.0); }`;

export class GozKuresi {
  readonly renderer: THREE.WebGLRenderer;
  private sahne = new THREE.Scene();
  private kamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 100);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private dunya = new THREE.Group();
  private kiyiDetay: THREE.LineSegments | null = null; private sinirDetay: THREE.LineSegments | null = null; private detayIstendi = false;
  private bloomTaban = 0.72;
  /** Gerçek uydu görüntüsü (NASA GIBS): temel küre dokusu + yakın plan Landsat karoları */
  private goruntu!: UyduGoruntu;
  private goruntuAcik = true;
  private goruntuK = 0;
  private egimSon = 0;
  /** Kokpit: kilitli uçağın konumundan uçuş yönüne bakış */
  private kokpitAcik = false; private kokpitK = 0;
  /** Ekran göstergeleri için anlık durum */
  anlik = { irtifaKm: 0, lat: 0, lon: 0, mpp: 0, goruntu: false, landsat: false, kokpit: false };
  private ucusIz: THREE.LineBasicMaterial | null = null;
  private sehirler: { id: string; lat: number; lon: number; metin: string }[] = [];
  private kabuk!: THREE.Mesh; private hale!: THREE.Mesh; private kiyi!: THREE.LineSegments; private sinir!: THREE.LineSegments; private ag!: THREE.LineSegments;
  private katman: Partial<Record<GorselKatman, THREE.Object3D>> = {};
  private malzeme: THREE.ShaderMaterial[] = [];
  private uydular: UyduIz[] = [];
  private uyduNokta: THREE.Points | null = null;
  private uyduYorunge: THREE.Line[] = [];
  private etiketler: Etiket[] = [];
  private kayit = false;
  // Uydu bulutu (aktif uydu örneklemi): her karede bir dilimi yeniden hesaplanır
  private bulut: sat.SatRec[] = [];
  private bulutNokta: THREE.Points | null = null;
  private bulutSira = 0;
  // Tıklanabilir uçaklar ve askerî uçaklar
  private secilebilir: Secilebilir[] = [];
  private depremler: { id: string; lat: number; lon: number; mag: number; yer: string; t: number; derinlik: number; tr?: boolean }[] = [];
  private yanginlar: [number, number, number][] = [];
  private kameralar: { id: string; ad: string; lat: number; lon: number; canli?: boolean }[] = [];
  // Kilit
  private hedef: Hedef | null = null;
  private hedefCizim: THREE.Group | null = null;
  private takip = false;
  private takipUzak = 1.9;
  /** Kilitli hedefin ekran konumu (DOM nişangâhı için) */
  hedefEkran: { x: number; y: number; gor: boolean } | null = null;
  /** Kilitli hedefin anlık konumu (kart için) */
  hedefKonum: { lat: number; lon: number; km?: number; hiz?: number } | null = null;
  // Deprem alarmı
  private alarm: { mesh: THREE.InstancedMesh; bas: number } | null = null;
  private filtrePass: ShaderPass;
  private gorunurluk: Record<GorselKatman, boolean> = { deprem: true, ucus: true, askeri: true, yangin: true, uydu: true, haber: true, siber: true, hava: true, kamera: true };
  private acilisSira: Record<GorselKatman, number> = { deprem: 0, ucus: 1, askeri: 1.5, yangin: 2, uydu: 3, haber: 4, siber: 5, hava: 6, kamera: 6.5 };
  private olcek = 1;
  private dikey = false;
  // Kamera: küre döner (boylam, enlem), uzaklık zoom'la
  private odak = { lat: 25, lon: 30, uzak: 3.4 };
  private gecis: { bas: number; sure: number; den: { lat: number; lon: number; uzak: number }; e: { lat: number; lon: number; uzak: number }; log?: boolean } | null = null;
  private serbest = true; private serbestBas = 0; private serbestLon = 30;
  /** Son render'daki görünür etiketler (DOM/HUD için) */
  ekranEtiketleri: { id: string; x: number; y: number; metin: string; tur: Etiket['tur'] | 'sehir' }[] = [];
  /** Turkiye'deki siber nabzın ekran konumu */
  private renk = { ana: new THREE.Color('#ff2a2a'), koyu: new THREE.Color('#8b0000'), cekirdek: new THREE.Color('#ffd6cf'), acik: new THREE.Color('#ff8a7a') };

  constructor(canvas: HTMLCanvasElement, o: { kayit?: boolean; bloom?: { guc: number; yaricap: number; esik: number } } = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: !!o.kayit, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.sahne, this.kamera));
    const b = o.bloom ?? { guc: 0.9, yaricap: 0.5, esik: 0.15 };
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), b.guc * 0.8, b.yaricap, b.esik);
    this.bloomTaban = b.guc * 0.8;
    this.composer.addPass(this.bloom);
    this.filtrePass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uMod: { value: 0 }, uZaman: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FILTRE_FS });
    this.composer.addPass(this.filtrePass);
    this.composer.addPass(new OutputPass());
    this.kayit = !!o.kayit;
    this.dunya.rotation.order = 'XYZ';
    this.sahne.add(this.dunya);
    this.goruntu = new UyduGoruntu(this.renderer);
    this.dunya.add(this.goruntu.grup);
    this.kur();
  }
  /** Uydu görüntüsünü aç/kapat (kapalıyken saf hologram) */
  goruntuAyarla(acik: boolean) { this.goruntuAcik = acik; if (acik) this.goruntu.temelYukle(); }
  get goruntuDurum() { return this.goruntuAcik; }

  private kur() {
    // Küre: koyu gövde + turuncu kenar ışıması
    // Gövde: hologram (koyu + kırmızı kenar ışıması) ile gerçek Dünya görüntüsü (Mercator doku) arasında karışım
    this.kabuk = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 112), new THREE.ShaderMaterial({
      uniforms: { uRenk: { value: this.renk.ana }, uOpak: { value: 1 }, uGoruntu: { value: 0 }, uDoku: { value: null }, uKenar: { value: 1 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: `uniform vec3 uRenk; uniform float uOpak, uGoruntu, uKenar; uniform sampler2D uDoku; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){ float f = pow(1.0 - max(0.0, dot(vN, vV)), 3.0) * uKenar; vec3 holo = vec3(0.022, 0.009, 0.006) + uRenk * f * 0.75; vec3 c = holo;
          if (uGoruntu > 0.001) { vec3 p = normalize(vP); float lat = clamp(asin(clamp(p.y, -1.0, 1.0)), -1.4844, 1.4844); float lon = atan(p.x, p.z);
            vec2 uv = vec2(lon / 6.2831853 + 0.5, 0.5 + log(tan(0.7853982 + lat * 0.5)) / 6.2831853);
            vec3 im = texture2D(uDoku, uv).rgb; float g = dot(im, vec3(0.299, 0.587, 0.114)); im = mix(vec3(g), im, 0.8) * 0.92;
            c = mix(holo, im + uRenk * f * 0.4, uGoruntu); }
          gl_FragColor = vec4(c * uOpak, 1.0); }`,
    }));
    this.dunya.add(this.kabuk);
    // Atmosfer halesi (arka yüz)
    this.hale = new THREE.Mesh(new THREE.SphereGeometry(1.14, 64, 48), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uRenk: { value: this.renk.ana }, uOpak: { value: 1 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uRenk; uniform float uOpak; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(max(0.0, 0.62 - dot(vN, vV) * -1.0) , 4.0); gl_FragColor = vec4(uRenk * f * 1.4 * uOpak, 1.0); }',
    }));
    this.sahne.add(this.hale);
    const cizgiler = cizgiGeo;
    this.kiyi = new THREE.LineSegments(cizgiler(LAND, 1.002), new THREE.LineBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sinir = new THREE.LineSegments(cizgiler(BORDERS, 1.0015), new THREE.LineBasicMaterial({ color: '#ff5a4a', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    // Enlem-boylam ağı
    const ag: number[] = [];
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 4) { const a = vek(lat, lon, 1.001), b = vek(lat, lon + 4, 1.001); ag.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    for (let lon = -180; lon < 180; lon += 30) for (let lat = -84; lat < 84; lat += 4) { const a = vek(lat, lon, 1.001), b = vek(lat + 4, lon, 1.001); ag.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    this.ag = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ag, 3)), new THREE.LineBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.dunya.add(this.kiyi, this.sinir, this.ag);
    // Şehir adları (yalnızca yakınlaşınca): 81 il merkezi + büyük dünya şehirleri
    const buyukHarf = (x: string) => x.charAt(0).toLocaleUpperCase('tr') + x.slice(1);
    this.sehirler = [
      ...DUNYA_SEHIR.map(([ad, lat, lon]) => ({ id: 'w-' + ad, lat, lon, metin: ad.toLocaleUpperCase('tr') })),
      ...Object.entries(CITIES).map(([ad, [lon, lat]]) => ({ id: 'c-' + ad, lat, lon, metin: buyukHarf(ad) })),
    ];
  }

  private noktaMalzeme(r1: THREE.Color, r2: THREE.Color, titre = 0) {
    const m = new THREE.ShaderMaterial({ vertexShader: NOKTA_VS, fragmentShader: NOKTA_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uZaman: { value: 0 }, uOlcek: { value: 1 }, uTitre: { value: titre }, uOpak: { value: 1 }, uRenk: { value: r1 }, uRenk2: { value: r2 } } });
    this.malzeme.push(m);
    return m;
  }
  private katmanKoy(ad: GorselKatman, o: THREE.Object3D) {
    const eski = this.katman[ad];
    if (eski) { this.dunya.remove(eski); eski.traverse(x => { (x as THREE.Mesh).geometry?.dispose?.(); }); }
    this.katman[ad] = o;
    this.dunya.add(o);
  }

  /** Veriyi katmanlara dök (yeni veri geldikçe çağrılır) */
  veri(v: GozVeri) {
    const k = v.katmanlar;
    const r = tohumlu(7);
    // Depremler
    const dep = [...(k.deprem_tr?.durum !== 'yok' ? (k.deprem_tr?.items ?? []).map(d => ({ ...d, tr: true })) : []), ...(k.deprem_dunya?.durum !== 'yok' ? (k.deprem_dunya?.items ?? []) : [])]
      .filter((d: any) => d.mag >= (d.tr ? 1.5 : 2.5)).slice(0, 1600);
    this.depremler = dep as Nesne[] & any;
    this.yanginlar = (k.yangin?.durum !== 'yok' ? k.yangin?.items ?? [] : []) as [number, number, number][];
    if (dep.length) {
      const geo = new THREE.PlaneGeometry(1, 1);
      const m = new THREE.ShaderMaterial({ vertexShader: HALKA_VS, fragmentShader: HALKA_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uBuyut: BUYUT, uZaman: { value: 0 }, uOpak: { value: 1 }, uRenk: { value: this.renk.ana }, uRenkTr: { value: this.renk.cekirdek } } });
      this.malzeme.push(m);
      const im = new THREE.InstancedMesh(geo, m, dep.length);
      const mag = new Float32Array(dep.length), faz = new Float32Array(dep.length), tr = new Float32Array(dep.length);
      const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1);
      dep.forEach((d: any, i) => {
        const p = vek(d.lat, d.lon, 1.003), n = p.clone().normalize();
        const s = 0.012 + Math.pow(Math.max(0, d.mag), 1.7) * 0.0065;
        q.setFromUnitVectors(z, n); mat.compose(p, q, new THREE.Vector3(s, s, s)); im.setMatrixAt(i, mat);
        mag[i] = d.mag; faz[i] = r(); tr[i] = d.tr ? 1 : 0;
      });
      geo.setAttribute('aMag', new THREE.InstancedBufferAttribute(mag, 1));
      geo.setAttribute('aFaz', new THREE.InstancedBufferAttribute(faz, 1));
      geo.setAttribute('aTr', new THREE.InstancedBufferAttribute(tr, 1));
      im.frustumCulled = false;
      this.katmanKoy('deprem', im);
    }
    // Uçuşlar: nokta + yön izi
    const ucak = k.ucus?.durum !== 'yok' ? (k.ucus?.items ?? []) as [number, number, number, number, string, string, string?][] : [];
    this.secilebilir = ucak.filter(u => u[6]).map(u => ({ hex: u[6]!, lat: u[0], lon: u[1], irtifa: u[3] }));
    if (ucak.length) {
      const g = new THREE.Group();
      const p = new Float32Array(ucak.length * 3), t = new Float32Array(ucak.length), b = new Float32Array(ucak.length), iz: number[] = [];
      ucak.forEach(([lat, lon, yon, irt], i) => {
        const rr = 1.006 + (Math.min(13000, irt || 0) / 1000 / 6371) * 8; // irtifa metre; 8× abartılı (görünür olsun)
        const v = vek(lat, lon, rr); p.set([v.x, v.y, v.z], i * 3); t[i] = r(); b[i] = 6;
        // Yönün tersine 0,6° iz
        const d = 0.6, la2 = lat - Math.cos(yon * RAD) * d, lo2 = lon - Math.sin(yon * RAD) * d / Math.max(0.2, Math.cos(lat * RAD));
        const w = vek(la2, lo2, rr); iz.push(v.x, v.y, v.z, w.x, w.y, w.z);
      });
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('aTohum', new THREE.BufferAttribute(t, 1)); pg.setAttribute('aBoy', new THREE.BufferAttribute(b, 1));
      g.add(new THREE.Points(pg, this.noktaMalzeme(new THREE.Color('#ffe6e0'), this.renk.acik)));
      this.ucusIz = new THREE.LineBasicMaterial({ color: '#ff6a5a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
      g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(iz, 3)), this.ucusIz));
      this.katmanKoy('ucus', g);
    }
    // Askerî uçaklar: kırmızı nokta + yön izi; keşif uçakları ve Karadeniz'dekiler etiketli
    const mil = (k.askeri?.durum !== 'yok' ? k.askeri?.items ?? [] : []) as { hex: string; cs: string; lat: number; lon: number; yon: number | null; irtifa: number | null; kesif: string | null; tanim: string | null; tip: string | null }[];
    this.etiketler = this.etiketler.filter(e => e.tur !== 'askeri');
    if (mil.length) {
      const g = new THREE.Group();
      const p = new Float32Array(mil.length * 3), t = new Float32Array(mil.length), b = new Float32Array(mil.length), iz: number[] = [];
      mil.forEach((m, i) => {
        const rr = 1.006 + (Math.min(15000, m.irtifa || 0) / 1000 / 6371) * 8;
        const v = vek(m.lat, m.lon, rr); p.set([v.x, v.y, v.z], i * 3); t[i] = m.kesif ? 1 : 0.2; b[i] = m.kesif ? 16 : 9;
        if (m.yon != null) { const d = 0.9, la2 = m.lat - Math.cos(m.yon * RAD) * d, lo2 = m.lon - Math.sin(m.yon * RAD) * d / Math.max(0.2, Math.cos(m.lat * RAD)); const w = vek(la2, lo2, rr); iz.push(v.x, v.y, v.z, w.x, w.y, w.z); }
        const kd = m.lat >= 40.5 && m.lat <= 47 && m.lon >= 27 && m.lon <= 42;
        if (m.kesif || kd) this.etiketler.push({ id: 'a-' + m.hex, lat: m.lat, lon: m.lon, r: rr, metin: `◆ ${(m.kesif ?? m.tanim ?? m.tip ?? 'ASKERÎ').split(' ').slice(0, 2).join(' ')}${m.cs ? ' · ' + m.cs : ''}`, tur: 'askeri' });
        this.secilebilir.push({ hex: m.hex, lat: m.lat, lon: m.lon, irtifa: m.irtifa ?? 0 });
      });
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('aTohum', new THREE.BufferAttribute(t, 1)); pg.setAttribute('aBoy', new THREE.BufferAttribute(b, 1));
      g.add(new THREE.Points(pg, this.noktaMalzeme(new THREE.Color('#ff2a10'), new THREE.Color('#ffffff'), 0.4)));
      g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(iz, 3)), new THREE.LineBasicMaterial({ color: '#ff3b1f', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })));
      this.katmanKoy('askeri', g);
    }
    // Yangınlar
    const yan = k.yangin?.durum !== 'yok' ? (k.yangin?.items ?? []) as [number, number, number][] : [];
    if (yan.length) {
      const p = new Float32Array(yan.length * 3), t = new Float32Array(yan.length), b = new Float32Array(yan.length);
      yan.forEach(([lat, lon, frp], i) => { const v = vek(lat, lon, 1.004); p.set([v.x, v.y, v.z], i * 3); t[i] = r(); b[i] = 7 + Math.min(14, Math.sqrt(frp || 1) * 1.2); });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aTohum', new THREE.BufferAttribute(t, 1)); g.setAttribute('aBoy', new THREE.BufferAttribute(b, 1));
      this.katmanKoy('yangin', new THREE.Points(g, this.noktaMalzeme(new THREE.Color('#ff2a10'), new THREE.Color('#ffb08a'), 1)));
    }
    // Web kameraları (Windy): soluk beyaz noktalar
    // Web kameraları: soluk beyaz = anlık fotoğraf; parlak ve titreyen = canlı video (YouTube yayını ya da Windy canlı oynatıcı)
    this.kameralar = (k.kamera?.durum !== 'yok' ? (k.kamera?.items ?? []) : []) as { id: string; ad: string; lat: number; lon: number; canli?: boolean }[];
    const kg = new THREE.Group();
    for (const canli of [false, true]) {
      const l = this.kameralar.filter(c => !!c.canli === canli);
      if (!l.length) continue;
      const p = new Float32Array(l.length * 3), t = new Float32Array(l.length), b = new Float32Array(l.length);
      l.forEach((c, i) => { const v = vek(c.lat, c.lon, 1.003); p.set([v.x, v.y, v.z], i * 3); t[i] = r(); b[i] = canli ? 9 : 6; });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aTohum', new THREE.BufferAttribute(t, 1)); g.setAttribute('aBoy', new THREE.BufferAttribute(b, 1));
      kg.add(new THREE.Points(g, canli ? this.noktaMalzeme(new THREE.Color('#ffffff'), new THREE.Color('#ff5a4a'), 0.6) : this.noktaMalzeme(new THREE.Color('#f4ebe8'), new THREE.Color('#ffffff'), 0)));
    }
    this.katmanKoy('kamera', kg);
    // Uydular: TLE → satrec; yörünge çizgisi bir dönem
    this.uydular = [];
    for (const u of (k.uydu?.durum !== 'yok' ? k.uydu?.items ?? [] : []) as { ad: string; tle1: string; tle2: string; grup: 'istasyon' | 'turk' }[]) {
      try { const rec = sat.twoline2satrec(u.tle1, u.tle2); this.uydular.push({ ad: u.ad, grup: u.grup, rec, donem: (2 * Math.PI) / rec.no }); } catch { /* bozuk TLE */ }
    }
    this.uyduKur(new Date(v.zaman));
    // Siber nabız ve hava uyarıları (Türkiye ve şehirler)
    const g = new THREE.Group();
    if (k.siber && k.siber.durum !== 'yok') {
      const m = new THREE.ShaderMaterial({ vertexShader: HALKA_VS, fragmentShader: HALKA_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uBuyut: BUYUT, uZaman: { value: 0 }, uOpak: { value: 1 }, uRenk: { value: new THREE.Color('#ff3b1f') }, uRenkTr: { value: new THREE.Color('#ff3b1f') } } });
      this.malzeme.push(m);
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.setAttribute('aMag', new THREE.InstancedBufferAttribute(new Float32Array([6]), 1));
      geo.setAttribute('aFaz', new THREE.InstancedBufferAttribute(new Float32Array([0]), 1));
      geo.setAttribute('aTr', new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
      const im = new THREE.InstancedMesh(geo, m, 1);
      const p = vek(39, 35, 1.005), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.clone().normalize());
      im.setMatrixAt(0, new THREE.Matrix4().compose(p, q, new THREE.Vector3(0.28, 0.28, 0.28)));
      im.frustumCulled = false;
      g.add(im);
    }
    this.katmanKoy('siber', g);
    const hava = (k.hava?.durum !== 'yok' ? k.hava?.items ?? [] : []) as { lat: number; lon: number; uyarilar: string[]; ev?: boolean }[];
    if (hava.length) {
      const p = new Float32Array(hava.length * 3), t = new Float32Array(hava.length), b = new Float32Array(hava.length);
      hava.forEach((h, i) => { const v = vek(h.lat, h.lon, 1.004); p.set([v.x, v.y, v.z], i * 3); t[i] = h.uyarilar.length ? 1 : 0.1; b[i] = h.uyarilar.length ? 22 : h.ev ? 16 : 8; });
      const hg = new THREE.BufferGeometry();
      hg.setAttribute('position', new THREE.BufferAttribute(p, 3)); hg.setAttribute('aTohum', new THREE.BufferAttribute(t, 1)); hg.setAttribute('aBoy', new THREE.BufferAttribute(b, 1));
      this.katmanKoy('hava', new THREE.Points(hg, this.noktaMalzeme(new THREE.Color('#ffe2dc'), new THREE.Color('#ff3b1f'))));
    }
    // Etiketler: haber kartları (yerli manşet), siber sayacı, ISS ve Türk uyduları (uyduKur'da)
    const haber = (k.haber?.durum !== 'yok' ? k.haber?.items ?? [] : []) as { baslik: string; yer: string | null; lat: number | null; lon: number | null }[];
    const yerler = new Set<string>();
    this.etiketler = this.etiketler.filter(e => e.tur === 'uydu' || e.tur === 'askeri' || e.tur === 'rota' || e.tur === 'ucak');
    for (const h of haber) {
      if (h.lat == null || h.lon == null || !h.yer || yerler.has(h.yer) || yerler.size >= 8) continue;
      yerler.add(h.yer);
      this.etiketler.push({ id: 'h-' + h.yer, lat: h.lat, lon: h.lon, r: 1.01, metin: `${h.yer.toLocaleUpperCase('tr')} · ${h.baslik.length > 64 ? h.baslik.slice(0, 62) + '…' : h.baslik}`, tur: 'haber' });
    }
    this.katmanKoy('haber', new THREE.Group()); // haber kartları DOM'da; görünürlük bu grupla yönetilir
    if (k.siber && k.siber.durum !== 'yok') this.etiketler.push({ id: 'siber', lat: 39, lon: 35, r: 1.01, metin: `${k.siber.summary.malicious_links_today ?? 0} zararlı link · USOM ${(k.siber.summary.usom_list_size as number | null)?.toLocaleString('tr-TR') ?? '—'}`, tur: 'siber' });
    this.gorunurlukUygula();
  }

  private uyduKur(an: Date) {
    for (const y of this.uyduYorunge) { this.dunya.remove(y); y.geometry.dispose(); }
    this.uyduYorunge = [];
    this.etiketler = this.etiketler.filter(e => e.tur !== 'uydu');
    if (!this.uydular.length) { if (this.uyduNokta) this.dunya.remove(this.uyduNokta); this.uyduNokta = null; return; }
    const g = new THREE.Group();
    for (const u of this.uydular) {
      const pts: THREE.Vector3[] = [];
      const adim = u.donem / 120;
      for (let i = 0; i <= 120; i++) { const p = this.uyduKonum(u, new Date(an.getTime() + (i - 60) * adim * 60_000)); if (p) pts.push(p); }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: u.grup === 'istasyon' ? '#ffe2dc' : '#ff4a3a', transparent: true, opacity: u.grup === 'istasyon' ? 0.45 : 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.uyduYorunge.push(l); g.add(l);
      if (u.ad.startsWith('ISS') || u.grup === 'turk') this.etiketler.push({ id: 'u-' + u.ad, lat: 0, lon: 0, r: 0, metin: u.ad.replace(/ \(.*\)$/, '').replace(/^TURKSAT/, 'Türksat').replace(/^GOKTURK/, 'Göktürk').replace(/^IMECE/, 'İMECE'), tur: 'uydu' });
    }
    const p = new Float32Array(this.uydular.length * 3), t = new Float32Array(this.uydular.length), b = new Float32Array(this.uydular.length);
    this.uydular.forEach((u, i) => { t[i] = u.grup === 'istasyon' ? 1 : 0.3; b[i] = u.grup === 'istasyon' ? 26 : 16; });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('aTohum', new THREE.BufferAttribute(t, 1)); pg.setAttribute('aBoy', new THREE.BufferAttribute(b, 1));
    this.uyduNokta = new THREE.Points(pg, this.noktaMalzeme(new THREE.Color('#ff7a6a'), new THREE.Color('#fff0ee')));
    g.add(this.uyduNokta);
    if (this.bulutNokta) g.add(this.bulutNokta);
    this.katmanKoy('uydu', g);
  }

  /** Aktif uydu örneklemi (TLE) → küçük noktalar bulutu (LEO kabuğu ve GEO halkası) */
  uyduBulutu(ornek: [string, string, string][], an = new Date()) {
    this.bulut = [];
    for (const [, a, b] of ornek) { try { this.bulut.push(sat.twoline2satrec(a, b)); } catch { /* bozuk TLE */ } }
    const n = this.bulut.length;
    const p = new Float32Array(n * 3), t = new Float32Array(n), b = new Float32Array(n);
    const r = tohumlu(11);
    for (let i = 0; i < n; i++) { t[i] = r() * 0.6; b[i] = 2.6; }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('aTohum', new THREE.BufferAttribute(t, 1)); pg.setAttribute('aBoy', new THREE.BufferAttribute(b, 1));
    const eski = this.bulutNokta;
    this.bulutNokta = new THREE.Points(pg, this.noktaMalzeme(new THREE.Color('#ff9a8a'), new THREE.Color('#fff0ee')));
    this.bulutNokta.frustumCulled = false;
    this.bulutGuncelle(an, n);
    const grup = this.katman.uydu;
    if (grup) { if (eski) grup.remove(eski); grup.add(this.bulutNokta); }
  }
  private bulutGuncelle(an: Date, adet: number) {
    if (!this.bulutNokta || !this.bulut.length) return;
    const pa = this.bulutNokta.geometry.getAttribute('position') as THREE.BufferAttribute;
    const gmst = sat.gstime(an);
    for (let k = 0; k < Math.min(adet, this.bulut.length); k++) {
      const i = this.bulutSira = (this.bulutSira + 1) % this.bulut.length;
      const pv = sat.propagate(this.bulut[i], an);
      if (!pv || typeof pv.position === 'boolean' || !pv.position) { pa.setXYZ(i, 0, 0, 0); continue; }
      const g = sat.eciToGeodetic(pv.position, gmst);
      const v = vek(sat.degreesLat(g.latitude), sat.degreesLong(g.longitude), uyduR(g.height));
      pa.setXYZ(i, v.x, v.y, v.z);
    }
    pa.needsUpdate = true;
  }

  // ---------------------------------------------------------------- Kilit, rota, yakın uçaklar, alarm, filtre

  /** Hedefe kilitlen (kamera geçişle gider, sonra takip eder). null: kilidi bırak. */
  kilitle(h: Hedef | null, t: number) {
    this.hedef = h;
    if (this.hedefCizim) { this.dunya.remove(this.hedefCizim); this.hedefCizim.traverse(x => (x as THREE.Mesh).geometry?.dispose?.()); this.hedefCizim = null; }
    this.etiketler = this.etiketler.filter(e => e.tur !== 'rota');
    if (!h || h.tur !== 'ucak') this.kokpitAcik = false;
    if (!h) { this.takip = false; this.hedefEkran = null; this.hedefKonum = null; this.serbestBirak(t); return; }
    const p = this.hedefNokta(new Date());
    this.takipUzak = h.tur === 'iss' ? 2.0 : h.tur === 'uydu' ? 2.6 : h.tur === 'nokta' ? 1.55 : 1.38;
    this.odakla(p.lat, p.lon, 3 / (this.takipUzak - 1), t, 1.6);
    this.takip = true;
    this.rotaCiz(h);
  }
  /** Kilitli uçağın yeni konumu (sunucudan); rota değiştiyse yeniden çizer */
  hedefGuncelle(h: Partial<Hedef>) {
    if (!this.hedef) return;
    const rotaDegisti = h.rota !== undefined && JSON.stringify(h.rota) !== JSON.stringify(this.hedef.rota);
    Object.assign(this.hedef, h);
    if (rotaDegisti) { if (this.hedefCizim) this.dunya.remove(this.hedefCizim); this.hedefCizim = null; this.etiketler = this.etiketler.filter(e => e.tur !== 'rota'); this.rotaCiz(this.hedef); }
  }
  kilitli() { return this.hedef; }
  private rotaCiz(h: Hedef) {
    const g = new THREE.Group();
    if (h.rota) {
      const pts = buyukDaire(h.rota.kalkis, h.rota.varis);
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffe2dc', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })));
      this.etiketler.push({ id: 'r-k', lat: h.rota.kalkis.lat, lon: h.rota.kalkis.lon, r: 1.006, metin: `▲ ${h.rota.kalkis.sehir.toLocaleUpperCase('tr')}`, tur: 'rota' });
      this.etiketler.push({ id: 'r-v', lat: h.rota.varis.lat, lon: h.rota.varis.lon, r: 1.006, metin: `▼ ${h.rota.varis.sehir.toLocaleUpperCase('tr')}`, tur: 'rota' });
    }
    this.hedefCizim = g;
    this.dunya.add(g);
  }
  /** Hedefin şimdiki konumu (lat, lon, görsel yarıçap) */
  private hedefNokta(an: Date): { lat: number; lon: number; r: number; km?: number; hiz?: number } {
    const h = this.hedef!;
    if (h.tur === 'nokta') return { lat: h.lat, lon: h.lon, r: 1.004 };
    if (h.tur === 'iss' || h.tur === 'uydu') {
      const u = h.tur === 'iss' ? this.uydular.find(x => x.ad.startsWith('ISS')) : this.uydular.find(x => x.ad === h.ad);
      const pv = u && sat.propagate(u.rec, an);
      if (pv && typeof pv.position !== 'boolean' && pv.position && pv.velocity && typeof pv.velocity !== 'boolean') {
        const g = sat.eciToGeodetic(pv.position, sat.gstime(an));
        const v = pv.velocity;
        return { lat: sat.degreesLat(g.latitude), lon: sat.degreesLong(g.longitude), r: uyduR(g.height), km: g.height, hiz: Math.hypot(v.x, v.y, v.z) * 3600 };
      }
      return { lat: h.lat, lon: h.lon, r: 1.2 };
    }
    const p = oluHesap(h, an.getTime());
    return { ...p, r: 1.006 + (Math.min(13000, h.irtifa || 0) / 1000 / 6371) * 8 };
  }
  /** Ekranda (x, y) noktasına en yakın görünür nesne: uçak, uydu, deprem ya da yangın (öncelik bu sırayla, en fazla 22 px) */
  enYakinNesne(x: number, y: number, w: number, h: number): Nesne | null {
    const yakin = <T,>(l: T[], konum: (o: T) => THREE.Vector3, esik = 22) => {
      let en: { o: T; d: number } | null = null;
      for (const o of l) { const s = this.ekran(konum(o), w, h); if (!s.gor) continue; const d = Math.hypot(s.x - x, s.y - y); if (d < esik && (!en || d < en.d)) en = { o, d }; }
      return en;
    };
    const ad: [GorselKatman, () => Nesne | null][] = [
      ['ucus', () => { const hex = this.enYakinUcak(x, y, w, h); return hex ? { tur: 'ucak', hex } : null; }],
      ['uydu', () => { const an = new Date(); const e = yakin(this.uydular, u => { return this.uyduKonum(u, an) ?? new THREE.Vector3(0, 0, -99); }); return e ? { tur: 'uydu', ad: e.o.ad } : null; }],
      ['kamera', () => { const e = yakin(this.kameralar, c => vek(c.lat, c.lon, 1.003), 20); return e ? { tur: 'kamera', ...e.o } : null; }],
      ['deprem', () => { const e = yakin(this.depremler, d => vek(d.lat, d.lon, 1.003), 18); return e ? { tur: 'deprem', ...e.o, tr: !!e.o.tr } : null; }],
      ['yangin', () => { const e = yakin(this.yanginlar, f => vek(f[0], f[1], 1.002), 10); return e ? { tur: 'yangin', lat: e.o[0], lon: e.o[1], frp: e.o[2] } : null; }],
    ];
    for (const [k, f] of ad) { if (!this.gorunurluk[k] && !(k === 'ucus' && this.gorunurluk.askeri)) continue; const n = f(); if (n) return n; }
    return null;
  }
  /** Ekranda (x, y) noktasına en yakın uçak (en fazla 24 px) */
  enYakinUcak(x: number, y: number, w: number, h: number): string | null {
    let en: { hex: string; d: number } | null = null;
    for (const u of this.secilebilir) {
      const s = this.ekran(vek(u.lat, u.lon, 1.006 + (Math.min(13000, u.irtifa) / 1000 / 6371) * 8), w, h);
      if (!s.gor) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < 24 && (!en || d < en.d)) en = { hex: u.hex, d };
    }
    return en?.hex ?? null;
  }
  /** Evin üstündeki uçaklar (çağrı kodu etiketli) */
  yakinUcaklar(l: { hex: string; cs: string; lat: number; lon: number; irtifa: number | null }[]) {
    this.etiketler = this.etiketler.filter(e => e.tur !== 'ucak');
    for (const u of l.slice(0, 12)) if (u.cs) this.etiketler.push({ id: 'y-' + u.hex, lat: u.lat, lon: u.lon, r: 1.006 + (Math.min(13000, u.irtifa || 0) / 1000 / 6371) * 8, metin: u.cs, tur: 'ucak' });
    for (const u of l) if (!this.secilebilir.some(s => s.hex === u.hex)) this.secilebilir.push({ hex: u.hex, lat: u.lat, lon: u.lon, irtifa: u.irtifa ?? 0 });
  }
  /** Deprem alarmı: büyük kırmızı dalga (12 sn) */
  depremAlarmi(lat: number, lon: number, mag: number, t: number) {
    if (this.alarm) { this.dunya.remove(this.alarm.mesh); this.alarm.mesh.geometry.dispose(); }
    const m = new THREE.ShaderMaterial({ vertexShader: HALKA_VS, fragmentShader: HALKA_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uBuyut: BUYUT, uZaman: { value: 0 }, uOpak: { value: 1 }, uRenk: { value: new THREE.Color('#ff1a0a') }, uRenkTr: { value: new THREE.Color('#ff2a10') } } });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('aMag', new THREE.InstancedBufferAttribute(new Float32Array([Math.max(4, mag) * 2]), 1));
    geo.setAttribute('aFaz', new THREE.InstancedBufferAttribute(new Float32Array([0]), 1));
    geo.setAttribute('aTr', new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
    const im = new THREE.InstancedMesh(geo, m, 1);
    const p = vek(lat, lon, 1.004), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.clone().normalize());
    const sc = 0.12 + Math.max(0, mag - 2) * 0.05;
    im.setMatrixAt(0, new THREE.Matrix4().compose(p, q, new THREE.Vector3(sc, sc, sc)));
    im.frustumCulled = false;
    this.dunya.add(im);
    this.alarm = { mesh: im, bas: t };
  }
  filtre(mod: Filtre) { this.filtrePass.uniforms.uMod.value = mod === 'termal' ? 1 : mod === 'gece' ? 2 : mod === 'crt' ? 3 : 0; }
  /** SGP4 → dünyaya göre (dönen) konum; küre grubu Dünya ile birlikte döndüğü için ECF/geodetik kullanılır */
  private uyduKonum(u: UyduIz, an: Date): THREE.Vector3 | null {
    const pv = sat.propagate(u.rec, an);
    if (!pv || typeof pv.position === 'boolean' || !pv.position) return null;
    const g = sat.eciToGeodetic(pv.position, sat.gstime(an));
    return vek(sat.degreesLat(g.latitude), sat.degreesLong(g.longitude), uyduR(g.height));
  }

  gorunur(ad: GorselKatman, acik: boolean) { this.gorunurluk[ad] = acik; this.gorunurlukUygula(); }
  gorunurlukDurumu() { return { ...this.gorunurluk }; }
  private gorunurlukUygula() { for (const ad of GORSEL_KATMANLAR) { const o = this.katman[ad]; if (o) o.visible = this.gorunurluk[ad]; } }

  boyut(w: number, h: number, dpr = Math.min(2, window.devicePixelRatio || 1)) {
    this.dikey = h > w * 1.05;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr); this.composer.setSize(w, h);
    this.kamera.aspect = w / h;
    this.kamera.fov = this.dikey ? 58 : 42;
    this.kamera.updateProjectionMatrix();
    this.olcek = (h * dpr) / 1080;
    for (const m of this.malzeme) if (m.uniforms.uOlcek) m.uniforms.uOlcek.value = this.olcek;
  }

  /** Kamera geçişi (t: sahne saati, sn). zoom: 1 uzak … 3.4 yakın */
  odakla(lat: number, lon: number, zoom: number, t: number, sure = 1.8) {
    const su = this.su(t);
    this.gecis = { bas: t, sure, den: su, e: { lat, lon: yakinBoylam(su.lon, lon), uzak: 1 + 3 / Math.max(0.6, zoom) } };
    this.serbest = false;
  }
  /** Dalış: yörüngeden hedefe iniş. İrtifa logaritmik azalır (önce hızlı, sona doğru yavaş); alçakta kamera ufka doğru eğilir. */
  dal(lat: number, lon: number, t: number, uzak = 1.012, sure = 4.6) {
    const su = this.su(t);
    if (!this.goruntuAcik) this.goruntuAyarla(true);
    this.gecis = { bas: t, sure, den: su, e: { lat, lon: yakinBoylam(su.lon, lon), uzak }, log: true };
    this.serbest = false; this.takip = false;
  }
  /** Kokpit görünümü: yalnızca kilitli uçakta. Önce uçağa dalış, sonra uçuş yönüne bakış. */
  kokpit(acik: boolean, t: number): boolean {
    if (acik) {
      if (this.hedef?.tur !== 'ucak' || !this.hedefKonum) return false;
      if (!this.goruntuAcik) this.goruntuAyarla(true);
      this.kokpitAcik = true; this.takip = true;
      this.gecis = { bas: t, sure: 3.4, den: this.su(t), e: { lat: this.hedefKonum.lat, lon: yakinBoylam(this.su(t).lon, this.hedefKonum.lon), uzak: this.kokpitUzak() }, log: true };
      return true;
    }
    if (!this.kokpitAcik) return false;
    this.kokpitAcik = false;
    if (this.hedef && this.hedefKonum) { this.takipUzak = 1.38; this.gecis = { bas: t, sure: 2.6, den: this.su(t), e: { lat: this.hedefKonum.lat, lon: this.su(t).lon, uzak: 1.38 }, log: true }; }
    return true;
  }
  get kokpitte() { return this.kokpitAcik; }
  get karoYukleniyor() { return this.goruntu.yukleniyor; }
  private kokpitUzak() { return 1 + Math.max(0.0016, Math.min(0.004, (this.hedef?.irtifa ?? 10000) / 6371000)); }
  /** Ayrıntılı (50m) kıyı ve sınırlar: ilk yakınlaşmada ayrı parça olarak yüklenir */
  private detayYukle() {
    this.detayIstendi = true;
    void import('../../data/detay').then(({ KIYI_50, SINIR_50 }) => {
      this.kiyiDetay = new THREE.LineSegments(cizgiGeo(KIYI_50, 1.0021), new THREE.LineBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.sinirDetay = new THREE.LineSegments(cizgiGeo(SINIR_50, 1.0016), new THREE.LineBasicMaterial({ color: '#ff8a7a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.kiyiDetay.visible = this.sinirDetay.visible = false;
      this.dunya.add(this.kiyiDetay, this.sinirDetay);
    }).catch(() => { this.detayIstendi = false; });
  }
  /** Elle kaydırma (fare/parmak, CSS pikseli): küre parmağın altında döner. Takip ve serbest dönüş durur; kilit görseli kalır. */
  surukle(dx: number, dy: number, t: number, h: number) {
    if (this.kokpitAcik) return; // kokpitte sürükleme yok
    if (this.gecis || this.serbest || this.takip) { this.odak = { ...this.su(t) }; this.gecis = null; this.serbest = false; this.takip = false; }
    // Ekran merkezinde bir piksel ≈ (uzaklık − 1) · 2·tan(fov/2) / h radyan yüzey
    const k = ((this.odak.uzak - 1) * 2 * Math.tan((this.kamera.fov * RAD) / 2)) / Math.max(1, h) / RAD;
    this.odak.lat = Math.max(-85, Math.min(85, this.odak.lat + dy * k));
    this.odak.lon -= (dx * k) / Math.max(0.35, Math.cos(this.odak.lat * RAD));
  }
  /** Elle yakınlaştırma: oran < 1 yaklaşır, > 1 uzaklaşır. Takipteyken takip uzaklığı değişir. */
  yakinlas(oran: number, t: number) {
    const sinir = (u: number) => Math.max(this.goruntuAcik ? 1.006 : 1.12, Math.min(6, u));
    if (this.takip) { this.takipUzak = sinir(this.takipUzak * oran); if (this.gecis) this.gecis.e.uzak = sinir(this.gecis.e.uzak * oran); return; }
    if (this.gecis || this.serbest) { this.odak = { ...this.su(t) }; this.gecis = null; this.serbest = false; }
    this.odak.uzak = sinir(this.odak.uzak * oran);
  }
  /** Serbest dönüşe dön (odak bırakılır) */
  /** Ekranın ortasındaki yer (kameranın baktığı nokta) */
  bakisMerkezi(t: number) { const su = this.su(t); return { lat: su.lat, lon: ((su.lon + 540) % 360) - 180 }; }
  /** Açılış: küre uzaktan gelir. k: serbest bakış uzaklığının çarpanı (1 normal); sure > 0 ise o sürede yumuşakça varır. */
  acilisUzakligi(k: number, t: number, sure = 0) { this.uzakAnim = { bas: sure ? this.uzakCarpan(t) : k, hedef: k, t0: t, sure }; }
  private uzakAnim = { bas: 1, hedef: 1, t0: 0, sure: 0 };
  private uzakCarpan(t: number) {
    const a = this.uzakAnim;
    if (!a.sure) return a.hedef;
    const x = Math.min(1, Math.max(0, (t - a.t0) / a.sure)), e = 1 - Math.pow(1 - x, 3); // hızlı başlar, yavaşça oturur
    return a.bas + (a.hedef - a.bas) * e;
  }
  serbestBirak(t: number) { const su = this.su(t); this.serbest = true; this.serbestBas = t; this.serbestLon = su.lon; this.odak = su; this.gecis = null; }
  private su(t: number) {
    if (this.gecis) {
      const k = yumusak(this.gecis.bas, this.gecis.bas + this.gecis.sure, t);
      const a = this.gecis.den, b = this.gecis.e;
      if (this.gecis.log) {
        // Konum önce gelir (ilk %55), irtifa baştan sona logaritmik iner
        const kk = yumusak(this.gecis.bas, this.gecis.bas + this.gecis.sure * 0.55, t);
        const u = 1 + Math.exp(Math.log(a.uzak - 1) + (Math.log(b.uzak - 1) - Math.log(a.uzak - 1)) * k);
        return { lat: a.lat + (b.lat - a.lat) * kk, lon: a.lon + (b.lon - a.lon) * kk, uzak: u };
      }
      return { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k, uzak: a.uzak + (b.uzak - a.uzak) * k };
    }
    if (this.serbest) return { lat: 22, lon: this.serbestLon + (t - this.serbestBas) * 7, uzak: (this.dikey ? 3.9 : 3.3) * this.uzakCarpan(t) };
    if (this.takip && this.hedefKonum) return { lat: this.hedefKonum.lat, lon: yakinBoylam(this.odak.lon, this.hedefKonum.lon), uzak: this.kokpitAcik ? this.kokpitUzak() : this.takipUzak + (this.dikey ? 0.35 : 0) };
    return this.odak;
  }

  /** Ekran konumu (CSS pikseli) ve ön yüzde mi */
  ekran(p: THREE.Vector3, w: number, h: number) {
    const dp = p.clone().applyMatrix4(this.dunya.matrixWorld);
    const gor = dp.clone().normalize().dot(this.kamera.position.clone().sub(dp).normalize()) > 0.08;
    const v = dp.project(this.kamera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, gor };
  }

  /**
   * Kare çiz. acilis: katmanların tek tek yanması için açılış saati (sn; null = hepsi açık). seviye: Ultron'un ses seviyesi.
   * w, h: etiketlerin ekran konumu için CSS boyutu.
   */
  render(t: number, o: { acilis: number | null; w: number; h: number; an?: Date }) {
    const an0 = new Date((o.an ?? new Date()).getTime());
    if (this.hedef) { const p = this.hedefNokta(an0); this.hedefKonum = { lat: p.lat, lon: p.lon, km: p.km, hiz: p.hiz }; }
    // Geçiş sırasında hedef hareket eder: geçişin varış noktası hedefi izlesin
    if (this.takip && this.gecis && this.hedefKonum) { this.gecis.e.lat = this.hedefKonum.lat; this.gecis.e.lon = yakinBoylam(this.gecis.den.lon, this.hedefKonum.lon); }
    const su = this.su(t);
    if (this.gecis && t > this.gecis.bas + this.gecis.sure) { this.odak = su; if (this.takip) this.gecis = null; }
    this.dunya.rotation.set(su.lat * RAD, -su.lon * RAD, 0);
    // Alçakta (≲ 450 km) kamera ufka doğru eğilir: yukarıdan bakış yerine "uçuş" görünümü
    const yuk = su.uzak - 1;
    const egimH = this.goruntuAcik ? 0.62 * Math.max(0, Math.min(1, (0.07 - yuk) / 0.055)) : 0;
    this.egimSon += (egimH - this.egimSon) * 0.12;
    const e = this.egimSon, kay = this.dikey && !this.takip ? -0.08 * (1 - Math.min(1, e / 0.2)) : 0;
    const poz = e < 0.002 ? new THREE.Vector3(0, kay, su.uzak) : new THREE.Vector3(0, -Math.sin(e) * yuk, 1 + Math.cos(e) * yuk);
    const bak = e < 0.002 ? new THREE.Vector3(0, kay, 0) : new THREE.Vector3(0, 0, 1);
    const yukari = new THREE.Vector3(0, 1, 0);
    // Kokpit: uçağın biraz arkası ve üstünden, uçuş yönünde ufka bakış (yerel çerçeve: +x doğu, +y kuzey, +z yukarı)
    this.kokpitK += ((this.kokpitAcik && !this.gecis ? 1 : 0) - this.kokpitK) * 0.045;
    if (this.kokpitK > 0.001) {
      const yon = (this.hedef?.yon ?? 0) * RAD, h = new THREE.Vector3(Math.sin(yon), Math.cos(yon), 0);
      const kp = new THREE.Vector3(0, 0, 1 + yuk * 1.15).addScaledVector(h, -yuk * 1.4);
      const kb = new THREE.Vector3(0, 0, 1).addScaledVector(h, 0.05);
      const k = yumusak(0, 1, this.kokpitK);
      poz.lerp(kp, k); bak.lerp(kb, k); yukari.lerp(new THREE.Vector3(0, 0, 1), k).normalize();
    }
    this.kamera.up.copy(yukari); this.kamera.position.copy(poz); this.kamera.lookAt(bak);
    const yakinKes = Math.max(0.0003, Math.min(0.05, yuk * 0.15));
    if (Math.abs(this.kamera.near - yakinKes) / yakinKes > 0.05) { this.kamera.near = yakinKes; this.kamera.updateProjectionMatrix(); }
    this.hale.rotation.copy(this.dunya.rotation);
    for (const m of this.malzeme) m.uniforms.uZaman.value = t;
    // Açılış: küre belirir, sonra katmanlar sırayla
    const ac = o.acilis == null ? 1 : yumusak(0, 1.2, o.acilis);
    (this.kabuk.material as THREE.ShaderMaterial).uniforms.uOpak.value = ac;
    // Kokpitte kamera atmosfer halesinin içinde: hale ve küre kenar ışıması her şeyi kırmızıya boyamasın
    const kk = yumusak(0, 1, this.kokpitK);
    (this.hale.material as THREE.ShaderMaterial).uniforms.uOpak.value = ac * (1 - kk);
    // Yakınlık: 0 uzak (≥ 3,3) … 1 en yakın (1,12). Halkalar küçülür, ışıma azalır, ayrıntılı kıyılar ve şehir adları gelir.
    const yakin = Math.max(0, Math.min(1, (3.3 - su.uzak) / 2.0));
    BUYUT.value = Math.max(0.12, Math.min(1, (su.uzak - 1) / 2.3));
    // Uydu görüntüsü: yörüngede yarı saydam (hologram üstte), yaklaştıkça tam; temel doku gelmeden 0
    if (this.goruntuAcik) this.goruntu.temelYukle();
    const gH = this.goruntuAcik && this.goruntu.temel ? 0.55 + 0.45 * Math.max(0, Math.min(1, (3.0 - su.uzak) / 1.0)) : 0;
    this.goruntuK += (gH - this.goruntuK) * 0.06;
    const gk = this.goruntuK;
    const kabukU = (this.kabuk.material as THREE.ShaderMaterial).uniforms;
    kabukU.uGoruntu.value = gk * ac; kabukU.uDoku.value = this.goruntu.temel; kabukU.uKenar.value = 1 - kk;
    this.goruntu.guncelle({ lat: su.lat, lon: ((su.lon + 540) % 360) - 180, uzak: su.uzak, fov: this.kamera.fov, aspect: this.kamera.aspect, pxY: this.renderer.domElement.height, egim: this.kokpitK > 0.3 ? 1.45 : e, alfa: this.kokpitK > 0.3 ? 4 : undefined, ileri: this.kokpitK > 0.3 ? { yon: this.hedef?.yon ?? 0 } : undefined, opak: this.goruntuAcik ? ac * Math.max(0, Math.min(1, (2.15 - su.uzak) / 0.3)) : 0 });
    // Yerde: vektör çizgiler (deniz seviyesinin km'lerce üstünde) havada asılı görünmesin diye söner
    const yer = Math.max(0, Math.min(1, (1.09 - su.uzak) / 0.05));
    this.bloom.strength = this.bloomTaban * (1 - 0.65 * yakin) * (1 - 0.55 * gk);
    if (su.uzak < 2.4 && !this.detayIstendi) this.detayYukle();
    const d = this.kiyiDetay ? Math.max(0, Math.min(1, (2.4 - su.uzak) / 0.5)) : 0;
    const cz = (1 - 0.45 * gk) * (1 - yer);
    (this.kiyi.material as THREE.LineBasicMaterial).opacity = 0.75 * ac * (1 - d) * cz;
    (this.sinir.material as THREE.LineBasicMaterial).opacity = 0.28 * ac * (1 - d) * cz;
    (this.ag.material as THREE.LineBasicMaterial).opacity = 0.07 * (1 - yer);
    if (this.kiyiDetay) { (this.kiyiDetay.material as THREE.LineBasicMaterial).opacity = 0.85 * ac * d * cz; this.kiyiDetay.visible = d * cz > 0.01; }
    if (this.sinirDetay) { (this.sinirDetay.material as THREE.LineBasicMaterial).opacity = 0.45 * ac * d * (1 - 0.3 * gk) * (1 - 0.6 * yer); this.sinirDetay.visible = d > 0.01; }
    for (const ad of GORSEL_KATMANLAR) {
      const ob = this.katman[ad];
      if (!ob) continue;
      const k = o.acilis == null ? 1 : yumusak(1.4 + this.acilisSira[ad] * 0.7, 2.0 + this.acilisSira[ad] * 0.7, o.acilis);
      ob.visible = this.gorunurluk[ad] && k > 0.01 && this.kokpitK < 0.2;
      ob.traverse(x => {
        const m = (x as THREE.Mesh).material as THREE.Material & { uniforms?: any; opacity?: number; userData: any };
        if (!m) return;
        if (m.uniforms?.uOpak) m.uniforms.uOpak.value = k;
        else if ('opacity' in m) { m.userData.taban ??= m.opacity; m.opacity = (m.userData.taban as number) * k; }
      });
    }
    if (this.hedefCizim) this.hedefCizim.visible = this.kokpitK < 0.2;
    if (this.ucusIz) this.ucusIz.opacity *= 1 - 0.8 * yakin; // yakında uçak izleri soluk: harita okunur kalsın
    // Uydular: anlık konum (kayıtta an sabit + t)
    if (this.uyduNokta) {
      const an = new Date((o.an ?? new Date()).getTime());
      const pa = this.uyduNokta.geometry.getAttribute('position') as THREE.BufferAttribute;
      this.uydular.forEach((u, i) => { const p = this.uyduKonum(u, an); if (p) pa.setXYZ(i, p.x, p.y, p.z); });
      pa.needsUpdate = true;
      for (const e of this.etiketler) if (e.tur === 'uydu') {
        const u = this.uydular.find(x => 'u-' + x.ad === e.id); const p = u && this.uyduKonum(u, an);
        if (p) { const r = p.length(); e.r = r; e.lat = Math.asin(p.y / r) / RAD; e.lon = Math.atan2(p.x, p.z) / RAD; }
      }
    }
    // Uydu bulutu: kayıtta her kare tamamı, canlıda her kare bir dilim (~2 sn'de bir tur)
    if (this.bulutNokta) this.bulutGuncelle(an0, this.kayit ? this.bulut.length : Math.ceil(this.bulut.length / 90));
    this.filtrePass.uniforms.uZaman.value = t;
    if (this.alarm) { if (t - this.alarm.bas > 14) { this.dunya.remove(this.alarm.mesh); this.alarm.mesh.geometry.dispose(); this.alarm = null; } else (this.alarm.mesh.material as THREE.ShaderMaterial).uniforms.uZaman.value = t * 1.6; }
    this.dunya.updateMatrixWorld(true);
    this.kamera.updateMatrixWorld();
    if (this.hedef && this.kokpitK < 0.3) { const p = this.hedefNokta(an0); this.hedefEkran = this.ekran(vek(p.lat, p.lon, p.r), o.w, o.h); } else this.hedefEkran = null;
    const mpp = (yuk * 6371000 * 2 * Math.tan((this.kamera.fov * RAD) / 2)) / Math.max(400, this.renderer.domElement.height);
    this.anlik = { irtifaKm: yuk * 6371, lat: su.lat, lon: ((su.lon + 540) % 360) - 180, mpp, goruntu: gk > 0.3, landsat: this.goruntuAcik && su.uzak < 2.15, kokpit: this.kokpitK > 0.5 };
    this.ekranEtiketleri = [];
    for (const e of this.etiketler) {
      const ad: GorselKatman | null = e.tur === 'ucak' ? 'ucus' : e.tur === 'rota' ? null : e.tur;
      const ob = ad ? this.katman[ad] : this.hedefCizim;
      if (!ob?.visible || (e.tur === 'uydu' && !e.metin.startsWith('ISS') && this.odak.uzak > 2.6 && !this.gecis && this.serbest)) continue;
      const s = this.ekran(vek(e.lat, e.lon, e.r), o.w, o.h);
      if (s.gor) this.ekranEtiketleri.push({ id: e.id, x: s.x, y: s.y, metin: e.metin, tur: e.tur });
    }
    // Şehir adları: yalnızca yakında; üst üste binen ad yazılmaz (önce büyük şehirler, il merkezleri daha yakında)
    if (su.uzak < 2.1) {
      const b = o.w > o.h ? Math.min(o.w / 1920, o.h / 1080) : o.w / 1080, olc = o.w > o.h ? 1 : 2;
      const dolu: [number, number, number, number][] = this.ekranEtiketleri.map(e => [e.x, e.y - 30 * b, e.x + 220 * b, e.y]);
      for (const e of this.sehirler) {
        if (e.id.startsWith('c-') && su.uzak > 1.55) continue;
        const s = this.ekran(vek(e.lat, e.lon, this.kokpitK > 0.3 ? 1.00005 : 1.003), o.w, o.h); // kokpitte yere otursun, gökte asılı durmasın
        if (!s.gor || s.x < 0 || s.y < 0 || s.x > o.w || s.y > o.h) continue;
        const r: [number, number, number, number] = [s.x - 4 * b, s.y - 12 * b * olc, s.x + (12 + e.metin.length * 8) * b * olc, s.y + 6 * b * olc];
        if (dolu.some(d => r[0] < d[2] && r[2] > d[0] && r[1] < d[3] && r[3] > d[1])) continue;
        dolu.push(r);
        this.ekranEtiketleri.push({ id: e.id, x: s.x, y: s.y, metin: e.metin, tur: 'sehir' });
      }
    }
    this.composer.render();
  }

  dispose() {
    this.sahne.traverse(x => { const m = x as THREE.Mesh; m.geometry?.dispose?.(); const mt = m.material as THREE.Material | undefined; mt?.dispose?.(); });
    this.goruntu.dispose(); this.composer.dispose(); this.renderer.dispose();
  }
}

/** Boylam geçişi en kısa yoldan */
function yakinBoylam(den: number, e: number) { let d = ((e - den) % 360 + 540) % 360 - 180; return den + d; }

/** Görsel katman ↔ veri katmanı */
export const VERI_KATMANI: Record<GorselKatman, KatmanAd[]> = {
  deprem: ['deprem_dunya', 'deprem_tr'], ucus: ['ucus'], askeri: ['askeri'], yangin: ['yangin'], uydu: ['uydu'], haber: ['haber'], siber: ['siber'], hava: ['hava'], kamera: ['kamera'],
};
