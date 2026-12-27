/* 자동 자막: Whisper를 이 PC 안에서 돌린다. 소리는 밖으로 나가지 않는다. */
const STT = {
  MODELS: {
    base: { name: '빠르게', size: '약 80~140MB', id: 'onnx-community/whisper-base_timestamped' },
    small: { name: '정확하게', size: '약 250~300MB', id: 'onnx-community/whisper-small_timestamped' },
    turbo: { name: '가장 정확하게', size: '약 760MB, 그래픽카드 필요', id: 'onnx-community/whisper-large-v3-turbo_timestamped', gpu: true },
  },
  w: null, key: '', n: 0,
  async gpu() { try { return !!(await navigator.gpu?.requestAdapter()); } catch { return false; } },
  worker() {
    const code = `let pipe;
onmessage=async e=>{const m=e.data;try{
 if(m.load){const {pipeline,env}=await import(${JSON.stringify(AI.lib())});env.allowLocalModels=false;env.useWasmCache=false;env.remoteHost='${AI.host}';const files={};
  pipe=await pipeline('automatic-speech-recognition',m.load,{device:m.device,dtype:m.device==='webgpu'?{encoder_model:'q4',decoder_model_merged:'q4'}:'q8',progress_callback:p=>{if(p.status==='progress'&&p.total){files[p.file]=[p.loaded,p.total];let a=0,b=0;for(const f in files){a+=files[f][0];b+=files[f][1]}postMessage({prog:a/b,mb:b/1e6})}}});
  postMessage({ready:1})}
 else{const o=await pipe(m.audio,{language:m.lang,task:'transcribe',return_timestamps:'word'});postMessage({id:m.id,chunks:o.chunks,text:o.text})}
}catch(x){postMessage({err:String(x&&x.message||x),id:m.id})}}`;
    return new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  },
  stop() { this.w?.terminate(); this.w = null; this.key = ''; this.rej?.(new Error('취소')); this.rej = null; },
  ask(msg, onProg, tr) { return new Promise((res, rej) => { this.rej = rej; this.w.onerror = e => rej(new Error(e.message || '음성 인식기를 시작하지 못했습니다.')); this.w.onmessage = ({ data: d }) => { if (d.prog !== undefined) onProg?.(d); else { this.rej = null; d.err ? rej(new Error(d.err)) : res(d); } }; this.w.postMessage(msg, tr || []); }); },
  async load(m, device, onProg) { const k = m + device; if (this.key === k && this.w) return; this.stop(); this.w = this.worker(); await this.ask({ load: this.MODELS[m].id, device }, onProg); this.key = k; },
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
