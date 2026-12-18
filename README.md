# Jarvis

Bilgisayarda, tablette ve telefonda çalışan **tek** bir kişisel asistan. Beynini sen seçersin: ücretsiz **Google Gemini** ya da **Groq**, ya da OpenAI, Anthropic Claude, OpenRouter, [Abacus.AI RouteLLM](https://abacus.ai) ve OpenAI uyumlu herhangi bir servis. Anahtar yoksa gerçek verilerle çalışan bir demo modu var.

- 🗣️ Sesli konuşur, sesle dinler (bas-konuş)
- 📰 "Jarvis, aydınlat beni" → birden fazla haber kaynağını tarar, sahne sahne anlatır
- 🎬 Anlatırken ekranda sayılar, grafikler, Türkiye haritası, kaynak karşılaştırması ve fotoğraflar canlanır
- 🔁 Bir cihazda başlayan konuşma diğerinde devam eder ("devam et")

---

## Kurulum

**En kolayı:** klasördeki **KUR-Mac.command** (Mac) ya da **KUR-Windows.bat** (Windows) dosyasına çift tıkla. Sihirbaz gerekeni sırayla kurar (Node.js yoksa onu da), hataları kendisi düzeltir ve Jarvis'i tarayıcıda açar. Ayrıntılar aşağıda, "Kolay Kurulum".

**Güncellemek için:** **GUNCELLE-Mac.command** ya da **GUNCELLE-Windows.bat** dosyasına çift tıkla. Son sürümü indirir; ayarlarına ve hafızana dokunmaz. Ayrıntılar aşağıda, "Kolay Kurulum → Güncelleme".

Terminalden: Node.js 20.19+ ya da 22.12+

```bash
npm run setup          # kurulum sihirbazı: bağımlılıklar, server/.env, port kontrolü (başlatmaz)
npm run kur            # aynı sihirbaz, sorarak ilerler ve sonunda Jarvis'i başlatır
npm run baslat         # hızlı kontrol + başlat (eksik varsa tamamlar)
npm run guncelle       # son sürüme güncelle (git pull ya da GitHub'dan ZIP), sonra başlat
```

Beyin (yapay zekâ servisi) uygulamanın içinden seçilir: ilk açılışta **Beyin** ekranı gelir (Ayarlar → Beyin). İstersen `server/.env`'den de verebilirsin:

```
AI_PROVIDER=gemini     # gemini | groq | openai | anthropic | openrouter | abacus
AI_API_KEY=...
# ya da eskisi gibi: ABACUS_API_KEY=...
```

Anahtar yoksa uygulama **demo modunda** çalışır: hazır cevaplar + ücretsiz gerçek veriler (hava, TCMB kurları, gündem, Wikipedia). Ayrıntılar aşağıda, "Kolay Kurulum → Adım 3".

## Çalıştırma

```bash
npm run dev            # http://localhost:5173
```

İlk kontrol (önerilir):

```bash
npm run test           # RSS kaynaklarını ve RouteLLM tool calling'i test eder
npm run models         # RouteLLM'de kullanılabilen modelleri listeler (ses modelleri dahil)
```

## Telefon ve tablette kullanmak

Mikrofon yalnızca HTTPS'te çalıştığı için bilgisayarındaki Jarvis'e bir tünelle bağlan:

```bash
npm start                                   # arayüzü derler, her şeyi 8787 portundan sunar
cloudflared tunnel --url http://localhost:8787
```

1. `server/.env` içinde `ACCESS_TOKEN=uzun-rastgele-bir-sey` belirle (tüneli bulan kimse kredini harcayamasın).
2. Tünelin verdiği adresi telefonda **bir kez** `https://...trycloudflare.com/?token=uzun-rastgele-bir-sey` olarak aç.
3. **iPhone/iPad:** Safari → Paylaş → *Ana Ekrana Ekle* · **Android:** Chrome → *Uygulamayı yükle* · **Mac:** Chrome adres çubuğundaki yükle simgesi.

Her cihaz kendini otomatik tanır; yanlışsa *☰ → Ayarlar → Bu cihaz* kısmından değiştir.

## Jarvis router'ı nasıl kurulur (birden fazla beyin)

`route-llm` her isteği kendisi yönlendirir. Jarvis'e özel bir yönlendirici (Abacus **Custom Router**) kurarsan her istek türü senin seçtiğin modele gider ve router'ın adı API'de model adı olarak kullanılır.

1. **apps.abacus.ai → LLM APIs → New Custom Router**
2. Önerilen eşleme (5 Ekim 2026 ölçümlerine göre):

   | İstek türü | Model | Neden |
   |---|---|---|
   | Kısa sohbet, selam | hızlı ucuz model (ör. `gemini-2.5-flash`) | `route-llm` "Selam Jarvis" için de akıl yürüten modeli seçebiliyor: ilk token 3,2–3,5 sn. `gemini-2.5-flash` ölçümde ~1 sn. |
   | Gündem brifingi (araç kullanımı + uzun JSON) | güçlü model (ör. `gpt-5.6-luna`) | Üç aracı tek turda paralel çağırıp 6–9 sahnelik JSON'u güvenilir yazıyor. |
   | Görsel/fotoğraf analizi | görsel girdi destekli model (ör. `gemini-3.8-flash`) | Kamera sorusunu `route-llm` de buna yönlendirdi. |
   | Diğer her şey | `route-llm` | |

3. Router'ın adını `server/.env` içine yaz ve sunucuyu yeniden başlat:

   ```
   CHAT_MODEL=jarvis-router
   ```

4. Arayüzün sağ üstündeki **BEYİN** rozeti her cevapta `router → gerçekten çalışan alt model` gösterir (ör. `jarvis-router → gemini-2.5-flash`). Sunucu logu da her cevapta `[beyin] istenen: … → çalışan: …` yazar.

Notlar:
- Router TTS için **kullanılmaz**: sesin her cevapta aynı kalması için TTS sabit bir model + sabit bir ses kimliği ister; `TTS_MODEL` yönlendirmeli bir model olursa sunucu açılışta uyarır ve reddeder.
- Hangi modellerin hangi türde olduğunu görmek için `npm run models` (metin / görsel girdi / ses / görsel üretim / video olarak gruplar ve önerilen `.env` değerlerini yazar).

## Seslendiren

`npm run voices` RouteLLM'deki ses modellerini × bilinen ses adlarını gerçek isteklerle sınar ve yalnızca iki testi geçenleri Ayarlar → Ses'te listeler: metni birebir okumak ve aynı cümleyi her seferinde aynı perdede okumak. Ölçüm: Gemini TTS aynı ses kimliğiyle her istekte başka bir perde üretiyor (bu yüzden ses "sürekli değişiyordu"); gpt-audio sesleri sabit kalıyor. Seçilen ses tüm cihazlarda ortaktır ve her cevaba sabitlenir: cevap sürerken değiştirilse de o cevap tek sesle biter.

## Kullanım

- 🎙️ Mikrofon düğmesi (masaüstünde **boşluk** tuşu): konuş, susunca gönderir
- Konuşmanın devamı: ses tanımaya son 4 mesaj bağlam olarak verilir (belirsiz kelime konuşmaya göre yazılır: kitaptan konuşurken "ağır gelmesi", "yağmur gelmesi" değil). Cümle başında yanlış duyulmuş hitap ("Cervis", "Jarus") "Jarvis" olur. Jarvis kısa devam sorularını ("normal mi", "peki neden") son konuya bağlar; yanlış duyulmuş kelimeyi bağlamdan anlar. Test: `npm run test:sohbet`.
- **Esc** ya da ■: Jarvis'i sustur
- **W** / **S**: test uyanışı / uyku modu (aşağıda)
- ☰ → **Detay**: gündemin uzun özeti ve kaynakları · **Geçmiş**: tüm cihazlardaki konuşma, her cevabı bu cihazda yeniden oynatabilirsin

### Akıllı ev

Alt şeritteki **Ev** düğmesi panelini açar. Panelde dört cihaz var:
- Salon ışığı ve çalışma odası ışığı: aç/kapat, parlaklık, sıcak/nötr/soğuk ton.
- Türk kahve makinesi: köpük, şeker, "Pişir".
- Filtre kahve makinesi: 1–4 fincan, "Demle", demleme bitince sıcak tutma.

Sesle de çalışır: "Jarvis, salonun ışığını aç", "çalışma odasını yüzde otuz yap, soğuk beyaz", "filtre kahveyi iki fincan demle", "kahvem hazır mı?", "tüm ışıkları kapat". "Bana bol köpüklü bir Türk kahvesi yap" Türk kahve makinesini de çalıştırır. Mark 2'nin sağ sütunundaki **EV** kutusu anlık durumu gösterir. Jarvis bir cihazı değiştirince bütün ekranlarda kısa bir bildirim çıkar.

- **Simülasyon (varsayılan):** Cihazlar sunucuda canlandırılır; kahve makineleri gerçekçi sürede ilerler (Türk kahvesi ~75 sn, filtre fincan başına ~40 sn). Panelde "simülasyon" etiketi görünür. Jarvis bunu her cevapta söylemez, sorulursa dürüstçe söyler.
- **Gerçek cihazlar (Home Assistant):** `.env`'ye `HOME_ASSISTANT_URL`, `HOME_ASSISTANT_TOKEN` ve `HA_ENTITIES` eşlemesini yazın. Işıklar `light.turn_on/off` (parlaklık, renk sıcaklığı) ile, kahve makineleri akıllı priz (`switch`) ile açılıp kapanır. Bu köprü henüz gerçek bir Home Assistant ile denenmedi.

### El Kontrolü ✋

Jarvis'i ellerinizle yönetin. Mac'in kamerası açılır, eller tarayıcıda takip edilir (MediaPipe Hand Landmarker), görüntünün üstünde efektler canlanır. Kamera görüntüsü hiçbir yere gönderilmez.

**Açmak için:** alt şeritteki **✋** düğmesi (Mark 2'de **El**), klavyede **H** ya da sesle *"Jarvis, el kontrolünü aç"*. Kapatmak için **Esc** ya da *"el kontrolünü kapat"*. Adresin sonuna `?el=1` eklerseniz Jarvis el kontrolüyle açılır.

**Efektler (anında):**

| Jest | Ne olur |
|---|---|
| ✋ Açık el | Avuç ve parmak uçları alev alır, parmaklar arasında kıvılcım atar |
| ✋✋ İki açık el | İki avucun önünde dönen turuncu mühür halkaları açılır. Eli yana çevirince halka da perspektifle daralır |
| 🤏 Çimdik (başparmak + işaret) | Parmak uçlarınızda bir parçacık gezegeni oluşur: Satürn, Dünya, Mars, Jüpiter, Ay ya da Güneş (varsayılan: her çimdikte sıradaki; **⚙ efektler**'den sabitlenebilir). Elinizle taşırsınız, elinizi çevirince Satürn'ün halkası eğilir. Sesle: *"Jarvis, Mars yap"*, *"Jüpiter'e çevir"*: eldeki gezegen dağılıp yeni haliyle toplanır; gezegen yoksa bir sonraki çimdikte o gelir |
| 🤏🤏 İki elle çimdik | Gezegeni iki elinizin arasında tutup açarak büyütürsünüz |
| Çimdiği bırakmak | Gezegen havada süzülür. Hızlı savurarak bırakırsanız fırlar |
| ✊ → ✋ Yumruk yapıp hızla açmak | Gezegen varsa kendi renklerinde patlar, yoksa avuçtan bir enerji dalgası çıkar. Ekran sarsılır |
| ☝️☝️ İki işaret parmağı | İki parmak ucu arasında şimşek çakar |
| ☝️ Tek işaret parmağı | Parmak ucu havada ışık izi bırakır |

**Jarvis kontrolleri (basılı tutun, halka dolunca çalışır):**

| Jest | Süre | Eylem |
|---|---|---|
| 👍 Başparmak | 1 sn | "Jarvis, bana bol köpüklü bir Türk kahvesi yap" komutu gider. Jarvis cevabını seslendirir, altyazı ekranda görünür |
| ✌️ Zafer | 0,9 sn | Salon ışığı açılır/kapanır |
| ✊ Yumruk | 1,8 sn | Jarvis konuşuyorsa susar |

Jest → eylem listesi `web/src/hands/controller.ts` içindeki `KONTROLLER` dizisindedir. Bir satır ekleyerek yeni komut tanımlayabilirsiniz. `{ tip: 'komut', metin: '…' }` Jarvis'e sesli komut gibi gider.

**Yüz HUD kilidi:** Kamera yüzünüzü bulunca etrafında hedef çerçevesi kapanır. Önce amber renkte "KİLİTLENİYOR", ardından kısa bir kilit sesiyle "AD · TANINDI · YETKİ: TAM" yazar; ad `server/.env`'deki `USER_NAME`'den gelir. Altında algılayıcının gerçek güven skoru görünür. **F** tuşu açıp kapatır. Kilit kapanınca Jarvis seçili sesle "Yüz tanındı. Hoş geldiniz efendim, tam yetki verildi." der (ses sunucu açılırken önceden hazırlanır, beklemeden çalar). En fazla dakikada bir söyler ve Jarvis o sırada konuşuyor ya da düşünüyorsa araya girmez.
- Bu yüz **tanıma** değil, yüz **algılama**dır (MediaPipe BlazeFace). Kim olduğunuzu bilmez, biyometrik veri tutmaz, görüntü hiçbir yere gitmez.
- Etiket yalnızca kameraya en yakın (en büyük) yüze verilir. Kadrajdaki diğer yüzler "KİŞİ · TANIMLANMADI" olarak işaretlenir; bir misafir sizin adınızla etiketlenmez.

**Efektleri aç/kapat:** üst şeritteki **⚙ efektler** düğmesi ya da **E** tuşu. Ateş, mühür, gezegen, patlatma, şimşek, ışık izi, Jarvis kontrolleri (👍 ✌️ ✊), yüz kilidi, kitaplık ve efekt sesleri ayrı ayrı kapatılır; kapalı efekt hiç tetiklenmez. Seçim bu cihazda saklanır. "Raf bölgesinde ateş/iz yok" açıkken kitaplığa uzanan elde ateş, ışık izi ve şimşek çıkmaz.

**Çekim tuşları:** **U** uzay modu · **B** arka plan (uzay modunda) · **L** arayüzü gizler (temiz kayıt) · **E** efektler · **F** yüz kilidi · **K** kitaplık ayarı · **D** el iskeletini gösterir · **M** efekt seslerini kapatır · **C** kamerayı değiştirir (iPhone'u Süreklilik Kamerası olarak kullanabilirsiniz).

**Kamerasız deneme:** `http://localhost:5173/?el=demo` sentetik ellerle bütün efektleri sırayla oynatır. Demoda komut gönderilmez.

**Notlar:**
- İlk açılışta el takip modeli (~7,5 MB) ve yüz algılama modeli (~0,2 MB) Google'ın sunucusundan iner. Çevrimdışı kullanmak için bir kez `npm run el-modeli` çalıştırın.
- Chrome önerilir. Model GPU'da çalışır, açılmazsa kendiliğinden CPU'ya geçer. Üst şeritte FPS ve el sayısı yazar.
- Işık iyi olsun ve eller kadrajda tam görünsün. Arkadan gelen güçlü ışık takibi bozar.
- Efektler tamamen özgün ve prosedüreldir: görsel ya da video dosyası kullanılmaz, sesler de anında sentezlenir.

#### Kitaplık 📚

Arkanızdaki kitaplığa elinizi uzatın: görüntüde elinizin değdiği kitap seçilir. Çimdikle tutup kendinize çekince kitap raftan kopar, size doğru uçar, kapağını gösterir ve holografik olarak açılır. İçinde Jarvis'in özeti ve sizin notlarınız var. Rafa fiziksel olarak dokunmanız gerekmez; elin görüntüde sırtla çakışması yeterli.

**Kurulum (bir kez):** Kamera sabit olduğu için kitapların yeri çekimden önce bir kez bulunur ve `server/data/kitaplik.json`'a kaydedilir. Sayfa yenilense de harita kalır.
1. El Kontrolü'nü açın, **K** ile kitaplık ayarına girin, **Kitaplığı tara**'ya basın. Sesle de olur: *"Jarvis, kitaplığımı tara"* (El Kontrolü kapalıysa açılır).
2. Kameradan tam çözünürlükte tek kare alınır, örtüşen 6 parçaya bölünüp büyütülür ve görüntü modeline (`VISION_MODEL`, varsayılan `gemini-3.8-flash`) gönderilir. Model yalnızca sırtta gerçekten okuduğu adı yazar; okuyamadığı sırtlar "belirsiz" olur. Tarama 20-30 saniye sürer. Ekranda raf boyunca tarama çizgisi geçer, bulunan sırtlar sırayla parlar, sonunda "51 kitap tanındı · 143 belirsiz" gibi bir özet çıkar.
3. **Bir kez daha tarayın.** İkinci taramadan itibaren parçalar yalnızca rafın bulunduğu bölgeyi kapsar; sırtlar daha büyük göründüğü için çok daha fazlası okunur. (Uzaktan çekilmiş gerçek bir raf fotoğrafında tam kare 20 kutu bulurken raf bölgesine odaklanan tarama 51 doğru ad okudu.)
4. Düzeltme: ayar modunda amber kesikli kutular belirsizdir; tıklayıp adını yazın. Boş yere sürükleyerek kaçırılan kitaba kutu çizin, kutuyu sürükleyip taşıyın, köşesinden boyutlandırın, **Del** ile silin. **Kaydet**'e basın. Elle düzelttiğiniz adlar yeniden taramada ezilmez; notlar ve özetler korunur.

**Jestler:**

| Jest | Ne olur |
|---|---|
| ☝️ İşaret ucunu sırta doğru getirin | Raf bölgesinde parmak ucunda küçük bir nişangâh görünür. Ucun hizasındaki en yakın sırt 0,15 sn sonra seçilir (tam üstünde olmak gerekmez): kenarı amber parlar, üstünde "OTOSTOPÇUNUN GALAKSİ REHBERİ · ADAMS" etiketi çıkar. Komşu kitaba geçmek için parmağın belirgin biçimde ona yaklaşması gerekir, titremez |
| 🤏 Seçiliyken çimdik | Kitap tutulur: titreşen çerçeve, ince bir ses, sırt yerinden hafifçe çıkar |
| 🤏 Tutarken kendinize çekin | Eli raftan uzaklaştırınca ya da kameraya yaklaştırınca kitap kopar. Uçan kitap o anki kareden kırpılan **gerçek sırt görüntüsünü** taşır; rafta yeri karanlık bir boşluk olarak kalır |
| (1 sn bekleyin) ya da ✋✋ iki eli açın | Kapak holografik iki sayfa olarak açılır: künye ve okuma ilerlemesi, Jarvis'in özeti, Jarvis'in kitap defteri (ana fikirler, yazar ve temalar, neden okumalı, rafınızdan benzer kitaplar), sonra sizin notlarınız ve alıntılarınız |
| ✋ Açık avucu sola / sağa savurun | Sonraki / önceki sayfa |
| 👍 Basılı tutun (1 sn) | Jarvis özeti seçili sesle okur. *"Jarvis, bunu özetle"* demek de olur |
| ✊ Basılı tutun (0,9 sn) ya da açık avucu ileri itin | Kitap kapanıp rafına geri uçar, boşluk kapanır, sırt kısa bir an parlar |

Kitaplık bölgesinde çimdik gezegen oluşturmaz, kitap seçer. Kitap dışarıdayken ateş, mühür, gezegen, şimşek ve diğer basılı tutma kontrolleri kapalıdır; kitap rafa dönünce her şey eski hâline gelir.

**Kapaklar:** Sunucu Open Library'de ad ve yazarla arar, bulursa `server/data/kapaklar/` altına kaydeder (çoğu zaman İngilizce baskının kapağı gelir). Türkçe baskının kapağını isterseniz **Kitaplığım**'da kitabın kapağına dokunup telefonla fotoğrafını yükleyin. Kapak hiç yoksa kırpılan sırt görüntüsü ve adla sade bir kapak üretilir.

**Jarvis'in kitap defteri:** Adı bilinen bir kitap ilk açıldığında (ya da sesle eklendiğinde) Jarvis RouteLLM ile sayfalarını doldurur: 3 cümlelik özet, 4-6 ana fikir, yazar hakkında, temalar, neden okumalı, kime uygun ve **sizin kitaplığınızdan** en fazla 4 benzer kitap. Bir kez yazılır, saklanır. Kurallar: model kitabı tanımıyorsa sayfa uydurmaz ("Jarvis bu kitabı tanımıyor"); kitaptan birebir alıntı üretmez (alıntılar yalnızca sizin eklediklerinizdir). **Kitaplığım**'daki kitap sayfasında "Jarvis doldursun / yeniden yaz" düğmesi de var. Sesle: *"Davranış'ın sayfalarını doldur"*.

**"Bu kitabın adı …":** Adı okunamamış bir kitabı El Kontrolü'nde açıp *"Jarvis, bu kitabın adı Davranış"* deyin: Jarvis "Tamamdır efendim, ekliyorum" der, kitap adlandırılır, kapağı aranır ve sayfaları birkaç saniyede dolar. Kitap açık değilken *"kitaplığıma Davranış'ı ekle"* derseniz eklenir ve sayfaları arka planda dolar.

**Kitapları kalıcı olarak tanıtmak:** Kamera uzaktaki sırtların çoğunu okuyamaz; Jarvis'in kitaplarınızı bilmesi için kamerayı beklemeyin:
- **Kitaplığım → Bölümler:** her bölümü telefonla yakından çekip yükleyin (aşağıda). Okunan kitaplar kalıcı olarak kaydedilir, zaten olanlar tekrar eklenmez.
- **Elle:** aynı yerde ad ve yazar yazıp **Ekle**. Sesle: *"Jarvis, kitaplığıma Davranış'ı ekle"*.
- **Telefonla:** Kitaplığım → 📷 Kitaplık kamerası adı net okunan yeni kitapları ekler (aşağıda).
- Bir sonraki **taramada** kayıtlı kitapların listesi görüntü modeline aday olarak verilir: uzaktan yarım okunan bir sırt (harfler, kelime uzunluğu, yazar) listedeki bir adla açıkça uyuşuyorsa kitap o sırta kendiliğinden yerleşir. Listedeki bir ad yalnızca bir sırta verilir ve daha yüksek güven ister (`LISTE_EMIN` = 0.6); uyuşma zayıfsa sırt belirsiz kalır.
- **Tahmini yerleştirme:** taramadan (ve bölüm tamamlamasından) sonra hâlâ adsız kalan sırtlar okuma sırasıyla (raf raf, soldan sağa) numaralanıp rafın kırpıntısına çizilir; rafta yeri olmayan kayıtlı kitaplar bu sırtlara **tahminen** yerleşir. Önce görüntü modeli her sırta en olası kitabı seçer (harfler, renk, kalınlık, seri); kalan kitaplar boş sırtlara eklenme sırasıyla dağıtılır (telefonla raf raf eklendiği için sıra rafa yakındır). Rafta mor "≈" ile yazılır; Kitaplığım'da "rafta yeri tahmini" görünür. Sonraki taramada o sırtın gerçek adı okunursa tahmin bırakılır; okunmazsa yer korunur. Öneriden okuma listesine eklenen kitaplar (rafta değil) yerleşmez. Demo: `?el=demo&kitaplik=1&tahmin=1`.
- Yerleşmeyen kitapların rafta yeri yoktur; El Kontrolü'nde **K** ile adsız (amber) bir kutuya tıklayıp adını yazmaya başlayın, kayıtlı kitaplar öneri olarak çıkar; seçince kitap o kutuya yerleşir (notları ve özeti korunur). **Kaydet**'e basın.

**Notlar ve hafıza:** **Kitaplığım**'da her kitabın durumu (okunacak / okunuyor / okundu), sayfası, bölümü, notları, alıntıları, özeti ve kapağı düzenlenir. Sesle de olur (**boşluk** tuşuyla konuşun, El Kontrolü açıkken de çalışır): *"Jarvis, Mülksüzler'e not ekle: …"* (kitap kayıtlı değilse eklenir), *"Tahıla Karşı'yı bitirdim"*, *"Oblomov'da 120. sayfadayım"*. Kitap açıkken adını söylemeden konuşabilirsiniz (aşağıda, "Açık kitapta sesli komutlar"). Kaydedilen kitaplar Jarvis'in talimatına kendiliğinden girer: *"kitaplığımda ne var"*, *"raftan bir kitap öner"* sorularını yalnızca kendi kitaplarınızdan cevaplar.

**Kitaplığım 📚:** Bütün kayıtlarınız tek ekranda. Açmak için:
- alt şeritteki kitap düğmesi (Mark 2'de **Kitaplık**),
- **K** tuşu,
- *"Jarvis, kitaplığımı aç"*.

İçinde:
- kapak ızgarası, arama, okunacak / okunuyor / okundu ve bölüm filtreleri;
- sayılar: kitap, okunuyor, okundu, bu yıl okunan, not ve alıntı;
- kitap ekleme;
- **Bölümler** sekmesi;
- **📷 Kitaplık kamerası**.

Bir kitaba dokununca sayfası açılır:
- kapak (dokunup fotoğraf yükleyin), ad ve yazar;
- durum, sayfa, bölüm;
- Jarvis'in özeti ve ana fikirleri;
- notlar ve alıntılar;
- **kayıtlar**: ne zaman not aldığınız, ne zaman okuduğunuz.

Telefonda tam ekran çalışır. Ayarlar'da yalnızca buraya giden bir bağlantı vardır.

**Bölümler (6) ve taramayı tamamlama:** Uzaktaki sabit kamera ince sırtların çoğunu okuyamaz. Kitaplığınızın 6 bölümünü telefonla yakından çekin:
1. **Kitaplığım → Bölümler**'de her bölümün kartından fotoğraf ekleyin. Bir bölüm tek karede okunmuyorsa 2-3 fotoğraf eklenebilir; aynı kitap iki kez yazılmaz.
2. Altı fotoğrafı birden yüklemek için **⇪ Toplu yükle**. Dosya adındaki rakama göre ("bolum3.jpg" → Bölüm 3), rakam yoksa sıraya göre dağılır. Yüklemeden önce atamayı değiştirebilirsiniz.
3. Jarvis her fotoğraftan kitapları raf raf, soldan sağa sırayla okur. Okuyamadığı sırt da sırası korunsun diye listede "okunamadı" olarak kalır. Bölümlere ad verebilirsiniz ("Roman", "Bilim" …).
4. El Kontrolü'nde **K** ayar modunda **B1-B6** düğmeleriyle her bölümün kameradaki alanını bir kez çizip **Kaydet**'e basın.
5. Bundan sonra her kamera taramasında, okunamayan sırtlar bölümün kamera kırpıntısına numaralanarak çizilir ve o bölümün listesiyle görüntü modeline sorulur:
   - Model yalnızca listedeki adlardan birini seçebilir; emin değilse boş bırakır.
   - Kod, adın listede olduğunu ve kitabın başka bir sırta yerleşmediğini denetler.
   - Kitabın kaydı zaten varsa (notları, özeti) o sırta taşınır.
6. Ekranda tamamlanan sırtlar yeşil parlar ve adları yazılır; üstlerinde bölüm numarası çıkar. Sonunda "65 KİTAP TANINDI · 24 BÖLÜM LİSTESİNDEN · 3 BELİRSİZ" gibi bir özet görünür.

Fotoğraflar `server/data/kitaplik-bolumler/` altında durur (repoya girmez).

**Açık kitapta sesli komutlar ve kalem:** Kitap El Kontrolü'nde ya da Kitaplığım'da açıkken adını söylemeden konuşun. Bu komutlar modele gitmez. El Kontrolü'nde kitap açıkken sağda **SESLİ KOMUTLAR** paneli bunları ve mikrofonun nasıl açılacağını (✌️ 0,6 sn basılı ya da boşluk) gösterir; sesle verilen son komutun satırı kısa süre yeşil parlar. Panel temiz çekimde (L/T) gizlenir, dar ekranda görünmez:

| Komut | Ne olur |
|---|---|
| *"Bu kitaba şu alıntıyı ekle: …"*, *"alıntı ekle: …"* | Kitap notlar sayfasına gider, holografik bir dolma kalem alıntıyı harf harf yazar (mürekkep parıltısı, kalem sesi) |
| *"Bu kitaba şu notu ekle: …"*, *"not al: …"*, *"şunu not al …"* | Aynı şekilde not |
| *"Okundu listesine ekle"*, *"bitirdim"*, *"okudum"* | Kalem künyedeki duruma onay işareti çizer, **OKUNDU ✓** damgası basılır |
| *"Okuyorum"*, *"okumaya başladım"* · *"okunacaklara ekle"* | Durum değişir |
| *"120. sayfadayım"*, *"toplam 724 sayfa"* | Sayfa ve ilerleme |
| *"Bu kitabın adı …"* · *"bunu özetle"* | Adlandırır · özeti seçili sesle okur |

Jarvis kısa bir onay söyler. Kitaplığım'da yeni kayıt satırı harf harf yazılır. Kalem yazarken sayfa çevirme ve kapatma jestleri bekler.

**Telefonda kitaplık kamerası:** **Kitaplığım → 📷 Kitaplık kamerası**. Telefonun arka kamerasıyla rafa bakın:
- Telefon kısa süre sabit durunca kare taranır.
- Karede görünen **kayıtlı** kitaplarınız holografik çerçeveyle işaretlenir. Renk duruma göredir: okunuyor amber, okundu yeşil.
- Kitaplıkta **olmayan** ama adı net okunan kitaplar kitaplığa eklenir (rafta yeri olmadan) ve mor çerçeveyle "＋ kitaplığa eklendi" diye işaretlenir. Aynı kitap ikinci kez eklenmez; adı bulanık okunan kitap eklenmez.
- Kitaba dokununca sayfası açılır; durum, not ve alıntı sesle de eklenir.
- Telefon oynayınca çerçeveler soluklaşır ve yeniden taranır. **⟳ Tara** elle tarar.

Tanıma görüntü modeliyle yapılır, gerçek zamanlı değildir: bir tarama birkaç saniye sürer (rafın bir bölümünde 16 kitap ≈8 sn). Kamera telefonda yalnızca HTTPS adresinde açılır. Kare diske yazılmaz.

**Kitap önerisi ve tarz analizi:**

| Komut | Ne olur |
|---|---|
| *"Jarvis, bugün yorgunum, bana bir kitap öner"* (ruh halinizi nasıl isterseniz söyleyin) | Jarvis **rafınızdaki okunmamış** kitaplardan ruh halinize uyanı seçer ve nedenini tek cümleyle söyler. Model yalnızca kitaplığınızdaki listeden seçebilir. El Kontrolü açıksa önerilen kitabın sırtı altın ışıkla "JARVIS ÖNERİYOR" diye parlar, sonra raftan kendiliğinden çıkıp açılır. Rafta yeri olmayan kitap ekranın altından gelir |
| *"Jarvis, tarzımı analiz et ve bana 5 güzel kitap öner"* | Okuma profiliniz çıkarılır: türler, temalar, yazarlar, en çok not aldığınız kitaplar. Jarvis tarzınızı 2-3 cümleyle anlatır ve kitaplığınızda **olmayan** 5 kitap önerir; her birinde rafınızdaki hangi kitaplara benzediği yazar. Uydurma kitap çıkmasın diye her öneri Open Library'de ad ve yazarla aranır, bulunamayan atılır. ≈10-30 sn sürer |

Sonuçlar **Kitaplığım → ✨ Öneriler**'de kapaklarıyla durur. Oradan ruh halinizi yazarak öneri isteyebilir, tarz analizini yenileyebilir, önerilen kitabı **+ Okunacaklara ekle** ile kitaplığa ekleyebilirsiniz.

**Kitap sohbeti:** Okuduğunuz kitap hakkında Jarvis'le samimi bir sohbet. Başlatmak için:
- *"Tutunamayanlar hakkında sohbet edelim"*,
- *"okuduğum kitap hakkında konuşalım"* (açık kitap, yoksa en son üzerinde çalıştığınız "okunuyor" kitap),
- *"kitap sohbetini başlat"*.

Üstte "📖 KİTAP SOHBETİ · kitabın adı" şeridi görünür. Jarvis her mesajda şunları bilir:
- kitabın künyesi,
- kaldığınız sayfa,
- notlarınız ve alıntılarınız.

Konuşma kuralları:
- İki kitapsever arkadaş gibi konuşur: kısa cevaplar, her seferinde en fazla bir soru.
- **Spoiler yok:** kaldığınız yerden sonrasını anlatmaz; yeriniz bilinmiyorsa önce "nerelerdesin?" diye sorar. Kitap bittiyse sonu konuşulabilir.
- Kitabı iyi tanımıyorsa uydurmaz; notlarınıza dayanır.
- İlginç bir düşünce söylerseniz "bunu notlarına ekleyeyim mi?" diye sorar.

Bitirmek için *"sohbeti bitir"* deyin ya da şeritteki ✕'e basın; 20 dakika sessizlikte kendiliğinden biter.

**Kamera kıpırdarsa:** Kurulumda rafın küçük gri bir resmi saklanır. El Kontrolü açıkken 3 saniyede bir karşılaştırılır; kamera kaymış, dönmüş ya da yakınlaşmışsa üstte "KAMERA KIPIRDAMIŞ · KİTAPLIĞI YENİDEN TARA" uyarısı çıkar (efekt çalışmaya devam eder). Önden geçen biri, ışık değişimi ya da görüntü gürültüsü uyarı tetiklemez.

**İpuçları:**
- Taramayı çekimdeki ışıkta yapın; sırtlar ne kadar net görünürse o kadar çok kitap okunur.
- Çekimde gösterecekleriniz birkaç kitapsa, belirsiz kalanlarla uğraşmayın: yalnızca o kitapların adını ayar modunda yazmanız yeterli.
- Nişangâhı izleyin: seçim parmak ucunun gördüğü yere göre yapılır, elinizin geri kalanına göre değil. **D** el iskeletini gösterir.
- Kitaba uzanırken ateş araya giriyorsa **⚙ efektler**'den "Raf bölgesinde ateş/iz yok"u açık tutun ya da ateşi tamamen kapatın.

**Kamerasız deneme:** `?el=demo&kitaplik=1` arka plana raflarınızdaki kitaplardan oluşan prosedürel bir kitaplık çizer (sahte kamera akışı olarak, yani kırpma ve tarama gerçek yoldan geçer). Demo döngüsü (43 sn): tarama → okunamayan sırtlar (amber) → bölüm listeleriyle tamamlama (yeşil) → seç → tut → çek → kapak → aç → sayfa çevir → sesle not (kalem yazar) → "okundu listesine ekle" (kalem işaretler, damga) → 👍 özet → ✊ rafa koy. Demo rafı 6 bölüme ayrılmıştır (üç sütun, üst ve alt yarı). Kitaplığım: `?kitapligim=1`. Öneri çağırma: `?el=demo&kitaplik=1&oneri=` (taramadan sonra hedef kitap "JARVIS ÖNERİYOR" diye raftan çıkar; `&oneri=Körlük` gibi bir ad da verilebilir). Sentetik elsiz kitaplık demosu: `&eller=yok`. Demoda **J** kamerayı "kıpırdatır" (uyarıyı denemek için). Demo değişiklikleri sunucuya kaydedilmez.

**Arka kamerayla kullanım (ayna kapalı):** Kitaplığı rafa bakan bir kamerayla tarayıp elinizi kameranın yanından kadraja sokarak kitap seçebilirsiniz.
1. **iPhone'u Süreklilik Kamerası olarak bağlayın:** iPhone ile Mac aynı Apple hesabında, Wi‑Fi ve Bluetooth açık olsun; iPhone'u yatay ve sabit, arka lens rafa bakacak şekilde bir tutucuya yerleştirin. macOS onu kamera listesine "iPhone … Kamerası" olarak ekler.
2. **El Kontrolü'nde C ile seçin:** C kameralar arasında geçer; seçim bu cihazda hatırlanır.
3. **Ayna:** Ön kamera aynalı gösterilir (elinizi sağa götürünce ekranda da sağa gider). Arka kamerada aynalamak sırt yazılarını ve el hareketini ters gösterir; bu yüzden adında "iPhone", "Continuity", "Süreklilik", "Back" ya da "Arka" geçen kamera **aynasız** başlar. **A** tuşu ya da **⚙ efektler → ↔ Ayna (bu kamera)** ile değiştirilir (ekranda "AYNA: KAPALI" görünür); ayar kameranın kimliğiyle saklanır. Kutular, sırt kırpıntıları, yüz kutuları, düzenleyici ve sayfa çevirme yönü (ekranda sola savur = sonraki) ayara uyar. Haber Modu'nda A kendi komutu olduğu için ayarı ⚙'den değiştirin.
4. **Bu kamerayla yeniden tarayın:** Raf haritası aynalanmamış video koordinatında ve tarandığı kameranın kimliğiyle saklanır. El Kontrolü başka bir kamerayla açılırsa "Bu raf haritası başka kamerayla tarandı · KİTAPLIĞI YENİDEN TARA" uyarısı çıkar; "Jarvis, kitaplığımı tara" deyin.
5. **Elin arkası kameraya dönük** (kameranın arkasından uzanan el): seçim, çimdik ve kendine çekme aynı jestlerle çalışır. Kendine çekme, elin kameraya yaklaşmasıdır (el büyür); kitap çok kolay ya da çok zor kopuyorsa **⚙ efektler → 🤏 Kendine çekme eşiği**nden %12–40 arası seçin (varsayılan %22).
6. **Tarama sonuçları sırtların üstüne oturur:** Arka kamerayla (ayna kapalı) taramada görüntü modelinin yaklaşık kutuları, sunucuda o parçanın görüntüsündeki gerçek sırt kenarlarına (dikey çizgiler) ve raf/kitap üst kenarına (yatay çizgiler) oturtulur; kenar belirgin değilse kutu olduğu gibi kalır. Dikey karede (telefon) kare 2×3 parçaya bölünür (yatayda 3×2), parçalar kareye yakın kalır. Ön kamerada tarama eskisi gibi.
7. **Telefonda:** Sırta dokunmak kitabı raftan çıkarır; açık kitapta ‹ önceki · 🔊 özet · sonraki › · ↩ rafa koy düğmeleri ve parmakla kaydırma vardır. Avuçla sayfa çevirmenin hız eşiği ekran boyutuyla ölçeklenir.
- Kamerasız deneme: `?el=demo&kitaplik=1&ayna=0` kitaplık demosunu arka kamera gibi (aynasız) oynatır.

**Test:** `npm run test:kitap`. İnternet ve model gerekmez, gerçek kitaplığa dokunmaz. Üç parça çalışır:
- 46 sesli komut yazımı (açık kitap komutları ve kitap sohbeti);
- ayna testleri (25): ayna açık ve kapalıyken video ↔ ekran dönüşümü ve tersi (farklı ekran/video oranları), kutunun ekrandaki yeri, düzenleyicide geri dönüşüm, sırt kırpma bölgesi ve çevrilmesi, savurma yönünün ekrana göre doğruluğu, kamera adına göre varsayılan ve `?ayna=` adresi;
- `test:kitaplik` (23 test), sahte model cevaplarıyla: tarama (geçersiz JSON, taşan kutu, boş sonuç, parçaların birleştirilmesi, notlar, kayıtlı adların aday verilmesi ve tek sırta yerleşmesi, tahmini yerleştirme), bölüm fotoğrafı (raf ve sıra, okunamayanın sırası, aynı kitap iki kez girmez), tamamlama (yalnızca listedeki adlar, emin olunmayan atlanır, başka sırttaki kitap taşınmaz, kayıt notlarıyla taşınır), telefon kamerası (kayıtlılar tanınır, net okunan yeniler bir kez eklenir, bulanık ad eklenmez), kayıt geçmişi, ruh hali önerisi (yalnızca okunmamış kitaplardan, "Ad · Yazar" biçimi de eşleşir), tarz analizi (kitaplıkta olan ve Open Library'de bulunamayan öneri atılır) ve kitap sohbeti notu (kaldığı yer, notlar, spoiler kuralı).

#### Uzay Modu 🪐

Büyü efektlerinden ayrı bir mod: arkanızda uzay varmış gibi görünür, gerçek gezegenleri elinizle ve sesinizle yönetirsiniz. Bu modda ateş, mühür, şimşek, iz ve kitaplık çalışmaz; büyü modu da uzay efektlerini tetiklemez.

**Açmak:** El Kontrolü'nde **U** tuşu ya da üst şeritteki **🪐 uzay** düğmesi, sesle *"Jarvis, uzay modunu aç / kapat"* (El Kontrolü kapalıysa uzay modunda açılır), adresle `?el=1&mod=uzay`. Geçişte oda kararır, yıldızlar ışık hızıyla belirir.

Uzay modunun iki sahnesi var: **Uzay Laboratuvarı** (varsayılan, gerçek veri ve gerçek fizik, aşağıda) ve **gösteri** (serbest gezegenler, çarpışma, kara delik). Geçiş: **G** tuşu, üst şeritteki **🎆 gösteri / 🔬 laboratuvar** düğmesi ya da *"Jarvis, gösteri modunu aç"* / *"uzay laboratuvarını aç"*. Adresle: `?el=1&mod=lab` ya da `?el=1&mod=gosteri`. Gösteri komutları (kara delik, Theia, kayan yıldız, gerçek boyutlar) laboratuvardayken söylenirse sahne kendiliğinden gösteriye geçer; laboratuvar komutları için tersi.

**Arka plan (B tuşu ya da *"Jarvis, arka planı uzaya çevir / odayı geri getir"*):**
- **Oda** (varsayılan): odanız olduğu gibi görünür. Üstüne yalnızca süzülen ince yıldızlar biner; bunlar "screen" karışımıyla aydınlık yerlerde kaybolur, karanlık köşelerde belirir. Kenarlarda hafif sinematik bir karartma olur. Kişi ayırma çalışmaz, FPS yüksek kalır. Tarama ve yakınlaşma ekranları odayı kapatmaz; yalnızca paneller koyu durur.
- **Tam uzay**: sizi odadan ayırır (MediaPipe Selfie Segmenter), arka plan tamamen uzay olur, siz önde kalırsınız. Kamera görüntüsü kopyalanmaz; yıldız katmanında sizin olduğunuz yere yumuşak kenarlı bir delik açılır.

Yıldız alanı tamamen prosedüreldir: 3 derinlik katmanı (yavaş sürüklenme, parallax), göz kırpan sıcak/soğuk yıldızlar, Samanyolu bandı, soluk nebulalar, 15-30 sn'de bir kayan yıldız.

**Gezegenler:** Merkür, Venüs, Dünya, Mars, Jüpiter, Satürn, Uranüs, Neptün, Ay ve Güneş. Her biri 3.600 noktadan oluşur; noktaların rengi gerçek yüzey haritasından (aşağıdaki dokular) ya da dokusu olmayanlarda gerçek görünüşe benzeyen desenden gelir. Gece/gündüz gölgesi vardır, halka yalnızca Satürn'de (belirgin) ve Uranüs'te (ince, neredeyse dik). Gezegen değişince yanında küçük bir bilgi kartı çıkar.

**Gösteri jestleri:**

| Jest | Ne olur |
|---|---|
| 🤏 Çimdik | Seçili gezegeni oluşturur ya da yakındakini tutar (varsayılan Dünya). Aynı anda en fazla 3 gezegen, her el kendi gezegenini tutar |
| 🤏 + diğer elle 1-5 parmak | Tuttuğunuz gezegen dönüşür: 1 Dünya · 2 Mars · 3 Jüpiter · 4 Satürn · 5 Güneş (noktalar dağılıp yeniden toplanır) |
| Bileği çevirmek | Tutulan gezegen döner; bırakınca ivmeyle dönmeye devam edip yavaşlar |
| 🤏🤏 Tek gezegene iki çimdik | Büyüt / küçült |
| İki gezegeni hızla çarpıştırmak | Çarpışma: parlama ve sarsıntı, büyük gezegen lav rengine döner, küçüğün enkazı etrafında bir diske dağılır, disk 3,5 sn'de toplanıp Ay olur ve yörüngeye oturur. Dünya'ysa Jarvis Theia cümlesini söyler |
| ✋✋ Elde gezegen yokken iki açık el | Aralarında Güneş sistemi; eller açıldıkça büyür. Bir gezegene çimdik: sistemden çekip alırsınız |
| ✊ Gezegenin yanında 1,5 sn | Kara delik: gezegen spiral çizerek parçalanır (spagettileşme), yığılma diski, foton halkası, arkadaki yıldızlar bükülür. ✋ açınca söner |
| ✊ → ✋ hızlı | Yakındaki gezegen kendi renklerinde patlar |
| ✌️ 0,6 sn basılı | Mikrofon (eller meşgulken sesli komut); dinlerken elin çevresinde dalga halkası. Boşluk tuşu da olur |

**Gösteri sesli komutları** (sunucuya gitmez, anında; Türkçe eklere ve yazım farklarına dayanıklı: *dünyayı, Mars'ı, jüpiteri, satürnü…*):
- *"Jarvis, Satürn getir / çağır / göster"*: elinizdeki gezegen dönüşür, elde yoksa ortada oluşur
- *"güneş sistemini göster"*, *"gerçek boyutlarda göster"* (yanına diğerleri gerçek oranlarla gelir, 4 sn), *"kara delik oluştur"*
- *"Theia'yı fırlat"* ya da *"gezegenleri çarpıştır"*: elinizdeki Dünya'ya ekranın kenarından Mars büyüklüğünde bir gök cismi fırlar; çarpışma → Ay akışı tek komutla, elle denk getirmeye gerek yok
- *"kayan yıldız"*, *"bana Jüpiter hakkında bir şey söyle"*, *"temizle"*

Her komutta Jarvis seçili sesle kısa bir onay söyler ("Satürn, efendim."). Uzay modu açılınca bütün hazır cümleler önceden yüklenir; ses beklemeden çalar. Uzay modunda mikrofon, komutu cümle biterken yakalamak için Chrome'un konuşma tanımasını kullanır (bu ses Google'ın sunucusuna gider); komut değilse cümle her zamanki Jarvis'e gider. Cümleler ve gezegen bilgileri `web/src/hands/space/facts.ts` dosyasındadır.

**Kamerasız deneme:** `?el=demo&mod=gosteri` sentetik ellerle oynatır: Dünya oluşur → bilek çevirme → 2 parmak: Mars → diğer elde Dünya → çarpışma → enkaz → Ay → Güneş sistemi → Satürn → kara delik. Demoda segmentasyon yoktur.

**Test:** `npm run test:uzay` sesli komut eşleştiricisini 197 yazımla ve zincirlerle (ekli, eksiz, STT hatalı ve komut olmayanlar), ardından laboratuvarın fizik testlerini çalıştırır.

**Performans:** Kişi ayırma 256 piksele küçültülmüş kareyle 2 karede bir çalışır (M1 Pro'da ~6 ms); gezegenler küçük bir tampona derinlik sınamasıyla basılır. Modeller `npm run el-modeli` ile yerele indirilebilir.

**Dokular** (`web/public/space/`, 1024×512'ye küçültüldü):

| Doku | Kaynak | Lisans |
|---|---|---|
| Dünya | NASA Earth Observatory, *Blue Marble: Next Generation* (topoğrafya + batimetri, Aralık), Reto Stöckli | NASA görseli, telif yok (kaynak belirtilmesi istenir) |
| Ay | NASA Scientific Visualization Studio, [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), `lroc_color_poles_1k.jpg` (LRO WAC) | NASA görseli; kaynak: "NASA's Scientific Visualization Studio" |
| Mars | USGS Astrogeology, [Mars Viking Global Color Mosaic 925m](https://astrogeology.usgs.gov/search/map/mars_viking_global_color_mosaic_925m) | USGS: "public domain" |
| Jüpiter | NASA/JPL/Space Science Institute, Cassini, [PIA07782](https://photojournal.jpl.nasa.gov/catalog/PIA07782) | NASA/JPL görseli, telif yok |
| Merkür | NASA/Johns Hopkins University APL/Carnegie Institution of Washington, MESSENGER, PIA16298 | NASA görseli, telif yok |

Satürn, Venüs, Uranüs, Neptün ve Güneş için gerçek renkli, lisansı açık küresel harita olmadığından desenleri prosedüreldir (Satürn'ün bantları, Venüs'ün bulut örtüsü, Uranüs ve Neptün'ün renkleri, Güneş'in kaynayan yüzeyi). Kişi ayırma modeli: MediaPipe Selfie Segmenter (yatay), Google; el modeli gibi çalışırken Google'ın sunucusundan iner, repoda yoktur.

#### Uzay Laboratuvarı 🔬

Gösteri modunun rastgele oyunları yerine bilimsel bir laboratuvar: Güneş ve 8 gezegen **bugünkü gerçek yerlerinde** açılır, siz gezegenleri elinizle taşırken, fırlatırken ya da çarpıştırırken sonuç **gerçek bir hesaptan** gelir. Ekrandaki ve Jarvis'in söylediği her sayı aşağıdaki verilerden ve fizikten çıkar; Jarvis bu cümleleri modele sormadan, anında kurar.

**Ekranda her zaman:** *"mesafeler ölçekli · boyutlar büyütülmüş · basitleştirilmiş model"*.

**Açılış:** Laboratuvar açılınca (ya da zaten açıkken *"uzay laboratuvarını aç"* denince) yaklaşık 3 sn'lik bir açılış oynar:
- merkezden halka patlaması, köşe kıskaçları ve tarama çizgisi;
- harf harf çözülen "UZAY LABORATUVARI" başlığı;
- Güneş'in tutuşması ve yörüngelerin içten dışa sırayla çizilmesi;
- gezegenlerin ekranın kenarlarından sarmal çizerek yerlerine uçması.

Ardından görünüm iç gezegenlere yakınlaşır.

**Oda modunda okunurluk:** Gezegenlerin arkasında hafif koyu bir disk ve ince parlak bir kenar vardır, gece yarıları daha aydınlıktır. Yörüngeler koyu bir alt çizgiyle çizilir, yazılar gölgelidir. Böylece aydınlık bir odada da seçilirler. Demoda denemek için: `?el=demo&kitaplik=1&mod=lab&tara=bos&oda=1`; arka planda kitaplık demosunun raf görüntüsü olur. Basitleştirilmiş değerlerin yanında ≈ durur.

**Nasıl çalışır:**
- **Konumlar:** [astronomy-engine](https://github.com/cosinekitty/astronomy) 2.1.19 (MIT, VSOP87 tabanlı, ≈1 yay dakikası doğruluk) açılıştaki tarihte gezegenlerin konum ve hızlarını verir. Sonrası tarayıcıda N-cisim simülasyonu: Güneş ve 8 gezegen birbirini çeker.
- **Fizik:** birimler AU, yıl ve Güneş kütlesi (G = 4π²). Entegratör leapfrog (velocity Verlet), çeyrek gün adım; bir cisim Güneş'e çok yaklaşınca adım kendiliğinden kısalır. Zamanda simetriktir: 100 yılda enerji kayması ≈ %0,00001, zaman geri sarılınca gezegenler aynı yoldan döner. Güneş'e düşen cismin kütlesi ve momentumu Güneş'e eklenir.
- **Ölçek:** yalnızca çizim ölçeklenir, fizik değil. Ekrandaki uzaklık ∝ √AU (Merkür ile Neptün aynı ekrana sığsın diye), yön korunur; bakış kuzeyden 25° eğik. Bütün dönüşümler tek dosyada: `web/src/hands/space/scale.ts`.
- **Sıcaklık:** denge sıcaklığı T = T☉ · √(R☉ / 2r) · (1 − A)^¼ (Dünya için ≈ 254 K) + gezegenin bugünkü sera farkı (Dünya +34 K → 15 °C). Basitleştirme: gezegen nereye taşınırsa taşınsın atmosferi aynı kabul edilir. Dünya'nın yüzeyi sıcaklığa göre değişir: 0 °C altı okyanuslar donar, 100 °C üstü kaynar, ≈450 °C üstü kızgın kaya. Okyanusu olmayan kayalık gezegenlerde yalnızca buzlanma ve kızgın kaya; gaz devlerinde değişmez.
- **Yaşanabilir bölge:** Kopparapu ve ark. 2013 (ApJ 765:131), Güneş için tutucu sınırlar 0,99–1,70 AU.
- **Veriler** (`web/src/hands/space/data.ts`, her değerin kaynağı yanında): NASA NSSDCA Planetary Fact Sheet (kütle, yarıçap, çekim, kaçış hızı, gün, yıl, uzaklık, ortalama sıcaklık, Bond albedosu, yoğunluk, basınç, atmosfer bileşimi), NSSDCA Sun Fact Sheet, iç katmanlar için NASA gezegen sayfaları ve InSight (Mars çekirdeği). Gaz devlerinin iç katman sınırları modellere göre değişir, "≈" ile gösterilir.

**Jestler** (her hareketin tek bir işi var):

| Jest | Ne olur |
|---|---|
| 🤏🤏 Boşlukta iki elle çimdik, elleri aç / kapat | Güneş sistemini kademesiz büyüt / küçült (harita gibi; ×0,6 – ×12) |
| 🤏 Gezegene kısa dokunuş | O gezegene yakınlaş: gezegen büyür, uyduları gerçek yerlerinde görünür, NASA kartı açılır. İçeride: 🤏 sürükle = döndür · 🤏🤏 elleri aç = kesit (iç katmanlar, atmosfer) · 🤏🤏 elleri başlangıçtan çok kapat = geri çık · uyduya dokun = seç |
| 🤏 Gezegeni sürükle | Yörüngesinden kopar; yanında canlı uzaklık, sıcaklık, yüzey hâli; noktalı çizgi gideceği yolu gösterir |
| Başka bir gezegenin üstüne bırak | **Yer değiştirirler** (hedef halkası: "BIRAK: DÜNYA ⇄ MARS") |
| Hızla başka gezegene vur | **Çarpışma**: kütleler çok farklıysa enkaz diski ve uydu, yakınsa erimiş tek gezegen; kütle ve momentum korunur |
| Boşluğa yavaş bırak | O uzaklıkta dairesel yörünge; Jarvis sonucu söyler |
| Boşluğa hızla bırak | Fırlat (el hızı → Δv): Güneş'e düşer, kaçar ya da yeni yörünge |
| 🤏 + 🤏 iki gezegeni tut | Işık ipi (uzaklık, ışık süresi, Hohmann); yavaşça yaklaştır: karşılaştır |
| ✊ 1 sn | Zamanı durdur / başlat |
| ✌️ 0,6 sn | Mikrofon |

Dokunuşun gezegeni yerinden koparmaması için kopma eşiği elin büyüklüğüne göredir. Kısa titremeler bırakma sayılmaz. İki elli çimdik başladığı moda kilitlidir: yakınlaştırma ile kesit/geri birbirine karışmaz. Zaman hızı sesle ya da ✊ ile değiştirilir.

**Jest demosu:** `?el=demo&mod=lab&tara=jest` sentetik ellerle hepsini sırayla gösterir: büyüt/küçült → Mars'a dokun → döndür → kesit → geri → Dünya'yı Mars'ın üstüne bırak → çarpıştır.

**Sesli komutlar** (sunucuya gitmez, anında; her biri en az 3 yazımla test edilir):
- *"uzay laboratuvarını aç / kapat"*, *"gösteri modunu aç"*, *"sıfırla"* (bugünkü gökyüzüne döner)
- *"Dünya'yı Güneş'e yaklaştır / uzaklaştır"* (uzaklığın %80'i / %125'i, dairesel yörünge)
- *"Dünya'yı Venüs'ün yerine koy"* (yer değiştirirler), *"Jüpiter'i Dünya'nın yanına koy"* (aynı yörüngede; Dünya'nın yörüngesi bozulunca Jarvis basıklığın nasıl değiştiğini söyler)
- *"Mars'a mesaj gönder"*, *"Dünya ile Mars'ı karşılaştır"*, *"Dünya'nın içini aç"*
- *"zamanı hızlandır / yavaşlat / durdur / geri sar"*, *"1 Ocak 2030'a git"*, *"10 yıl sonrasına git"* (gezegenler o tarihteki gerçek yerlerine akar)
- *"yaşanabilir bölgeyi göster / gizle"*, *"yakınlaştır"* (iç gezegenler), *"tüm sistemi göster"*, *"kilom 80"*

**Jarvis'e soru sormak:** laboratuvar açıkken sorulan sorulara ekrandaki durum da eklenir (tarih, zaman hızı, gezegenlerin uzaklığı, sıcaklığı, yüzeyi, yörüngesi, son olaylar). *"Neden dondu?"*, *"Bu yörüngede bir yıl kaç gün sürer?"* gibi soruları Jarvis bu verilere dayanarak cevaplar.

**Tuşlar:** G gösteri · Z yakınlaş / uzaklaş · Y yaşanabilir bölge · Boşluk durdur · **T temiz çekim** (menüler ve paneller gizlenir; sonuç bantları, ip, karşılaştırma, kesit ve dürüstlük etiketi kalır) · L bütün arayüzü gizle · B arka plan · U büyü modu.

**Çekim için yerleşim:** paneller Reels/Shorts güvenli alanında durur (üstte %10, altta %20, sağda %8 boş). Açılışta 3 sn bütün sistem görünür, sonra iç gezegenlere yakınlaşır.

**Kamerasız deneme:** `?el=demo&mod=lab` (56 sn döngü): Dünya'yı Güneş'e yaklaştır → Venüs'ün uzaklığında bırak → sıfırla → Mars'ı fırlat (kaçış) → ışık ipi ve mesaj → karşılaştır → çarpışma → kesit → zamanı hızlandır → 2030'a git → sıfırla. `&elt=36` gibi bir saniyeden başlatılabilir.

##### Uydular ve yaşam izi taraması 🧬

**Uydular:** *"Jüpiter'e yakınlaş"*, *"Satürn'e odaklan"* ya da *"Europa'yı göster"* deyince gezegen ortada büyür, yaşam adayı uyduları görünür: Europa ve Ganymede (Jüpiter), Enceladus ve Titan (Satürn), Ay (Dünya). Europa ve Ganymede gerçek yerlerindedir (astronomy-engine). Enceladus ve Titan için astronomy-engine konum vermez; onlar gerçek dönem ve uzaklıkla dairesel yörüngede döner, başlangıç açıları temsilidir ("≈"). Uydu uzaklıkları sıkıştırılmıştır. Bu görünümde çimdik yalnızca seçer. Veriler: NASA JPL SSD uydu parametreleri. İç katmanlar modeldir ("≈"); Titan'ınki tartışmalıdır. *"uzaklaştır"* ya da *"tüm sistemi göster"* geri döner. *"Ay'ı kaldır"*: Ay kaybolur, Jarvis gelgitlerin yaklaşık üçte birine ineceğini söyler; tarama bunu "iklim kararlılığı" maddesiyle hesaba katar.

**Tarama:** *"Europa'da yaşam izi tara"*, *"yaşam izi tara"* (seçili cisim), *"bu bölgede yaşam izi tara"* (yakınlaşılan gezegen ve uyduları ya da iç gezegenler ve Ay, sonunda karşılaştırma), *"hızlı tara"*. Tarama yaklaşık 15 sn, hızlısı yaklaşık 7 sn sürer. Sekiz adım vardır ve her adımda Jarvis bir cümle söyler (cümlelerin sesi önceden hazırlanır):

1. **Odak:** cisim sahnedeki yerinden ekranın soluna büyür.
2. **Yüzey:** tarama ışını. Buzlu uydularda çatlaklar, Enceladus'ta güney kutbu püskürmeleri görünür.
3. **Spektrum:** temsili spektrum, gerçek atmosfer bileşiminin soğurma bantlarıyla. Atmosfer yoksa "atmosfer yok / çok ince".
4. **Yer altı:** kesit açılır, okyanus katmanı parlar. Okyanus verisi yoksa bu adım atlanır.
5. **Kontrol listesi:** maddeler sırayla ✓ / ✗ / ? olur. Her madde **HESAPLANDI** ya da **BİLİNEN VERİ** etiketlidir:
   - Yüzeyde sıvı su (hesaplanır): simülasyondaki sıcaklık, basınçtaki kaynama noktası (Clausius-Clapeyron), suyun üçlü noktası (0,006 bar) ve Dünya için Kopparapu iç sınırı (kaçak sera) kullanılır.
   - Güneş ışığı (hesaplanır): 1.361 W/m² ÷ r².
   - Yer altı suyu, gelgit ve iç ısı, koruyucu atmosfer ve manyetik alan, organik moleküller: bilinen veri.
6. **Dünya Benzerlik Endeksi:** gösterge 0'dan değere dolar. Formül Schulze-Makuch ve ark. 2011 (Astrobiology 11:1041): ESI = Π (1 − |(x − x₀)/(x + x₀)|)^(w/4). Ağırlıklar: yarıçap 0,57, yoğunluk 1,07, kaçış hızı 0,70, yüzey sıcaklığı 5,58. Sıcaklık simülasyondan gelir; cisim taşınınca ESI değişir. ESI yalnızca yüzeyi ölçer, buzlu uyduların okyanusunu kapsamaz.
7. **Bugüne kadar bulunanlar:** kartlar KANITLANDI / GÜÇLÜ İŞARET / TARTIŞMALI / BULUNMADI rozetiyle gelir; her kartta tek cümle, yıl ve görev adı vardır.
8. **Sonuç:** en umut verici bölge, nedeni ve sıradaki görev.

**Görünüm:** Tarama ekranı Jarvis tarzı mekanik bir HUD'dur:
- Köşe kıskaçları ekranın kenarlarından gelip cisme kilitlenir; çevresinde dişli halkalar ve radar süpürmesi döner, canlı telemetri (AZ, EL, SNR) akar.
- Cisimden ölçüm etiketlerine lider çizgileri uzanır.
- Her adımın paneli kendini çizip kepenk gibi açılır; yazılar harf harf çözülür; sonuçlar damga gibi iner.
- Arkada altıgen ızgara, kenarlarda kayan veri sütunları vardır.
- Servo, kilit, yazı ve damga sesleri eşlik eder.

**Jarvis'in hafızası:** Jarvis oturumda yapılanları hatırlar ve cümlelerini buna göre kurar. Örnekler:
- *"Dünya'yı az önce Mars'ın yörüngesine taşımıştık. Bakalım bu ona ne yaptı."*
- *"Europa'da 0,26 görmüştük; arada büyük fark var."*
- *"Umut yine buzun altında; Europa'da gördüğümüz tabloya benzedi, değil mi?"*
- Önceki oturumda neye bakıldığını da bilir: *"Geçen sefer Europa'ya bakmıştık."* Son taramalar bu cihazda saklanır.
- Aynı cümleyi her seferinde tekrarlamaz. Laboratuvarda sorulan sorularda bu hafıza Jarvis'in sohbet bağlamına da gider.

Ekranda kalıcı not: *"Yaşam bulunduğunu değil, yaşam için koşulların uygunluğunu gösterir."* Jarvis hiçbir zaman yaşam olasılığı ya da yüzdesi vermez. Bunu bir test denetler.

**Senaryolar:** komutlar "sonra / ardından" ile zincirlenebilir. Her adım anlatımı bitince sıradaki başlar:
- *"Dünya'yı Mars'ın yerine koy, sonra yaşam izi tara"*: Dünya yaklaşık −38 °C'de donar, sıvı su ✗, ESI 1,00'dan 0,86'ya iner.
- *"Dünya'yı Venüs'ün yerine koy, sonra yaşam izi tara"*: kaçak sera etkisi, sıvı su ✗.
- *"Ay'ı kaldır, ardından Dünya'da yaşam izi tara"*: tarama Ay'ın yokluğunu hesaba katar.

Laboratuvar açıkken serbest sorularda (*"Europa'da hayat olabilir mi, tara bakalım"*) Jarvis `yasam_izi_tara` aracını kullanır. Araç sonucu laboratuvarın hesabından alır ve ekrandaki animasyonu başlatır. Animasyonun adımları Jarvis'in cevabındaki 8 sahneyle birlikte ilerler.

**Keşif listesi ve kaynakları** `web/src/hands/space/facts.ts` dosyasındadır (Ekim 2026 itibarıyla doğrulandı):

| Cisim | Bulgu | Durum |
|---|---|---|
| Mars | Jezero göl deltası (Perseverance 2021) | GÜÇLÜ İŞARET |
| Mars | Dönemsel metan: Curiosity ölçtü, TGO bulamadı (2018-2019) | TARTIŞMALI |
| Mars | Sapphire Canyon olası biyo-imza (2025) | TARTIŞMALI |
| Venüs | Fosfin iddiası (2020) | TARTIŞMALI |
| Europa | Tuzlu okyanus (Galileo, 1998-2000) | GÜÇLÜ İŞARET |
| Enceladus | Su püskürmeleri (2005), organikler (2018), fosfat (2023) | KANITLANDI |
| Enceladus | Hidrotermal işaretler (2015-2017) | GÜÇLÜ İŞARET |
| Titan | Metan/etan gölleri (2006-2008) | KANITLANDI |
| Titan | Yer altı okyanusu (2012'de işaret, 2025'te itiraz) | TARTIŞMALI |
| Ganymede | Yer altı okyanusu (Hubble, 2015) | GÜÇLÜ İŞARET |

Sıradaki görevler: Rosalind Franklin (2028), DAVINCI (Aralık 2030 hedefi) ve EnVision (2031), Europa Clipper (Nisan 2030), JUICE (2031, Ganymede yörüngesi Aralık 2034), Dragonfly (Temmuz 2028 fırlatma) ve ESA L4 (Enceladus; çalışma aşamasında).

**Kamerasız deneme:**
- `?el=demo&mod=lab&tara=europa`: Europa taraması.
- `?el=demo&mod=lab&tara=dunya-mars-yorungesi`: Dünya'yı Mars'ın yerine koyup tarar.
- `?el=demo&mod=lab&tara=bos`: el ve komut olmadan boş laboratuvar.

**Test:** `npm run test:lab` fizik testleri: 100 Dünya yılında enerji kayması < %1, zaman geri sarılınca aynı konum, Hohmann Dünya → Mars ≈ 259 gün, Dünya'nın denge sıcaklığı ≈ 255 K ve sera farkıyla 15 °C, kaçış / bağlı / Güneş'e düşüş ayrımı, Dünya-Mars ışık süresinin astronomy-engine ile aynı çıkması, ölçeğin tersinirliği. Ardından yaşam taraması testleri:
- ESI: Dünya 1,00; Mars yayınlanan girdilerle 0,70; Merkür 0,60, Venüs 0,44, Titan 0,24.
- Taşınan Dünya: Mars yörüngesinde donar, Venüs yörüngesinde kaçak sera.
- 130 taramada hiçbir çıktıda "%" ya da yaşam olasılığı ifadesi olmaması.

#### Uzay modu · ekstra ✨

Laboratuvar ve gösterinin yanında üçüncü sahne. Açmak için:
- üst şeritteki **✨ ekstra** düğmesi,
- **G** tuşu (laboratuvar → gösteri → ekstra),
- *"Jarvis, ekstra modunu aç"*,
- adresle `?el=1&mod=ekstra`.

Beş numara vardır; **1-5** tuşları, üstteki düğmeler ya da ses ile seçilir:

| | Numara | Nasıl | Arkasındaki hesap ve kaynak |
|---|---|---|---|
| 1 | 🌙 **Kafanızın etrafında Ay** | *"Ay'ı kafamın etrafında döndür"*. Ay başınızın çevresinde eğik bir yörüngede döner. Arkadan geçerken başınız onu kapatır: kişi ayırma maskesi ve yüz algılama kullanılır. Evreleri değişir. 🤏 sağa/sola sürükleme hızlandırır ya da yavaşlatır; *"halka ekle"* deyince başınızın çevresinde Satürn gibi bir halka belirir | Gerçek değerler etikette: 384.400 km, 27,3 gün |
| 2 | ☄️ **Dünya'ya asteroit** | 🤏 boşlukta çimdikleyin, asteroit elinizde belirir; Dünya'ya savurun. Sesle: *"asteroit fırlat"*, *"20 kilometrelik asteroit gönder"*. Çarpmada parlama, ateş topu, şok dalgası ve enkaz oluşur; toz bulutu gezegeni karartır. Analiz panelinde çap, hız, megaton ve Hiroşima katı yazar | E = ½ m v², ρ = 3.000 kg/m³. El hızı 11,2–72 km/s çarpma hızına çevrilir. Chicxulub (≈10 km, ≈20 km/s) ile karşılaştırılır |
| 3 | ☀️ **Güneş'in son günleri** | *"Güneş'in sonunu göster"* ya da *"5 milyar yıl ileri git"*. ≈30 sn'lik zaman tüneli: okyanuslar buharlaşır, Güneş kızıl deve dönüşür ve Merkür, Venüs, Dünya'yı yutar. Ardından helyum parlaması, gezegenimsi bulutsu ve beyaz cüce gelir. ✊ ya da *"durdur / devam et"* | Schröder ve Smith 2008: kızıl dev kolunun ucunda 256 R☉, 2.730 L☉, 0,668 M☉. Sackmann 1993. Gesicki 2018. Yörüngeler kütle kaybıyla genişler (a ∝ 1/M) |
| 4 | 🕳 **Gezgin kara delik** | *"Kara deliği Güneş sisteminden geçir"*, *"yakından / uzaktan geçir"*. 10 M☉'lik bir kara delik 50 km/s ile sistemin içinden geçer, yıldızlar bükülür. Kamera Güneş'i izler, gezegenlerin izleri görünür. Sonuç tablosu her gezegen için şunlardan birini yazar: yörüngede (basıklık nasıl değişti), fırlatıldı, kara deliğe yakalandı ya da yutuldu. Güneş yakalanırsa "GÜNEŞ YAKALANDI" | Gerçek N-cisim hesabı (laboratuvarın fiziği), bugünkü gerçek konumlardan başlar. Adım, yakın karşılaşmalarda kısalır |
| 5 | ⚫ **Ay yerine kara delik** | *"Ay'ın yerine kara delik koy"* ya da *"Ay kara delik olsaydı ne olurdu?"*. Ay sıkışıp aynı kütlede bir kara deliğe dönüşür (olay ufkunun çapı 0,22 mm) ve aynı yörüngede döner. Yörünge ve gelgit kütleye bağlı olduğu için neredeyse hiçbir şey değişmez; yalnızca Ay ışığı ve tutulmalar biter. **Büyütmek:** *"kara deliği büyüt / küçült"* basamak basamak ilerler (Ay → Dünya → Jüpiter → Güneş → Sgr A\*). *"Jüpiter kütlesine büyüt"*, *"kara deliği 10 kat büyüt"* de olur. 🤏 çimdikleyip yukarı / aşağı sürüklemek kütleyi sürekli değiştirir. Soldaki kütle merdiveninde iki eşik işaretlidir. Güneş kütlesinde Dünya, Roche sınırını aşınca uzayıp parçalanır ve enkazı diske dönüşür. Sgr A\* kütlesinde olay ufku Ay'ın yörüngesini yutar. Panelde ufuk çapı, gelgit, bir ayın süresi, ortak kütle merkezi, Hawking sıcaklığı ve Einstein halkası yazar | r_s = 2GM/c². Denge gelgiti 1,5·(M/M⊕)(R⊕/d)³R⊕ (Ay ≈ 0,54 m). Katı cisim Roche sınırı R⊕(2M/M⊕)^⅓: Dünya ≈ 0,33 M☉'de parçalanır. Ufuk yörüngeyi ≈ 130.000 M☉'de aşar. Hawking T = ħc³/(8πGMk): Ay kütlesinde 1,67 K, 2,7 K'lik kozmik arka plandan soğuk olduğu için buharlaşmaz. Sgr A\* 4,297×10⁶ M☉ (GRAVITY 2022) |

**Kamerasız deneme:** `?el=demo&mod=ekstra&numara=ay|asteroit|kizildev|karadelik|aykaradelik`. Ay numarasında demo sahte bir kafa silüeti kullanır. Asteroit numarası 14 sn'de bir kendiliğinden fırlar. Ay yerine kara delik numarasında kara delik 13 sn'de bir bir basamak büyür ve Sgr A\*'dan sonra baştan başlar. `npm run test:lab` bu numaranın hesaplarını da sınar: Güneş'in r_s'si 2,95 km, Ay'ın gelgiti ≈ 0,54 m, parçalanma ve ufuk eşikleri, Hawking sıcaklıkları (25 test).

#### Haber Modu 📰

Haber merkezi El Kontrolü'nde ayrı bir moddur. Günün haberlerini derler, aynı olayı farklı kaynakların nasıl anlattığını yan yana koyar, olgusal iddiaları resmî verilerle karşılaştırır ve haberlerde cevapsız kalan soruları bulur. Görünümü bir haber kanalını andırır: kanal logosu ve "● CANLI" işareti, saat, kategori şeridi, alt bant, "SON DAKİKA" bandı ve kayan yazı. Açılışta "HABER MERKEZİ" başlığının altında motto daktiloyla yazılır ve Jarvis onu okur. Seslendirme ⚙ efektler menüsünden ("📰 Haber açılışında motto") kapatılabilir.

**Açmak:**
- **N** tuşu,
- üst şeritteki **📰 haber** düğmesi,
- *"Jarvis, haber modunu aç"* (kapatmak için *"kapat"*),
- adresle `?el=1&mod=haber`.

Bu modda büyü ve uzay efektleri çalışmaz.

**Kart karuseli:** Gündemdeki olaylar önünüzde yarım daire şeklinde holografik kartlar olarak durur. Aynı olayı veren haberler tek kartta birleşir. Kartta kategori, başlık (en fazla 2 satır), "11 kaynak", saat, ilk veren kaynak ve alan adı yazar. Kamerayla kişi ayırma maskesi kullanılır: arkada kalan kartlar başınızın arkasına geçer, siz öndekilerle arkadakilerin arasında durursunuz.

**El kilidi:** Kamera bir eli görür görmez iş yapmaz. Avucunuzu kameraya açık ve sabit **0,6 sn** tutun: elin çevresinde halka dolar, "KONTROL" kilitlenir (kilit sesi). Yalnızca kilitli el iş yapar; kadraja giren, sallanan ya da yarı kapalı gelen el hiçbir şey tetiklemez. Kilitli elin çevresinde soluk bir halka durur. El 0,4 sn'den uzun kaybolursa ya da kol kadrajın altına inerse kilit açılır (kısa takip kopmaları kilidi bozmaz). İki elle hareketlerde iki el de kilitli olmalı. Kilitsiz el görünürken üstte "✋ avucunu göster: kontrol" ipucu çıkar. Kamerasız demoda kilit adımı yoktur.

**El hareketleri** (kilitli elle):

| Jest | Ne yapar |
|---|---|
| 🤏 tut ve sağa / sola sürükle | Karusel elinizi birebir izler; bırakınca elin hızıyla kayar ve en yakın karta oturur. Detayda bir haber, iddia kontrolünde bir iddia ilerler |
| 🤏 tut ve yukarı / aşağı sürükle | Karuselde kategori değiştirir. Detayda ve diğer panellerde elin altındaki sütunu kaydırır (kesilen sayılar, "kim ne zaman verdi" listesi) |
| 🤏 tut ve kendine çek | Haber detayı: özet, önemli sayılar, harita (yalnızca metinde geçen iller), kim ne zaman verdi, arşivde "daha önce" |
| ✊→🖐 kısa yumruk ve aç (0,2–0,8 sn) | Kartı açar (işaret ettiğiniz ya da öndeki). Detayda kaynak karşılaştırmasına, karşılaştırmada dünya basınına iner |
| 🤏🤏 iki elle tut, elleri aç | Yakınlaş: öndeki kart elleriniz açıldıkça büyür, eşikte (×1,45) detaya iner; detayda kaynak karşılaştırmasına. Bir tutuşta bir seviye: daha derine inmek için bırakıp yeniden tutun |
| 🤏🤏 iki elle tut, elleri yaklaştır | Uzaklaş: bir seviye geri (×0,7) |
| 🤏🤏 iki elle tut, elleri ters yönde yukarı-aşağı oynat (terazi) | İddia kontrolü |
| ☝️ işaret | Üstüne geldiğiniz kart öne doğru büyür. Karşılaştırmada bir kaynağa 0,4 sn tutarsanız o kaynağın metninde ilgili alıntılar renkleriyle vurgulanır. Detaydaki "? sorulmamış sorular" düğmesine 0,7 sn tutmak soruları açar |
| 👍 1 sn | Jarvis haberi özetler |
| ✊ yumruğu 0,8 sn tut | Bir seviye geri (dünya basını → karşılaştırma → detay → karusel), Jarvis'in sesini keser; süren yayını, manşet sayımını ya da dünya turunu durdurur. Halka 0,3 sn'den sonra dolar. Yumruk yapmak tek başına bir şey tetiklemez: karar el açılınca (aç) ya da halka dolunca (geri) verilir |
| ✌️ | Mikrofon |

**Klavye:**
- **←/→** haber, **↑/↓** kategori,
- **Enter** detay, **K** karşılaştır, **W** dünya basını, **/** ara (anahtar kelime), **I** iddia, **S** sorular, **O** sabah özeti,
- **Y** canlı yayın, **H** son dakika, **R** manşetler, **A** dünyada bugün, **P** basın özeti, **X** takibe al, **V** haber duvarı, **1-9** duvardaki numara,
- **⌫** geri, **T** temiz çekim.

**Sesli komutlar** (yerelde eşleşir, modele gitmez):

| Komut | |
|---|---|
| *"haber modunu aç / kapat"*, *"haber ajansını aç / kapat"* | Her yerden |
| *"günümü özetle"* | Her yerden. Sabah özeti açılır |
| *"ekonomi haberlerini göster"* | gündem, ekonomi, dünya, spor, teknoloji, bilim |
| *"Gazze hakkında haber getir"*, *"bana İran haberlerini bul"*, *"internette deprem haberlerini tara"* | Her yerden (haber modu kapalıysa açılır). İnternet taraması, sonuçlar karusele gelir |
| *"deprem hakkında ne var?"* | Haber modundayken aynı arama |
| *"dünya basını bunu nasıl verdi?"*, *"yabancı basın ne diyor?"*, *"dış basında ne yazıyor?"* | Her yerden. Açık olayın (yoksa gündemin öndeki olayının) dünya basını karşılaştırması |
| *"canlı yayına geç"*, *"ana haber bülteni"* · *"yayını bitir"* | Her yerden. Ana haber bülteni: CANLI rozeti, jenerik; Jarvis spiker gibi ilk 5 olayı sunar (her olayda detay açılır, analiz özetinden; analiz yoksa başlık ve kaynak sayısı). Sonda bültende taranan kaynakların kapanış jeneriği |
| *"son dakika!"* | Her yerden. Kırmızı SON DAKİKA ekranı; ilk haberi en yeni olan, en az 3 kaynaklı olay. 45 dakikadan eskiyse "son 45 dakikada yeni gelişme yok, en son gelişme …" der |
| *"manşetleri ver"*, *"günün manşetleri"* | Her yerden. İlk 10 olay, onuncudan birinciye geri sayım (dev numara, fotoğraf, kaynak sayısı) |
| *"dünyada bugün ne oldu?"* | Her yerden. Küre: dünya kategorisindeki çok kaynaklı olaylar başlıkta geçen yerlerinde (yeri bulunamayan konmaz); küre sırayla her birine döner, Jarvis anlatır; sonunda dünya kategorisi açılır |
| *"basın özeti"*, *"gazeteler ne yazıyor?"* | Her yerden. Kaynakların şu anki baş haberi (ilk beslemesinin ilk haberi); aynı olayı öne çıkaranlar aynı renkte; çok kaynağın verdiği ama hiçbirinin baş habere koymadığı olay "MANŞETLERDE YOK" |
| *"bunu takibe al"* · *"takibi bırak"* | Açık olay takipte: yeni bir kaynak o olayı verince ya da olayın yeni bir gelişmesi (benzer kökleri olan yeni küme) çıkınca, haber modu kapalıyken bile üstte "★ SON GELİŞME" bandı çıkar ve Jarvis söyler. Takip 7 gün sürer; `server/data/haber-takip.json` |
| *"ekranı böl"*, *"haber duvarı"* · *"3 numarayı aç"*, *"üçüncüyü aç"* | 3×3 haber duvarı (arama sonucu varsa onlar): ☝️ seç, 🤏 tut ya da numarasını söyle: açılır |
| *"sonraki"* / *"önceki"* | |
| *"bu haberi özetle"* / *"detayını aç"* | |
| *"bu haberi karşılaştır"* / *"bu haberi kimler nasıl verdi?"* | Kaynak karşılaştırması |
| *"bunu kontrol et"* / *"bu doğru mu?"* | İddia kontrolü |
| *"burada ne sorulmamış?"* | Kimsenin sormadığı sorular |
| *"geri dön"* / *"kartı kapat"* | |

**Kaynak karşılaştırması:** Her kaynağın kartı yelpaze gibi açılıp duvara dizilir. Kartta kaynak adı, başlık, ilk cümle ve yayın saati vardır. Altta renk kodlu, tarafsız bir şerit bulunur:
- 🟩 **ortak bilgi:** kaynakların çoğunda alıntıyla geçenler;
- 🟧 **farklı vurgu:** aynı olgunun farklı ifadeleri;
- 🟦 **sadece bazı kaynaklarda:** hangi kaynakta geçtiği ve geçmediği kodla bulunur;
- 🟥 **farklı sayılar:** çelişen rakamlar, her biri alıntıyla.

Jarvis bunu 2-3 cümleyle, yorum katmadan anlatır. Kart açılınca haber sayfalarının tam metni çekilir: önce sayfadaki yapılandırılmış veri (JSON-LD), olmazsa paragraflar. Çekilemezse RSS özeti kullanılır. Ekranda yalnızca kısa alıntılar görünür.

**Dünya basını:** Kaynak karşılaştırmasından bir kat daha yakınlaşınca (🤏🤏 elleri aç ya da ✊→🖐), **W** ya da *"dünya basını nasıl verdi?"* ile açılır. Solda Türk basınının özeti, sağda olayı veren dünya yayınlarının kartları durur. Her kartta özgün başlık, Türkçe çevirisi, yayının öne çıkardığı olgu ve birebir alıntı (çevirisiyle) bulunur. Altta renkli şerit: **iki tarafta da** · **farklı çerçeve** · **yalnızca dünya basınında** · **yalnızca Türk basınında**.
- Sabit beslemeler (anahtarsız RSS, İngilizce servisler): BBC, The Guardian (İngiltere) · The New York Times, NPR (ABD) · DW, Der Spiegel (Almanya) · France 24, Le Monde (Fransa) · Euronews (AB) · Al Jazeera (Katar). Diğer yayınlar (Reuters, AP …) Bing News aramasından gelir.
- Adaylar: önce olay için İngilizce bir arama sorgusu hazırlanır. Sorguyla **Bing News**'te aranır (anahtarsız; gerçek makale adresleri: Reuters, AP, CNN, CBS, NYT, WSJ … yüzlerce yayın) ve 10 yayının son 4 günlük başlıklarıyla birleştirilir. Model aynı olayı anlatanları seçer (numaralar kodla denetlenir). Metni okunabilen yayınlar öne alınır (en çok 6); MSN'de yayımlanan haberlerin (WSJ, USA Today …) metni MSN'in içerik servisinden okunur. Ödeme duvarı ya da bot engeli olan yayınlarda (NYT, Reuters'ın bir kısmı) yalnızca özet kullanılır ve kartta "yalnızca özet okundu" yazar. Google News İngilizce'de bulunan diğer yayınlar başlık düzeyinde listelenir.
- Örnek (canlı): Brezilya seçimi 6 yayın (CNN, CNBC, CBS, AP, NYT …; 4 tam metin), Mekke İttifakı'nın Tahran ziyareti 6 yayın (Reuters, Iran International, IRNA …; 5 tam metin), Türkiye gündeminden bir istifa haberi 2 yayın.
- Tarafsızlık: her alıntı kendi metninde, kendi dilinde **birebir** geçmeli (kodla denetlenir; geçmeyen madde atılır). Çeviriler **ÇEVİRİ** diye işaretlenir. Değerlendirici dil ("propaganda", "taraflı" …) atılır. Olay dünya basınında yoksa "bulunamadı" denir ve taranan yayın, başlık sayısı gösterilir; model yoksa karşılaştırma yapılmaz.
- Kodu: `server/src/worldNews.ts`, ekran: `web/src/hands/news/world.ts`. Sonuç 3 saat bellekte tutulur.

**Haber arama (internet taraması):** *"Jarvis, Gazze hakkında haber getir"*. Ekranda önce tarama animasyonu oynar, ardından sonuçlar karusele gelir; alt bantta "ARAMA · Gazze" yazar. "Geri" ya da kategori seçimi gündeme döndürür. Tarama sırası:
1. Türk basını: 25 kaynağın son haberleri (Türkçe ekler: "deprem" → "depremde").
2. Dünya basını: 10 yayın; sorgu modelle İngilizceye çevrilir.
3. Arşiv: son 90 günün olayları.
4. Google News Türkçe ve İngilizce: yalnızca başlık ve yayın adı; bulunanlar metni okunmadan, başlık düzeyinde.
Bulunanlar olaylara kümelenir (Türkçe, dünya, arşiv sırayla karışık; en çok 40). Bir sonuç kartı açılınca detay, karşılaştırma ve dünya basını aynı şekilde çalışır.
- **Animasyon** (`web/src/hands/news/search.ts`) yalnızca sunucudan gelen gerçek olaylarla ilerler (`/api/haber/ara`, satır satır akış):
  - Ortada dönen küre: bir yayına ulaşılınca Türkiye'den o şehre ışık yayı çıkar; bulduğu haber sayısı kadar büyür. Google News yayınlarının yeri bilinmediği için küreye konmaz, yalnızca yayın listesinde görünür.
  - Yanlarda bulunan başlıklar akar: haber foto modunda gerçek fotoğraflar, video modunda başlık kartları (telif). Türkçe camgöbeği, İngilizce turuncu.
  - Üstte sorgu harf harf yazılır, İngilizcesi yanında belirir; altta adımlar ✓ alır ve sayaçlar (yayın · haber · olay · arşiv · saniye) canlı ilerler.
  - Sunucu önbellekten anında cevap verse de olaylar tempolu oynatılır; hiçbir olay uydurulmaz ya da atlanmaz.
- Örnek ("İran", canlı): 12 saniyede 71 yayın, 138 haber, 40 olay; Reuters, AP, BBC, CNN, WSJ, Financial Times başlık düzeyinde.

**Söylenen ve gerçek (iddia kontrolü):** Solda iddia kartı (kaynak + alıntı), sağda veri kartı (resmî veri + grafik), ortada ikisini birleştiren ışık çizgisi vardır. Sonuç etiketi damga gibi yerine oturur. Etiketi model değil, `server/src/factcheck.ts` içindeki açık kurallar verir:

| Etiket | Ne zaman |
|---|---|
| **VERİYLE UYUMLU** | Değer resmî veriyle tutuyor. Kur farkı ≤ %1, deprem büyüklüğü farkı ≤ 0,1, sıcaklık farkı ≤ 2 °C, Resmî Gazete fihristinde özgül başlık geçiyor |
| **VERİYLE ÇELİŞİYOR** | Yalnızca doğrudan resmî veriyle. Kur farkı > %3, AFAD büyüklüğü farkı > 0,3 |
| **EKSİK BAĞLAM** | Veri var ama dönem, birim ya da yöntem farklı: piyasa ↔ TCMB gösterge kuru, farklı büyüklük ölçeği, yıllık ortalama ↔ yıl sonu, model verisi ↔ istasyon |
| **DOĞRULANAMADI** | Uygun veri yok, ya da iddia genel bir ifade. Asla tahmin yürütülmez |

Her etiketin yanında veri kaynağının bağlantısı ve verinin tarihi görünür. Etiket iddiaya verilir; kaynağa ya da kişiye verilmez.

**Doğrulama kaynakları** (hepsi anahtarsız ve ücretsiz):
- TCMB gösterge kurları (günlük XML arşivi),
- AFAD deprem kataloğu,
- Dünya Bankası göstergeleri (yalnızca yıllık),
- Open-Meteo (model verisi),
- Resmî Gazete günlük fihristi,
- bağımsız doğrulama kuruluşlarının RSS'i (Teyit, Malumatfuruş; yalnızca ilgili analiz bağlantısı olarak),
- Jarvis'in haber arşivi.

TÜİK'in açık API'si olmadığı için aylık TÜİK rakamları (aylık enflasyon gibi) "doğrulanamadı" olur.

**Kimsenin sormadığı sorular:** Her olay için en fazla 3 soru üretilir. Sorular kodla bulunan somut boşluklardan çıkar:
- olayın tarihi, yeri ya da nedeni hiçbir kaynakta yok;
- proje haberinde maliyet yok;
- bir sayının kaynağı hiçbir haberde belirtilmiyor;
- kaynaklar farklı sayılar veriyor;
- arşivde daha önce verilen bir söz bugünkü haberlerde hiç geçmiyor.

Her sorunun yanında hangi boşluktan çıktığı yazar ("hiçbir kaynakta maliyet bilgisi yok"). Model yalnızca soruyu cümleye döker. İma, komplo ve yönlendirme içeren sorular atılır.

**Sabah özeti:** *"Jarvis, günümü özetle"* ya da günün ilk, öğleden önceki uyanışında açılır (Ayarlar → İki alkışla uyanma → "Sabah ilk uyanışta sabah özeti"). Dikey kartlar 🤏 tutup yukarı sürükleyerek kaydırılır, Jarvis her kartı tek cümleyle okur. Kartlar:
- **hava:** bugün ve saatlik;
- **döviz:** TCMB, panodaki veri;
- **trafik:** İBB Trafik İndeksi. İstanbul geneli, Anadolu ve Avrupa yakası, son 2 saat. Anahtarsız, İBB Açık Veri Lisansı; güzergâh süresi vermez;
- **gündemin ilk 5 olayı.**

Ajanda kartı, Jarvis'e bir takvim bağlanınca görünür. Altın verisi panoda olmadığı için gösterilmez.

**Tarafsızlık kuralları (kodda zorunlu):**
- Jarvis yorum yapmaz, taraf tutmaz. Hiçbir kaynağı "doğru / yanlış", "propaganda" ya da "taraflı" diye etiketlemez. Bu ifadeler Jarvis'in hiçbir cümlesinde geçemez; geçen madde atılır.
- Kişiler hakkında suçlama ve niyet okuması yoktur. Kişilerle ilgili her şey kaynaktan alıntıdır.
- Modelin her alıntısı kaynak metinde birebir aranır; bulunamayan madde atılır. Jarvis'in cümlelerindeki her sayı ve şehir kaynak metinlerde geçmek zorundadır.
- Veri yoksa tahmin yoktur.
- Haber fotoğrafları foto modu kuralına uyar. "video (stok)" modunda kartlarda haber fotoğrafı gösterilmez.

**Kaynak listesi:** `server/src/newsSources.ts`. Tek dosyadır, elle düzenlenir: satır ekleyin ya da silin, `npm run test` her beslemeyi dener. Liste farklı yayın çizgilerinden dengeli seçildi:
- **kamu ve ajans:** AA, TRT Haber;
- **hükümete yakın:** Sabah, A Haber, Yeni Şafak;
- **ana akım:** Hürriyet, Milliyet, CNN Türk, NTV, Habertürk;
- **muhalif:** Sözcü, Cumhuriyet, BirGün, Evrensel, Karar;
- **bağımsız:** Medyascope, bianet, Diken;
- **uluslararası Türkçe:** BBC, DW, Euronews, Independent Türkçe, Sputnik;
- **bilim ve teknoloji:** Evrim Ağacı, Webtekno.

Gruplar yalnızca dengeyi görmek içindir; ekranda gösterilmez. Listede olmayanlar ve nedeni:
- **T24:** RSS cevap vermiyor.
- **Halk TV:** bot isteklerini başka siteye yönlendiriyor.
- **Amerika'nın Sesi:** çalışan RSS bulunamadı.
- **Gazete Oksijen, Doğruluk Payı:** RSS yok.

"Aydınlat beni" brifingi de aynı listeyi kullanır.

**Arşiv:** Birden çok kaynağın verdiği olaylar her gün `server/data/haber-arsivi/YYYY-AA-GG.json` dosyasına yazılır. Bu klasör GitHub'a gitmez. Bir kez yapılan analiz (tam metinler, karşılaştırma, sorular) burada saklanır; kart yeniden açılınca model çağrılmaz. Arşiv şunlar için kullanılır:
- "daha önce nasıl anlatılmıştı?";
- takibi yapılmamış sözler.

90 günden eskisi silinir. Haber modu açıkken karuselin ilk 5 kartı arka planda önceden analiz edilir.

**Kamerasız deneme:**
- `?el=demo&mod=haber`: sentetik ellerle motto → 🤏 karuseli sürükle → ☝️ → ✊→🖐 aç → detay (🤏 kaydır) → 🤏🤏 karşılaştırma → terazi → sorular → ✊ tut: geri → sabah özeti → 🤏🤏 yakınlaş / uzaklaş. Veriler sunucudan gelen gerçek haberlerdir. Analiz gelmeden demo bir sonraki adıma geçmez. Demoda el kilidi adımı yoktur.
- `?el=demo&mod=haber&haber=elle` ile klavye: **Y** canlı yayın, **H** son dakika, **R** manşetler, **A** dünyada bugün, **P** basın özeti, **V** haber duvarı (çekim için).
- `?el=demo&mod=haber&haber=elle`: sentetik el yok, klavyeyle gezilir.
- `?el=demo&mod=haber&ara=Gazze`: açılıştan sonra arama (tarama animasyonu, gerçek sonuçlar); `&dunya=1` ardından öndeki olayın dünya basını. Çekim için.

**Testler:**
- `npm run test:haber`:
  - 92 sesli komut yazımı (arama, dünya basını ve haber merkezi komutları; "son haberleri getir" gibi genel cümlelerin arama sayılmaması dahil);
  - 15 el hareketi senaryosu (sahte el kareleriyle): el kilidi (kilitsiz el hiçbir şey tetiklemez, hareket eden avuç kilitlenmez, kısa kopma kilidi bozmaz, kol inince kilit açılır, iki elle hareket için iki el de kilitli), sürükleme ve bırakış hızı, titremenin sürükleme sayılmaması, çekme, iki elle yakınlaş / uzaklaş (bir tutuşta bir seviye), terazi, kısa yumruk ve aç, yumruğu tutunca geri (yumruk yapmak tek başına bir şey yapmaz);
  - sunucu testleri (56): Bing News (gerçek adres, "on MSN" eki; metni okunan yayının öne alınması), takip (yeni kaynak ve yeni gelişme bir kez bildirilir, alakasız olay bildirilmez, diskte kalıcı), yer bulma (Türkçe ek, kişi adından ülke, ilk geçen yer, bulunamazsa yok), dünya basını (Google News başlık ayrıştırma, kapalı yayının atlanması, geçersiz eşleşme numaraları, birebir olmayan alıntının ve değerlendirici dilin atılması, model yoksa "model-yok", önbellek), arama eşleştirici (Türkçe ekler, kısa kelime); karşılaştırmadaki her "farklı vurgu" ve "farklı sayı" alıntısının kaynak metinde birebir bulunması, her etiketin bağlantı ve tarih taşıması, veri yoksa "doğrulanamadı", her sorunun gerçek bir boşluğa dayanması, değerlendirici dil filtresi, kümeleme, tam metin çıkarma.
- İnternet ve model gerekmez.

### Kamera cihazı (Jarvis'in gözü)

Eski bir iPhone Jarvis'in gözü olur. Görüntüsü bilgisayarda ve tablette canlı izlenir; "Jarvis, mutfakta ne var?" deyince Jarvis anlık bir kareye bakıp yorumlar.

**Önce: erişim anahtarı.** Kamera görüntü taşıdığı için `server/.env` dosyasında `ACCESS_TOKEN` yoksa özelliğin tamamı kapalıdır; bütün kamera uç noktaları 403 döner. Uzun ve rastgele bir değer yazın. Ardından her cihazda Jarvis'i bir kez `https://…/?token=DEĞER` adresiyle açın; token o cihazda saklanır.

**iPhone kurulumu (iPhone 11, Safari):**
1. Safari'de Jarvis'i HTTPS adresinden açın (Tailscale: `https://<bilgisayar-adı>.<tailnet>.ts.net/?token=…`). Kamera düz HTTP'de çalışmaz.
2. Ayarlar → **Bu cihazın rolü → Kamera**. Sayfa kamera ekranına geçer.
3. **Kamerayı başlat**'a dokunun ve izin verin. Sonraki açılışlarda kendiliğinden başlar; Safari izni sorarsa Safari → aA → Web Sitesi Ayarları → Kamera: İzin Ver yapın.
4. Kamera ekranında Ayarlar'dan ad (CAM-01), konum (MUTFAK), ön/arka kamera ve hareket hassasiyetini girin.
5. Ekranın kapanmaması için: iOS 16.4 ve sonrasında Jarvis ekranı kendisi açık tutar. Tutamazsa ekranda uyarı çıkar; o durumda *Ayarlar → Ekran ve Parlaklık → Otomatik Kilit: Asla* yapın ya da *Rehberli Erişim*'i açın (Erişilebilirlik → Rehberli Erişim; Safari açıkken yan tuşa üç kez basın).
6. Telefonu şarjda tutun. Kamera ekranı ısınmayı azaltmak için karanlık ve önizleme küçüktür. Kare hızı düşerse çözünürlük kendiliğinden 480p'ye iner.

**İzleme:** Kamera bağlanınca ekran cihazlarının sol altında `● CAM-01 · MUTFAK` düğmesi belirir. Alt şeritteki **Kamera** düğmesi de paneli açar; **Fotoğraf** düğmesi ise eskisi gibi Jarvis'e fotoğraf gönderir. Tıklayınca küçük pencere açılır, görüntüye tıklayınca tam ekran olur.
- Önce doğrudan WebRTC (**P2P**) denenir; görüntü sunucudan geçmez.
- 7 sn'de kurulamazsa panel saniyede bir kare alan yedek moda (**KARE**) geçer.
- Aynı anda en fazla 3 izleyici. Panel kapalıyken bağlantı açılmaz; izleyici yokken kamera düşük çözünürlükte yalnızca hareket algılar.
- Birden fazla kamera varsa paneldeki sekmelerden geçilir.

**Tailscale ve tüneller:** Tailscale'de cihazlar genellikle doğrudan bağlanır. Cloudflare tüneli gibi yalnızca HTTP taşıyan yollarda WebRTC TURN sunucusu olmadan kurulamayabilir. O durumda panel KARE moduna düşer; ya da `.env`'ye `TURN_URL / TURN_USERNAME / TURN_CREDENTIAL` girin.

**Jarvis'in bakması:** "Jarvis, mutfakta ne var?", "Kahve makinesinin önünde fincan var mı?", "Kapıya bak".
- Jarvis kameradan tek bir anlık kare ister; 5 sn'de gelmezse "kamera yanıt vermedi" der.
- Kareyi RouteLLM görüntü modeli yorumlar: `VISION_MODEL`, boşsa `gemini-3.8-flash`. `npm run models` çıktısında `input_modalities` içinde `image` olan modeller kullanılabilir.
- İzleyici ekranlarında panel öne gelir, tarama oynar ve analiz edilen kare 3 sn donar.
- Jarvis yalnızca karede görüneni söyler; emin değilse "net göremiyorum" der, kişileri adıyla tanımlamaz. Kamera kapalıysa "CAM-01 çevrimdışı" der.

**Kahve falı (eğlence):** Fincanın fotoğrafını **Fotoğraf** düğmesiyle gönderin ya da fincanı kamera cihazına gösterip "Jarvis, falıma bak" deyin. Jarvis telvede gerçekten görünen şekillerden esprili bir fal okur ve bunun bilim olmadığını bir kez söyler.

**Hareket algılama:** Tamamen telefonda çalışır (küçük gri karelerin farkı); RouteLLM'e kare gitmez. Panelde "HAREKET" etiketi yanar. Kamera ekranından kapatılabilir.

**Gizlilik:**
- Hiçbir kare diske, loga ya da repoya yazılmaz.
- Sunucu yalnızca son kareyi bellekte tutar; kamera çevrimdışı olunca siler.
- Jarvis'in baktığı kare görüntü modeline (RouteLLM) gönderilir.
- Kamera ekranında "CANLI · 2 izleyici" göstergesi, birinin izlediğini belli eder.
- Evdeki diğer kişileri kameranın varlığından haberdar edin. Banyo ya da yatak odası gibi özel alanlara kurmayın.

### YouTube: maç özeti ve video

- **"Jarvis, Barça maçının özetini aç":** Takımın en yeni özetini resmi YouTube kanallarında bulur, kısa bir cümle söyler ve videoyu Jarvis'in içinde açar. Varsayılan branş futboldur; basketbol ve voleybol için açıkça söyleyin.
  - Taranan kanallar: S Sport (La Liga, Serie A, Bundesliga Türkçe özetleri), beIN SPORTS Türkiye (Süper Lig, Ligue 1), TRT SPOR (Şampiyonlar Ligi), LALIGA, Serie A, UEFA, Premier League, FC Barcelona, Real Madrid.
  - Aynı maçın özeti birden fazla kanalda varsa önce Türkçe yayıncı seçilir.
  - S Sport ve LaLiga videolarını başka uygulamalarda oynatılmaya kapatıyor. Bu videolarda Jarvis içinde oynatıcı yerine "YouTube'da izle" kartı çıkar; telefonda YouTube uygulamasını açar. Oynatıcı bir kanalda engelle karşılaşırsa bunu öğrenir ve o kanalda bir daha denemez.
  - Kanal eklemek için: `YOUTUBE_CHANNELS="Ad=UC…"`.
- **"Son videomu aç":** Kendi kanalınızın son Shorts videosunu dikey çerçevede açar. Uzun video için "son uzun videoyu aç" deyin. Kanal `YOUTUBE_OWN_CHANNEL` ile tanımlanır; favori kanallar `YOUTUBE_FAVORITES` ile eklenir ("S Sport'un son videosu" da çalışır).
- **"Şunu aç: <YouTube linki>":** Verilen videoyu doğrulayıp açar.
- **"… ile ilgili bir video aç":** Genel arama için ücretsiz bir YouTube Data API anahtarı gerekir (`YOUTUBE_API_KEY`). Anahtar varsa maç özetleri de kanalın tüm geçmişinde aranır. Anahtar yoksa yalnızca son 15 video taranır.
- **"… şarkısını aç" (müzik):** *"Tarkan'dan Kuzu Kuzu'yu aç"*, *"biraz lo-fi çalışma müziği aç"*. Şarkı sağ altta küçük bir müzik oynatıcısında çalar, arayüz açık kalır. Spotify anahtarları (`SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET`, Spotify'ın Web API'si Premium hesap ister) varsa Spotify'dan, yoksa YouTube'un müzik kategorisinden resmî kayıt açılır. *"Müziği kapat"* / *"müziğe devam"* modele gitmeden çalışır; konuşmaya başlayınca müzik durur.
- Video bitince panel kendiliğinden kapanır; ✕ ya da Esc ile de kapanır. Yeni soru sorunca ya da mikrofona basınca kapanır.
- Jarvis yalnızca araçların gerçekten bulduğu videoyu açabilir; video kimliği uyduramaz.
- Reels uyarısı: maç görüntüleri telif korumalıdır, videoda kısa tutun.

### ElevenLabs sesi (isteğe bağlı)

Beyin RouteLLM'de kalır, yalnızca seslendirme ElevenLabs'ten gelir.

1. elevenlabs.io'da hesap açın. Ticari kullanım (Reels) için en az **Starter** planı gerekir.
2. *Profile → API Keys* bölümünden anahtar oluşturun. Gerekli izinler: Text to Speech, Voices, User.
3. `server/.env` dosyasına şunu ekleyin: `ELEVENLABS_API_KEY=...` (isteğe bağlı: `ELEVENLABS_MODEL=eleven_v4_turbo`).
4. `npm --prefix server run eleven` komutu kullanımı, hesaptaki sesleri ve kütüphanedeki Türkçe erkek sesleri listeler. Listeden bir sesi `npm --prefix server run eleven -- ekle <owner> <voice> "Ad"` komutuyla hesaba ekleyin.
5. Ses *Ayarlar → Seslendiren* listesinde görünür. Aylık karakter kullanımı da orada yazar.

Her cümle, önceki ve sonraki cümle bağlam olarak verilerek seslendirilir; böylece tonlama sahneden sahneye kopmaz. Hız ElevenLabs tarafında uygulanır, tarayıcıda hızlandırma yapılmaz. Aynı cümleler diske önbelleklenir, tekrar çalınması kredi harcamaz.

### Ekran: Mark 1 / Mark 2

*Ayarlar → Ekran* bölümünden seçilir ve tüm cihazlarda ortaktır. Ortak ayarı değiştirmeden yalnızca bir sekmede denemek için adresin sonuna `?ui=mark2` (ya da `?ui=mark1`) ekleyin.

- **Mark 1:** sade ekran. Çekirdek, dört pano ve haber şeridi.
- **Mark 2:** yoğun HUD.
  - Üstte ayın günleri cetveli; solda tarih ve saat halkası, sistem durumu, pil ve ağ göstergeleri.
  - Ortada pusula halkalı çekirdek ve etrafındaki veri dilimleri: piyasa, gündem dağılımı, 12 saatlik hava, kaynak durumları.
  - Sağda gün doğumu ve batımı işaretli hava halkası, gündem listesi ve oturum ölçümleri (FPS, bellek).
  - Altta yuvarlak düğmeler.
  - Ekrandaki her sayı gerçektir; tarayıcı bir değeri vermiyorsa (örneğin Safari'de pil) "yok" yazar.
  - Konuşurken çekirdek sola kayar ve sahne görseli sağda çekirdeğe bağlı açılır. Sağ liste "Akış"a döner, fotoğraf sol üstteki çerçevede görünür, harita sahnesinde dünya o şehirlere döner, dolar ya da hava anılınca ilgili dilim parlar.
  - Telefonda sade bir düzene geçer.

### İki alkışla uyanma

Jarvis 5 dakika boşta kalınca (*Ayarlar → Uyanış → Boşta kalınca uyku*) ya da **S** tuşuyla uyku moduna geçer. Ekran neredeyse siyahtır, ortada nefes alan bir nokta vardır. Uyandırmak için:

1. **Bir kez alkışlayın** (iki alkış da olur). Mikrofon yalnızca *dinleyici cihazda* açıktır (varsayılan masaüstü). Nokta büyür, etrafında dinleme halkası belirir.
2. **5 saniye içinde "uyan Jarvis" deyin** (ya da "Ultron, gözlerini aç" / "Ultron uyan"). Tüm cihazlar aynı anda açılır: çekirdek parlar, halkalar sırayla çizilir, gerçek sistem kontrolleri (RouteLLM gecikmesi, haber kaynakları, bağlı cihazlar) görünür, paneller içeri kayar. Karşılama ("Günaydın / İyi günler / İyi akşamlar efendim") yalnızca *karşılayan cihazdan* çalar; diğer cihazlar altyazıyı gösterir.

Komut gelmezse sessizce uykuya döner. Alkış yalnızca dinlemeyi başlatır; uyanmak için söz gerekir, bu yüzden yanlışlıkla duyulan bir ses Jarvis'i açmaz. Konuşma, müzik ve Jarvis'in kendi sesi dinlemeyi başlatmaz.

- **Modlar:** alkış + "uyan Jarvis" (varsayılan) · yalnızca alkış · yalnızca "uyan Jarvis".
- **Uyanış stili: Atölye** (Ayarlar → Uyanış → Uyanış stili): ekran karanlık kalır, özgün bir açılış müziği başlar ve her parmak şıklatmasında (ya da alkışta) bir modül grubu yanar: reaktör, sol sütun, sağ sütun, küre ve alt çubuk. Şıklatma duyulmazsa her aşama 2 sn'de kendisi geçer; `Boşluk` ya da ekrana dokunmak da bir sonrakini açar. Jarvis karşılamaya başlarken müzik kesilir. Şıklatma, müzik çalarken de duyulsun diye ayrı bir algılayıcıyla (2–9 kHz'de ani, kısa patlama) aranır; müzik açılış boyunca 2 kHz'in altında tutulur.
- **Kalibrasyon** (*Ayarlar → Uyanış*, dinleyici cihazda): canlı seviye çubuğu, eşik kaydırıcısı, test noktası. Bir kez alkışlayınca nokta yanmalı, konuşunca yanmamalı. Odanız gürültülüyse eşiği yükseltin.
- **Gizli ritim:** "Ritmini kaydet" ile kendi alkış ritminizi 3 kez çalın. Açıkken çift alkış yerine bu ritim aranır (her aralıkta ±%20 tolerans).
- **Çekim kısayolları:** **W** = test uyanışı (alkışsız), **S** = tüm cihazları uykuya al. Uyku ekranına çift dokunmak da uyandırır.
- **Ekranın kapanmaması:** Uygulama açıkken ekran kilidi (Screen Wake Lock) istenir. Bu desteklenmezse ya da sistem yine de kapatırsa:
  - **Mac:** Terminalde `caffeinate -d` komutunu çalıştırın. Ekran açık kalır, Ctrl+C ile bırakılır.
  - **iPhone/iPad:** *Ayarlar → Ekran ve Parlaklık → Otomatik Kilit: Asla* yapın ya da çekimde *Rehberli Erişim* kullanın.
- **iPhone ses kilidi:** iOS sesi ancak bir dokunuştan sonra çalar. Uykuya ekrana dokunarak (ya da Ayarlar'daki düğmeyle) girerseniz ses hazır olur. Ses kilitliyse açılış sekansı sessiz oynar, "Sesi açmak için ekrana dokunun" yazar ve ilk dokunuşta karşılama çalar.


### Ekrandaki gönderileri doğrulama ("ekrandaki haberler doğru mu?")

X, Instagram, bir haber sitesi ya da WhatsApp Web açıkken **"Jarvis, ekrandaki haberler doğru mu?"** deyin (ya da Mac'te **⌥⌘J**). Jarvis ekranı okur, gönderileri ayırır, her haber iddiasını kaynaklarda arar ve her gönderinin yanına ekranın üstünde bir etiket koyar: **✓ KAYNAKLAR DOĞRULUYOR** · **✗ YANLIŞ** · **⚠ YANILTICI** · **? KANIT BULUNAMADI**. Görüş, şaka, reklam ve kişisel paylaşımlar etiketlenmez. Ardından kısa bir sesli özet verir ("4 haber iddiasına baktım efendim: 1 tanesi yanlış…").

- **Nasıl karar verir:** Kanıt Teyit ve Malumatfuruş'ta arama, son doğrulama yazıları ve Google Haberler'den gelir. Model yalnızca bu kanıt başlıklarına bakarak hüküm önerir; hükmü kod süzer: **yanlış/yanıltıcı** yalnızca bir doğrulama kuruluşunun yazısına dayanıyorsa, **doğru** en az iki farklı haber kaynağı ya da bir doğrulama yazısı destekliyorsa verilir; gerisi "kanıt bulunamadı". Etiketin altında kaynak adları yazar. Etiket gönderiye verilir, kişiye değil.
- **Gizlilik:** Ekran görüntüsü yalnızca siz istediğinizde alınır (sürekli kayıt yok) ve yalnızca görüntü modeline gider; diske yazılmaz. Kaydırınca ya da tıklayınca etiketler kalkar.
- **Kurulum (Mac):** `mac/ekran/derle.sh` → `~/Applications/Jarvis Ekran.app`. İlk açılışta **Sistem Ayarları → Gizlilik ve Güvenlik → Ekran ve Sistem Ses Kaydı → Jarvis Ekran**'a izin verin ve uygulamayı yeniden açın (menü çubuğunda ◎). Uygulama yalnızca `127.0.0.1:8799`'u dinler ve kendi anahtarıyla konuşur (`~/Library/Application Support/JarvisEkran/anahtar`); ⌥⌘J ile Jarvis'e yalnızca ekran doğrulamasını başlatabilir. Giriş öğelerine ekleyin, açılışta başlasın.
- **Hangi ekran:** imlecin bulunduğu ekran. Komutu telefondan ya da tabletten de verebilirsiniz; Mac'te imleç hangi ekrandaysa o okunur, sonucu komutu veren cihaz söyler.
- **Sınırlar:** Bir ekranın analizi ~10–20 sn sürer. Çok taze iddialar için henüz doğrulama yazısı olmayabilir: o zaman dürüstçe "kanıt bulunamadı" der. Görselin eski olup olmadığını yalnızca haber metinleri anlatıyorsa yakalar.
- **Test:** `npm run test:ekran` (gönderi ayıklama, hüküm kuralları, etiketler, sesli özet, sahte ekranla uçtan uca akış ve komut tanıma).

### Gündem Dedektifi ("Twitter'da gündemde ne var, hangisi doğru?")

**"Jarvis, Twitter'da gündemde ne var, hangisi doğru bak"** deyin (ya da "gündemdeki tweetleri getir", "gündem dedektifi", "gündemi kontrol et"). Jarvis açık Chrome'unuzda yeni bir pencere açar, X'in **Gündem** sekmesine gider ve başlıkları okur. Siyaset dışındaki ilk 4 başlığı seçer, her birine girip öne çıkan 3 tweeti (görselleriyle) okur ve iddiayı kaynaklarda kontrol eder. Okuduğu öğe pencerede mavi bir çerçeveyle işaretlenir; kullanıcı adları ve profil fotoğrafları bulanıklaştırılır. Her başlık için ekrana bir kart gelir: **✅ Doğru · ❌ Yanlış · ⚠️ Yanıltıcı · ❓ Doğrulanamadı**. Kartta güven çubuğu, kısa açıklama, varsa görsel ipucu ve kaynak bağlantıları bulunur. Jarvis her kartın kısa özetini sesli okur ve sonunda "4 haberi kontrol ettim: 2 doğru, 1 yanıltıcı, 1 doğrulanamadı" der.

- **Kurulum (varsayılan: mevcut Chrome):** Jarvis, X oturumunuzun açık olduğu Chrome'u kullanır.
  - Chrome'da bir kez **Görünüm → Geliştirici → Apple Events'ten JavaScript'e izin ver**'i açın. İlk çalıştırmada macOS, Jarvis'i çalıştıran uygulamanın Chrome'u yönetmesi için **Otomasyon** izni sorar.
  - Jarvis yalnızca kendi açtığı pencerede çalışır; diğer pencere ve sekmelerinize dokunmaz.
  - Bu ayar açıkken Otomasyon izni verdiğiniz uygulamalar Chrome sekmelerinde kod çalıştırabilir. Kullanmadığınızda kapatabilirsiniz.
- **Ayrı profil (isteğe bağlı):** `ayarlar.json`'da `"tarayici": "ayri"` yaparsanız Jarvis, Playwright ile kendi Chrome profilini (`~/.jarvis/x-profile`) açar. Kurulum için `cd server && npm install` yeterli; ayrı tarayıcı indirmez. İlk seferde o pencerede X'e bir kez giriş yaparsınız.
- **Nasıl karar verir:**
  - `server/.env`'de `ANTHROPIC_API_KEY` varsa: Claude web aramasıyla kontrol eder (başlık başına en fazla 5 arama; model `ANTHROPIC_MODEL`, varsayılan `claude-sonnet-5-5`).
  - Yoksa: Jarvis kendi kanıt yolunu kullanır (Teyit, Malumatfuruş, son doğrulama yazıları, Google Haberler) ve model yalnızca bu kanıtlara bakarak hüküm verir.
  - Her iki yolda da hükmü kod süzer. **Doğru** için en az iki farklı kaynak, **yanlış/yanıltıcı** için en az bir kaynak gerekir. Tweetin kendisi ve X bağlantıları kaynak sayılmaz. Kaynağı olmayan hüküm "doğrulanamadı"ya düşer.
- **Ayarlar:** `server/src/gundem/ayarlar.json` (`tarayici` (`mevcut`/`ayri`), `kontrol_edilecek_baslik_sayisi`, `baslik_basina_tweet`, `siyasi_filtre`, `kullanici_adi_bulaniklastirma`, `bekleme_araligi_ms`, `pencere`, `profil_klasoru`). Siyasi filtre açıkken elenen başlıklar ekrana gelmez, yalnızca sunucu günlüğüne yazılır.
- **Yalnızca okur:** Beğenme, retweet, yanıt, takip, DM, yer imi ve paylaşım düğmelerine tıklamak kodda yasaktır; form doldurmaz, şifre ya da kod girmez. Adımlar arasında 1,5–4 sn bekler.
- **Hata durumları:** Oturum kapalıysa giriş sayfasını açık bırakıp söyler. X hata sayfası verirse 30 sn bekleyip bir kez yeniden dener. Sayfa yapısı değişip başlıklar ya da tweetler okunamazsa ekran görüntüsünden okur. İstediğiniz an paneldeki **■ durdur** ile durdurabilirsiniz.
- **Uyarı:** Otomatik tarayıcı kullanımı X'in kullanım koşullarına takılabilir. Ara sıra ve kendi hesabınızla kullanın.
- **Test:** `npm run test:ekran` (kart kuralları, siyasi filtre, doğrulama akışı, komut tanıma). Canlı kontrol listesi:
  1. Sunucu açıkken komutu verin: mevcut Chrome'da yeni bir pencere açılmalı. Ayar kapalıysa Jarvis bunu söylemeli.
  2. X oturumu kapalıysa giriş sayfası gelmeli ve Jarvis giriş istemeli.
  3. Gündem sekmesi açılmalı; okunan başlık mavi çerçeveyle işaretlenmeli, kullanıcı adları bulanık olmalı.
  4. Panelde 4 başlık "kontrol sırada" olarak görünmeli, kartlar sırayla gelmeli ve her kartın özeti sesli okunmalı.
  5. Kart bağlantıları gerçek haber ya da doğrulama sayfalarına gitmeli (x.com olmamalı).
  6. Sonda "N haberi kontrol ettim: …" özeti söylenmeli.
  7. **■ durdur** akışı kesmeli.

### Yalan Avcısı ("X'te yayılan yalanları bul")

**"Jarvis, X'te yayılan yalanları bul"** deyin (ya da "viral yalanları göster", "yalan avına çık"). Jarvis şunları yapar:
1. Teyit ve Malumatfuruş'un son 3 haftada çürüttüğü iddiaları alır; siyaset dışı olanlardan X'te viral olmaya en uygun adayları seçer.
2. Her aday için doğrulama yazısını Chrome'da açar ve hükmü okur. Teyit'te sayfadaki etiketi, Malumatfuruş'ta yazının vardığı sonucu kullanır. Yalnızca **yanlış** ya da **yanıltıcı** olanlarla devam eder.
3. X'te o iddiayı arar (Popüler) ve ilk 5 tweeti okur. Model yalnızca hangi tweetlerin iddiayı **yaydığını**, hangilerinin yalanladığını ayırır.
4. Yayan tweetlerin üstüne **✗ YALAN** ya da **⚠ YANILTICI** damgası basar (altında "Teyit · 3 gün önce çürüttü"). Panele kart gelir; Jarvis "… yalan efendim. Teyit çürüttü, 2,6 milyon kişi gördü." der.
5. 3 yalan bulunca durur: "3 yalan buldum efendim; toplam … görüntülenme."

- **Hüküm Jarvis'in değil, doğrulama kuruluşunundur.** Kartta kaynak yazısının bağlantısı bulunur.
- Kurulum Gündem Dedektifi'yle aynıdır (mevcut Chrome + "Apple Events'ten JavaScript'e izin ver"). Bir çalıştırma ~1,5–2 dk sürer.
- **İpucu (çekim):** X'in dilini Türkçe yapın (Ayarlar → Erişilebilirlik, ekran ve diller → Diller). İngilizce arayüzde X tweetleri İngilizceye çevirebilir ve Chrome çeviri balonu açabilir.

### Uzaktan Güç (tabletten "bilgisayarımı aç / kapat")

Tabletteki Jarvis'e **"bilgisayarı kapat"** dediğinizde Mac'in ekranı gerçekten kararır (**Jarvis Bekleme Modu**); **"bilgisayarımı aç"** dediğinizde ekran gerçekten yanar, tarayıcı öne gelir ve Mac'te uyanış (atölye stili seçiliyse atölye açılışı) oynar. Animasyon, kayıt ya da zamanlayıcı yok: her şey tabletten giden komutla olur.

**Nasıl çalışır:** Sistem uyumaz, yalnızca **ekran** uyur. Uzaktan güç açıkken sunucu `caffeinate -i -w <pid>` ile sistem uykusunu engeller (ekran uykusunu engellemez; sunucu kapanınca engel de kalkar). Ekran kapalıyken sunucu ve Mac'teki Jarvis sayfası çalışmaya devam eder ve komutu alır.
- **Kapat:** Mac'teki Jarvis tamamen siyah uyku ekranına geçer (nokta dahil hiçbir şey kalmaz), 1 sn sonra `pmset displaysleepnow` ile ekran kapanır.
- **Aç:** Kapak kontrolü (`ioreg`), `caffeinate -u -t 3` ile ekran uyanır, `open -a "<tarayıcı>"` ile Jarvis'in tarayıcısı öne gelir (`JARVIS_BROWSER`, varsayılan Google Chrome), uyanış yalnızca Mac'te oynar. Mac'teki sayfa uyanışı **görünürken** aldığında sunucuya onay gönderir; tablette "MASAÜSTÜ · AÇILDI ✓ (0,84 sn)" görünür. 4 sn içinde onay gelmezse "Masaüstü cevap vermedi" ve olası neden (kapak kapalı / sayfa kapalı / kilit ekranı) yazılır.
- Komutlar sabit argümanlarla `execFile` ile çalışır; istemciden gelen hiçbir metin komuta girmez, `sudo` kullanılmaz. `/api/guc` erişim anahtarı ister ve dakikada en fazla 10 istek kabul eder.
- SSE olayları kimliklidir: bağlantı koparsa sayfa 2 sn içinde yeniden bağlanır ve kaçırdığı uyanış/uyku olayını sunucudan tekrar alır.

**Kapsam dışı (bilerek):** tam kapatma (shutdown) ve macOS **sistem uykusundan** uyandırma. Wake-on-LAN Wi‑Fi'daki Mac'te desteklenmez, kabloda da güvenilir değildir; üstelik uyuyan Mac'te Jarvis sunucusu da uyur, komutu alacak kimse kalmaz. Bu yüzden sistem hiç uyutulmaz.

**Kurulum:**
1. **Ayarlar → Uyanış → Uzaktan güç: Açık.** Dinleyen: Tablet, Hedef: Masaüstü (varsayılan). Bölümdeki **"Çekime hazır mı?"** listesi her koşulu ✓/✗ ve düzeltme önerisiyle gösterir.
2. **MacBook'un kapağı açık kalmalı.** Kapak kapalıyken ekran uyandırılamaz.
3. **Ekran koruyucu: Hiçbir zaman** (Sistem Ayarları → Kilit Ekranı → "Etkin değilken ekran koruyucuyu başlat"). Yoksa ekran kararmadan önce ekran koruyucu çıkar.
4. **Kilit Ekranı → "Ekran koruyucu başladıktan veya ekran kapandıktan sonra parola iste":** "Hemen" seçiliyse ekran açılınca Jarvis yerine kilit ekranı gelir. Çekim süresine yetecek bir gecikme seçin (ör. 15 dakika). Güvenlik etkisi: bu süre içinde Mac'e fiziksel erişen biri parola sormadan masaüstünü görür; parolayı tamamen kapatmayın, çekimden sonra eski ayarınıza dönün.
5. **Mac'teki Jarvis sekmesi tam ekran olsun** (Chrome: Görünüm → Tam Ekran, ⌃⌘F, ya da Uzaktan güç bölümündeki "Bu cihazda tam ekran"). Menü çubuğu ve Dock görünmez; uyanınca imleç gizlenir, fare hareket edince geri gelir.
6. **Tablet** Jarvis'i HTTPS üzerinden açmalı (Tailscale / tünel; tarayıcılar mikrofonu yalnızca güvenli bağlantıda verir) ve mikrofon izni verilmeli. Tablette ekrana bir kez dokunun (ses kilidi açılsın); Jarvis boştayken komutları sürekli dinler.
7. **Çekim için:** Rahatsız Etme açık, Mac şarja takılı.

**Komutlar:** Aç: "bilgisayarımı aç", "bilgisayarı aç", "bilgisayarı açar mısın", "ekranı aç", "Jarvis bilgisayarı aç". Kapat: "bilgisayarı kapat", "bilgisayarımı kapat", "ekranı kapat", "bilgisayarı uyut", "bekleme moduna al". "Bilgisayarımı açtım", "bilgisayar açık mı", "bilgisayar açılmıyor", "kapatma", "kapattım" komut sayılmaz.

**Test:** `npm run test:guc:birim` (ifade eşleştirme, komut seçimi, onay zaman aşımı, yeniden bağlanma) · `npm run test:guc` bu Mac'te gerçekten kapatıp açar (5 tur; `TUR=10` ile 10), başarı sayısını ve ortalama süreyi yazar. Hedef: 10 denemenin en az 9'u, komuttan ekranın yanmasına ≤ 1,5 sn.

**Sorun giderme:**
- *"Masaüstü cevap vermedi · sayfa bağlı değil":* Mac'te Jarvis sekmesi kapalı ya da ağ kopmuş. Sekmeyi açın; kontrol listesinde "Hedef bağlı" ✓ olmalı.
- *"Ekran uyandı ama sayfa görünür değil":* Kilit ekranı ya da başka bir pencere önde. Parola gecikmesini (madde 4) ve tam ekranı (madde 5) kontrol edin; tarayıcı farklıysa `JARVIS_BROWSER` ayarlayın.
- *Ekran kararmıyor:* Kontrol listesinde "macOS" ve "Sistem uykusu engelli" ✓ mi? Sunucu günlüğünde `[guc] kapat · ekran karartıldı` satırına bakın.
- *Tablet komutu duymuyor:* Tablette Jarvis boşta (konuşmuyor/dinlemiyor) olmalı; mikrofon izni ve HTTPS gerekir. Günlükte `[guc] duyulan: "…"` satırları duyulanı gösterir.

### Ses

`TTS_MODEL` boşsa tarayıcının Türkçe sesi kullanılır. RouteLLM ses modeliyle daha doğal bir ses için `npm run models` çıktısındaki bir ses modelini `TTS_MODEL` olarak yaz (ör. `gpt-audio-mini`) ve `TTS_VOICE` ile sesi seç.

### Bekçi Modülü (dolandırıcı SMS ve e-posta uyarısı)

Bekçi, gelen SMS'leri ve e-postaları **gelir gelmez, siz sormadan** inceler. Dolandırıcılık (oltalama) şüphesi varsa Jarvis'in sesiyle uyarır ("Efendim, son mesaj güvenli değil. Yine paranıza göz dikmişler.") ve telefonunuza bildirim gönderir. Linki **engellemez, uyarır**. Mesajları silmez, taşımaz, yanıtlamaz, okundu işaretlemez.

**Ne inceler**
- **Link:** şemasız adresler de (`ptt-ornek.xyz/odeme`), kısaltılmış linklerin gittiği yer (çerezsiz, gövde indirmeden, özel ağa gitmeden), sahte harfli adresler (Kiril "р" ile "ptt"), görünen metni başka adrese giden e-posta linkleri.
- **Marka ↔ resmî adres:** Mesaj PTT, e-Devlet ya da bir banka adına yazılmış ama link onların resmî adresine gitmiyorsa güçlü sinyal. Liste: `server/config/brands.json`.
- **Alan adı yaşı:** RDAP (IANA önyüklemesiyle) ya da WHOIS. 7 günden genç alan adı çok yüksek risk.
- **Siber Güvenlik Başkanlığı (USOM) zararlı bağlantı listesi:** `siberguvenlik.gov.tr` API'sinden (eski `usom.gov.tr/url-list.txt` artık bu API'ye yönleniyor). Listede olmak kesin zararlı demektir; **olmamak güvenli demek değildir** (yeni açılan siteler henüz listede yoktur).
- **Metin:** Seçili beyin (Abacus RouteLLM zorunlu değil; Gemini, Groq ya da OpenAI uyumlu herhangi bir servis) aciliyet, ödeme talebi, ceza tehdidi gibi taktikleri arar. Türkçe karakter kullanılmadan yazılmış mesajları da tanır. Beyin yoksa kural tabanlı analizle devam eder.
- **E-posta:** SPF/DKIM/DMARC sonuçları, farklı Reply-To, gönderen adının markayı taklit etmesi, riskli ekler (`.html`, `.zip`, `.iso`, makrolu Office…), görsel ekteki QR kodun adresi (PDF içindeki QR desteklenmez).
- **İsteğe bağlı:** Google Safe Browsing, VirusTotal ve urlscan.io (sayfayı uzaktaki bir sandbox'ta açar; kart numarası/CVV formu varsa "Tıklasaydınız kart bilgileriniz çalınacaktı" kanıtı buradan gelir).

**Puan:** 0–100, her sinyal ekranda Türkçe bir gerekçe satırıdır. ≥ 70 **tehlikeli**: sesli uyarı + bildirim + Bekçi paneli açılır. 40–69 **şüpheli**: yalnızca bildirim. Altı: yalnızca kayıt. Eşikler, ağırlıklar, sessiz saatler (varsayılan 00:00–08:00 arası sesli uyarı yok, yalnızca bildirim): `server/config/bekci.json`. Aynı gönderen/alan adı için 10 dakika içinde tekrar uyarmaz.

**Sorular:** "Jarvis, bu mesaj güvenli mi?" (son gelen mesaj; mesajı yapıştırabilir ya da kopyalayıp "panodaki mesaj güvenli mi" diyebilirsiniz) · "Tıklasaydım ne olurdu?" · Bekçi paneli: alt çubukta kalkan düğmesi ya da **B** tuşu. Panelde mesajı yapıştırıp **Kontrol et** de diyebilirsiniz.

#### SMS (yalnızca macOS + iPhone)
SMS kısmı yalnızca Mac'te çalışır: iPhone'a gelen mesajlar Mac'teki Mesajlar uygulamasına aktarılır, Bekçi oradan okur. Android'de ya da Mac'i olmayanlarda e-posta kısmı çalışır.
1. iPhone: **Ayarlar → Mesajlar → Metin Mesajı Yönlendirme** → bu Mac'i açın (iMessage ve RCS de denetlenir; bunlar operatör filtresinden geçmez).
2. Mac: **Sistem Ayarları → Gizlilik ve Güvenlik → Tam Disk Erişimi** → Jarvis'i başlattığınız uygulamayı (Terminal, iTerm ya da VS Code) ekleyin ve Jarvis'i yeniden başlatın.

Erişim yoksa Bekçi çökmez: panelde ve sunucu kaydında ne yapmanız gerektiği yazar, dakikada bir yeniden dener. Mesajlar veritabanı yalnızca okunur.

#### E-posta (Gmail, Outlook, diğerleri)
`server/.env` → `IMAP_ACCOUNTS` (birden çok hesap olabilir):
```
IMAP_ACCOUNTS=[{"name":"gmail","host":"imap.gmail.com","port":993,"user":"adiniz@gmail.com","pass":"uygulama-sifresi"}]
```
- **Gmail:** Google hesabında iki adımlı doğrulamayı açın → [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) → yeni uygulama şifresi (16 harf) → `pass` alanına. Gmail ayarlarında IMAP açık olmalı.
- **Outlook / Hotmail:** `"host":"outlook.office365.com"`; hesap güvenliğinde uygulama şifresi oluşturun.

Kutu salt okunur açılır, mesajlar okundu işaretlenmez. Bağlantı koparsa kendiliğinden yeniden bağlanır.

#### Telefona bildirim (ntfy)
1. Telefona **ntfy** uygulamasını kurun (App Store / Google Play).
2. Tahmin edilemeyecek uzun rastgele bir konu adı seçin (ör. `bekci-7f3k9q2xw8m1`) ve uygulamada bu konuya abone olun. Konu adını bilen herkes bildirimleri görebilir; kısa ya da tahmin edilebilir ad seçmeyin.
3. `server/.env` → `NTFY_TOPIC=bekci-7f3k9q2xw8m1`. Bekçi panelindeki **PUSH** etiketine tıklayınca deneme bildirimi gelir.

Bildirimde link tıklanamaz biçimdedir (`hxxps://ptt-ornek[.]xyz`) ve mesajın tamamı yer almaz.

#### Marka listesi: doğrulayın
`server/config/brands.json` birkaç **örnek** girdiyle gelir; hepsi `"verified": false`. Kullandığınız bankaların, kargo firmalarının ve kurumların resmî alan adlarını kendiniz doğrulayın, eksikleri ekleyin ve `"verified": true` yapın. Listede olmayan bir kurum için "marka uyuşmazlığı" sinyali çıkmaz (diğer sinyaller yine çalışır).

#### Gizlilik: hangi veri nereye gider

| Veri | Nereye | Ne zaman |
|---|---|---|
| Linkin alan adı | RDAP/WHOIS sunucuları, Siber Güvenlik Başkanlığı API'si | her şüpheli link |
| Linkin tamamı (URL) | Google Safe Browsing, VirusTotal, urlscan.io | yalnızca anahtar tanımlıysa |
| Mesaj metni (**maskelenmiş**: telefon, TC kimlik, IBAN, kart, e-posta yerine etiket) | seçili beyin (LLM) | her mesaj |
| Puan, en fazla 2 gerekçe, defang'li link | ntfy (telefonunuz) | şüpheli/tehlikeli mesajda |
| Mesaj metni | **hiçbir yere** (diske de yazılmaz) | — |

Bilgisayarda yalnızca mesaj kimliği (hash), gönderen, alan adları, puan ve gerekçeler saklanır (`server/data/bekci`, 30 gün sonra silinir). Linkler bu bilgisayarda hiçbir tarayıcıda açılmaz.

#### Demo (video çekimi)
- Tarayıcıda `?bekci=demo` → örnek bir dolandırıcı SMS sanki yeni gelmiş gibi akışa girer. Panel açıkken **D** (SMS) ya da **M** (e-posta) tuşu da aynısını yapar.
- Sunucuyu `npm --prefix server start -- --bekci-demo` ya da `BEKCI_DEMO=1` ile başlatırsanız açılıştan birkaç saniye sonra gelir.
- Demoda **hiçbir gerçek ağ isteği yapılmaz**: alan adı yaşı, liste ve sandbox sonuçları sabittir; her çekim aynı çıkar. Adımların hızı: `server/config/bekci.json` → `demo_adim_ms`.

### Toplantı Odası (Jarvis + Friday)

Jarvis'in yanına ikinci bir yapay zekâ karakteri, **Friday** gelir: şüpheci, sorgulayan, şeytanın avukatı. Bir karar sorusunu ikisi tartışıp ortak sonuca varır; isterseniz sesle tartışmaya katılırsınız; toplantı bitince elinizde bir **tutanak** kalır.

- **Tartış ve karar ver:** "Bu iş teklifini kabul edeyim mi? Maaş yüzde 20 fazla ama ofise gitmem gerekiyor." Karar soruları kendiliğinden Toplantı Odası'na gider (kapatmak için `server/config/meeting.json` → `otomatik_tartisma: false`). "Jarvis ve Friday tartışsın: …" ya da "İkiniz tartışın: …" da olur. Jarvis kısa bir ilk görüş verir, Friday itiraz eder ya da eksik bulur, Jarvis savunur ya da düzeltir; en fazla 3 tur. Her turdan sonra küçük bir "hakem" modeli uzlaşmayı ölçer (ekranda **Uzlaşma %**). Sonunda: "Anlaştığımız nokta şu… Anlaşamadığımız nokta şu… Önerimiz şu…"
- **Canlı toplantı:** "Toplantı başlat" ya da alt çubukta **Toplantı** düğmesi → **M** (mikrofon). Konuşun; sabit bir sıra yoktur: her karakter konuşmasının sonunda sözü kime bırakacağını kendisi seçer. Friday Jarvis'e itiraz edip sözü ona verebilir, Jarvis size soru sorabilir, ikisi kendi aralarında devam edebilir (en fazla 4 konuşma, `ardisik_karakter_siniri`; sonra söz size döner). Canlı toplantıda karar soruları da bu doğal sohbette konuşulur; hakemli resmî tartışma için "tartışın: …" deyin. "Friday, sen ne düşünüyorsun?" deyince söz Friday'e geçer. Biri konuşurken lafa girerseniz o konuşma anında kesilir ve sizi dinler. "Bekle" / "Dur" ya da **Boşluk** konuşanı susturur.
- **Tutanak:** "Toplantıyı bitir" → ekranda kararlar, açık sorular ve yapılacaklar kartı; dosya olarak `server/data/meetings/YYYY-MM-DD_HHMM_<başlık>.md`. Jarvis tek cümlelik özeti söyler. "Son toplantının kararları neydi?" diye sorabilirsiniz.
- Basit sorular ("Saat kaç?", "Işığı aç") tartışma başlatmaz; normal Jarvis cevap verir.

**Kurulum**
- **Modeller (farklı iki model önerilir):** Aynı model kendisiyle tartışınca hızla uzlaşır. `server/.env` → `JARVIS_MODEL`, `FRIDAY_MODEL`, `JUDGE_MODEL` (hakem için hızlı/ucuz bir model). Boş bırakırsanız Jarvis seçili beynin model listesinden **farklı ailelerden** hızlı iki model seçer (ör. Abacus'ta Jarvis `gpt-6-luna`, Friday `DeepSeek V4.1 Flash`, hakem `gemini-3.5-flash-lite`); hangi modellerin konuştuğu reaktörlerin altında yazar. Abacus AI RouteLLM zorunlu değil: Gemini, Groq, OpenAI ya da OpenAI uyumlu herhangi bir servisle çalışır (Ayarlar → Beyin).
- **Friday'in sesi:** ElevenLabs anahtarı varsa hesabınızdaki bir Türkçe kadın sesi kendiliğinden seçilir; değiştirmek için `FRIDAY_VOICE_ID`. Ünlü birinin (filmdeki oyuncunun) sesini taklit eden ya da klonlayan bir ses kullanmayın. ElevenLabs yoksa Friday tarayıcının kadın sesiyle konuşur. Jarvis her zaman seçili sesinizle konuşur.
- **Mikrofon:** Tarayıcı ilk açılışta izin ister. Canlı mod yalnızca Toplantı Odası açıkken dinler (alttaki kırmızı **● CANLI** göstergesi); panel kapanınca mikrofon kapanır. Ses tanıma Chrome/Safari'nin kendi tanımasıdır; yoksa Jarvis'in ses tanıma modeli kullanılır.
- **Kulaklık önerilir:** Hoparlörden çıkan Jarvis/Friday sesinin mikrofona girip "araya girme" sayılmaması için yankı engelleme açıktır ve karakterler konuşurken eşik yükselir; yine de en temiz sonuç kulaklıkla alınır.

**Gecikme:** Hedef, siz sustuktan sonra ilk sesin ≤ 1,5 sn içinde gelmesi. Ölçümler (Abacus üzerinden, kasım 2026): modelin ilk cümlesi medyan ≈ 1,25 sn, p90 ≈ 1,6 sn; ElevenLabs ilk cümle sesi medyan ≈ 0,8 sn; bunlara sessizliği anlama süresi (`VAD_SILENCE_MS`, 700 ms) eklenir. Yani bu kurulumda ilk ses ≈ 2,5 sn gelir. Hızlandırmak için: daha düşük `VAD_SILENCE_MS` (ör. 500), ilk token süresi kısa modeller. Geliştirici panelinde (Toplantı Odası'nda **G** tuşu) her turun gerçek gecikmesi, medyan ve 90. persentil görünür.

**Maliyet:** Bir tartışma tek bir sorudan birkaç kat fazla token harcar (ölçüm: tek turluk bir tartışma ≈ 2.500 token; hakem ve uzlaşma dahil). Arayüzde oturumun yaklaşık token ve seslendirme karakteri görünür. Sınırlar: `MEETING_MAX_TURNS`, `MEETING_MAX_TOKENS`; aşılınca Jarvis kibarca uyarır ve toplantıyı tutanakla kapatır.

**Gizlilik:** Ses kaydedilmez; yalnızca metin döküm ve tutanak saklanır (`server/data/meetings`, git'e girmez). Saklama süresi `server/config/meeting.json` → `transkript_saklama_gun` (varsayılan 30 gün).

**Karakterler ve promptlar:** `server/prompts/jarvis_meeting.md`, `friday_meeting.md` (ayrıca hakem, uzlaşma, tutanak) düzenlenebilir Türkçe dosyalardır. Hitaplar ("efendim", "patron"), cümle sınırı (3), uzlaşma eşiği (%80) ve renkler `server/config/meeting.json` içinde.

**Demo (video çekimi):** Tarayıcıda `?toplanti=demo` ya da sunucuyu `npm --prefix server start -- --meeting-demo` ile başlatın: `server/config/meeting-demo.json` senaryosu **LLM çağrılmadan** ama gerçek seslerle ve animasyonlarla oynar; her çekim aynı çıkar (hızlar: `meeting.json` → `demo`). `--meeting-record` ile gerçek bir toplantının dökümü ve zamanlaması `server/data/meetings/kayit-*.json` olarak kaydedilir; `MEETING_DEMO_FILE=data/meetings/kayit-….json` ile demo senaryosu olarak oynatılır.

**Testler:** `npm --prefix server run test:toplanti` (orkestratör: tur sınırı, uzlaşma eşiği, söz sırası, isimle hitap, kısa soru) · `npx tsx web/src/toplanti/canli.test.ts` (araya girme ≤ 200 ms, hoparlör sesi yanlış tetiklemez, ses tanıma geç dönse de ilk söz kaybolmaz) · `npm --prefix server run eval:toplanti` (gerçek modellerle 10 karar sorusu: Friday'in somut itirazı ve tekrar kontrolü; token harcar).

### Sahne Modu (Jarvis + Ultron + Friday + siz, tek çekim)

Toplantı Odası'nın üstüne kurulu, yayınlık bir sohbet sahnesi: Jarvis (camgöbeği halka, "efendim"), Ultron (kırmızı göz, soğuk ve alaycı) ve isteğe bağlı Friday (mor dalga, veriye bakan) sizinle ve birbirleriyle kesintisiz konuşur. Sahne tek çekimde kaydedilir; bölümler arasında hafıza taşınır ("Geçen sefer öyle demiştim, ama…").

- **Açmak:** alt çubukta **Sahne Modu** düğmesi, "sahne modunu aç" ya da tarayıcıda `?sahne=1`. Bölümü seçin, **Sahneyi başlat**.
- **Bölüm dosyası:** `server/data/sahne/bolumler/<slug>.json` → `{ "baslik", "konu", "katilimcilar": ["jarvis","ultron","friday"], "sorular": [...], "acilis_cumlesi"?, "sure_hedefi_dk" }`. Yeni bölüm için kod değişmez: dosyayı ekleyin, listede görünür (örnek: `server/config/sahne-ornek-bolum.json`, ilk açılışta kopyalanır). Hatalı dosya listede açıklamasıyla görünür.
- **Söz sırası (yönetmen, kurallı, < 1 ms):** adıyla seslenilen konuşur; genel soruda en uygun karakter cevaplar, en fazla bir kısa karşılık gelir, söz size döner; siz konuşmadan karakterler arası en fazla 3 tur; aynı anda iki karakter tam sesle konuşmaz.
- **Sesli komutlar (modele gitmez):** "Ultron, sen ne düşünüyorsun?" / "Friday, cevap ver" · "kısa kes" · "sus" · "konuyu değiştirelim" / "sıradaki soru" · "son sözler" · "bunu unutma" · "bunu unut" · "sahneyi kapat". **Tuşlar:** 1/2/3 sözü Jarvis/Ultron/Friday'e verir, **N** sıradaki soru, **Esc** sus, **L** geliştirici öğelerini gizler (kayda zaten girmezler).
- **İnsansı akış:** siz susar susmaz karakterin önceden seslendirilmiş kısa girişi çalar ("Efendim, aslında…"); asıl cevap akışla arkasından gelir ve model hangi girişin çaldığını bilir (tekrar etmez, çelişmez). Siz konuşurken cevap taslağı hazırlanmaya başlar. Ara sıra planlı söz kesme ("Jarvis, dur…": konuşan ilk cümlesinden sonra susar, sonra dönebilir) ve −12 dB kısa tepkiler ("Hmm.", "Hah."). Sınırlar: dakikada en fazla 1 kesme ve 2 tepki; karakterler sizin sözünüzü asla kesmez; aynı karakter art arda iki turda espri yapmaz, sahne başına ~5 espri. Siz araya girince konuşan ~30 ms'de susar.
- **Doğruluk:** sayılar uydurulmaz ("doğrulanamadı" denir). Doğrudan alıntı yalnızca `server/data/sahne/alintilar.json` listesinden (`{söz, sahibi, kaynak, url}`); listede olmayan atıflı alıntıyı sunucu "Bir düşünürün dediği gibi, …" diye yumuşatır. Repliklerin hepsi özgündür: film repliği ya da oyuncu taklidi yok.
- **Hafıza:** sahne içinde tam döküm (kesilen cümleler "sözü kesildi" olarak) + son 30 tur birebir + ~10 turda bir güncellenen "şimdiye kadar" özeti + özetlenmeyen "öne çıkanlar". Sahne kapanınca bölüm özeti (tutumlar ve en güçlü argümanlar, sizin görüşleriniz, çözülmeyenler, espriler/lakaplar, sonraya kalanlar) ve karakter hafızası (görüşler, ilişkiler, süregelen şakalar, fikir değişimleri) `server/data/sahne/hafiza/` altına yazılır. Yeni bölümde karakter hafızası + son 3 özet + ilgili eski parçalar yüklenir. Hafızada olmayan bir geçmişe atıf yakalanır ve cümle atıfsız yeniden ürettirilir; doğru atıflarda altyazının altında **↩ Bölüm N** etiketi çıkar. Profiliniz (Hakkımda) salt okunur verilir, sahne ona yazmaz. **Hafıza** panelinden görüntüleyip düzenleyebilir, silebilirsiniz; "bunu unut" ve panelden silme ondan türetilen özet cümlelerini de siler.
- **Kayıt:** `server/data/sahne/kayitlar/<tarih>_<slug>/` → `video.webm` (sahne tuvali 1920×1080, 30 fps + ses miksi), `kullanici.wav`, `jarvis.wav`, `ultron.wav`, `friday.wav` (aynı uzunlukta, kurguda üst üste konur), `dokum.srt` (konuşan adlarıyla), `dokum.txt`, `chapters.txt` (YouTube "00:00 Başlık" biçimi; her soru ve "Son sözler" bir bölüm) ve `ozet.md`. Tarayıcı kaydında webm süresi başlıkta yazmaz; bazı kurgu programları için `ffmpeg -i video.webm -c copy video.mkv` ile kutusu değiştirilebilir.
- **Ayarlar:** **Doğallık ve hız** panelinde espri, söz kesme, tepki ve geçmişe atıf sıklığı ile karakter başına konuşma hızı (ElevenLabs; varsayılan Jarvis 1,08 · Friday 1,12 · Ultron 1,0) → `server/data/sahne/ayar.json`. Varsayılanlar, giriş/tepki listeleri ve renkler `server/config/sahne.json`; karakter promptları `server/prompts/sahne_*.md`. Ultron'un modeli `ULTRON_MODEL` (boşsa Jarvis'in modeli). Sesler Toplantı Odası/Ultron ile aynıdır; seçili ses yoksa o karakterin altyazısı sessiz geçer (tarayıcı sesine düşmez).
- **Gecikme:** giriş sesleri seçim ekranında sunucuda ısınıp diske yazılır, siz sustuğunuz anda çalar; ilk ses ≈ sessizlik eşiği (varsayılan 550 ms, seçim ekranında ayarlanır) + birkaç on ms. Geliştirici şeridinde her turun "ilk ses" süresi görünür. Model ya da ses hatasında karakter tek cümlelik yedek repliğiyle geçer, hata kaydedilir.
- **Testler:** `npm run test:sahne` (yönetmen kuralları, komutlar, bölüm dosyası, chapters zamanlaması, kesme/tepki sınırları, alıntı süzgeci, giriş uyumu, 40 turluk hafıza, özet, "bunu unut", uydurma atıf yakalama ve sahte modelle iki ardışık bölüm: 2. bölüm 1.'ye doğru atıf yapar).

### Ultron Paketi (Savaş Modu + Ultron'un Gözü)

İki bağlantılı modül. Sisteme üçüncü bir yapay zekâ, **Ultron**, "uyanır": Jarvis'le konuşur, sinematik bir animasyonla arayüzü ele geçirir ve ardından onun gücüyle dünyayı canlı izlemeye başlar. Ultron tamamen özgün, soyut bir parçacık/enerji varlığıdır; film karakterinin yüzü, tasarımı, logosu, görüntüsü, müziği ya da repliği kullanılmaz.

**A · Savaş Modu (gösteri ve hikâye modu)**
- **Başlat:** alt çubuktaki **Ultron** düğmesi (Savaş Modu ya da Ultron'un Gözü seçilir, komutlar da orada yazar) · "Savaş modunu başlat" ya da "Ultron uyan" (sesle ya da yazarak) · tarayıcıda `?ultron=savas`. **Durdur:** `Esc`, her an güvenle iptal eder.
- **Ne yapar:** 7 vuruş, seslendirme sürelerine göre ≈ 50–75 sn. Ekran kararır ve tek bir turuncu nokta nabız gibi atar. Jarvis onu tarar. Ekran, Jarvis'in kendi modüllerinden karelerin aktığı bir veri tüneline dönüşür. İki küre karşı karşıya gelir: Jarvis altıgen kalkan açar, ekranda üç kez "ERİŞİM REDDEDİLDİ" yazar. Elektrik ark'ları kalkanı hücre hücre turuncuya çevirir. Gerçek sekmeler (Haber → Bekçi → Akıllı Ev → Toplantı/Friday) tek tek glitch'le turuncuya döner, "Sistem bütünlüğü" %30'a iner. Jarvis'in küresi dağılıp turuncu buluta emilir.
- **Sistemde hiçbir şey değişmez:** Sahne yalnızca görünümü değiştirir (elemanlara bir öznitelik ve CSS değişkeni ekler). Hiçbir modülün durumu, ayarı ya da verisi değişmez. Sahne bitince ya da `Esc` ile iptal edilince arayüz birebir önceki hâline döner.
- **Final A (varsayılan):** Turuncu bulut dönen bir dünya küresine dönüşür ve ekran kesintisiz olarak **Ultron'un Gözü**'ne geçer. **Final B:** Sahne kapatma parolasını bekler (`ULTRON_KILL_PHRASE`, varsayılan "Protokol Friday"; söyleyin ya da yazıp Enter). Mavi bir kıvılcım Ultron'u dağıtır, sekmeler tek tek maviye döner ve Jarvis geri gelir. Seçim: `ULTRON_FINAL=A|B` ya da `?ultron-final=B`.
- **Metin ve zamanlama:** Replikler `scenes/ultron/script.tr.json`, zaman çizelgesi `scenes/ultron/timeline.json`, renkler, parçacık sayısı, bloom ve tohum `scenes/ultron/config.json` içinde. Görsel olaylar repliğe bağlıdır; replik uzarsa sonraki her şey kayar ve ses ile görüntü senkron kalır. Final A'daki selamdaki ad `.env` → `USER_NAME`'den gelir; boşsa ad söylenmez.
- **Ses:** Sabit replikler ilk açılışta üretilir ve `scenes/ultron/audio/` altında saklanır; metin ya da ses değişmedikçe yeniden üretilmez (git'e girmez). Ultron'a hafif perde düşürme, metalik halka ve kısa yankı uygulanır. Jarvis 5. ve 6. vuruşta bit-crush ve kesilmelerle bozulur; son repliği yavaşlayıp kopar. Müzik ve efektler (drone, riser, ritim, "boom", cızırtı, glitch, kalkan) tamamen sentezle üretilir; seslendirme sırasında müzik kısılır.

**B · Ultron'un Gözü (gerçek veriyle çalışan araç)**
- **Aç:** "Ultron, dünyayı göster" / "Ultron'un gözünü aç" · `?ultron=goz`. Kırmızı bir 3D dünya küresi döner, katmanlar tek tek yanar ve Ultron yalnızca selam verir ("Tüm dünyayı görüyorum."). Bilgi, sorulunca ya da bir hedefe tıklanınca gelir.
- **Sorular:**
  - "Türkiye'de şu an ne oluyor?"
  - "Çevremde ne var?"
  - "Şu an en büyük deprem nerede?"
  - "ISS nerede?"
  - "Türksat uyduları nerede?"
  - "Kaç uçak havada?"
  - "Bugün kaç zararlı link yakalandı?"
  - "Dünyanın en tehlikeli yeri neresi?"
- **Katman komutları:** "Katmanı kapat: uçuşlar", "Sadece depremleri göster". Yan paneldeki satırlara tıklayarak da açılıp kapanır.
- **Kapat:** "Jarvis'i geri getir" ya da `Esc`; kısa bir mavi geri dönüşle normal arayüze dönülür.
- **Rakamlar koddan gelir, modelden değil.** Önce katmanlardan bir özet JSON çıkarılır. Model yalnızca bu olguları Ultron tonunda yeniden söyler. Çıktıdaki her sayı JSON'la karşılaştırılır; uyuşmayan sayı ya da yazıyla yazılmış sayı ("yüzlerce") varsa çıktı reddedilir ve şablon cümleler kullanılır. Bir kaynak cevap vermezse o katman gri ve **VERİ YOK** olarak görünür; Ultron o katmandan rakam söylemez.
- **En tehlikeli yer:** Dünya 15°×15° hücrelere bölünür. `skor = deprem·Σ(M−3)² + yangın·(yangın/100) + haber·(son dakika manşeti) + hava·(uyarı)`. Ağırlıklar `scenes/ultron/config.json` → `goz.tehlike` içindedir. Ultron gerekçesini rakamlarla söyler.

| Katman | Kaynak | Yenileme | Anahtar |
|---|---|---|---|
| 🌋 Depremler (dünya) | USGS GeoJSON özet akışı (son 1 gün) | 60 sn | yok |
| 🌋 Depremler (Türkiye) | AFAD apiv2; yedek Kandilli son 500 deprem listesi | 60 sn | yok |
| ✈️ Uçuşlar | OpenSky Network `states/all` | 30 sn (anahtarsız 90 sn) | isteğe bağlı |
| 🔥 Yangınlar | NASA FIRMS VIIRS (son 24 saat) | 15 dk | **gerekli** (ücretsiz) |
| 🛰️ Uydular | CelesTrak TLE (ISS, Tiangong, Türksat, Göktürk, İMECE, RASAT) + satellite.js | TLE 6 saatte bir, konum her karede | yok |
| 📰 Haberler | Mevcut haber modu (konum: başlıktaki ülke/şehir) | 5 dk | yok |
| ⚡ Siber | Bekçi kayıtları (bugünkü şüpheli mesaj/link **sayısı**) + USOM liste boyutu; isteğe bağlı URLhaus | 15 dk | URLhaus için gerekli |
| 🌦️ Hava | Open-Meteo (büyük şehirler + sizin şehriniz) | 30 dk | yok |

Katmanlar yalnızca panel açıkken sorgulanır; her isteğin zaman aşımı 5 sn'dir. Bir kaynak çökerse son başarılı veri "ESKİ VERİ" etiketiyle kalır. Her satırda kaynak ve saat yazar (ör. `USGS · 13:42`).

**Ultron Karargâhı (arayüz)**

Ultron'un Gözü bir komuta merkezi düzeninde açılır. Düzen fikri [World Monitor](https://www.worldmonitor.app/)'dan esinlenmiştir. World Monitor AGPL-3.0 lisanslıdır ve ondan hiçbir kod, stil, ikon ya da görsel alınmamıştır; arayüz Jarvis için sıfırdan yazıldı.

- **Kimlik:** siyah zemin, kırmızı (#ff2a2a / #8b0000) ve soluk beyaz. Başlıklar Rajdhani, sayılar ve koordinatlar JetBrains Mono. İnce tarama çizgileri ve köşe çerçeveleri var. Köşede `ULTRON · GÖZ · AÇIK`, sağ üstte UTC ve yerel saat görünür.
- **Yatay (16:9):**
  - **Ortada:** küre.
  - **Üst şerit:** canlı sayaçlar (UÇAK, GEMİ, UYDU, DEPREM 24S, YANGIN, KAMERA). Değer değişince sayaç kısa bir an parlar. Her sayacın altında kaynağı yazar.
  - **Sol panel:** lensler, katmanlar (simge, ad, canlı sayı, aç/kapa) ve görünüm (NORMAL · TERMAL · GECE GÖRÜŞÜ · CRT). Altında konum, kaynaklar ve ⌘K düğmeleri var.
  - **Sağ:** saatli olay akışı (en fazla 8 satır; yeni olay üstten kayarak gelir). Altında dosya kartı ve ajan kartı.
  - **Alt bant:** haber modundaki başlıklar yavaşça akar.
- **Lensler:** Lens ilgili katmanları açar, diğerlerini kapatır ve küreyi o bölgeye döndürür.
  - **DÜNYA:** bütün katmanlar açılır, küre serbest döner.
  - **HAVA:** uçuşlar, askerî uçuşlar ve uydular.
  - **DENİZ:** askerî uçuşlar (gemi verisi bağlı değil).
  - **AFET:** depremler, yangınlar ve hava.
  - **KAMERALAR:** Türkiye ve çevresindeki açık web kameraları (Windy Webcams), Türkiye'deki YouTube canlı kamera yayınları, depremler ve yangınlar.
- **Dikey (9:16):** `?ui=dikey` ile ya da `V` ile açılır; ekran dikeyse kendiliğinden açılır. Yan paneller gizlenir ve aynı anda tek odak kalır:
  - üstte 3–4 büyük sayaç, ortada küre ya da yakınlaştırılmış hedef;
  - altta tek kart. Öncelik sırası: alarm → dosya kartı → geçiş kartı → ajan kartı → son 3 olay.
  - Yazılar en az 28 birimdir (1080 genişliğe göre). Önemli hiçbir öğe alt 350 ve sağ 120 birime girmez (Instagram arayüzü). Yatay ekranda dikey mod, ortada 9:16 bir kutu olarak görünür.
- **Gezinme:** Küreyi sürükleyerek döndürün; tekerlek, trackpad kıstırması ya da iki parmakla yakınlaşın. Yakınlaşınca ayrıntılı (Natural Earth 50m) kıyılar ve sınırlar gelir, deprem halkaları küçülür, ışıma azalır, uçak izleri solar. Önce büyük şehirlerin, daha yakında il merkezlerinin adları çıkar; üst üste binen ad yazılmaz.
- **Tarama sahnesi:** Kilitlenince sağda bir tarama paneli açılır. Hedefin uydu görüntüsü (NASA GIBS, VIIRS NOAA-20 günlük gerçek renk; yoksa Blue Marble) kırmızı taramayla yakınlaşır ve netleşince gerçek renge döner. Altında yapılan sorgular satır satır yazılır (ör. `KAYNAK SORGUSU · adsb.lol OK`). Satırlar yalnızca gerçekten sorgulanan kaynakları söyler. Uçak ve uydu için radar taraması gösterilir. Uydu görüntüsü ~1,4°'lik karolarla istenir; hedefin yeri kaba ızgarada kalır.
- **Ses efektleri:** tarama süpürmesi, sorgu cıvıltıları, kilit sesi, lens vızıltısı, kamera statiği, deprem alarmı ve ajan sinyali. Hepsi tarayıcıda Web Audio ile sentezlenir (ses dosyası yok). `M` ile kapatılır.
- **Web kameraları (Windy Webcams + YouTube canlı yayınları):** Küredeki soluk beyaz noktalar anlık fotoğraf veren kameralardır. Parlak, kırmızı haleli noktalar canlı video verir. Birine tıklayın ya da deprem/yangın kartındaki **EN YAKIN KAMERA** düğmesine basın ("en yakın kamerayı aç" da çalışır). Önce statik görünür, sonra görüntü gelir:
  - **Canlı video varsa doğrudan o oynar.** YouTube yayınları sessiz başlar (resmî gömme oynatıcı, youtube-nocookie). Windy'nin canlı kameralarında kamera sahibinin oynatıcısı açılır; oynat düğmesine basmak gerekebilir. Windy yayın sayfası açılır pencere açamaz (kum havuzu).
  - **Canlı video yoksa** kameranın son fotoğrafı görünür. **ZAMAN ATLAMALI** ile Windy oynatıcısı açılır.
  - Görüntüye ya da ⤢ düğmesine tıklayınca uygulamanın içinde büyür; boşluğa, **KÜÇÜLT** düğmesine ya da `Esc`'e basınca küçülür. Büyükken küçük pencerede ikinci bir akış açılmaz.
  - Kilitli hedef yokken "en yakın kamerayı aç" ekran ortasına en yakın kameraya kilitlenir. Aynı mesafede canlı video, fotoğraftan önce gelir.
  - **YouTube yayınları:** Türkiye'deki canlı kamera yayınları birkaç aramayla toplanır (`YOUTUBE_API_KEY`, 12 saatte bir; ~10 arama ≈ 1.000 birim). Haber kanalları, diziler, yabancı ve savaş bölgesi kameraları elenir. Yayın kendi konumunu veriyorsa o kullanılır. Vermiyorsa başlıktaki yer adı yalnızca Türkiye içinde aranır (Open-Meteo; ildeki eşleşme ya da il merkezi) ve kartta "konum başlıktan tahmini" yazar. Yer bulunamayan yayın küreye konmaz. Açarken yayının hâlâ canlı olduğuna bakılır.
  - Atıf: Windy kameralarında "Webcams provided by windy.com", YouTube'da kanal adı. Kamera, hedefin (ya da ekran ortasının) yanında aranır; sizin konumunuz gönderilmez. Windy görüntü adresleri kısa ömürlüdür, her açılışta taze istenir.
- **Uyanış (alkış ve şıklatma):** Ultron'un Gözü karanlıkta, uyuyan bir gözle açılır; altta özgün, karanlık bir müzik başlar.
  - **Sözle açılış:** "Ultron, gözlerini aç" (ya da "Ultron'un gözünü aç") denince göz alkış beklemeden kendisi açılır; sonrası şıklatmalarla sürer. Jarvis uyurken alkış + "Ultron, gözlerini aç" Jarvis'in açılışını ve karşılamasını atlar, karanlıktan doğrudan Ultron'a geçer ("Ultron uyan" → Savaş Modu). Göz açıkken "gözlerini aç" kamera duvarını açar.
  - **Alkış** (düğmeyle ya da adresle açıldıysa): kırmızı göz açılır, halkalar döner ("GÖZ AÇILIYOR"); göz kısa süre sonra ekrana dalar ve karanlıkta uzakta küçük bir küre belirir.
  - **1. şıklatma:** küre büyüyerek yaklaşır, katmanlar yanar.
  - **2. şıklatma:** üst şerit iner.
  - **3. şıklatma:** sol panel kayarak gelir.
  - **4. şıklatma:** sağ panel ve alt bant gelir, final vuruşu çalar, Ultron selam verir.
  - Duyulan her vuruşta merkezden kırmızı bir dalga yayılır (algılandığını görürsün).
  - Mikrofon yalnızca uyanış boyunca açıktır. İlk 1,5 saniye algılayıcılar odanın sesini öğrenir. Müziğin kendi vuruşunun hoparlörden dönen yankısı (vuruştan sonraki 150 ms) ve aşama geçişindeki "braam" (0,5 sn) şıklatma sayılmaz. Duyulmazsa her aşama 10 saniye sonra kendiliğinden geçer. `Boşluk`, `Enter`, `→` ya da dokunma ilerletir, `Esc` atlar. Savaş Modu'ndan geçişte ve `?giris=0` ile uyanış olmaz.
  - **Müzik:** Web Audio ile üretilir (dosya ya da telifli parça yok): 84 BPM, Do minör/Frig renk; gümbürtü, "braam", kalp atışı, davul. Uyanış boyunca kısık çalar, 1,5 kHz üstü kesilir ve ataklar yavaştır ki şıklatmayı bastırmasın. Sonra kalp atışı susar ve zar zor duyulan bir arka plan döngüsüne geçer (Cm–Ab–Db–G); Ultron konuşurken daha da kısılır. "müziği kapat" / "müziği aç" ya da `M` (efektlerle birlikte).
- **Uydu görüntüsü ve dalış:** Küre gerçek uydu görüntüsüyle açılır; Ultron'un kırmızı halesi ve hologram çizgileri üstünde kalır. Uzaktan NASA Blue Marble görünür. Yaklaştıkça NASA GIBS üzerinden Landsat WELD (2000, 30 m) karoları yüklenir ve kıyılar, Boğaz, vadiler seçilir. Bu arşiv görüntüsüdür, canlı değildir; kaynak ekranda yazar.
  - "Boğaz'a in", "Trabzon'a dal", "İzmir'e alçal": yörüngeden şehre 4–5 saniyelik dalış. Kamera alçaldıkça ufka doğru eğilir.
  - Sol altta irtifa, koordinat ve çözünürlük göstergesi var. Karolar yüklenirken "GÖRÜNTÜ İYİLEŞTİRİLİYOR" yazar.
  - "uydu görüntüsünü kapat" / "hologram görünümü" ya da `U` tuşu yalnızca hologramı bırakır.
  - Görüntüler NASA GIBS'ten anahtarsız gelir ve ticari kullanıma açıktır. Landsat'ta verisi olmayan açık deniz saydam kalır; altında Blue Marble görünür.
- **Kamera duvarı:** "kamera duvarı", "gözlerini aç" ya da `G`. Şu an canlı olan 9 YouTube kamerası 3×3 ızgarada karıncalanmayla tek tek açılır, her yerden bir tane. Her hücrede CAM numarası, yer, akan saat ve ● CANLI yazar. Bir hücreye tıklayınca duvar kapanır ve o kameraya kilitlenilir. `Esc` ya da "duvarı kapat" ile kapanır. Yayınlar açılmadan önce hâlâ canlı mı diye bakılır; canlı yayın yoksa bunu söyler.
- **Kokpit:** Bir uçağa kilitliyken "kokpite geç" ya da `K`. Kamera uçağın arkasına ve biraz üstüne geçer, uçağın gittiği yöne bakar. Ekran kokpit camının ardından görünür: dikmeler, torpido, sönük ekranlar, gökyüzü ve ufuk pusu. Girişte kabin çanı çalar, kokpitteyken motor uğultusu sürer (`M` ile susar; sesler Web Audio ile üretilir, dosya yok). Ufuk çizgisi, yön şeridi, hız ve irtifa kutuları, kod ve rota görünür; diğer katmanlar gizlenir. Bunlar ADS-B'den gelen gerçek değerlerdir; görüntü uydu karosudur, uçağın kendi kamerası değildir. `Esc`, "kokpitten çık" ya da düğmeyle çıkılır; uçağa kilit korunur. Kilit yokken "Önce bir uçağa kilitlen" der.
- **Sinyal alarmı:** "sinyal tara" ya da "askerî uçakları tara" askerî katmana bakar. Önce Karadeniz'deki keşif uçağını, sonra Karadeniz'deki herhangi bir askerî uçağı, sonra Türkiye'ye en yakın keşif uçağını, en son en yakın askerî uçağı seçer. Ekran kırmızı yanıp söner, "SİNYAL YAKALANDI · çağrı kodu · tanım · bölge" daktiloyla yazılır, sonra küre o uçağa kilitlenir. Karadeniz boşsa bunu açıkça söyler; askerî sinyal yoksa uydurmaz. Karadeniz nöbetindeki askerî olaylar da aynı alarmla gelir.
- **Hedef ve dosya kartı:** Bir uçağa, uyduya, depreme, yangına ya da kameraya tıklayın ya da sesle seçin. Küre hedefe döner, kırmızı kilit çerçevesi kapanır (`HEDEF KİLİTLENDİ`) ve koordinat harf harf yazılır. Dosya kartı daktilo efektiyle dolar: başlık (ör. `THY1979 · İSTANBUL → LONDRA`), alanlar, kaynak ve saat. Kaynağı ya da zamanı olmayan alan gösterilmez. Hedefler yalnızca nesne ve olaylardır; kişi arama, yüz tanıma ya da birini takip etme yoktur.
- **Analist komutları** (sesle ya da yazarak). Ultron her eyleme tek kısa cümleyle karşılık verir ve cümledeki her sayı ekrandaki veriyle doğrulanır; tutmayan sayı söylenmez.
  - Yer: "Boğaz'a dön", "Karadeniz'e odaklan", "Tokyo'ya dön" (yer adı Open-Meteo ile aranır), "dünyaya dön". "in", "dal", "alçal" ve "yaklaş" yörüngeden dalış yapar.
  - Sahne: "kamera duvarı", "kokpite geç", "sinyal tara", "uydu görüntüsünü kapat".
  - Lens ve olay: "afet lensi", "son 24 saatin depremlerini göster".
  - Görünüm: "gece görüşü", "termal", "CRT".
  - Hedef: "evimin üstündeki uçağı bul", "en yakın kamerayı aç" (kilitli hedefin, yoksa ekran ortasının yanındaki kamera; anahtar yoksa bunu açıkça söyler).
  - Ajan ve bilgi: "ajanı sahaya gönder: <görev>", "kaynakları göster".
  - Olayı araştır: bir depreme odaklandıktan sonra ("En yakın depremi bul", ya da gelen deprem alarmı) "bu depremle ilgili her şeyi araştır" ya da "ajanlarımı sahaya gönder". Ultron "Ajanlarımı sahaya gönderiyorum." der ve araştırmayı kendisi yapar (Abacus gerekmez, anahtarsız): depremden sonra 60 km içindeki artçılar (AFAD/Kandilli katmanı), USGS kataloğundan bölgede 1900'den beri M5 üstü depremler, depremden sonra çıkan basın başlıkları (Google News). Kart en az 8 sn sahada kalır, sonra RAPOR GELDİ ve Ultron özeti söyler. Rapordaki her sayı koddan gelir; model yazmaz.
  - Diğer bütün sorular eskisi gibi çalışır.
- **Komut paleti (⌘K / Ctrl+K):** lensler, katmanlar, görünümler, hazır hedefler, yerler, uçuş kodu araması (ör. `THY`), şehir araması ve ajan görevi. Ok tuşlarıyla seçilir, Enter ile çalıştırılır.
- **Ajan görevi (Abacus AI Agent):** "ajanı sahaya gönder: <görev>" yazın ya da söyleyin. Sağ altta `AJAN SAHADA` kartı açılır: görev, durum (GÖNDERİLDİ → ÇALIŞIYOR → RAPOR GELDİ) ve geçen süre.
  - Görev panoya kopyalanır. `server/.env` içindeki `ABACUS_AGENT_URL` (https) ayrı bir pencerede açılır; açılır pencere engellenirse karttaki düğmeyle açılır.
  - Ajanın raporunu **RAPOR YAPIŞTIR** ile karta ekleyin. Jarvis rapor üretmez; kart yalnızca yapıştırılan raporu gösterir.
- **Kısayollar:** `⌘K` palet · `V` dikey/yatay · `L` temiz kayıt modu (geliştirici öğeleri ve imleç gizlenir) · `M` efekt sesleri · `1–4` görünüm · `U` uydu görüntüsü/hologram · `G` kamera duvarı · `K` kokpit (uçağa kilitliyken) · `Esc` kokpitten çık / kilidi bırak / kapat.
- **Bağlı olmayan katmanlar:** Projede gemi (AIS) kaynağı yoktur; sayacı sayı yerine **BAĞLI DEĞİL** gösterir. `WINDY_WEBCAMS_API_KEY` yoksa kamera katmanı **VERİ YOK** gösterir ve kamera düğmesi pasiftir.
- **Kaynaklar menüsü:** Sol paneldeki **KAYNAKLAR** düğmesi her katmanın kaynağını ve lisansını listeler. Atıflar:
  - [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) (MIT): canlı katmanlar ve görünüm filtreleri fikri için ilham.
  - [World Monitor](https://www.worldmonitor.app/) (AGPL-3.0): yalnızca düzen fikri.

**Ücretsiz anahtarlar** (`server/.env`)
- **Windy Webcams:** api.windy.com/keys → giriş yapın → anahtar oluşturun (Webcams API) → `WINDY_WEBCAMS_API_KEY`. Etkinleşmesi birkaç dakika sürebilir. Ücretsiz katmanda görüntü adresleri ~10–15 dakika geçerlidir.
- **NASA FIRMS:** firms.modaps.eosdis.nasa.gov → "MAP KEY" → e-postanızla isteyin → `NASA_FIRMS_MAP_KEY`.
- **OpenSky (isteğe bağlı):** opensky-network.org'da hesap açın → Account → API Client oluşturun → `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET`. Anahtarsız da çalışır ama günlük kota düşüktür (dünya sorgusu 4 kredi, günde 400 kredi), bu yüzden anahtarsızken uçuşlar 90 sn'de bir yenilenir.
- **URLhaus (isteğe bağlı):** abuse.ch hesabından Auth-Key → `URLHAUS_AUTH_KEY` ve `URLHAUS_ENABLED=true`.

**Gizlilik:** "Çevremde ne var?" varsayılan olarak `ULTRON_HOME_CITY` şehrini kullanır. Konumunuz yalnızca paneldeki **konumumu kullan** ile izin verirseniz o soruda kullanılır; saklanmaz ve dış servislere gönderilmez (hava ve geocoding isteklerine yalnızca şehir adı ya da şehir koordinatı gider). Siber katmanında yalnızca sayılar görünür; mesaj içerikleri, gönderenler ve linkler asla küreye ya da anlatıma çıkmaz. **Afet verisi bilgilendirme amaçlıdır; resmî uyarıların (AFAD, AKOM, MGM) yerini tutmaz.**

**Ultron'un sesi:** `ULTRON_VOICE_ID` ile ElevenLabs kütüphanesinden özgün, derin ve soğuk bir erkek sesi seçin. Boş bırakılırsa hesabınızdaki derin bir Türkçe erkek sesi (Jarvis'inkinden farklı) kendiliğinden seçilir; hangisi olduğu sunucu kaydında yazar. Film oyuncusunun ya da Türkçe dublaj sanatçısının sesini taklit eden veya klonlanmış bir ses kullanmayın. ElevenLabs yoksa sahne sessiz oynar ve replikler altyazı olarak görünür; tarayıcı sesine düşülmez.

**Video çekimi (kayıt modu)** · Jarvis açıkken (`npm run dev`):
- `npm run ultron:kayit -- --ultron-record=war --aspect=9:16` → Savaş Modu.
- `npm run ultron:kayit -- --ultron-record=eye --aspect=16:9` → Ultron'un Gözü açılış anlatımı. O anki gerçek veriler ve anlatım `snapshot.json` / `anlatim.json` olarak yazılır. `--snapshot=<klasör adı>` ile aynı rakamlarla tekrar çekilir.
- `npm run ultron:kayit -- --ultron-record=full --aspect=9:16` → Savaş Modu + Final A geçişi + Göz açılışı, tek parça.
- `npm run ultron:kayit -- --ultron-preview t=28.5` → tek kare.

Komut kayıt sayfasını tarayıcıda açar. Kareler sabit 30 fps'te ve deterministik çizilir (aynı t, aynı kare). Çıktı `server/data/ultron-kayit/<tarih>-<mod>-<oran>/` klasörüne yazılır: `kareler/kare_00000.png…` + `seslendirme.wav`, `muzik.wav`, `efekt.wav` (stem'ler) + `karisim.wav`. ffmpeg kuruluysa `ultron.mp4` da üretilir.

Kayıt **temiz plakadır**: altyazı yok, ses ayrı; altyazıyı kurguda kendiniz ekleyin. 9:16'da önemli öğeler alt ~350 px ve sağ ~120 px dışında tutulur. Kayıtta arkada uygulama olmadığından sekmeler sahnenin içinde kopya olarak çizilir. Tarayıcıda da açılabilir: `?ultron-record=war&aspect=9:16`.

**Beyin:** Anlatım cümleleri seçili beyinle kurulur (Abacus AI RouteLLM zorunlu değildir; OpenAI uyumlu herhangi bir servis ya da `ULTRON_MODEL`). Beyin yoksa (demo) şablon cümleler kullanılır; rakamlar yine gerçek veridir.

**Testler:** `npm run test:ultron`:
- veri servislerinin kaydedilmiş örnek yanıtlarla ayrıştırılması (USGS, AFAD, Kandilli, OpenSky, FIRMS, CelesTrak, Open-Meteo, Bekçi),
- kaynak çökünce VERİ YOK / ESKİ VERİ,
- anlatımdaki her sayının özet JSON'la eşleşmesi ve uyuşmazlıkta şablona düşme,
- haversine ve en yakın deprem,
- SGP4 uydu konumu (Vallado referans değerleri),
- tehlike skoru,
- zaman çizelgesinin kayması ve replik–görsel olay senkronu (±100 ms),
- `durum(t)` determinizmi,
- sahne sonrası sekmelerin birebir eski hâli.
- Karargâh arayüzü (`web/src/ultron/goz/karargah.test.ts`): lens → katman eşlemesi, dikeyde tek odak kuralı, her sayacın bir kaynağa bağlı olması, dosya kartlarında kaynak ve zaman, Ultron cümlelerindeki sayıların veriyle doğrulanması, analist komutlarının mevcut komutları ezmemesi.

Ülke sınırları verisi `npm run ultron:sinirlar`, yakın plandaki ayrıntılı kıyı ve sınırlar `npm run ultron:detay` ile üretilir (Natural Earth, kamu malı).

### Fotoğraflar

*Ayarlar → Fotoğraf modu*
- **Haber fotoğrafı:** Haberin kendi fotoğrafı (köşede kaynak etiketiyle). Kişisel kullanım içindir; bu fotoğrafların telifi haber sitelerine aittir.
- **Video (stok):** `PEXELS_API_KEY` veya `UNSPLASH_ACCESS_KEY` ile ticari kullanıma açık stok fotoğraflar. Videoda yayınlayacaksan bunu kullan.

## Nasıl çalışıyor

```
Telefon / Tablet / Bilgisayar (React PWA)
          │  HTTPS + SSE (anlık senkron)
          ▼
   Node sunucusu ──► RouteLLM API (route-llm)
          │              ▲  tool call: get_news
          ▼              │
     RSS kaynakları ─────┘
```

1. Jarvis `get_news` aracını çağırır, sunucu RSS'ten haberleri toplar ve aynı olayı anlatanları birleştirir.
2. Model cevabı **sahneler** hâlinde verir: her sahne = 1-2 cümle ses + bir görsel (sayı, grafik, harita, karşılaştırma…).
3. Sunucu her görseldeki sayının ve şehrin haber metninde **birebir geçtiğini doğrular**; geçmiyorsa görseli başlık kartına düşürür. Jarvis grafik uyduramaz.
4. Arayüz sahneleri sırayla seslendirir, her sahnenin görselini o anda canlandırır.

Sistem prompt'u: `server/src/prompt.ts` (açıklamalı hâli: `docs/jarvis-system-prompt.md`). Haber kaynakları: `server/src/news.ts`.

---

## Kolay Kurulum

*Yazılımcı değilsen bu bölüm senin için.*

Bu rehber, daha önce hiç kod çalıştırmamış biri için hazırlandı. Jarvis'in içinde bir **kurulum sihirbazı** var: dosyaya çift tıklarsın, gerekeni sırayla kurar, karşılaştığı hataları kendisi çözer ve Jarvis'i tarayıcıda açar. Yaklaşık **5-10 dakika** sürer.

> **Kısaca ne yapacağız?**
> 1. Jarvis'i GitHub'dan indirip ZIP'i açacağız.
> 2. **KUR** dosyasına çift tıklayacağız. Gerisini sihirbaz yapar.
> 3. Uygulamanın içinden ücretsiz bir beyin seçeceğiz (Google Gemini ya da Groq; istersen anahtarsız demo).

---

### Başlamadan önce

**Gerekenler:**
- Mac ya da Windows bilgisayar
- İnternet bağlantısı ve 2 GB boş disk alanı
- **Para gerekmez.** Beyin için ücretsiz bir Google Gemini ya da Groq anahtarı yeter (kart bilgisi istemez). Ücretli servisler (OpenAI, Claude, OpenRouter, Abacus.AI) isteğe bağlı.

**Anahtarsız da deneyebilirsin:** Jarvis **demo modunda** açılır; hava, döviz, gündem manşetleri, Wikipedia, haber merkezi ve El Kontrolü gerçek verilerle çalışır.

---

### Adım 1: Jarvis'i indir

1. **https://github.com/halilozat/jarvis** adresine git.
2. Yeşil **Code** düğmesine tıkla → **Download ZIP**.
3. ZIP dosyasını aç:
   - **Mac:** İndirilen ZIP'e çift tıkla.
   - **Windows:** ZIP'e **sağ tıkla → Tümünü ayıkla → Ayıkla**. ZIP'in içinden doğrudan çalıştırma; önce mutlaka ayıkla.
4. Çıkan klasörün adını **jarvis** yap ve kolay bulacağın bir yere taşı, örneğin **Masaüstü**. Windows'ta **OneDrive** klasörü yerine `C:\jarvis` gibi bir yer daha sorunsuzdur.

---

### Adım 2: Kurulum sihirbazını çalıştır

**jarvis** klasörünü aç ve şu dosyaya çift tıkla:

| Mac | Windows |
|---|---|
| **KUR-Mac.command** | **KUR-Windows.bat** |

> **Mac "açılamıyor, geliştirici doğrulanamadı" derse:** dosyaya **sağ tıkla → Aç → Aç**. Bu seçenek çıkmazsa **Sistem Ayarları → Gizlilik ve Güvenlik** sayfasının altındaki **Yine de Aç** düğmesine bas, sonra dosyayı yeniden aç. Bunu yalnızca ilk seferde yaparsın.
>
> **Windows "Windows bilgisayarınızı korudu" derse:** **Ek bilgi → Yine de çalıştır** de.

Açılan pencerede sihirbaz adım adım ilerler ve her adımda ne yapacağını söyleyip sorar. **Enter** = evet.

1. **Node.js:** Jarvis'i çalıştıran program. Bilgisayarında yoksa ya da eskiyse sihirbaz resmi nodejs.org paketini **yalnızca jarvis klasörünün içine** kurar. Yönetici şifresi istemez, bilgisayarındaki başka hiçbir şeyi değiştirmez.
2. **Bilgisayar kontrolü:** klasör, disk alanı, internet.
3. **Paketler:** Jarvis'in parçalarını indirir. İlk seferde birkaç dakika sürebilir.
4. **Ayar dosyası:** `server/.env` dosyasını oluşturur ve Jarvis'in sana nasıl hitap edeceğini sorar (boş bırakabilirsin).
5. **Portlar:** Jarvis'in kullanacağı portlar doluysa boş birini seçer.
6. **Başlatma:** Jarvis'i açar ve tarayıcında gösterir.

**Hata çıkarsa:** Sihirbaz bilinen hataları kendisi düzeltip yeniden dener: bağlantı kopması, bozuk indirme, paket uyumsuzluğu, kilitli dosyalar, başka bilgisayardan kopyalanmış paketler, dolu portlar. Düzeltemediği bir şey olursa ne yapacağını Türkçe söyler. Yine çözülmezse klasördeki **kurulum-gunlugu.txt** dosyasını gönder; içinde kişisel klasör adın ve anahtarların gizlenir.

Jarvis açıldığında tarayıcıda (tercihen **Google Chrome**) **http://localhost:5173** adresi gelir. İlk açılışta **Beyin** ekranı çıkar (Adım 3). Mikrofon izni isterse **İzin ver** de.

Dene:
- 🎙️ Mikrofon düğmesine bas (bilgisayarda **boşluk tuşu**) ve **"Jarvis, interneti tara ve bana gündemi özetle"** de.
- Ya da alttaki kutuya yazarak sor.

**Kapatmak için:** sihirbaz penceresinde **Ctrl + C** ya da pencereyi kapat.
**Bir dahaki sefere açmak için:** **BASLAT-Mac.command** ya da **BASLAT-Windows.bat** dosyasına çift tıkla. Kısa bir kontrol yapar, eksik bir şey varsa tamamlar ve Jarvis'i açar.

<details>
<summary><b>Elle kurmak istersen (Terminal / PowerShell)</b></summary>

1. https://nodejs.org adresinden **LTS** sürümünü kur. Terminal'de (Mac) ya da PowerShell'de (Windows) `node -v` yaz; `v22.x.x` gibi bir sürüm görmelisin.
2. Jarvis klasörüne git: `cd ` yazıp bir boşluk bırak, klasörü pencereye sürükleyip bırak ve Enter'a bas.
3. `npm run kur` yaz. Aynı sihirbaz çalışır ve sonunda Jarvis'i başlatır. Sonraki seferlerde `npm run baslat` ya da `npm run dev` yeterli.

</details>

---

### Adım 3: Beynini seç (ücretsiz)

Jarvis'in beyni bir yapay zekâ servisidir. İlk açılışta gelen **Beyin** ekranında birini seç (sonradan **Ayarlar → Beyin → Değiştir**):

| Servis | Ücret | Ses tanıma | Seslendirme | Anahtar |
|---|---|---|---|---|
| **Google Gemini** | Ücretsiz (kart istemez) | ✓ | tarayıcı sesi | aistudio.google.com/apikey |
| **Groq** | Ücretsiz (kart istemez) | ✓ (Whisper) | tarayıcı sesi | console.groq.com/keys |
| OpenAI | Ücretli | ✓ | ✓ doğal ses | platform.openai.com/api-keys |
| Anthropic Claude | Ücretli | tarayıcı | tarayıcı sesi | console.anthropic.com |
| OpenRouter | Ücretli (bazı modeller ücretsiz) | tarayıcı | tarayıcı sesi | openrouter.ai/keys |
| Abacus.AI RouteLLM | ChatLLM aboneliği | ✓ | ✓ ses kataloğu + görsel üretim | apps.abacus.ai |
| Özel (OpenAI uyumlu) | Servise göre | tarayıcı | tarayıcı sesi | DeepSeek, Mistral, yerel Ollama … |

1. Bir kart seç (en kolayı **Google Gemini**).
2. **Anahtar sayfasını aç** bağlantısına tıkla, Google hesabınla gir, **Create API key** de ve anahtarı kopyala.
3. Anahtarı kutuya yapıştır → **Bağlantıyı test et**. Jarvis gerçek bir soru sorar ve en uygun modelleri kendisi seçer.
4. **Kaydet ve başla**. Sunucuyu yeniden başlatmana gerek yok.

> ⚠️ API anahtarı bir şifre gibidir. Kimseyle paylaşma, ekran görüntüsünde gösterme. Anahtar yalnızca senin bilgisayarındaki `server/data/beyin.json` dosyasında saklanır, ekranda yalnızca son 4 hanesi görünür.

> "Tarayıcı" yazan yerlerde Jarvis tarayıcının kendi ses tanımasını ve Türkçe sesini kullanır (Chrome önerilir). Daha doğal bir ses için ElevenLabs anahtarı ekleyebilirsin (aşağıda).

**Anahtar almak istemiyorsan:** **Anahtarsız demo ile devam et** de. Demo modunda Jarvis hazır cevaplarla ama **gerçek verilerle** çalışır: "Jarvis, aydınlat beni" (onlarca kaynaktan güncel manşetler), "Hava nasıl?", "Dolar kaç?", "Kapadokya nerede?" (Wikipedia), ışık ve kahve komutları, haber merkezi, El Kontrolü ve Uzay Laboratuvarı. Serbest sohbet ve fotoğraf yorumlama için beyin gerekir; üstteki **DEMO · beyin ekle** rozetine basınca kurulum ekranı açılır.

> Kurulum ekranı yerine `.env` kullanmak istersen: `AI_PROVIDER=gemini` ve `AI_API_KEY=...` (ya da eskisi gibi `ABACUS_API_KEY=...`). Uygulamadan kaydedilen ayar `.env`'den önce gelir; **Ayarlar → Beyin → Uygulamadaki ayarı sil** ile `.env`'e dönülür.

---

### Güncelleme

Jarvis'e yeni özellikler geldiğinde **GUNCELLE-Mac.command** (Mac) ya da **GUNCELLE-Windows.bat** (Windows) dosyasına çift tıkla. Önce açık olan Jarvis penceresini Ctrl+C ile kapat.

- **ZIP ile indirdiysen:** sihirbaz GitHub'dan son sürümü indirir ve yalnızca değişen dosyaları yazar. Yeni ZIP indirip klasör değiştirmene gerek yok.
- **git ile indirdiysen:** `git pull` yapar. Kendi değiştirdiğin dosyalar güncellemeyle çakışırsa hiçbir şeyi değiştirmeden durur.
- **Dokunmadıkları:** `server/.env` (anahtarların, adın), `server/data` (hafıza, kayıtlar) ve Jarvis klasörüne kurulan Node.js.
- **Yedek:** üzerine yazılan dosyaların eski hali `.guncelleme/yedek` klasöründe kalır. Dosyalar yazılırken ya da yeni paketler kurulurken bir sorun çıkarsa sihirbaz kendiliğinden eski sürüme döner.
- **Sonra:** yeni sürüm yeni paket istiyorsa onları kurar ve Jarvis'i başlatır.

**BASLAT** ile açtığında GitHub'da yeni bir sürüm varsa pencerede haber verir. ZIP ile indirilmiş klasörlerde bu uyarı ilk güncellemeden sonra çalışır, çünkü sihirbaz sürümü o zaman öğrenir.

> Eski bir ZIP'te GUNCELLE dosyası yoksa son ZIP'i bir kez indir ve eski klasördeki `server/.env` dosyasıyla `server/data` klasörünü yenisine kopyala. Sonraki güncellemeler GUNCELLE ile yapılır.

### Sık karşılaşılan sorunlar

Kurulumla ilgili hataların çoğunu sihirbaz kendisi çözer. Önce **KUR** dosyasını bir kez daha çalıştırmayı dene.

**Mac: "KUR-Mac.command açılamıyor"**
Dosyaya sağ tıkla → **Aç** → **Aç**. Olmazsa **Sistem Ayarları → Gizlilik ve Güvenlik → Yine de Aç**. Hâlâ açılmazsa Terminal'i aç, `bash ` yazıp bir boşluk bırak, KUR-Mac.command dosyasını pencereye sürükle ve Enter'a bas.

**Windows: pencere açılıp hemen kapanıyor ya da "Jarvis klasörü eksik" diyor**
ZIP'i ayıklamadan içinden çalıştırmışsın. ZIP'e sağ tıkla → **Tümünü ayıkla**, sonra çıkan klasördeki KUR-Windows.bat dosyasını çalıştır.

**"Dosya kilitli" / "EPERM" / "EBUSY" (Windows)**
OneDrive ya da antivirüs dosyaları tutuyor. Sihirbaz yeniden dener. Olmazsa jarvis klasörünü `C:\jarvis` gibi OneDrive dışında bir yere taşı ve KUR dosyasını oradan çalıştır.

**"İnternet bağlantısı" / "sertifika" hatası**
İş ya da okul ağında, VPN'de ya da bazı güvenlik programlarında paket sunucusu engellenebiliyor. Ev ağından ya da telefonun internet paylaşımından dene.

**Jarvis açılıyor ama üstte DEMO yazıyor**
Henüz beyin eklenmemiş. **DEMO · beyin ekle** rozetine bas, bir servis seç ve anahtarı yapıştır.

**"Anahtar geçersiz" / "Kota doldu"**
Anahtarı baştan sona yeniden kopyala. Ücretsiz katmanlarda dakikalık istek sınırı var; "Kota doldu" derse bir dakika bekle ya da diğer ücretsiz servisi (Gemini ↔ Groq) dene.

**Mikrofon çalışmıyor**
Chrome'da adres çubuğunun solundaki kilit simgesine tıkla → Mikrofon → İzin ver. Safari yerine Chrome kullan.

**Ses robotik geliyor**
Bu, tarayıcının kendi sesi. Daha doğal bir ses için Jarvis'te ☰ → Ayarlar → Ses bölümünden bir seslendirici seç. Ayrıntılar yukarıdaki "Seslendiren" bölümünde.

**Adres 5173 değil, 5174 gibi başka bir numara**
5173 başka bir program tarafından kullanılıyor; sihirbaz Jarvis'i bir sonraki boş portta açar ve doğru adresi pencerede yazar. Jarvis zaten açıksa sihirbaz bunu fark eder ve yalnızca tarayıcıyı açar.

**Hâlâ çözülmediyse**
jarvis klasöründeki **kurulum-gunlugu.txt** dosyasını (güncellemede sorun olduysa **guncelleme-gunlugu.txt**) gönder. Kişisel klasör adın ve anahtarların içinde gizlenir.

---

### Telefonda ve tablette kullanmak

Bu biraz daha teknik bir adım: Jarvis'in bilgisayarında çalışması ve telefonunun ona güvenli (HTTPS) bir bağlantıyla ulaşması gerekiyor. Önce bilgisayarda çalıştığından emin ol, sonra yukarıdaki **"Telefon ve tablette kullanmak"** bölümünü izle.

---

Takıldığın bir yer olursa videonun altına **hangi adımda takıldığını ve ekranda ne yazdığını** yorum olarak yaz. Sık sorulanları bu rehbere ekliyorum. 🙌
