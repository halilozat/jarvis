// Mikrofon kaydı (MediaRecorder) → sunucuda RouteLLM ile yazıya çevrilir. iPhone'da Web Speech API güvenilir
// olmadığı için asıl yol bu; Web Speech yalnızca yedek. Konuşma bitince (sessizlik) kendiliğinden durur.

export interface Recording { stop(): void }

export function recorderSupported() {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** Tarayıcının kaydedebildiği ilk biçim: Chrome/Android webm, iPhone mp4. */
function pickMime(): string | undefined {
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return undefined;
}

export async function startRecording(h: {
  /** Konuşma algılandıysa kayıt; hiç konuşulmadıysa null (boşuna istek gönderilmez).
   *  erkenGecerli: son onSessizlik kaydından sonra yeni konuşma olmadı (o kaydın yazısı kullanılabilir).
   *  kendiliginden: kayıt süre/sessizlikle kendisi bitti (stop() ile değil). tepe: kayıttaki en yüksek seviye (RMS). */
  onStop(blob: Blob | null, bilgi?: { erkenGecerli: boolean; kendiliginden: boolean; tepe: number }): void;
  /** Konuşma erkenMs kadar susunca o ana kadarki kayıt (her sessizlikte bir kez). Yazıya çevirmeyi tam sessizlik
   *  süresini beklemeden başlatmak için: kayıt sürer, konuşma devam ederse yenisi gelir. */
  onSessizlik?(blob: Blob): void;
  /** onSessizlik için bekleme (varsayılan 500 ms) */
  erkenMs?: number;
  onLevel?(level: number): void;
  /** Konuşma başladıktan sonra bu kadar sessizlikte dur (varsayılan 1400 ms) */
  silenceMs?: number;
  /** Hiç konuşma yoksa bu sürede vazgeç (varsayılan 6000 ms) */
  noSpeechMs?: number;
  /** En uzun kayıt (varsayılan 15000 ms) */
  maxMs?: number;
  /** Açık bir mikrofon akışı (alkış dinleyicisininki): yeniden izin/başlatma gecikmesi olmaz, kapatılmaz */
  stream?: MediaStream;
  /** Kullanıcı dokunuşuyla açılmış ses bağlamı. Dokunuşsuz (alkışla) başlayan kayıtta yeni bağlam askıda kalır ve
   *  seviye ölçülemez; verilmezse yenisi açılır. Verilen bağlam kapatılmaz. */
  ctx?: AudioContext;
}): Promise<Recording> {
  const silenceMs = h.silenceMs ?? 1400, noSpeechMs = h.noSpeechMs ?? 6000, maxMs = h.maxMs ?? 15000;
  const ownStream = !h.stream;
  const stream = h.stream ?? (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }));
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);

  // Sessizlik algılama: konuşma başladıktan sonra 1,4 sn sessizlikte dur; 6 sn hiç konuşma yoksa vazgeç; en fazla 15 sn.
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = h.ctx ?? new AC();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  const source = ctx.createMediaStreamSource(stream);
  source.connect(analyser);
  // Bağlam askıdaysa seviye hep sıfır görünür: o durumda konuşma "duyulmuş" sayılır, kayıt süre sonunda gönderilir.
  // Telefonda yeni bağlam çoğu zaman askıda doğar ve birkaç yüz ms içinde çalışır: sürdürmeyi dene; çalışınca gerçek
  // sessizlik algısına geç (yoksa her kayıt 6 sn sürer).
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  let blind = ctx.state !== 'running';
  const buf = new Uint8Array(analyser.fftSize);
  const t0 = performance.now();
  let heard = false;
  let lastVoice = t0;
  let raf = 0;
  let stopped = false;
  let erkenSes = -1; // son erken kaydın alındığı konuşma anı (lastVoice); -1: yok
  const erkenMs = h.erkenMs ?? 500;
  // Konuşma eşiği ortam gürültüsüne göre: gürültü tabanının 3 katı, 0,012–0,035 arası. Sabit 0,035 sessiz laptop/USB
  // mikrofonlarında (yankı ve gürültü bastırma açıkken) hiç aşılmıyordu: seviye göstergesi oynuyor ama kayıt "konuşma
  // yok" sayılıp sessizce atılıyordu. Taban, seviyenin en düşüğünü izler ve yavaş yükselir (konuşmayı gürültü sanmasın).
  let taban = -1;
  let tepe = 0;
  let kendiliginden = false;

  const finish = (oto = false) => {
    if (stopped) return;
    stopped = true;
    kendiliginden = oto;
    cancelAnimationFrame(raf);
    if (rec.state !== 'inactive') rec.stop();
  };
  rec.onstop = () => {
    source.disconnect();
    if (ownStream) stream.getTracks().forEach(t => t.stop());
    if (!h.ctx) ctx.close().catch(() => {});
    h.onStop(heard && chunks.length ? new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }) : null, { erkenGecerli: erkenSes === lastVoice, kendiliginden, tepe });
  };

  const tick = () => {
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
    const rms = Math.sqrt(sum / buf.length);
    h.onLevel?.(Math.min(1, rms * 4));
    const now = performance.now();
    if (blind && ctx.state === 'running') { blind = false; heard = now - t0 > 1000; lastVoice = now; } // uzun kör kaldıysa konuşma başlamış olabilir
    if (!blind) {
      tepe = Math.max(tepe, rms);
      // Sayısal sessizlik (bağlam yeni açılınca gelen sıfırlar) taban sayılmaz: yoksa gürültülü odada eşik düşer, kayıt hiç bitmez
      if (rms > 0.0005) taban = taban < 0 || rms < taban ? rms : taban + (rms - taban) * 0.01;
    }
    const esik = taban < 0 ? 0.035 : Math.min(0.035, Math.max(0.012, taban * 3));
    if (rms > esik || blind) { heard = true; lastVoice = blind ? t0 : now; }
    // Parçalar 250 ms'de bir gelir: 500 ms sessizlikte konuşmanın sonu kayıttadır
    if (h.onSessizlik && heard && !blind && erkenSes !== lastVoice && now - lastVoice > erkenMs && chunks.length) {
      erkenSes = lastVoice;
      try { h.onSessizlik(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' })); } catch { /* yok say */ }
    }
    if ((heard && !blind && now - lastVoice > silenceMs) || (!heard && now - t0 > noSpeechMs) || now - t0 > (blind ? noSpeechMs : maxMs)) return finish(true);
    raf = requestAnimationFrame(tick);
  };
  rec.start(250);
  raf = requestAnimationFrame(tick);
  return { stop: () => finish() };
}
