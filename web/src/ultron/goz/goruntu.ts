// Ultron'un Gözü · gerçek uydu görüntüsü. Kaynaklar NASA GIBS (anahtarsız, CORS açık, NASA verisi serbest):
// - Temel küre: Blue Marble (bulutsuz, gölgeli kabartma), z3 karolarından bir kez dikilen 2048² Mercator dokusu
// - Yakın plan: Landsat WELD 2000 yıllık doğal renk mozaiği, 30 m (z 4–12). Veri olmayan (siyah) bölgeler yumuşak kenarla saydam: altta Blue Marble görünür.
// Karolar yalnızca bakılan bölge için ve ekranın çözünürlüğüne göre seçilir; aynı anda en çok 10 istek, önbellek en çok 260 karo.
import * as THREE from 'three';

const RAD = Math.PI / 180;
const R_KM = 6371;
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const TEMEL = (z: number, y: number, x: number) => `${GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/2004-08-01/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg`;
const LANDSAT = (z: number, y: number, x: number) => `${GIBS}/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-12-01/GoogleMapsCompatible_Level12/${z}/${y}/${x}.jpg`;
export const GORUNTU_KAYNAK = 'NASA GIBS · Blue Marble · Landsat WELD (2000)';
const ZMAX = 12;

const vekR = (lat: number, lon: number, r: number, v = new THREE.Vector3()) =>
  v.set(Math.cos(lat * RAD) * Math.sin(lon * RAD) * r, Math.sin(lat * RAD) * r, Math.cos(lat * RAD) * Math.cos(lon * RAD) * r);
/** Mercator karo satırı → enlem */
const karoEnlem = (y: number, n: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) / RAD;
/** Enlem/boylam → kesirli karo koordinatı */
const karoXY = (lat: number, lon: number, z: number) => {
  const n = 2 ** z, l = Math.max(-85.05, Math.min(85.05, lat)) * RAD;
  return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2) * n };
};

const KARO_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// Veri yok (siyah) → koyu deniz; renk hafif soğuk ve kontrastlı (gözetleme görüntüsü), yakında doğal
const KARO_FS = `uniform sampler2D uDoku; uniform float uOpak; varying vec2 vUv;
void main(){ vec3 c = texture2D(uDoku, vUv).rgb;
  // Landsat'ta veri olmayan açık deniz siyahtır: yumuşak kenarla saydam, alttaki Blue Marble denizi görünür
  float v = smoothstep(0.03, 0.10, max(c.r, max(c.g, c.b))); if (v < 0.01) discard;
  float g = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(g), c, 0.82); c = (c - 0.5) * 1.12 + 0.5; c *= vec3(0.96, 0.98, 1.02);
  gl_FragColor = vec4(c, uOpak * v); }`;

interface Karo { anahtar: string; z: number; mesh: THREE.Mesh | null; durum: 'bekliyor' | 'yukleniyor' | 'hazir' | 'hata'; son: number }

export class UyduGoruntu {
  readonly grup = new THREE.Group();
  /** Temel küre dokusu (Mercator). Hazır olunca kabuk gölgelendiricisine verilir. */
  temel: THREE.CanvasTexture | null = null;
  private temelIstendi = false;
  private karolar = new Map<string, Karo>();
  private kuyruk: { k: Karo; z: number; x: number; y: number; oncelik: number }[] = [];
  private aktif = 0;
  private yukleyici = new THREE.TextureLoader().setCrossOrigin('anonymous');
  private kare = 0;
  private malzemeler = new Set<THREE.ShaderMaterial>();
  private renderer: THREE.WebGLRenderer;
  constructor(renderer: THREE.WebGLRenderer) { this.renderer = renderer; this.grup.renderOrder = -1; }

  /** Blue Marble z3 (8×8 karo) → 2048² Mercator tuval. Bir kez. */
  temelYukle(): void {
    if (this.temelIstendi) return;
    this.temelIstendi = true;
    const tuval = document.createElement('canvas'); tuval.width = tuval.height = 2048;
    const cx = tuval.getContext('2d')!; cx.fillStyle = '#050a14'; cx.fillRect(0, 0, 2048, 2048);
    const doku = new THREE.CanvasTexture(tuval);
    doku.colorSpace = THREE.SRGBColorSpace; doku.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    doku.generateMipmaps = false; doku.minFilter = THREE.LinearFilter; // 180. boylamdaki dikiş çizgisi çıkmasın
    let kalan = 64;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { cx.drawImage(img, x * 256, y * 256); doku.needsUpdate = true; if (--kalan === 0) this.temel = doku; };
      img.onerror = () => { if (--kalan === 0) this.temel = doku; };
      img.src = TEMEL(3, y, x);
    }
    // Yarısı gelince kullanılmaya başlasın (eksikler koyu mavi kalır, gelince belirir)
    setTimeout(() => { this.temel ??= doku; }, 2500);
  }

  private karoMesh(z: number, x: number, y: number, doku: THREE.Texture, r: number): THREE.Mesh {
    const n = 2 ** z, S = z < 6 ? 16 : 8;
    const lon0 = (x / n) * 360 - 180, lon1 = ((x + 1) / n) * 360 - 180;
    const poz: number[] = [], uv: number[] = [], ind: number[] = [];
    const v = new THREE.Vector3();
    for (let j = 0; j <= S; j++) {
      const lat = karoEnlem(y + j / S, n);
      for (let i = 0; i <= S; i++) { vekR(lat, lon0 + ((lon1 - lon0) * i) / S, r, v); poz.push(v.x, v.y, v.z); uv.push(i / S, 1 - j / S); }
    }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i, b = a + 1, c = a + S + 1, d = c + 1; ind.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ind);
    const m = new THREE.ShaderMaterial({ vertexShader: KARO_VS, fragmentShader: KARO_FS, uniforms: { uDoku: { value: doku }, uOpak: { value: 0 } }, transparent: true, depthWrite: false });
    this.malzemeler.add(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = -2 + z * 0.01; // önce kaba, sonra ince seviye; vektör katmanlardan önce
    mesh.frustumCulled = false;
    return mesh;
  }

  private istekIsle() {
    this.kuyruk.sort((a, b) => a.oncelik - b.oncelik);
    while (this.aktif < 10 && this.kuyruk.length) {
      const { k, z, x, y } = this.kuyruk.shift()!;
      if (k.durum !== 'bekliyor') continue;
      k.durum = 'yukleniyor'; this.aktif++;
      this.yukleyici.load(LANDSAT(z, y, x), doku => {
        this.aktif--; doku.colorSpace = THREE.SRGBColorSpace; doku.generateMipmaps = true; doku.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy()); // eğik bakışta (kokpit) net kalsın
        k.mesh = this.karoMesh(z, x, y, doku, 1 + 0.00012 + z * 0.00002);
        k.durum = 'hazir'; this.grup.add(k.mesh); this.istekIsle();
      }, undefined, () => { this.aktif--; k.durum = 'hata'; this.istekIsle(); });
    }
  }

  /** Bakılan bölgeye göre karoları seç. opak: 0 gizli … 1 tam. pxY: çizim yüksekliği (piksel). */
  guncelle(o: { lat: number; lon: number; uzak: number; fov: number; aspect: number; pxY: number; egim: number; opak: number; alfa?: number; ileri?: { yon: number } }) {
    this.kare++;
    const gorunur = o.opak > 0.01 && o.uzak < 2.15;
    if (!gorunur) { this.grup.visible = false; return; }
    this.grup.visible = true;
    // Ekrandaki yer çözünürlüğü (m/piksel) → karo seviyesi
    const yuk = o.uzak - 1;
    const mpp = (yuk * R_KM * 1000 * 2 * Math.tan((o.fov * RAD) / 2)) / Math.max(400, o.pxY) / Math.max(0.35, Math.cos(o.egim));
    let z = Math.max(4, Math.min(ZMAX, Math.floor(Math.log2((2 * Math.PI * R_KM * 1000 * Math.cos(o.lat * RAD)) / (256 * mpp)) + 0.4)));
    // Görünen yer yarıçapı (derece): ufukla ve görüş açısıyla sınırlı; eğikken ileriye doğru uzar
    const ufuk = Math.acos(Math.min(1, 1 / o.uzak)) / RAD;
    const gorus = (Math.atan(Math.tan((o.fov * RAD) / 2) * Math.hypot(1, o.aspect)) * yuk / RAD) * (1 + 2.6 * Math.sin(o.egim)) * 1.15;
    const alfa0 = Math.max(0.05, Math.min(ufuk * 0.98, o.alfa ?? gorus));
    const istenen = new Set<string>();
    const sec = (z: number, sinir: number, cLat = o.lat, cLon = o.lon, alfa = alfa0) => {
      const n = 2 ** z;
      const latA = Math.max(-85, cLat - alfa), latB = Math.min(85, cLat + alfa);
      const dl = alfa / Math.max(0.12, Math.cos(Math.min(84, Math.max(Math.abs(latA), Math.abs(latB))) * RAD));
      const yA = Math.floor(karoXY(latB, 0, z).y), yB = Math.floor(karoXY(latA, 0, z).y);
      const xA = Math.floor(karoXY(0, cLon - Math.min(180, dl), z).x), xB = Math.floor(karoXY(0, cLon + Math.min(180, dl), z).x);
      const adet = (yB - yA + 1) * (xB - xA + 1);
      if (adet > sinir) return false;
      const m = karoXY(cLat, cLon, z);
      for (let y = Math.max(0, yA); y <= Math.min(n - 1, yB); y++) for (let xx = xA; xx <= xB; xx++) {
        const x = ((xx % n) + n) % n, an = `${z}/${y}/${x}`;
        istenen.add(an);
        let k = this.karolar.get(an);
        if (!k) { k = { anahtar: an, z, mesh: null, durum: 'bekliyor', son: this.kare }; this.karolar.set(an, k); }
        k.son = this.kare;
        if (k.durum === 'bekliyor' && !this.kuyruk.some(q => q.k === k)) this.kuyruk.push({ k, z, x, y, oncelik: Math.hypot(xx + 0.5 - m.x, y + 0.5 - m.y) - z * 0.01 });
      }
      return true;
    };
    while (z > 4 && !sec(z, 110)) z--;
    if (z <= 4) sec(4, 400);
    if (z - 3 >= 4) sec(z - 3, 60); // kaba alt katman: ince karolar gelene kadar delik kalmasın
    // Kokpit: uzak ufuk kaba seviyede; uçağın önündeki bölge ayrıca ince seviyede
    if (o.ileri) for (const [zz, a, d] of [[12, 0.09, 0.05], [11, 0.22, 0.12], [10, 0.6, 0.45]] as const) sec(zz, 120, o.lat + Math.cos(o.ileri.yon * RAD) * d, o.lon + (Math.sin(o.ileri.yon * RAD) * d) / Math.max(0.2, Math.cos(o.lat * RAD)), a);
    // Görünürlük ve yumuşak beliriş
    for (const k of this.karolar.values()) {
      if (!k.mesh) continue;
      const m = k.mesh.material as THREE.ShaderMaterial;
      const ist = istenen.has(k.anahtar);
      const hedef = ist ? o.opak : 0;
      m.uniforms.uOpak.value += (hedef - m.uniforms.uOpak.value) * 0.18;
      k.mesh.visible = m.uniforms.uOpak.value > 0.01;
    }
    // Kuyruktan artık istenmeyenleri at
    this.kuyruk = this.kuyruk.filter(q => istenen.has(q.k.anahtar));
    this.istekIsle();
    // Önbellek sınırı: en uzun süredir kullanılmayan karolar silinir
    if (this.karolar.size > 260) {
      const l = [...this.karolar.values()].filter(k => !istenen.has(k.anahtar) && k.durum !== 'yukleniyor').sort((a, b) => a.son - b.son);
      for (const k of l.slice(0, this.karolar.size - 220)) {
        if (k.mesh) { this.grup.remove(k.mesh); k.mesh.geometry.dispose(); const m = k.mesh.material as THREE.ShaderMaterial; (m.uniforms.uDoku.value as THREE.Texture).dispose(); m.dispose(); this.malzemeler.delete(m); }
        this.karolar.delete(k.anahtar);
      }
    }
  }

  /** Yüklenmekte olan karo var mı (netleşme efekti için) */
  get yukleniyor() { return this.aktif > 0 || this.kuyruk.length > 0; }

  dispose() {
    for (const k of this.karolar.values()) if (k.mesh) { k.mesh.geometry.dispose(); const m = k.mesh.material as THREE.ShaderMaterial; (m.uniforms.uDoku.value as THREE.Texture).dispose(); m.dispose(); }
    this.karolar.clear(); this.temel?.dispose();
  }
}
