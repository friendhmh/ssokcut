/* AI 음성: Supertonic 2를 이 PC 안에서 돌려 한국어 글을 읽는다. 대본은 밖으로 나가지 않는다. */
const AI = {
  host: 'https://huggingface.co/',
  lib: () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(JSON.parse(document.getElementById('tf-lib').textContent)),
  make(body) { return new Worker(URL.createObjectURL(new Blob([`let M;const progress=(()=>{const files={};return p=>{if(p.status==='progress'&&p.total){files[p.file]=[p.loaded,p.total];let a=0,b=0;for(const f in files){a+=files[f][0];b+=files[f][1]}postMessage({prog:a/b,mb:b/1e6})}}})();
onmessage=async e=>{try{if(!self.T){self.T=await import(${JSON.stringify(AI.lib())});T.env.allowLocalModels=false;T.env.useWasmCache=false;T.env.remoteHost='${AI.host}'}const m=e.data;${body}}catch(x){postMessage({err:String(x&&x.message||x)})}}`], { type: 'text/javascript' }))); },
  /* 첫 일꾼이 받은 모델이 보관함에 들어갈 때까지 기다린다. 나머지 일꾼이 같은 것을 또 내려받지 않게 한다. */
  async kept(id, n) { try { const c = await caches.open('transformers-cache'); for (let i = 0; i < 40; i++) { if ((await c.keys()).filter(r => r.url.includes(id) && r.url.endsWith('.onnx')).length >= n) return; await sleep(250); } } catch { } },
  ask(w, msg, onProg, tr) { return new Promise((res, rej) => { w.rej = rej; w.onerror = e => rej(new Error(e.message || 'AI를 시작하지 못했습니다.')); w.onmessage = ({ data: d }) => d.prog !== undefined ? onProg?.(d) : d.err ? rej(new Error(d.err)) : res(d); w.postMessage(msg, tr || []); }); },
};
const TTS = {
  ID: 'onnx-community/Supertonic-TTS-2-ONNX',
  VOICES: { F1: '여성 1 · 또렷한', F2: '여성 2 · 높고 밝은', F3: '여성 3 · 부드러운', F4: '여성 4 · 경쾌한', F5: '여성 5 · 낮고 차분한', M1: '남성 1 · 밝은', M2: '남성 2 · 낮은', M3: '남성 3 · 굵은', M4: '남성 4 · 보통', M5: '남성 5 · 낮고 느긋한' },
  w: null, q: Promise.resolve(),
  stop() { this.w?.terminate(); this.w?.rej?.(new Error('취소')); this.w = null; },
  /* 글 하나를 읽어 48kHz가 아닌 원래 표본율의 파형으로 돌려준다 */
  say(text, voice, speed, onProg) {
    const run = async () => {
      if (!this.w) this.w = AI.make(`M||=await T.pipeline('text-to-speech','${this.ID}',{device:'wasm',progress_callback:progress});const a=await M('<ko>'+m.text+'</ko>',{speaker_embeddings:'${AI.host}${this.ID}/resolve/main/voices/'+m.voice+'.bin',num_inference_steps:6,speed:m.speed});const d=Float32Array.from(a.audio);postMessage({d,sr:a.sampling_rate},[d.buffer])`);
      const parts = this.cut(text), out = []; let sr = 44100;
      for (const p of parts) { const r = await AI.ask(this.w, { text: p, voice, speed }, onProg); sr = r.sr; out.push(this.trim(r.d, sr)); }
      const gap = sr * .12 | 0, n = out.reduce((a, b) => a + b.length + gap, -gap), d = new Float32Array(Math.max(1, n)); let o = 0; for (const x of out) { d.set(x, o); o += x.length + gap; } return { d, sr };
    };
    return this.q = this.q.catch(() => { }).then(run);
  },
  clean: s => s.replace(/\*/g, '').replace(/[“”"『』「」\[\]<>]/g, '').replace(/[·•]/g, ', ').replace(/\s+/g, ' ').trim(),
  cut(s) { s = this.clean(s); const o = []; while (s.length > 130) { let k = Math.max(s.lastIndexOf(',', 125), s.lastIndexOf('.', 125)); if (k < 40) k = s.lastIndexOf(' ', 125); if (k < 20) k = 125; o.push(s.slice(0, k + 1).trim()); s = s.slice(k + 1).trim(); } if (s) o.push(/[.?!…,]$/.test(s) ? s : s + '.'); return o; },
  trim(d, sr) { let a = 0, b = d.length; while (a < b && Math.abs(d[a]) < .006) a++; while (b > a && Math.abs(d[b - 1]) < .006) b--; a = Math.max(0, a - sr * .04 | 0); b = Math.min(d.length, b + sr * .08 | 0); const x = d.slice(a, b); let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= Math.min(2.5, .85 / m); return x; },
  sentences: s => s.split(/\n+|(?<=[.?!…])\s+/).map(x => x.trim()).filter(x => /[0-9A-Za-z가-힣]/.test(x)),
  wav(d, sr, name) { const b = new DataView(new ArrayBuffer(44 + d.length * 2)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); t(0, 'RIFF'); b.setUint32(4, 36 + d.length * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, d.length * 2, true); for (let i = 0; i < d.length; i++) b.setInt16(44 + i * 2, clamp(d[i], -1, 1) * 32767, true); return new File([b.buffer], name, { type: 'audio/wav' }); },
  async asset(text, voice, speed, onProg) { const { d, sr } = await this.say(text, voice, speed, onProg), a = await loadAsset(this.wav(d, sr, `AI 음성 - ${this.clean(text).slice(0, 18).replace(/[.?!…, ]+$/, '')}.wav`)); a.made = true; await analyse(a); bin.push(a.id); DB.putFile(a); return a; },
};
