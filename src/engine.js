/* 엔진: 미디어 읽기, 소리 섞기, 프레임 읽기, 화면 합성. 미리보기와 내보내기가 함께 쓴다. */
const MB = Mediabunny, SR = 48000;
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/* 0초 쉬기는 메시지로 한다. 타이머는 다른 탭을 보는 동안 1초에 한 번으로 늦춰진다. */
const YLD = new MessageChannel(), yq = []; YLD.port1.onmessage = () => yq.shift()?.();
const sleep = ms => new Promise(r => { if (ms) setTimeout(r, ms); else { yq.push(r); YLD.port2.postMessage(0); } });
/* 일꾼을 여럿 두고 CPU 코어를 나눠 쓴다 */
const CORES = navigator.hardwareConcurrency || 4, MEM = navigator.deviceMemory || 8;
class Pool {
  constructor() { this.all = []; this.free = []; this.q = []; }
  own(w) { this.all.push(w); return w; }
  put(w) { if (this.dead) return w.terminate(); if (!this.all.includes(w)) return; const r = this.q.shift(); r ? r[0](w) : this.free.push(w); }
  drop(w) { w.terminate(); this.all = this.all.filter(x => x !== w); this.free = this.free.filter(x => x !== w); }
  trim(n) { while (this.all.length > n && this.free.length) this.drop(this.free.at(-1)); }
  async use(fn) { if (this.dead) throw new Error('취소'); const w = this.free.shift() || await new Promise((r, j) => this.q.push([r, j])); try { return await fn(w); } finally { this.put(w); } }
  stop() { this.dead = true; for (const w of this.all) { w.terminate(); w.rej?.(new Error('취소')); } for (const r of this.q) r[1](new Error('취소')); this.all = []; this.free = []; this.q = []; }
}
/* 목록을 n개씩 함께 처리한다. 하나라도 실패하면 새로 시작하지 않는다. */
async function eachOf(list, n, fn) { let i = 0, bad = false; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length && !bad) { const k = i++; try { await fn(list[k], k); } catch (e) { bad = true; throw e; } } })); }
const mkCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

/* ───────── 미디어 자산 ───────── */
const A = new Map();
const PK = 100; // 초당 파형 표본 수

async function loadAsset(file, { id = uid(), handle = null, name = file.name || '파일' } = {}) {
  const a = { id, name, file, handle, off: 0, dur: 0, w: 0, h: 0, hasV: false, hasA: false, thumbs: [], pk: null, rms: null, thr: 0.01, prog: 1 };
  if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name)) {
    const bmp = await createImageBitmap(file);
    Object.assign(a, { kind: 'image', img: bmp, w: bmp.width, h: bmp.height, dur: 3600 });
    const c = mkCanvas(96 * bmp.width / bmp.height, 96); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    a.thumbs = [{ t: 0, c }];
    A.set(id, a); return a;
  }
  const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
  let v, s;
  try { v = await input.getPrimaryVideoTrack(); s = await input.getPrimaryAudioTrack(); }
  catch (e) { throw new Error('지원하지 않는 파일 형식입니다. MP4, MOV, WebM, MKV, MP3, WAV, M4A를 써 주세요.'); }
  if (v && !(await v.canDecode())) {
    const c = await v.getCodec();
    throw new Error(c === 'hevc' ? '이 PC의 브라우저가 HEVC(H.265) 영상을 풀지 못합니다. 아이폰은 설정 › 카메라 › 포맷 › "높은 호환성"으로 촬영하거나 H.264 MP4로 변환해 주세요.' : `이 영상의 코덱(${c || '알 수 없음'})은 브라우저가 풀지 못합니다.`);
  }
  if (s && !(await s.canDecode())) { if (!v) throw new Error('이 소리 파일의 코덱은 브라우저가 풀지 못합니다.'); s = null; a.warn = '소리 코덱을 풀지 못해 영상만 불러왔습니다.'; }
  if (!v && !s) throw new Error('영상이나 소리가 들어 있지 않은 파일입니다.');
  a.off = Math.max(0, await (v || s).getFirstTimestamp());
  a.dur = (await (v || s).computeDuration()) - a.off;
  if (v) { a.hasV = true; a.w = await v.getDisplayWidth(); a.h = await v.getDisplayHeight(); a.vs = new MB.VideoSampleSink(v); a.vt = v; }
  if (s) {
    a.hasA = true; a.as = new MB.AudioSampleSink(s);
    const f = await a.as.getSample(Math.max(a.off, await s.getFirstTimestamp()));
    a.sr = f ? f.sampleRate : await s.getSampleRate(); f?.close();
  }
  a.kind = v ? 'video' : 'audio';
  A.set(id, a);
  return a;
}
function pcmAsset(id, name, L, R = L, sr = SR) {
  const a = { id, name, kind: 'audio', pcm: { L, R }, sr, off: 0, dur: L.length / sr, hasA: true, hasV: false, thumbs: [], thr: .01, prog: 1 };
  const n = Math.ceil(a.dur * PK), step = sr / PK; a.pk = new Float32Array(n); a.rms = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0, q = 0, k = 0; for (let j = i * step | 0; j < (i + 1) * step && j < L.length; j++) { const x = Math.abs(L[j]); if (x > m) m = x; q += x * x; k++ } a.pk[i] = m; a.rms[i] = Math.sqrt(q / (k || 1)); }
  A.set(id, a); return a;
}
/* 파형·음량 분석과 썸네일. 뒤에서 돌고 진행률을 알린다. */
async function analyse(a, tick) {
  const jobs = [];
  if (a.hasV) jobs.push((async () => {
    const n = clamp(Math.round(a.dur / 2), 6, 90), h = 64, w = h * a.w / a.h;
    const ts = Array.from({ length: n }, (_, i) => a.off + (i + .02) * a.dur / n);
    let i = 0;
    for await (const s of a.vs.samplesAtTimestamps(ts)) { if (s) { const c = mkCanvas(w, h); s.draw(c.getContext('2d'), 0, 0, c.width, c.height); s.close(); a.thumbs.push({ t: ts[i] - a.off, c }); if (i % 6 === 0) tick?.(); } i++; }
  })());
  if (a.hasA && a.as) jobs.push((async () => {
    const n = Math.ceil(a.dur * PK) + 1, pk = new Float32Array(n), sq = new Float32Array(n), ct = new Uint32Array(n);
    a.pk = pk; a.prog = 0; let last = 0;
    for await (const s of a.as.samples()) {
      const { L, R } = planes(s), t0 = s.timestamp - a.off, sr = s.sampleRate; s.close();
      for (let i = 0; i < L.length; i++) { const k = ((t0 + i / sr) * PK) | 0; if (k < 0 || k >= n) continue; const x = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (x > pk[k]) pk[k] = x; sq[k] += x * x; ct[k]++; }
      if (performance.now() - last > 250) { last = performance.now(); a.prog = clamp(t0 / a.dur, 0, .99); tick?.(); await sleep(0); }
    }
    const rms = new Float32Array(n); for (let i = 0; i < n; i++) rms[i] = ct[i] ? Math.sqrt(sq[i] / ct[i]) : 0;
    a.rms = rms; a.thr = autoThreshold(rms); a.prog = 1;
  })());
  try { await Promise.all(jobs); } finally { a.prog = 1; tick?.(); }
}
/* 배경 소음 바닥과 말소리 크기 사이에서 기준 음량을 잡는다 */
function autoThreshold(rms) {
  const s = Array.from(rms).filter((_, i) => i % Math.max(1, rms.length / 20000 | 0) === 0).sort((x, y) => x - y);
  if (!s.length) return .01;
  const lo = Math.max(s[s.length * .08 | 0], 1e-4), hi = Math.max(s[s.length * .9 | 0], 1e-3);
  return clamp(lo * Math.pow(hi / lo, .38), .0025, .08);
}
function planes(s) {
  const n = s.numberOfFrames, get = i => { const b = new Float32Array(n); s.copyTo(b, { format: 'f32-planar', planeIndex: i }); return b; };
  const L = get(0), R = s.numberOfChannels > 1 ? get(1) : L;
  if (s.numberOfChannels >= 3 && s.numberOfChannels !== 4) { const C = get(2); for (let i = 0; i < n; i++) { L[i] += .7 * C[i]; R[i] += .7 * C[i]; } }
  return { L, R };
}

/* ───────── 소리 읽기: 5초 블록 캐시 ───────── */
const BL = 5, blocks = new Map();
function block(a, n, nr) {
  const key = a.id + ':' + n + (nr ? 'n' : ''); let p = blocks.get(key);
  if (p) { blocks.delete(key); blocks.set(key, p); return p; }
  p = nr ? cleanBlock(a, n) : (async () => {
    const N = BL * a.sr, L = new Float32Array(N), R = new Float32Array(N), st = n * BL;
    if (st < a.dur + 1) for await (const s of a.as.samples(a.off + Math.max(0, st - .15), a.off + st + BL)) {
      const o = Math.round((s.timestamp - a.off - st) * a.sr), q = planes(s); s.close();
      const from = Math.max(0, -o), to = Math.min(q.L.length, N - o);
      if (to > from) { L.set(q.L.subarray(from, to), o + from); R.set(q.R.subarray(from, to), o + from); }
    }
    return { L, R };
  })();
  p.catch(() => blocks.delete(key));
  blocks.set(key, p); if (blocks.size > 40) blocks.delete(blocks.keys().next().value);
  return p;
}
/* 잡음 줄이기: 조용한 순간의 소리를 배경 소음으로 보고 주파수별로 덜어 낸다.
   프레임을 원본 표본 번호에 맞춰 두어 어느 위치에서 읽어도 같은 결과가 나온다. */
const FN = 1024, HN = 512, HW = Float32Array.from({ length: FN }, (_, i) => Math.sin(Math.PI * (i + .5) / FN));
const FFT = (() => {
  const c = new Float32Array(FN / 2), s = new Float32Array(FN / 2), rev = new Uint16Array(FN), B = Math.log2(FN);
  for (let i = 0; i < FN / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / FN); s[i] = Math.sin(2 * Math.PI * i / FN); }
  for (let i = 0; i < FN; i++) { let r = 0; for (let b = 0; b < B; b++) if (i >> b & 1) r |= 1 << (B - 1 - b); rev[i] = r; }
  return (re, im, inv) => {
    for (let i = 0; i < FN; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let z = 2; z <= FN; z *= 2) { const h = z / 2, q = FN / z; for (let i = 0; i < FN; i += z) for (let k = 0; k < h; k++) { const wr = c[k * q], wi = inv ? s[k * q] : -s[k * q], a = i + k, b = a + h, x = re[b] * wr - im[b] * wi, y = re[b] * wi + im[b] * wr; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
    if (inv) for (let i = 0; i < FN; i++) { re[i] /= FN; im[i] /= FN; }
  };
})();
function noiseOf(a) {
  return a.noise ||= (async () => {
    const acc = new Float32Array(HN + 1), spots = []; const need = Math.ceil(FN / a.sr * PK) + 1;
    if (a.rms) for (let i = 0; i + need < a.rms.length; i += need) { let m = 0, z = 0; for (let k = 0; k < need; k++) { m = Math.max(m, a.rms[i + k]); if (a.rms[i + k] < 1e-6) z++; } if (m < a.thr && !z) spots.push([m, i]); }
    if (spots.length < 6) return null;
    const step = Math.max(1, spots.length / 48), re = new Float32Array(FN), im = new Float32Array(FN); let n = 0;
    for (let k = 0; k < spots.length; k += step) { const d = await readSrc(a, spots[k | 0][1] / PK * a.sr | 0, FN); for (let i = 0; i < FN; i++) { re[i] = (d.L[i] + d.R[i]) / 2 * HW[i]; im[i] = 0; } FFT(re, im); for (let i = 0; i <= HN; i++) acc[i] += re[i] ** 2 + im[i] ** 2; n++; }
    return acc.map(v => v / n);
  })();
}
async function cleanBlock(a, n) {
  const N = BL * a.sr, pw = await noiseOf(a); if (!pw) return block(a, n);
  const f0 = Math.floor(n * N / HN) - 3, f1 = Math.ceil((n + 1) * N / HN) + 2, st = f0 * HN, d = await readSrc(a, st, (f1 - f0 + 2) * HN), out = {}, same = d.L.every((v, i) => v === d.R[i]);
  for (const c of same ? ['L'] : ['L', 'R']) {
    const x = d[c], y = new Float32Array(x.length), F = [], G = [];
    for (let f = 0; f <= f1 - f0; f++) { const re = new Float32Array(FN), im = new Float32Array(FN), g = new Float32Array(HN + 1); for (let i = 0; i < FN; i++) re[i] = x[f * HN + i] * HW[i]; FFT(re, im); for (let i = 0; i <= HN; i++) { const e = re[i] ** 2 + im[i] ** 2, q = 1 - 2.6 * pw[i] / (e + 1e-12); g[i] = Math.sqrt(Math.max(.012, q)); } F.push([re, im]); G.push(g); }
    for (let f = 1; f < F.length - 1; f++) { const [re, im] = F[f]; for (let i = 0; i <= HN; i++) { const l = Math.max(0, i - 1), h = Math.min(HN, i + 1), g = (G[f - 1][i] + 2 * G[f][i] + G[f + 1][i] + G[f][l] + G[f][h]) / 6; re[i] *= g; im[i] *= g; if (i && i < HN) { re[FN - i] *= g; im[FN - i] *= g; } } FFT(re, im, true); for (let i = 0; i < FN; i++) y[f * HN + i] += re[i] * HW[i]; }
    out[c] = y.slice(n * N - st, n * N - st + N);
  }
  if (same) out.R = out.L; return out;
}
async function readSrc(a, i0, n, nr = false) {
  const L = new Float32Array(n), R = new Float32Array(n);
  const put = (src, base) => { const f = Math.max(i0, base), t = Math.min(i0 + n, base + src.L.length); if (t > f) { L.set(src.L.subarray(f - base, t - base), f - i0); R.set(src.R.subarray(f - base, t - base), f - i0); } };
  if (a.pcm) put(a.pcm, 0);
  else { const N = BL * a.sr; for (let b = Math.max(0, Math.floor(i0 / N)); b * N < i0 + n; b++) put(await block(a, b, nr), b * N); }
  return { L, R };
}
/* 원본 초 s0부터 48kHz로 n표본 */
async function readAt(a, s0, n, nr, pitch = 1) {
  const r = a.sr / SR * pitch, p0 = s0 * a.sr;
  if (r === 1) return readSrc(a, Math.round(p0), n, nr);
  const i0 = Math.floor(p0) - 1, s = await readSrc(a, i0, Math.ceil(n * r) + 5, nr), out = { L: new Float32Array(n), R: new Float32Array(n) };
  for (const c of ['L', 'R']) { const x = s[c], y = out[c]; for (let i = 0; i < n; i++) { const p = p0 + i * r - i0, k = p | 0, f = p - k, a0 = x[k - 1], b = x[k], c1 = x[k + 1], d = x[k + 2]; y[i] = b + .5 * f * (c1 - a0 + f * (2 * a0 - 5 * b + 4 * c1 - d + f * (3 * (b - c1) + d - a0))); } }
  return out;
}
/* 음높이를 지키는 배속 (WSOLA) */
const FH = 768, WIN = Float32Array.from({ length: FH * 2 }, (_, i) => .5 - .5 * Math.cos(Math.PI * i / FH));
class Stretch {
  constructor(a, src, sp, nr, p = 1) { Object.assign(this, { a, src, sp: sp / p, nr, p, next: -1 }); } // p: 음높이 배율
  async frame(k, first) {
    const S = 400, ideal = Math.round(k * FH * this.sp), base = ideal - S;
    const b = await readAt(this.a, this.src + base * this.p / SR, FH * 2 + S * 2, this.nr, this.p);
    let d = S;
    if (!first) {
      const ref = this.ref; let best = -1e9;
      const score = o => { let c = 0, e = 1e-9; for (let i = 0; i < FH; i += 6) { const v = b.L[o + i] + b.R[o + i]; c += v * ref[i]; e += v * v; } return c / Math.sqrt(e); };
      for (let o = 0; o <= S * 2; o += 8) { const v = score(o); if (v > best) { best = v; d = o; } }
      const c = d; for (let o = Math.max(0, c - 7); o <= Math.min(S * 2, c + 7); o++) { const v = score(o); if (v > best) { best = v; d = o; } }
    }
    const nx = await readAt(this.a, this.src + (base + d + FH) * this.p / SR, FH, this.nr, this.p);
    this.ref = nx.L.map((v, i) => v + nx.R[i]);
    return { L: b.L.subarray(d, d + FH * 2), R: b.R.subarray(d, d + FH * 2) };
  }
  async step() {
    const f = await this.frame(this.k, !this.tail), o = { L: new Float32Array(FH), R: new Float32Array(FH) }, t = { L: new Float32Array(FH), R: new Float32Array(FH) };
    for (const c of ['L', 'R']) for (let i = 0; i < FH; i++) { o[c][i] = f[c][i] * WIN[i] + (this.tail ? this.tail[c][i] : 0); t[c][i] = f[c][i + FH] * WIN[i + FH]; }
    this.tail = t; this.k++; return o;
  }
  async read(i0, n) {
    if (this.next !== i0) { this.k = Math.max(-1, Math.floor(i0 / FH) - 1); this.tail = null; await this.step(); this.pos = this.k * FH; this.cur = null; }
    const L = new Float32Array(n), R = new Float32Array(n); let g = 0;
    while (g < n) {
      if (!this.cur) this.cur = await this.step();
      const at = i0 + g, m = Math.min(this.pos + FH - at, n - g), o = at - this.pos;
      L.set(this.cur.L.subarray(o, o + m), g); R.set(this.cur.R.subarray(o, o + m), g); g += m;
      if (at + m === this.pos + FH) { this.cur = null; this.pos += FH; }
    }
    this.next = i0 + n; return { L, R };
  }
}

/* 전화기 소리: 이어지는 조각끼리 상태를 넘겨 받는 대역 필터 */
class Phone {
  constructor() { this.next = -1; const bq = (t, f) => { const w = 2 * Math.PI * f / SR, c = Math.cos(w), al = Math.sin(w) / 1.4, a = 1 + al, k = t ? (1 + c) / 2 : (1 - c) / 2; return [k / a, (t ? -2 : 2) * k / a, k / a, -2 * c / a, (1 - al) / a]; }; this.f = [bq(1, 420), bq(1, 420), bq(0, 2900), bq(0, 2900)]; }
  run(d, i0) { if (this.next !== i0) this.z = [0, 1].map(() => this.f.map(() => [0, 0])); [d.L, d.R].forEach((x, c) => { for (let i = 0; i < x.length; i++) { let v = x[i]; this.f.forEach((q, k) => { const z = this.z[c][k], y = q[0] * v + z[0]; z[0] = q[1] * v - q[3] * y + z[1]; z[1] = q[2] * v - q[4] * y; v = y; }); x[i] = Math.tanh(v * 2.6) * .55; } }); this.next = i0 + d.L.length; return d; }
}
const FX = { none: '없음', low: '낮게 변조', high: '높게 변조', phone: '전화기 소리' }, PITCH = { low: .76, high: 1.32 };

/* ───────── 타임라인 계산 ───────── */
const clen = c => (c.out - c.in) / c.speed;
function layMain(P) { let t = 0; return P.main.map(c => { const r = { c, t, e: t + clen(c) }; t = r.e; return r; }); }
const mainEnd = P => P.main.reduce((s, c) => s + clen(c), 0);
function total(P) { let m = mainEnd(P); for (const i of P.items) if (!(P.main.length && i.role === 'bgm')) m = Math.max(m, i.t + i.d); return m; }
/* 타임라인 시각의 말소리 세기 (주 트랙과 녹음) */
function voiceLevel(lay, items, t) {
  let v = 0;
  const m = lay.find(x => t >= x.t && t < x.e);
  if (m && !m.c.mute) { const a = A.get(m.c.a); if (a?.rms) v = a.rms[((m.c.in + (t - m.t) * m.c.speed) * PK) | 0] > a.thr ? 1 : 0; }
  if (!v) for (const i of items) if (i.role === 'voice' && t >= i.t && t < i.t + i.d) { const a = A.get(i.a); if (a?.rms && a.rms[((i.in + t - i.t) * PK) | 0] > a.thr) return 1; }
  return v;
}
function audioSegs(P, voiceOnly) {
  const out = [];
  for (const { c, t, e } of layMain(P)) if (!c.mute && A.get(c.a)?.hasA) out.push({ id: c.id, a: A.get(c.a), t, e, in: c.in, sp: c.speed, vol: c.vol, fi: c.fi, fo: c.fo, nr: c.nr, fx: c.fx });
  for (const i of P.items) if (i.a && A.get(i.a)?.hasA && !i.mute && (!voiceOnly || i.role === 'voice')) out.push({ id: i.id, a: A.get(i.a), t: i.t, e: i.t + i.d, in: i.in || 0, sp: 1, vol: i.vol, fi: i.fi || 0, fo: i.fo || 0, duck: i.duck, nr: i.nr, fx: i.fx, loop: i.loop });
  return out;
}
/* 표본 번호 T0부터 n표본을 섞는다. st는 배속 상태를 이어 가는 Map */
async function mix(P, T0, n, st, { voiceOnly = false } = {}) {
  const L = new Float32Array(n), R = new Float32Array(n), lay = layMain(P);
  await Promise.all(audioSegs(P, voiceOnly).map(async s => {
    const S0 = Math.round(s.t * SR), S1 = Math.round(s.e * SR), a = Math.max(T0, S0), b = Math.min(T0 + n, S1);
    if (b <= a || (!voiceOnly && !s.vol)) return;
    let d;
    const fx = voiceOnly ? '' : s.fx, pt = PITCH[fx] || 1;
    if (s.loop && s.a.dur > .5) { d = { L: new Float32Array(b - a), R: new Float32Array(b - a) }; const D = Math.round(s.a.dur * SR); for (let o = 0; o < b - a;) { const q = (a - S0 + o + Math.round(s.in * SR)) % D, m = Math.min(D - q, b - a - o), r = await readAt(s.a, q / SR, m, s.nr); d.L.set(r.L, o); d.R.set(r.R, o); o += m; } }
    else if (Math.abs(s.sp - 1) < 1e-3 && pt === 1) d = await readAt(s.a, s.in + (a - S0) / SR, b - a, s.nr);
    else { const k = [s.id, s.in, s.sp, pt, s.nr].join('/'); let x = st.get(k); if (!x) st.set(k, x = new Stretch(s.a, s.in, s.sp, s.nr, pt)); d = await x.read(a - S0, b - a); }
    if (fx === 'phone') { const k = 'ph' + s.id; let x = st.get(k); if (!x) st.set(k, x = new Phone()); d = x.run({ L: d.L.slice(), R: d.R.slice() }, a); }
    let duck = null;
    if (s.duck && !voiceOnly) { duck = []; for (let q = 0; q <= Math.ceil(n / 960) + 1; q++) { let m = 0; const t = (T0 + q * 960) / SR; for (let w = -.35; w <= .35; w += .05) m += voiceLevel(lay, P.items, t + w); duck.push(1 - .78 * Math.min(1, m / 5)); } }
    const ef = 190, fi = Math.max(ef, s.fi * SR), fo = Math.max(ef, s.fo * SR), o = a - T0, vol = voiceOnly ? 1 : s.vol;
    for (let i = 0; i < b - a; i++) {
      const p = a + i - S0, z = S1 - a - i; let g = vol; if (p < fi) g *= p / fi; if (z < fo) g *= z / fo;
      if (duck) { const q = (o + i) / 960, k = q | 0; g *= duck[k] + (duck[k + 1] - duck[k]) * (q - k); }
      L[o + i] += d.L[i] * g; R[o + i] += d.R[i] * g;
    }
  }));
  if (!voiceOnly) for (const x of [L, R]) for (let i = 0; i < n; i++) { const v = x[i], m = Math.abs(v); if (m > .85) x[i] = Math.sign(v) * (.85 + .15 * Math.tanh((m - .85) / .15)); }
  return { L, R };
}

/* ───────── 프레임 읽기 ───────── */
class Reader {
  constructor(a, src) { this.a = a; this.q = []; this.cur = null; this.last = src; this.it = a.vs.samples(a.off + src); this.done = false; this.pump(); }
  pump() { return this.busy || (this.q.length >= 4 || this.done || this.dead ? Promise.resolve() : (this.busy = this.fill().finally(() => { this.busy = null; }))); }
  async fill() {
    await null;
    try { while (!this.dead && !this.done && this.q.length < 4) { const { value, done } = await this.it.next(); if (done) this.done = true; else if (this.dead) value.close(); else this.q.push(value); } }
    catch (e) { this.done = true; console.warn(e); }
  }
  at(src) { this.last = src; while (this.q.length && this.q[0].timestamp - this.a.off <= src + .001) { this.cur?.close(); this.cur = this.q.shift(); } if (!this.cur && this.q.length) this.cur = this.q.shift(); this.pump(); return this.cur; }
  async exact(src) { for (;;) { this.at(src); if (this.done || (this.q.length && this.cur)) return this.cur; await this.pump(); } }
  close() { this.dead = true; this.cur?.close(); this.q.forEach(s => s.close()); this.q = []; this.cur = null; this.it.return?.().catch(() => { }); }
}
const canv = c => ({ w: c.width, h: c.height, draw: (g, x, y, w, h) => g.drawImage(c, x, y, w, h) });
const samp = s => ({ w: s.displayWidth, h: s.displayHeight, draw: (g, x, y, w, h) => s.draw(g, x, y, w, h) });
class Frames {
  constructor(onStill) { this.r = new Map(); this.still = new Map(); this.onStill = onStill; }
  segs(P, t, ahead = 0) {
    const o = []; let prev = null;
    for (const { c, t: s, e } of layMain(P)) { if (e > t && s <= t + ahead) o.push({ id: c.id, a: A.get(c.a), src: c.in + Math.max(0, t - s) * c.speed, prev: c.tr?.type && prev && s + c.tr.d > t ? prev : null }); prev = c; }
    for (const i of P.items) if (i.kind === 'overlay' && i.t + i.d > t && i.t <= t + ahead) o.push({ id: i.id, a: A.get(i.a), src: (i.in || 0) + Math.max(0, t - i.t) });
    return o.filter(x => x.a?.hasV || x.prev);
  }
  reader(s) { let r = this.r.get(s.id); if (r && (r.a !== s.a || s.src < r.last - .02 || s.src > r.last + 1.5)) { r.close(); r = null; } if (!r) this.r.set(s.id, r = new Reader(s.a, s.src)); return r; }
  prune(keep) { for (const [k, r] of this.r) if (!keep.has(k)) { r.close(); this.r.delete(k); } }
  /* 재생 중: 기다리지 않고 준비된 프레임만 쓴다 */
  play(P, t) { const s = this.segs(P, t, 1.2); for (const x of s) { if (x.a?.hasV) this.reader(x); if (x.prev) this.lastOf(x.prev); } this.prune(new Set(s.map(x => x.id))); }
  /* 내보내기: 정확한 프레임이 나올 때까지 기다린다 */
  async exact(P, t) { const s = this.segs(P, t); this.prune(new Set(s.map(x => x.id))); await Promise.all(s.map(async x => { if (x.prev) await this.lastOf(x.prev); if (x.a?.hasV) await this.reader(x).exact(x.src); })); }
  get(id, a, src, playing) {
    if (!a) return null; if (a.img) return { w: a.w, h: a.h, draw: (g, x, y, w, h) => g.drawImage(a.img, x, y, w, h) };
    if (!a.hasV) return null;
    if (playing) { const c = this.r.get(id)?.at(src); if (c) return samp(c); const s = this.still.get(id); return s?.c ? canv(s.c) : null; }
    const s = this.still.get(id); if (!s || s.want !== src || s.a !== a) this.ask(id, a, src); const n = this.still.get(id); return n?.c && n.a === a ? canv(n.c) : null;
  }
  async ask(id, a, src) {
    let s = this.still.get(id); if (!s || s.a !== a) { s = { a }; this.still.set(id, s); } s.want = src; if (s.busy) return; s.busy = true;
    try { while (s.got !== s.want) { const w = s.want, f = await a.vs.getSample(a.off + clamp(w, 0, Math.max(0, a.dur - .001))); if (f) { const k = Math.min(1, 1440 / Math.max(f.displayWidth, f.displayHeight)), c = mkCanvas(f.displayWidth * k, f.displayHeight * k); f.draw(c.getContext('2d'), 0, 0, c.width, c.height); f.close(); s.c = c; } s.got = w; this.onStill?.(); } } catch (e) { console.warn(e); s.got = s.want; }
    s.busy = false; if (this.still.size > 60) this.still.delete(this.still.keys().next().value);
  }
  lastKey(c) { return '#' + c.a + c.out.toFixed(3); }
  async lastOf(c) { const a = A.get(c.a), k = this.lastKey(c); if (!a?.hasV) return; let s = this.still.get(k); if (!s) { this.ask(k, a, Math.max(c.in, c.out - .04)); s = this.still.get(k); } while (s.busy) await sleep(5); }
  last(c) { const a = A.get(c.a); if (a?.img) return this.get('', a); const s = this.still.get(this.lastKey(c)); if (s?.c) return canv(s.c); this.lastOf(c); return null; }
  close() { this.prune(new Set()); this.still.clear(); }
}

/* ───────── 가림막(모자이크) ─────────
   원본 영상의 시각과 좌표에 붙여 두므로, 영상을 자르거나 옮기거나 확대해도 가린 곳이 그대로 따라간다. */
const MASKS = { mosaic: '모자이크', blur: '흐리게', black: '검게 가리기' };
function maskAt(m, s) { const k = m.kf; if (s <= k[0].s) return k[0]; const e = k.at(-1); if (s >= e.s) return e; let lo = 0, hi = k.length - 1; while (hi - lo > 1) { const q = lo + hi >> 1; k[q].s <= s ? lo = q : hi = q; } const a = k[lo], b = k[hi], u = (s - a.s) / (b.s - a.s || 1), z = n => a[n] + (b[n] - a[n]) * u; return { x: z('x'), y: z('y'), w: z('w'), h: z('h') }; }
function maskFrame(f, P, aid, src, slot, maxW) {
  if (!f || !P.masks?.length) return f; const ms = P.masks.filter(m => m.a === aid && src >= m.s - (m.hard ? .002 : .05) && src < m.e + (m.hard ? 0 : .05)); if (!ms.length) return f;
  const c = maskFrame[slot] ||= mkCanvas(1, 1), k = Math.min(1, Math.max(640, maxW) / f.w), W = Math.round(f.w * k), H = Math.round(f.h * k), t = maskFrame.t ||= mkCanvas(1, 1), tg = t.getContext('2d'); c.width = W; c.height = H; const g = c.getContext('2d'); f.draw(g, 0, 0, W, H);
  for (const m of ms) {
    const r = maskAt(m, src), w = Math.max(4, r.w * W), h = Math.max(4, r.h * H), x = W * (.5 + r.x) - w / 2, y = H * (.5 + r.y) - h / 2;
    g.save(); g.beginPath(); if (m.round) g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); else g.rect(x, y, w, h); g.clip();
    if (m.mode === 'black') { g.fillStyle = '#000'; g.fillRect(x, y, w, h); }
    else { const n = m.amt || 8, q = Math.max(w, h) / n; t.width = Math.max(1, Math.round(w / q)); t.height = Math.max(1, Math.round(h / q)); tg.imageSmoothingQuality = 'high'; const hw = mkCanvas(Math.max(1, t.width * 4), Math.max(1, t.height * 4)); hw.getContext('2d').drawImage(c, x, y, w, h, 0, 0, hw.width, hw.height); tg.drawImage(hw, 0, 0, t.width, t.height); g.imageSmoothingEnabled = m.mode === 'blur'; g.imageSmoothingQuality = 'high'; g.drawImage(t, x, y, w, h); }
    g.restore();
  }
  return canv(c);
}

/* ───────── 화면 합성 ───────── */
const LOOKS = { none: ['원본', ''], clear: ['선명하게', 'contrast(1.12) saturate(1.18)'], warm: ['따뜻하게', 'sepia(.22) saturate(1.2)'], cool: ['차갑게', 'hue-rotate(-10deg) saturate(.92) brightness(1.03)'], film: ['영화처럼', 'contrast(1.16) saturate(.82) brightness(.95)'], old: ['빈티지', 'sepia(.5) contrast(.94)'], bw: ['흑백', 'grayscale(1) contrast(1.08)'] };
const TRANS = { none: '없음', fade: '디졸브', flash: '빛 번쩍', black: '검은 화면', slide: '밀어내기', zoom: '확대', wipe: '닦아내기' };
const FONTS = { 'Noto Sans KR': ['본고딕 굵게', 900], 'Black Han Sans': ['검은고딕', 400], 'Do Hyeon': ['도현', 400], 'Jua': ['주아', 400], 'Gugi': ['구기', 400], 'Gowun Dodum': ['고운돋움', 400], 'Nanum Myeongjo': ['나눔명조', 800], 'Nanum Pen Script': ['손글씨', 400], 'Malgun Gothic': ['맑은 고딕', 700] };
const ANIMS = { none: '없음', pop: '톡 튀기', fade: '서서히', up: '올라오기', type: '타자 치기' };
const BASE = { font: 'Noto Sans KR', size: 72, color: '#ffffff', hl: '#ffd84d', stroke: '#101010', sw: 14, box: '', boxA: .7, rad: 18, sh: .5, anim: 'none', x: .5, y: .76 };
const STYLES = {
  basic: ['기본', {}],
  blue: ['파란 테두리', { stroke: '#1556e0', sw: 20, hl: '#9fe0ff' }],
  dim: ['반투명 상자', { size: 60, stroke: '', sw: 0, box: '#000000', boxA: .62, sh: 0 }],
  yellow: ['노란 강조', { font: 'Black Han Sans', size: 84, color: '#ffe14a', hl: '#ffffff', stroke: '#141414', sw: 18 }],
  white: ['흰 상자', { size: 60, color: '#151515', hl: '#d3222a', stroke: '', sw: 0, box: '#ffffff', boxA: 1, sh: 0 }],
  fun: ['예능', { font: 'Jua', size: 86, color: '#ffffff', stroke: '#e5386d', sw: 22, hl: '#fff06a' }],
  news: ['뉴스', { size: 56, stroke: '', sw: 0, box: '#123a7c', boxA: .95, rad: 0, sh: 0, hl: '#ffd84d' }],
  calm: ['명조', { font: 'Nanum Myeongjo', size: 62, stroke: '', sw: 0, sh: .9 }],
};
const fontOf = (st, px) => `${(FONTS[st.font] || [0, 700])[1]} ${px}px "${st.font}","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif`;
const fontSeen = new Map();
async function needFonts(P) {
  const want = new Map(), add = (st, s) => want.set(st.font, (want.get(st.font) || '') + s);
  for (const i of P.items) if (i.kind === 'cap') add(P.cap, i.text); else if (i.kind === 'text') add(i.st, i.text);
  const jobs = [];
  for (const [f, s] of want) { let seen = fontSeen.get(f); if (!seen) fontSeen.set(f, seen = new Set()); const n = [...new Set(s)].filter(c => !seen.has(c)); if (n.length) { n.forEach(c => seen.add(c)); jobs.push(document.fonts.load(`${(FONTS[f] || [0, 400])[1]} 40px "${f}"`, n.join('')).catch(() => n.forEach(c => seen.delete(c)))); } }
  if (jobs.length) { await Promise.race([Promise.all(jobs), sleep(8000)]); return true; }
  return false;
}
/* *별표*로 감싼 낱말은 강조색으로 그린다. 폭을 넘으면 낱말 단위로 줄을 바꾼다. */
function layText(g, text, st, W, H, act = -1) {
  let wi = -1;
  const u = Math.min(W, H) / 1080, px = st.size * u, max = W * .9, lines = [];
  g.font = fontOf(st, px); let hl = false;
  for (const raw of text.split('\n')) {
    let line = [], w = 0;
    for (const tok of raw.split(/(\s+)/)) {
      if (tok.trim()) wi++; const on = wi === act && tok.trim(); const parts = []; let buf = ''; for (const ch of tok) { if (ch === '*') { if (buf) parts.push([buf, hl || on]); buf = ''; hl = !hl; } else buf += ch; } if (buf) parts.push([buf, hl || on]);
      const pw = parts.map(p => g.measureText(p[0]).width), tw = pw.reduce((a, b) => a + b, 0);
      if (w + tw > max && line.length && tok.trim()) { lines.push(line); line = []; w = 0; }
      if (!line.length && !tok.trim()) continue;
      parts.forEach((p, i) => { line.push({ s: p[0], hl: p[1], w: pw[i] }); w += pw[i]; });
    }
    lines.push(line);
  }
  for (const l of lines) { while (l.length && !l.at(-1).s.trim()) l.pop(); l.w = l.reduce((a, b) => a + b.w, 0); }
  return { lines, px, u, lh: px * 1.28, w: Math.max(...lines.map(l => l.w)), h: lines.length * px * 1.28 };
}
/* 지금 말하는 낱말의 순번. 인식한 낱말 시각이 있으면 쓰고, 글을 고쳤으면 글자 수로 나눈다. */
function wordNow(it, lt) { const w = it.text.split(/\s+/).filter(Boolean); if (it.w?.length === w.length) { let k = 0; it.w.forEach((o, i) => { if (lt >= o - .03) k = i; }); return k; } const n = w.reduce((a, b) => a + b.length, 0); let u = lt / it.d * n; for (let i = 0; i < w.length; i++) { u -= w[i].length; if (u < 0) return i; } return w.length - 1; }
function drawText(g, W, H, it, st, lt, hits, real = lt) {
  if (!it.text.trim()) return;
  if (lt < 0) st = { ...st, anim: 'none' }; // 멈춘 화면에서는 다 나타난 모습으로 보인다
  const m = layText(g, it.text, st, W, H, st.kara && it.kind === 'cap' ? wordNow(it, real) : -1), pad = st.box ? m.px * .34 : m.px * .1, bw = m.w + pad * 2.4, bh = m.h + pad * 1.1, cx = st.x * W, cy = st.y * H;
  hits?.push({ id: it.id, kind: it.kind, cx, cy, w: bw, h: bh, rot: st.rot || 0 });
  g.save(); g.translate(cx, cy); if (st.rot) g.rotate(st.rot * Math.PI / 180);
  const p = clamp(lt / .2, 0, 1); let chars = 1e9;
  if (st.anim === 'pop') { const k = p < .6 ? .7 + .4 * p / .6 : 1.1 - .1 * (p - .6) / .4; g.scale(k, k); }
  if (st.anim === 'fade') g.globalAlpha = Math.min(1, lt / .3, Math.max(0, (it.d - lt) / .2));
  if (st.anim === 'up') { const e = 1 - (1 - p) ** 3; g.globalAlpha = e; g.translate(0, (1 - e) * m.px * .8); }
  if (st.anim === 'type') chars = Math.ceil(lt * 18);
  if (st.box) { g.save(); g.globalAlpha *= st.boxA; g.fillStyle = st.box; g.beginPath(); if (st.wide) { const top = cy < H * .3; g.rect(-cx, top ? -cy : -bh / 2, W, top ? cy + bh / 2 + m.px * .15 : bh); } else g.roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(st.rad * m.u, bh / 2)); g.fill(); g.restore(); }
  g.font = fontOf(st, m.px); g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  for (const pass of [0, 1]) {
    let left = chars;
    if (!pass && !(st.stroke && st.sw) && !st.sh) continue;
    if (!pass && st.sh) { g.shadowColor = `rgba(0,0,0,${st.sh})`; g.shadowBlur = m.px * .12; g.shadowOffsetY = m.px * .05; } else g.shadowColor = 'transparent';
    m.lines.forEach((l, i) => {
      let x = -l.w / 2; const y = -m.h / 2 + (i + .5) * m.lh + m.px * .04;
      for (const r of l) {
        const s = r.s.slice(0, Math.max(0, left)); left -= r.s.length;
        if (!pass && st.stroke && st.sw) { g.strokeStyle = st.stroke; g.lineWidth = st.sw * m.u; g.strokeText(s, x, y); }
        else { g.fillStyle = r.hl ? st.hl : st.color; g.fillText(s, x, y); }
        x += r.w;
      }
    });
  }
  g.restore();
}
function putFrame(g, W, H, f, c, prog, hits) {
  if (!f) return;
  const fl = [c.br !== 1 && `brightness(${c.br})`, c.ct !== 1 && `contrast(${c.ct})`, c.sat !== 1 && `saturate(${c.sat})`, LOOKS[c.look]?.[1]].filter(Boolean).join(' ') || 'none';
  const q = c.rot % 180 ? [H, W] : [W, H];
  if (c.fit === 'blur') { const k = 24, b = putFrame.b ||= mkCanvas(1, 1); b.width = W / k; b.height = H / k; const bg = b.getContext('2d'), s = Math.max(b.width / f.w, b.height / f.h) * 1.15; bg.filter = 'blur(2px)'; f.draw(bg, (b.width - f.w * s) / 2, (b.height - f.h * s) / 2, f.w * s, f.h * s); bg.filter = 'none'; bg.fillStyle = 'rgba(0,0,0,.3)'; bg.fillRect(0, 0, b.width, b.height); g.save(); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, W, H); g.restore(); }
  let s = (c.fit === 'cover' ? Math.max : Math.min)(q[0] / f.w, q[1] / f.h) * c.scale;
  if (c.zoom === 'in') s *= 1 + .14 * prog; if (c.zoom === 'out') s *= 1.14 - .14 * prog;
  const w = f.w * s, h = f.h * s, cx = W * (.5 + c.x), cy = H * (.5 + c.y);
  hits?.push({ id: c.id, kind: 'main', cx, cy, w, h, rot: +c.rot, flip: c.flip });
  g.save(); g.filter = fl; g.translate(cx, cy); g.rotate(c.rot * Math.PI / 180); if (c.flip) g.scale(-1, 1); f.draw(g, -w / 2, -h / 2, w, h); g.restore();
}
function compose(g, W, H, t, P, F, playing, hits) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none'; g.fillStyle = P.bg || '#000'; g.fillRect(0, 0, W, H);
  const lay = layMain(P), i = lay.findIndex(x => t >= x.t && t < x.e);
  if (i >= 0) {
    const { c, t: s, e } = lay[i], a = A.get(c.a), src = c.in + (t - s) * c.speed, f = maskFrame(F.get(c.id, a, src, playing), P, c.a, src, 'm', Math.max(W, H) * Math.max(1, c.scale)), prog = (t - s) / (e - s);
    const cur = () => putFrame(g, W, H, f, c, prog, hits), pv = i ? lay[i - 1].c : null, ty = c.tr?.type;
    if (ty && ty !== 'none' && pv && t - s < c.tr.d) {
      const p = (t - s) / c.tr.d, l = maskFrame(F.last(pv), P, pv.a, pv.out - .04, 'o', Math.max(W, H)), old = () => putFrame(g, W, H, l, pv, 1), ez = 1 - (1 - p) ** 3, veil = (col, al) => { g.globalAlpha = clamp(al, 0, 1); g.fillStyle = col; g.fillRect(0, 0, W, H); g.globalAlpha = 1; };
      const fadeOld = (al, k = 1) => { const b = compose.b ||= mkCanvas(1, 1); if (b.width !== W || b.height !== H) { b.width = W; b.height = H; } const bg = b.getContext('2d'); bg.fillStyle = P.bg || '#000'; bg.fillRect(0, 0, W, H); putFrame(bg, W, H, l, pv, 1); g.globalAlpha = al; g.drawImage(b, W * (1 - k) / 2, H * (1 - k) / 2, W * k, H * k); g.globalAlpha = 1; };
      if (ty === 'fade') { cur(); fadeOld(1 - p); }
      if (ty === 'flash') { if (p < .25) old(); else cur(); veil('#fffdf2', p < .25 ? p * 4 : (1 - p) ** 1.5 * 1.5); }
      if (ty === 'black') { if (p < .5) { old(); veil('#000', p * 2); } else { cur(); veil('#000', 2 - p * 2); } }
      if (ty === 'zoom') { cur(); fadeOld(1 - ez, 1 + p * .7); }
      if (ty === 'slide') { g.save(); g.translate(W * (1 - ez), 0); g.beginPath(); g.rect(0, 0, W, H); g.clip(); cur(); g.restore(); g.save(); g.translate(-W * ez, 0); g.beginPath(); g.rect(0, 0, W, H); g.clip(); old(); g.restore(); }
      if (ty === 'wipe') { old(); g.save(); g.beginPath(); g.rect(0, 0, W * ez, H); g.clip(); g.fillStyle = P.bg || '#000'; g.fillRect(0, 0, W, H); cur(); g.restore(); }
    } else cur();
  }
  for (const it of P.items) if (it.kind === 'overlay' && t >= it.t && t < it.t + it.d) {
    const os = (it.in || 0) + t - it.t, f = maskFrame(F.get(it.id, A.get(it.a), os, playing), P, it.a, os, 'v', W); if (!f) continue;
    const w = W * it.scale, h = w * f.h / f.w, cx = W * it.x, cy = H * it.y, lt = playing ? t - it.t : 1; let k = 1, al = it.op;
    if (it.anim === 'pop') { const p = clamp(lt / .22, 0, 1); k = p < .6 ? .5 + .6 * p / .6 : 1.1 - .1 * (p - .6) / .4; } if (it.anim === 'fade') al *= playing ? Math.min(1, lt / .3, Math.max(0, (it.d - lt) / .2)) : 1;
    hits?.push({ id: it.id, kind: 'overlay', cx, cy, w, h, rot: it.rot });
    g.save(); g.globalAlpha = al; g.translate(cx, cy); g.rotate(it.rot * Math.PI / 180); g.scale(k, k); if (it.rad) { g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * it.rad / 2); g.clip(); } f.draw(g, -w / 2, -h / 2, w, h); g.restore();
  }
  for (const kind of ['text', 'cap']) for (const it of P.items) if (it.kind === kind && t >= it.t && t < it.t + it.d) drawText(g, W, H, it, kind === 'cap' ? P.cap : it.st, playing ? t - it.t : -1, hits, t - it.t);
  if (P.bar?.on) { const h = H * (P.bar.h || .008), y = P.bar.pos === 'top' ? 0 : H - h; g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(0, y, W, h); g.fillStyle = P.bar.color; g.fillRect(0, y, W * clamp(t / (total(P) || 1), 0, 1), h); }
}

/* ───────── 내보내기 ───────── */
async function exportVideo(P, { short, fps, q, writable, from = 0, to }, onProg, ctl) {
  const k = short / Math.min(P.w, P.h), W = Math.round(P.w * k / 2) * 2, H = Math.round(P.h * k / 2) * 2, dur = (to ?? total(P)) - from;
  const bitrate = Math.round(W * H * fps * q), sizes = { width: W, height: H, bitrate };
  const vc = await MB.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], sizes), ac = await MB.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: SR, bitrate: 192000 });
  if (!vc) throw new Error('이 PC의 브라우저가 이 해상도의 영상을 만들지 못합니다. 해상도를 낮춰 주세요.');
  const target = writable ? new MB.StreamTarget(writable, { chunked: true }) : new MB.BufferTarget();
  const out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: writable ? false : 'in-memory' }), target }), cv = mkCanvas(W, H), g = cv.getContext('2d', { alpha: false });
  const vs = new MB.CanvasSource(cv, { codec: vc, bitrate, keyFrameInterval: 2 }), as = ac && new MB.AudioSampleSource({ codec: ac, bitrate: 192000 });
  out.addVideoTrack(vs, { frameRate: fps }); if (as) out.addAudioTrack(as);
  const F = new Frames(), st = new Map(), N = Math.max(1, Math.round(dur * fps)), AN = Math.round(N / fps * SR), A0 = Math.round(from * SR); let ai = 0;
  try {
    await needFonts(P); await out.start(); const t0 = performance.now(); let last = 0;
    for (let i = 0; i < N; i++) {
      if (ctl.cancel) throw new Error('취소');
      const t = from + i / fps + 1e-5;
      while (as && ai < AN && ai / SR <= i / fps + .5) { const n = Math.min(SR / 2, AN - ai), m = await mix(P, A0 + ai, n, st), d = new Float32Array(n * 2); d.set(m.L); d.set(m.R, n); const s = new MB.AudioSample({ data: d, format: 'f32-planar', numberOfChannels: 2, sampleRate: SR, timestamp: ai / SR }); await as.add(s); s.close(); ai += n; }
      await F.exact(P, t); compose(g, W, H, t, P, F, true); await vs.add(i / fps, 1 / fps);
      if (performance.now() - last > 120) { last = performance.now(); onProg((i + 1) / N, (last - t0) / (i + 1) * (N - i - 1) / 1000); await sleep(0); }
    }
    await out.finalize(); onProg(1, 0);
  } catch (e) { await out.cancel().catch(() => { }); throw e; } finally { F.close(); }
  return { blob: writable ? null : new Blob([target.buffer], { type: 'video/mp4' }), vc, ac, W, H };
}
