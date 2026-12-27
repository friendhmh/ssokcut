/* 자동 자막: Whisper를 이 PC 안에서 돌린다. 소리는 밖으로 나가지 않는다. */
const STT = {
  MODELS: {
    base: { name: '빠르게', size: '약 80~140MB', id: 'onnx-community/whisper-base_timestamped' },
    small: { name: '정확하게', size: '약 250~300MB', id: 'onnx-community/whisper-small_timestamped' },
    turbo: { name: '가장 정확하게', size: '약 760MB, 그래픽카드 필요', id: 'onnx-community/whisper-large-v3-turbo_timestamped', gpu: true },
  },
  pool: null, key: '',
  async gpu() { try { return !!(await navigator.gpu?.requestAdapter()); } catch { return false; } },
  worker() {
    const code = `let pipe;
onmessage=async e=>{const m=e.data;try{
 if(m.load){const {pipeline,env}=await import(${JSON.stringify(AI.lib())});env.allowLocalModels=false;env.useWasmCache=false;env.remoteHost='${AI.host}';const files={};
  pipe=await pipeline('automatic-speech-recognition',m.load,{device:m.device,dtype:m.device==='webgpu'?{encoder_model:'q4',decoder_model_merged:'q4'}:'q8',progress_callback:p=>{if(p.status==='progress'&&p.total){files[p.file]=[p.loaded,p.total];let a=0,b=0;for(const f in files){a+=files[f][0];b+=files[f][1]}postMessage({prog:a/b,mb:b/1e6})}}});
  postMessage({ready:1})}
 else{const o=await pipe(m.audio,{language:m.lang,task:'transcribe',return_timestamps:'word'});postMessage({chunks:o.chunks,text:o.text})}
}catch(x){postMessage({err:String(x&&x.message||x)})}}`;
    return new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  },
  stop() { clearTimeout(this.idle); this.pool?.stop(); this.pool = null; this.key = ''; },
  /* 그래픽카드로 돌릴 때는 하나, CPU로 돌릴 때는 코어와 메모리에 맞춰 여럿 */
  count(m, device) { return device === 'webgpu' ? 1 : clamp(CORES >> 1, 1, MEM < 8 ? (m === 'base' ? 2 : 1) : m === 'base' ? 4 : 3); },
  async load(m, device, onProg) {
    clearTimeout(this.idle); const k = m + device, id = this.MODELS[m].id, n = this.count(m, device); if (this.key !== k || !this.pool) { this.stop(); const P = this.pool = new Pool(), w = P.own(this.worker()); await AI.ask(w, { load: id, device }, onProg); P.put(w); this.key = k; }
    const P = this.pool; if (P.all.length < n) AI.kept(id, 2).then(() => { while (!P.dead && P.all.length < n) { const w = P.own(this.worker()); AI.ask(w, { load: id, device }).then(() => P.put(w), e => { if (!P.dead) { console.warn(e); P.drop(w); } }); } });
  },
  /* 할 일마다 d: 길이(초), audio(): 16kHz 소리, got(결과). 그래픽카드가 느리면 가벼운 모델로 바꾸고 기억한다. */
  async run(tasks, { model, device, onProg, check }) {
    await this.load(model, device, onProg); let left = tasks.reduce((q, t) => q + t.d, 0), slow = 0;
    try { await eachOf(tasks, this.count(model, device), async (t, i) => {
      check(); const au = await t.audio(), P = this.pool; if (!P) throw new Error('취소'); let t0; const r = await P.use(w => { t0 = performance.now(); return AI.ask(w, { audio: au, lang: SO.lang }, null, [au.buffer]); }); left -= t.d; t.got(r);
      if (model === 'turbo' && !SO.pick && i) { slow = (performance.now() - t0) / 1000 > t.d * .5 ? slow + 1 : 0; if (slow === 2) { keep('stt', 'small'); if (left > 120) { model = SO.model = 'small'; await this.load(model, device, onProg); } } }
    }); } finally { this.idle = setTimeout(() => this.pool?.trim(1), 60000); }
    return model;
  },
  /* 48kHz → 16kHz */
  down(L, R) { const T = 31, h = Float32Array.from({ length: T }, (_, i) => { const x = i - 15; return (x ? Math.sin(Math.PI * x / 3.2) / (Math.PI * x) : 1 / 3.2) * (.54 + .46 * Math.cos(Math.PI * x / 15)); }), n = L.length / 3 | 0, o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < T; j++) { const k = i * 3 + j - 15; if (k >= 0 && k < L.length) s += (L[k] + R[k]) * h[j]; } o[i] = s / 2; } return o; },
  /* 말소리 구간을 25초 이하 덩어리로 묶는다. 조용한 곳은 건너뛴다. */
  chunks(talk, level) {
    const MAX = 25, out = []; let cur = null;
    const parts = []; for (const [a, b] of talk) { let s = a; while (b - s > MAX) { let best = s + MAX - 1, v = 9; for (let t = s + MAX - 7; t < s + MAX; t += .05) { const x = level(t); if (x < v) { v = x; best = t; } } parts.push([s, best]); s = best; } parts.push([s, b]); }
    for (const [a, b] of parts) { if (cur && b - cur[0] <= MAX && a - cur[1] < 3) cur[1] = b; else out.push(cur = [a, b]); }
    return out;
  },
  /* 낱말을 읽기 좋은 길이의 자막으로 묶는다 */
  group(words, max) {
    const out = []; let c = null;
    for (const w of words) {
      const s = w.text.trim(); if (!s) continue;
      if (c && (c.text.length + 1 + s.length > max || w.s - c.e > .6 || /[.?!。？！]$/.test(c.raw))) c = null;
      if (!c) out.push(c = { s: w.s, e: w.e, text: s, raw: s, w: s.split(/\s+/).map(() => w.s) }); else { c.text += ' ' + s; s.split(/\s+/).forEach(() => c.w.push(w.s)); c.raw = s; c.e = Math.max(c.e, w.e); }
    }
    out.forEach((x, i) => { const n = out[i + 1]; x.e = Math.max(x.e, x.s + .3); if (n) { if (n.s - x.e < .4) x.e = n.s; x.e = Math.min(x.e, Math.max(n.s, x.s + .1)); } else x.e += .2; x.text = x.text.replace(/[.,。、]+(?=\s|$)/g, ''); });
    return out.filter(x => x.text && x.e > x.s).map(x => ({ ...x, w: x.w.map(t => +(t - x.s).toFixed(3)) }));
  },
};
