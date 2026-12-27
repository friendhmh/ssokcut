/* 편집기 본체: 상태, 되돌리기, 타임라인, 화면 조작 */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const RATIOS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350] };
const newP = () => ({ v: 2, id: uid(), masks: [], bar: { on: false, color: '#ff6a4d', pos: 'bottom' }, name: '새 영상', w: 1080, h: 1920, bg: '#000000', main: [], items: [], cap: { ...BASE, ...STYLES.basic[1] }, capKey: 'basic' });
const fixP = p => { const n = newP(); for (const k of ['id', 'masks', 'bar']) p[k] ??= n[k]; for (const c of p.main) { c.nr ??= false; c.fx ??= 'none'; } for (const i of p.items) if (i.kind === 'audio') { i.nr ??= false; i.fx ??= 'none'; i.loop ??= false; } return p; };
let P = newP(), T = 0, sel = new Set(), pps = 60, tab = 'media', range = [null, null], marks = null, bin = [];
const undo = [], redo = []; let lastTag = '', lastAt = 0;
const fmt = (t, f = 1) => { t = Math.max(0, t); const m = t / 60 | 0, s = t - m * 60; return (m >= 60 ? (m / 60 | 0) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + (f ? s.toFixed(f).padStart(3 + f, '0') : String(s | 0).padStart(2, '0')); };
const find = id => P.main.find(c => c.id === id) || P.items.find(i => i.id === id) || P.masks.find(m => m.id === id);
const caps = () => P.items.filter(i => i.kind === 'cap').sort((a, b) => a.t - b.t);
const toast = (m, bad, un) => { const e = $('#toast'); e.textContent = m; if (un) { const b = document.createElement('button'), n = undo.length; b.textContent = '되돌리기'; b.onclick = () => { e.className = ''; if (undo.length === n) hist(undo, redo); }; e.append(b); } e.className = bad ? 'on bad' : 'on'; clearTimeout(toast.h); toast.h = setTimeout(() => e.className = '', bad ? 7000 : un ? 5000 : 3200); };

/* ───────── 변경과 되돌리기 ───────── */
function edit(fn, tag = '') {
  const snap = JSON.stringify(P), now = performance.now();
  const e0 = bodyEnd(P), h0 = holdLen(P); fn(P); settle(P, e0, h0); const same = tag && tag === lastTag && now - lastAt < 900;
  if (JSON.stringify(P) === snap) return;
  if (!same) { undo.push(snap); if (undo.length > 150) undo.shift(); }
  redo.length = 0; lastTag = tag; lastAt = now; changed(tag);
}
function hist(from, to) { if (!from.length) return; to.push(JSON.stringify(P)); P = JSON.parse(from.pop()); lastTag = ''; for (const id of [...sel]) if (!find(id)) sel.delete(id); changed(); syncTop(); }
function changed(tag = '') {
  marks = null; T = clamp(T, 0, total(P)); save(); needFonts(P).then(y => y && redraw());
  if (playing) replay(); redraw(); panels(tag);
}
/* 주 트랙이 바뀌어도 자막과 효과음이 원래 장면을 따라가게 한다 */
function ripple(P, fn) {
  const at = t => { for (const { c, t: s, e } of layMain(P)) if (t >= s - 1e-6 && t < e) return { root: c.root, src: c.in + (t - s) * c.speed }; return null; };
  const anc = P.items.filter(i => i.role !== 'bgm').map(i => ({ i, a: at(i.t), b: i.kind === 'cap' ? at(i.t + i.d - 1e-4) : null }));
  fn(P); const lay = layMain(P), roots = new Map(); for (const x of lay) (roots.get(x.c.root) || roots.set(x.c.root, []).get(x.c.root)).push(x);
  for (const v of roots.values()) v.sort((a, b) => a.c.in - b.c.in);
  const map = (x, end) => { const l = roots.get(x.root); if (!l) return null; for (const m of l) if (x.src >= m.c.in - 1e-6 && x.src < m.c.out) return m.t + (x.src - m.c.in) / m.c.speed; if (end) { const m = l.filter(m => m.c.out <= x.src + 1e-6).at(-1); return m ? m.e : null; } const m = l.find(m => m.c.in > x.src); return m ? m.t : null; };
  const dead = new Set();
  for (const { i, a, b } of anc) {
    if (!a) continue; const s = map(a);
    if (i.kind !== 'cap') { if (s !== null) i.t = s; else if (i.deco && !i.full) dead.add(i); else { const l = roots.get(a.root); if (l) i.t = l.at(-1).e; } continue; }
    if (s === null) { dead.add(i); continue; }
    if (b) { const e = map(b, true); if (e !== null && e - s < .06 && e >= s - 1e-6) dead.add(i); else if (e !== null && e < s) { if (!roots.has(b.root) || a.root === b.root) dead.add(i); else i.t = s; } else { i.t = s; if (e !== null && e - s < i.d * 4 + 1) i.d = e - s; } } else i.t = s;
  }
  P.items = P.items.filter(i => !dead.has(i));
}
const pieceOf = (c, a, b) => ({ ...c, id: uid(), in: a, out: b, fi: a > c.in + 1e-6 ? 0 : c.fi, fo: b < c.out - 1e-6 ? 0 : c.fo, tr: a > c.in + 1e-6 ? { type: 'none', d: .5 } : c.tr, ...(c.hs && a > c.in + 1e-6 ? { hs: false } : {}) });
function cutRanges(P, rs) {
  rs = rs.filter(r => r[1] - r[0] > .01).sort((a, b) => a[0] - b[0]); if (!rs.length) return;
  ripple(P, P => {
    const out = [];
    for (const { c, t, e } of layMain(P)) {
      let s = t, hit = false; const keep = [];
      for (const [a, b] of rs) if (b > t && a < e) { hit = true; if (a - s > .03) keep.push([s, a]); s = Math.max(s, b); }
      if (!hit) { out.push(c); continue; } if (e - s > .03) keep.push([s, e]);
      for (const [a, b] of keep) out.push(pieceOf(c, c.in + (a - t) * c.speed, c.in + (b - t) * c.speed));
    }
    P.main = out;
  });
}
function mkClip(a, d) { const id = uid(); return { id, root: id, a: a.id, in: 0, out: a.kind === 'image' ? d || 3 : a.dur, speed: 1, vol: 1, mute: false, fi: 0, fo: 0, scale: 1, x: 0, y: 0, rot: 0, flip: false, fit: 'contain', br: 1, ct: 1, sat: 1, look: 'none', zoom: 'none', nr: false, fx: 'none', tr: { type: 'none', d: .5 } }; }
function addMain(a, at) {
  edit(P => { if (!P.main.length && a.w) { const [w, h] = a.w > a.h * 1.1 ? RATIOS['16:9'] : a.h > a.w * 1.1 ? RATIOS['9:16'] : RATIOS['1:1']; if (!P.items.length) { P.w = w; P.h = h; P.cap.y = h > w ? .74 : .87; dressMine(P); } } const c = mkClip(a), n = at ?? P.main.length; if (n < P.main.length) ripple(P, P => P.main.splice(n, 0, c)); else P.main.push(c); sel = new Set([c.id]); });
  syncTop(); fitOnce();
}
function addOverlay(a, t = T) { edit(P => { const i = { id: uid(), kind: 'overlay', a: a.id, t, d: a.kind === 'image' ? 3 : a.dur, in: 0, vol: a.hasA ? 1 : 0, scale: a.h > a.w ? .4 : .6, x: .5, y: .32, rot: 0, op: 1, rad: .06, anim: 'pop' }; P.items.push(i); sel = new Set([i.id]); }); }
function addAudio(a, role, t = T) { edit(P => { const e = total(P), i = { id: uid(), kind: 'audio', role, a: a.id, t, d: a.dur, in: 0, vol: role === 'bgm' ? .35 : role === 'sfx' ? .7 : 1, fi: role === 'bgm' ? .5 : 0, fo: role === 'bgm' ? 1.5 : 0, duck: role === 'bgm', nr: false, fx: 'none', loop: role === 'bgm' }; if (role === 'bgm' && t < e) i.d = e - t; P.items.push(i); sel = new Set([i.id]); }); }
function addText(key, text, x = {}) { edit(P => { const i = { id: uid(), kind: 'text', t: T, d: 3, text, st: { ...BASE, ...STYLES[key][1], anim: 'pop', y: .3, ...x } }; P.items.push(i); sel = new Set([i.id]); }); setTimeout(() => $('#insp textarea')?.focus(), 30); }

/* ───────── 자르기 ───────── */
const clipAt = t => layMain(P).find(x => t > x.t + .02 && t < x.e - .02);
function split() {
  const its = [...sel].map(find).filter(i => i?.kind && T > i.t + .05 && T < i.t + i.d - .05);
  if (its.length) return edit(P => { for (const s of its) { const i = P.items.find(x => x.id === s.id), k = T - i.t, n = JSON.parse(JSON.stringify(i)); n.id = uid(); n.t = T; n.d = i.d - k; if (n.in !== undefined) n.in += k; i.d = k; if ('fo' in i) { i.fo = 0; n.fi = 0; } if (i.kind === 'cap') { const c = splitText(i.text, k / (k + n.d)); i.text = c[0]; n.text = c[1] || c[0]; } P.items.push(n); } });
  const x = clipAt(T); if (!x) return toast('재생 막대를 컷할 위치에 놓아 주세요.');
  edit(P => { const n = P.main.findIndex(c => c.id === x.c.id), c = P.main[n], s = c.in + (T - x.t) * c.speed, a = pieceOf(c, c.in, s), b = pieceOf(c, s, c.out); a.id = c.id; P.main.splice(n, 1, a, b); sel.clear(); }); panels(); toast('컷했습니다. 다시 붙이려면 컷 표시를 누르세요.');
}
function splitText(s, k) { const w = s.split(' '); if (w.length < 2) return [s, '']; let best = 1, d = 9; for (let i = 1; i < w.length; i++) { const r = Math.abs(w.slice(0, i).join(' ').length / s.length - k); if (r < d) { d = r; best = i; } } return [w.slice(0, best).join(' '), w.slice(best).join(' ')]; }
function del() {
  if (range[0] !== null && range[1] !== null && !sel.size) { const r = [...range]; range = [null, null]; edit(P => cutRanges(P, [r])); return seek(r[0]); }
  if (!sel.size) return toast('버릴 조각을 먼저 눌러 주세요.');
  const ids = new Set(sel); sel.clear();
  edit(P => { P.items = P.items.filter(i => !ids.has(i.id)); P.masks = P.masks.filter(m => !ids.has(m.id)); if (P.main.some(c => ids.has(c.id))) ripple(P, P => P.main = P.main.filter(c => !ids.has(c.id))); });
}
/* 미디어 목록에서 빼기: 그 파일로 만든 조각도 함께 뺀다. 원본 파일은 건드리지 않고, P.out에 적어 두므로 되돌리기로 다시 나온다 */
const inBin = () => P.out?.length ? bin.filter(id => !P.out.includes(id)) : bin;
function binOut(id) {
  if (job.on) return toast('지금 하는 작업이 끝난 뒤에 빼 주세요.'); pause(); const n = P.main.filter(c => c.a === id).length + P.items.filter(i => i.a === id).length, nm = A.get(id)?.name || missing.get(id) || '파일';
  edit(P => { (P.out ||= []).push(id); P.items = P.items.filter(i => i.a !== id); if (P.th?.c?.a === id) delete P.th; if (P.main.some(c => c.a === id)) ripple(P, P => P.main = P.main.filter(c => c.a !== id)); });
  for (const x of [...sel]) if (!find(x)) sel.delete(x); panels(); inboxUI(); toast(`"${nm.length > 24 ? nm.slice(0, 24) + '…' : nm}" 뺐습니다.${n ? ` 타임라인에 있던 조각 ${n}개도 뺐습니다.` : ''}`, false, true);
}
let clip = [];
/* 영상 조각을 복사할 때는 그 위의 자막도 함께 담는다 */
function copy() { const lay = layMain(P); clip = [...sel].map(find).filter(x => x && x.kind !== 'mask').map(x => { const o = JSON.parse(JSON.stringify(x)), l = !x.kind && lay.find(q => q.c.id === x.id); if (l) o.with = caps().filter(c => c.t >= l.t - .05 && c.t < l.e - .05).map(c => ({ ...JSON.parse(JSON.stringify(c)), t: Math.max(0, c.t - l.t), d: Math.min(c.d, l.e - c.t) })); return o; }); if (clip.length) toast(`${clip.length}개를 복사했습니다.`); }
/* 재생 막대 자리에 그대로 끼워 넣는다. 조각 가운데면 그 자리를 컷하고 넣는다. end면 고른 조각 바로 뒤 */
function paste(end) {
  if (!clip.length) return; const its = clip.filter(c => c.kind), ms = clip.filter(c => !c.kind), t0 = Math.min(...its.map(i => i.t)); let at = null;
  edit(P => {
    const n = []; for (const i of its) { const { hold, hn, dg, cv, ...o } = JSON.parse(JSON.stringify(i)), q = { ...o, id: uid(), t: T + i.t - t0 }; P.items.push(q); n.push(q.id); }
    if (ms.length) {
      const add = ms.map(c => { const { with: w, ...q } = JSON.parse(JSON.stringify(c)); q.id = q.root = uid(); for (const k of ['hold', 'intro', 'cover', 'dk', 'hs']) delete q[k]; return [q, w || []]; }), lay = layMain(P), x = end === true ? null : lay.find(x => T > x.t + .1 && T < x.e - .1); let k = end === true ? lay.findIndex(x => x.c.id === ms.at(-1).id) + 1 : lay.findIndex(x => T < (x.t + x.e) / 2); if (k < 0) k = lay.length;
      ripple(P, P => { if (x) { k = P.main.findIndex(c => c.id === x.c.id); const c = P.main[k], s = c.in + (T - x.t) * c.speed, a = pieceOf(c, c.in, s), b = pieceOf(c, s, c.out); a.id = c.id; P.main.splice(k++, 1, a, b); } P.main.splice(k, 0, ...add.map(a => a[0])); });
      const now = layMain(P); for (const [q, w] of add) { const l = now.find(x => x.c.id === q.id); at ??= l.t; n.push(q.id); for (const c of w) P.items.push({ ...c, id: uid(), t: l.t + c.t }); }
    } sel = new Set(n);
  }); if (at !== null) seek(at);
}
const dupSel = () => { copy(); paste(true); };
/* 조용한 구간 찾기 */
function silences({ db = 0, min = .5, pad = .12 } = {}) {
  const out = [], k = 10 ** (db / 20);
  for (const { c, t, e } of layMain(P)) {
    const a = A.get(c.a); if (!a?.rms || c.mute) continue; let s = -1; const i0 = Math.floor(c.in * PK), i1 = Math.min(a.rms.length, Math.ceil(c.out * PK)), T0 = x => clamp(t + (x / PK - c.in) / c.speed, t, e);
    for (let i = i0; i <= i1; i++) {
      const q = i < i1 && a.rms[i] < a.thr * k;
      if (q && s < 0) s = i;
      if (!q && s >= 0) { let j = i; if (i < i1) { let on = 0; for (let z = i; z < i + 5; z++) if (a.rms[z] >= a.thr * k) on++; if (on < 3) continue; } const x = T0(s) + (s > i0 ? pad : 0), y = T0(j) - (j < i1 ? pad : 0); if ((j - s) / PK / c.speed >= min && y - x > .08) out.push([x, y]); s = -1; }
    }
  }
  return out;
}
/* 말소리 구간 (자막 인식용): 녹음 음성도 포함 */
function talkRanges() {
  const lay = layMain(P), end = total(P), out = []; let s = -1, q = 0;
  const vs = P.items.filter(i => i.role === 'voice');
  for (let t = 0; t <= end + .02; t += .02) { const v = t < end && voiceLevel(lay, vs, t); if (v) { if (s < 0) s = t; q = 0; } else if (s >= 0 && (q += .02) > .45) { if (t - q - s > .12) out.push([Math.max(0, s - .2), Math.min(end, t - q + .25)]); s = -1; q = 0; } }
  if (s >= 0) out.push([Math.max(0, s - .2), end]);
  return out.reduce((o, r) => { const l = o.at(-1); if (l && r[0] <= l[1]) l[1] = r[1]; else o.push(r); return o; }, []);
}

/* ───────── 재생 ───────── */
let AC, playing = 0, t0 = 0, base = 0, nodes = new Set(), master, dirty = true, hits = [];
/* 가림막이 타임라인에서 차지하는 자리: 같은 원본의 같은 시각이 나오는 모든 클립 */
function maskSpans(m) { const o = []; for (const { c, t, e } of layMain(P)) if (c.a === m.a) { const a = Math.max(m.s, c.in), b = Math.min(m.e, c.out); if (b > a) o.push({ m, c, t: t + (a - c.in) / c.speed, e: t + (b - c.in) / c.speed }); } return o; }
function addMask(mode = 'mosaic') {
  const x = layMain(P).find(x => T >= x.t && T < x.e); if (!x) return toast('가릴 장면에 재생 막대를 놓아 주세요.'); const a = A.get(x.c.a), s = x.c.in + (T - x.t) * x.c.speed, img = a?.kind === 'image'; pause();
  edit(P => { const w = .3, m = { id: uid(), kind: 'mask', a: x.c.a, s: img ? 0 : s, e: img ? 3600 : x.c.out, mode, amt: 8, round: true, auto: false, follow: false, kf: [{ s: img ? 0 : s, x: 0, y: 0, w, h: Math.min(.9, w * (a?.w || 1) / (a?.h || 1)) }] }; P.masks.push(m); sel = new Set([m.id]); });
}
function maskHits(t) {
  const x = layMain(P).find(x => t >= x.t && t < x.e), h = x && hits.find(h => h.id === x.c.id); if (!h) return; const src = x.c.in + (t - x.t) * x.c.speed;
  for (const m of P.masks) if (m.a === x.c.a && src >= m.s - .05 && src < m.e + .05) { const r = maskAt(m, src), an = h.rot * Math.PI / 180, dx = r.x * h.w * (h.flip ? -1 : 1), dy = r.y * h.h; hits.splice(hits.indexOf(h) + 1, 0, { id: m.id, kind: 'mask', cx: h.cx + dx * Math.cos(an) - dy * Math.sin(an), cy: h.cy + dx * Math.sin(an) + dy * Math.cos(an), w: r.w * h.w, h: r.h * h.h, rot: h.rot, pl: h, src }); }
}
/* 끌어 옮긴 결과를 가림막에 적는다. 따라가기 결과는 지금부터 뒤쪽 전체를 함께 옮긴다. */
function setMask(m, src, r0, r) {
  if (m.auto) { for (const k of m.kf) if (k.s >= src - .06) { k.x += r.x - r0.x; k.y += r.y - r0.y; k.w = Math.max(.02, k.w * r.w / r0.w); k.h = Math.max(.02, k.h * r.h / r0.h); } return; }
  const n = m.kf.find(k => Math.abs(k.s - src) < .05); if (!m.follow && m.kf.length === 1) Object.assign(m.kf[0], r); else if (n) Object.assign(n, r); else { m.kf.push({ s: src, ...r }); m.kf.sort((a, b) => a.s - b.s); }
}

const F = new Frames(() => redraw()), stage = $('#stage'), sg = stage.getContext('2d', { alpha: false });
const now = () => playing ? Math.max(t0, t0 + AC.currentTime - base) : T;
function redraw() { dirty = true; }
async function play() {
  const end = total(P); if (!end) return; if (T >= end - .03) T = 0;
  AC ||= new AudioContext({ sampleRate: SR }); master ||= AC.createGain(); master.connect(AC.destination); await AC.resume();
  const me = playing = Math.random() + 1, st = new Map(); let i = Math.round(T * SR); t0 = i / SR; base = 1e9; $('#play').classList.add('on');
  F.play(P, T); const n = SR * .4 | 0, first = await mix(P, i, n, st);
  for (let k = 0; k < 40 && [...F.r.values()].some(r => !r.q.length && !r.cur && !r.done); k++) await sleep(10);
  if (playing !== me) return; base = AC.currentTime + .06;
  const put = (m, at) => { const b = AC.createBuffer(2, m.L.length, SR); b.copyToChannel(m.L, 0); b.copyToChannel(m.R, 1); const s = AC.createBufferSource(); s.buffer = b; s.connect(master); const w = base + at / SR - t0, late = AC.currentTime - w; if (late < b.duration) s.start(Math.max(0, w), Math.max(0, late)); nodes.add(s); s.onended = () => nodes.delete(s); };
  put(first, i); i += n;
  (async () => {  while (playing === me) { if (i / SR - now() < 1.4) { if (i / SR > end) { await sleep(60); continue; } const m = await mix(P, i, n, st); if (playing !== me) return; put(m, i); i += n; } else await sleep(50); } })(); // 소리를 이어서 채우는 일은 기다리지 않는다
}
function pause() { if (!playing) return; if (base < 1e8 && (stopAt === null || now() < stopAt)) stopAt = null; T = clamp(base > 1e8 ? T : now(), 0, total(P)); playing = 0; for (const n of nodes) try { n.stop(); } catch { } nodes.clear(); F.prune(new Set()); $('#play').classList.remove('on'); redraw(); }
let rp; function replay() { clearTimeout(rp); rp = setTimeout(() => { if (playing) { pause(); play(); } }, 220); }
function seek(t, scroll = true) { const p = playing; if (p) pause(); T = clamp(t, 0, total(P)); redraw(); if (scroll) reveal(); if (p) replayAfter(); }
let ra; function replayAfter() { clearTimeout(ra); ra = setTimeout(play, 150); }
const toggle = () => playing ? pause() : (clearTimeout(ra), play());
function reveal() { const x = T * pps, w = tl.clientWidth; if (x < tl.scrollLeft + 20 || x > tl.scrollLeft + w - 60) tl.scrollLeft = x - w * .3; }

function sizeStage() {
  const box = $('#view'), r = Math.min(box.clientWidth / P.w, box.clientHeight / P.h), cw = Math.max(40, P.w * r), ch = Math.max(40, P.h * r), k = Math.min(1, 1280 / Math.max(P.w, P.h), Math.max(cw / P.w, ch / P.h) * devicePixelRatio);
  stage.style.width = cw + 'px'; stage.style.height = ch + 'px'; const w = Math.round(P.w * k), h = Math.round(P.h * k); if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; } redraw();
}
let lastCap = '';
function frame() {
  requestAnimationFrame(frame);
  if (playing) { const t = now(); if (base < 1e8) T = t; if (stopAt !== null && T >= stopAt) { pause(); T = stopAt; stopAt = null; dirty = true; } else if (T >= total(P)) { pause(); T = total(P); if (REC.on) REC.stop(); } else { F.play(P, T); dirty = true; if (performance.now() > (tl.free || 0) && (T * pps > tl.scrollLeft + tl.clientWidth - 40 || T * pps < tl.scrollLeft)) tl.scrollLeft = T * pps - 60; } }
  if (!dirty) return; dirty = false; hits = [];
  const t = !playing && T >= total(P) && T > 0 ? T - .001 : T;
  compose(sg, stage.width, stage.height, t, P, F, !!playing, hits); maskHits(t); if (!playing) drawHandles(); drawTL();
  $('#time').textContent = fmt(T) + ' / ' + fmt(total(P)); toolbar();
  const c = P.items.find(i => i.kind === 'cap' && T >= i.t && T < i.t + i.d)?.id || ''; if (c !== lastCap) { lastCap = c; $$('#caps .on').forEach(e => e.classList.remove('on')); const e = c && $(`#caps [data-id="${c}"]`); if (e) { e.classList.add('on'); if (playing) e.scrollIntoView({ block: 'nearest' }); } }
}

/* ───────── 미리보기 화면에서 직접 옮기기 ───────── */
let guide = [0, 0];
function drawHandles() {
  const W = stage.width, H = stage.height, k = W / stage.clientWidth; sg.setTransform(1, 0, 0, 1, 0, 0); sg.filter = 'none'; sg.globalAlpha = 1;
  if (guide[0] || guide[1]) { sg.strokeStyle = '#ff6a4d'; sg.lineWidth = k; sg.beginPath(); if (guide[0]) { sg.moveTo(W / 2, 0); sg.lineTo(W / 2, H); } if (guide[1]) { sg.moveTo(0, H / 2); sg.lineTo(W, H / 2); } sg.stroke(); }
  const h = hits.find(h => sel.has(h.id)); if (!h) return;
  sg.save(); sg.translate(h.cx, h.cy); sg.rotate(h.rot * Math.PI / 180); sg.strokeStyle = '#fff'; sg.lineWidth = 1.5 * k; sg.strokeRect(-h.w / 2, -h.h / 2, h.w, h.h); sg.fillStyle = '#fff'; sg.strokeStyle = '#ff6a4d'; sg.lineWidth = 2 * k; for (const x of [-1, 1]) for (const y of [-1, 1]) { sg.beginPath(); sg.arc(x * h.w / 2, y * h.h / 2, 6 * k, 0, 7); sg.fill(); sg.stroke(); } sg.restore();
}
stage.onpointerdown = e => {
  if (playing) return pause(); const r = stage.getBoundingClientRect(), k = stage.width / r.width, px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k;
  const loc = h => { const a = -h.rot * Math.PI / 180, x = px - h.cx, y = py - h.cy; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
  let h = hits.find(h => sel.has(h.id)), mode = 'move';
  if (h) { const [x, y] = loc(h); if (Math.abs(Math.abs(x) - h.w / 2) < 14 * k && Math.abs(Math.abs(y) - h.h / 2) < 14 * k) mode = 'size'; }
  if (mode === 'move') h = [...hits].reverse().find(h => { const [x, y] = loc(h); return Math.abs(x) < h.w / 2 && Math.abs(y) < h.h / 2; });
  if (!h) { sel.clear(); panels(); return redraw(); }
  sel = new Set([h.id]); panels(); redraw(); stage.setPointerCapture(e.pointerId);
  const snap = JSON.stringify(P), d0 = Math.hypot(px - h.cx, py - h.cy); let moved = false;
  const obj = () => { const o = find(h.id); return h.kind === 'cap' ? P.cap : h.kind === 'text' ? o.st : o; };
  const o0 = { ...obj() };
  if (h.kind === 'mask') {
    const m0 = JSON.stringify(find(h.id)), r0 = maskAt(JSON.parse(m0), h.src), pl = h.pl, a = -pl.rot * Math.PI / 180, L = (x, y) => [(x * Math.cos(a) - y * Math.sin(a)) * (pl.flip ? -1 : 1) / pl.w, (x * Math.sin(a) + y * Math.cos(a)) / pl.h];
    stage.onpointermove = v => { const x = (v.clientX - r.left) * k, y = (v.clientY - r.top) * k; if (!moved && Math.hypot(x - px, y - py) < 4 * k) return; moved = true; const m = JSON.parse(m0), q = mode === 'size' ? (d => ({ x: r0.x, y: r0.y, w: clamp(Math.abs(d[0]) * 2, .02, 1.5), h: clamp(Math.abs(d[1]) * 2, .02, 1.5) }))(L(x - h.cx, y - h.cy)) : (d => ({ ...r0, x: r0.x + d[0], y: r0.y + d[1] }))(L(x - px, y - py)); setMask(m, h.src, r0, q); P.masks[P.masks.findIndex(z => z.id === m.id)] = m; redraw(); };
    stage.onpointerup = stage.onpointercancel = () => { stage.onpointermove = stage.onpointerup = stage.onpointercancel = null; if (moved) { undo.push(snap); redo.length = 0; lastTag = ''; changed(); } redraw(); }; return;
  }
  stage.onpointermove = m => {
    const x = (m.clientX - r.left) * k, y = (m.clientY - r.top) * k; if (!moved && Math.hypot(x - px, y - py) < 4 * k) return; moved = true; const o = obj();
    if (mode === 'size') { const q = Math.hypot(x - h.cx, y - h.cy) / d0; if (h.kind === 'cap' || h.kind === 'text') o.size = Math.round(clamp(o0.size * q, 16, 400)); else o.scale = clamp(o0.scale * q, .05, 8); }
    else { const c = h.kind === 'main' ? 0 : .5; o.x = o0.x + (x - px) / stage.width; o.y = o0.y + (y - py) / stage.height; guide = [Math.abs(o.x - c) < .015, Math.abs(o.y - c) < .012]; if (guide[0]) o.x = c; if (guide[1]) o.y = c; }
    redraw();
  };
  stage.onpointerup = stage.onpointercancel = () => { stage.onpointermove = stage.onpointerup = stage.onpointercancel = null; guide = [0, 0]; if (moved) { undo.push(snap); redo.length = 0; lastTag = ''; changed(); } redraw(); };
};
stage.ondblclick = () => { const t = $('#insp textarea'); t?.focus(); t?.select(); };

/* ───────── 타임라인 ───────── */
const tl = $('#tl'), tc = $('#tlc'), sp = $('#tls'), g = tc.getContext('2d');
let ghost = null, stopAt = null, seams = [], seamOn = null, lifted = null, rows = [], boxes = [], hover = null, drop = null, snapX = null;
const COL = { text: ['#55476a', '#efe6fa'], cap: ['#34383e', '#d9dbde'], overlay: ['#33566a', '#dff1fb'], main: ['#4a4f57', '#fff'], mask: ['#4a4d53', '#ffffff'], voice: ['#6b4137', '#ffe7e0'], sfx: ['#4b5a35', '#eef8dc'], bgm: ['#2f5a50', '#dbf5ef'] };
const NAMES = { text: '글자', cap: '자막', overlay: '겹친 화면', main: '영상', mask: '가리기', voice: '음성', sfx: '효과음', bgm: '배경음' };
/* 영상, 자막, 효과음은 늘 보인다. 글자와 다른 소리 줄은 "모두 보기"를 켜거나 그중 하나를 골랐을 때만 나온다 */
let allRows = false; const GROUP = { main: '영상', cap: '자막', text: '글자', overlay: '글자', mask: '글자', voice: '소리', sfx: '소리', bgm: '소리' }, extras = () => P.items.filter(i => i.kind !== 'cap').length + P.masks.length;
/* 자막 줄은 캡컷처럼 영상 위에 둔다. 왼쪽 "자막"을 누르면 영상 아래로 내려간다 */
let capTop = (() => { try { return localStorage.getItem('hc-captop') !== 'false'; } catch { return true; } })(), snapOn = true, sbox = null;
function layoutRows() {
  rows = []; let y = 30; const lanes = (list, kind, h) => { if (!allRows && kind !== 'cap' && kind !== 'sfx') list = list.filter(i => sel.has((i.m || i).id)); const L = []; for (const i of [...list].sort((a, b) => a.t - b.t)) { let k = L.findIndex(l => l.end <= i.t + .001); if (k < 0) k = L.push({ end: 0, list: [] }) - 1; L[k].end = i.t + i.d; L[k].list.push(i); } if (kind === 'cap' && !L.length) L.push({ list: [] }); for (const l of L) { rows.push({ kind, y, h, list: l.list }); y += h + 3; } }, of = f => P.items.filter(f);
  const over = () => { lanes(of(i => i.kind === 'text'), 'text', 24); lanes(of(i => i.kind === 'overlay'), 'overlay', 28); lanes(P.masks.flatMap(m => maskSpans(m).map(q => ({ ...q, d: q.e - q.t }))), 'mask', 24); }, main = () => { rows.push({ kind: 'main', y: y + 3, h: 84 }); y += 95; };
  if (capTop) { over(); lanes(caps(), 'cap', 30); main(); } else { main(); lanes(caps(), 'cap', 30); y += 4; over(); } y += 4; for (const r of ['voice', 'sfx', 'bgm']) lanes(of(i => i.role === r), r, 24); return y + 6;
}
let headKey = '';
function heads() { const G = []; for (const r of rows) { const n = GROUP[r.kind], l = G.at(-1); if (l?.n === n) l.b = r.y + r.h; else G.push({ n, y: r.y, b: r.y + r.h }); } const k = JSON.stringify([G, tl.scrollTop]); if (k === headKey) return; headKey = k; $('#tlh').innerHTML = G.map(g => { const st = `style="top:${g.y - tl.scrollTop}px;height:${g.b - g.y}px"`; return g.n === '자막' ? `<button id="capmv" ${st} title="자막 줄을 영상 ${capTop ? '아래로' : '위로'} 옮기기" aria-label="자막 줄을 영상 ${capTop ? '아래로' : '위로'} 옮기기">자막<svg viewBox="0 0 10 16"><path d="${capTop ? 'M5 14 1 9h3V2h2v7h3z' : 'M5 2l4 5H6v7H4V7H1z'}"/></svg></button>` : `<span ${st}>${g.n}</span>`; }).join(''); if ($('#capmv')) $('#capmv').onclick = () => { capTop = !capTop; keep('captop', capTop); headKey = ''; redraw(); }; }
function drawTL() {
  const H0 = layoutRows(); heads(); const end = total(P), W = tl.clientWidth, H = tl.clientHeight, d = devicePixelRatio, sx = tl.scrollLeft, sy = tl.scrollTop;
  const sw = Math.max(W, end * pps + W * .5) + 'px', sh = Math.max(H - 14, H0) + 'px'; if (sp.style.width !== sw) sp.style.width = sw; if (sp.style.height !== sh) sp.style.height = sh;
  if (tc.width !== W * d | 0 || tc.height !== H * d | 0) { tc.width = W * d; tc.height = H * d; tc.style.width = W + 'px'; tc.style.height = H + 'px'; }
  g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#17181a'; g.fillRect(0, 0, W, H); boxes = []; const X = t => t * pps - sx, font = (s, w = 500) => g.font = `${w} ${s}px Pretendard,"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif`;
  const box = (o, kind, t, e, y, h) => {
    const x = X(t), w = Math.max(kind === 'sfx' ? 12 : 2, (e - t) * pps - (kind === 'main' ? 3 : 2)); boxes.push({ o, kind, x, w, y, h, t, e }); if (x > W || x + w < 0) return null; g.save(); g.beginPath(); g.roundRect(x, y, w, h, 4); g.clip(); g.fillStyle = kind === 'cap' && T >= t && T < e ? '#b7892c' : COL[kind][0]; g.fillRect(x, y, w, h); return { x, w, vx: Math.max(x, 0), ve: Math.min(x + w, W) };
  };
  const wave = (a, b, y, h, s0, sp, col, vol = 1) => { if (!a?.pk) return; g.fillStyle = col; const step = 2; for (let x = Math.floor(b.vx / step) * step; x < b.ve; x += step) { if (x < b.x) continue; const s = s0 + (x - b.x) / pps * sp, i0 = s * PK | 0, i1 = Math.max(i0 + 1, (s + step / pps * sp) * PK | 0); let m = 0; for (let i = i0; i < i1 && i < i0 + 40; i++) if (a.pk[i] > m) m = a.pk[i]; const k = Math.max(1, Math.min(1, m * 1.3 * Math.min(1.4, vol)) * h); g.fillRect(x, y + h - k, step - .6, k); } };
  const label = (s, b, y, col, size = 12) => { font(size); g.fillStyle = col; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(s, Math.max(b.x, 0) + 7, y); };
  for (const r of rows) {
    const y = r.y - sy; if (r.kind === 'mask') { for (const q of r.list) { const b = box(q.m, 'mask', q.t, q.e, y, r.h); if (!b) continue; boxes.at(-1).c = q.c; if (b.w > 16) label(MASKS[q.m.mode] + (q.m.auto ? ' · 따라감' : ''), b, y + r.h / 2, '#fff'); g.restore(); } continue; }
    if (r.kind !== 'main') {
      for (const i of r.list) {
        const b = box(i, r.kind, i.t, i.t + i.d, y, r.h); if (!b) continue; const a = A.get(i.a);
        if (r.kind === 'overlay' && a?.thumbs.length) { const w = r.h * a.w / a.h; for (let x = b.x; x < b.ve && x < b.x + w * 30; x += w) { if (x + w < 0) continue; const s = (i.in || 0) + (x - b.x) / pps, th = a.thumbs.reduce((p, q) => Math.abs(q.t - s) < Math.abs(p.t - s) ? q : p); g.globalAlpha = .75; g.drawImage(th.c, x, y, w, r.h); g.globalAlpha = 1; } }
        if (i.kind === 'audio') wave(a, b, y + 3, r.h - 4, i.in, 1, 'rgba(255,255,255,.2)', i.vol);
        const nm = i.text !== undefined ? i.text.replace(/\*/g, '').replace(/\n/g, ' ') : i.tts?.text || a?.name || '파일 없음'; if (b.w > 34) label(nm, b, y + r.h / 2, r.kind === 'cap' && T >= i.t && T < i.t + i.d ? '#fff' : COL[r.kind][1], r.kind === 'cap' ? 13 : 12); g.restore();
      } continue;
    }
    g.fillStyle = '#202225'; g.fillRect(0, y - 2, W, r.h + 4);
    for (const { c, t, e } of layMain(P)) {
      const b = box(c, 'main', t, e, y, r.h); if (!b) continue; const a = A.get(c.a), th = r.h - 28;
      if (a?.thumbs.length) { const w = Math.max(12, th * a.w / a.h), k0 = Math.max(0, Math.floor((b.vx - b.x) / w)); for (let k = k0, x = b.x + k0 * w; x < b.ve; k++, x += w) { const s = c.in + (x - b.x + w / 2) / pps * c.speed; let bt = a.thumbs[0]; for (const q of a.thumbs) if (Math.abs(q.t - s) < Math.abs(bt.t - s)) bt = q; g.drawImage(bt.c, x, y, w, th); } }
      g.fillStyle = '#26343a'; g.fillRect(b.x, y + th, b.w, 28); if (a?.hasA && !c.mute) wave(a, b, y + th + 1, 26, c.in, c.speed, '#8fc3cf', c.vol);
      const tag = [!a && '파일 없음', c.hold && (c.intro ? '제목 읽기' : '나레이션'), c.dk && '소리 작게', a?.prog < 1 && `분석 ${a.prog * 100 | 0}%`, c.speed !== 1 && c.speed + '배속', c.mute && '음소거'].filter(Boolean).join(' · '); if (tag && b.w > 50) { font(11, 700); const tw = g.measureText(tag).width; g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(b.vx + 4, y + 4, tw + 8, 16); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(tag, b.vx + 8, y + 12.5); }
      g.restore(); if (c.tr?.type && c.tr.type !== 'none' && t > 0) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(b.x - 8, y + 14); g.lineTo(b.x, y + 22); g.lineTo(b.x - 8, y + 30); g.moveTo(b.x + 8, y + 14); g.lineTo(b.x, y + 22); g.lineTo(b.x + 8, y + 30); g.fill(); }
    }
    if (!P.main.length) { font(14); g.fillStyle = '#9a9da3'; g.textBaseline = 'middle'; g.fillText('여기에 영상을 끌어다 놓으세요', 20 - sx + sx, y + r.h / 2); }
  }
  for (const b of boxes) if (sel.has(b.o.id) && b.x < W && b.x + b.w > 0) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 4); g.stroke(); g.fillStyle = '#fff'; if (b.w > 14) { g.fillRect(b.x + 3, b.y + b.h / 2 - 7, 2, 14); g.fillRect(b.x + b.w - 5, b.y + b.h / 2 - 7, 2, 14); } }
  const mr = rows.find(r => r.kind === 'main'); if (marks) { g.fillStyle = 'rgba(240,70,50,.55)'; for (const [a, b] of marks) { const x = X(a), w = (b - a) * pps; if (x < W && x + w > 0) g.fillRect(x, mr.y - sy, w, mr.h); } }
  if (ghost) for (const [a, b] of ghost) { const x = Math.max(-9, X(a)), w = Math.min(W + 9, X(b)) - x; if (w <= 0) continue; g.save(); g.beginPath(); g.rect(x, mr.y - sy, w, mr.h); g.clip(); g.fillStyle = 'rgba(200,40,24,.6)'; g.fillRect(x, mr.y - sy, w, mr.h); g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2; g.beginPath(); for (let q = x - mr.h - (x + sx) % 14; q < x + w; q += 14) { g.moveTo(q, mr.y - sy + mr.h); g.lineTo(q + mr.h, mr.y - sy); } g.stroke(); g.restore(); if (w > 60) { font(13, 700); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('버림', clamp(x + w / 2, 24, W - 24), mr.y - sy + mr.h / 2); g.textAlign = 'left'; } }
  if (range[0] !== null || range[1] !== null) { const a = X(range[0] ?? 0), b = X(range[1] ?? Math.max(range[0], T)); g.fillStyle = 'rgba(255,106,77,.2)'; g.fillRect(a, 0, b - a, H); g.fillStyle = '#ff6a4d'; g.fillRect(a, 0, 2, H); g.fillRect(b - 2, 0, 2, H); }
  seams = []; for (const [k, x] of layMain(P).slice(0, -1).entries()) { const q = canJoin(k), px = X(x.e) - 1.5; if (!q || px < -10 || px > W + 10) continue; const n = P.main[k + 1]; if (Math.min(clen(x.c), clen(n)) * pps < 26) continue; const cy = mr.y - sy + 13, on = seamOn === k; seams.push({ k, x: px, y: cy }); g.fillStyle = on ? '#ffd84d' : '#f1f1ef'; g.beginPath(); g.roundRect(px - 11, cy - 9, 22, 18, 9); g.fill(); g.strokeStyle = '#17181a'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(px - 7, cy - 4); g.lineTo(px - 3, cy); g.lineTo(px - 7, cy + 4); g.moveTo(px + 7, cy - 4); g.lineTo(px + 3, cy); g.lineTo(px + 7, cy + 4); g.stroke(); if (on) { g.fillStyle = '#ffd84d'; g.fillRect(px - 1.5, mr.y - sy, 3, mr.h); } }
  if (hasRange()) { const a = Math.max(0, X(range[0])), b = Math.min(W, X(range[1])), s = `${secs(range[1] - range[0])} 고름`; g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(X(range[0]), mr.y - sy + 1, (range[1] - range[0]) * pps, mr.h - 2); font(13, 700); const w = g.measureText(s).width + 16; if (b - a > w) { g.fillStyle = 'rgba(16,17,18,.85)'; g.beginPath(); g.roundRect((a + b - w) / 2, mr.y - sy + 18, w, 22, 5); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, (a + b) / 2, mr.y - sy + 29.5); g.textAlign = 'left'; } }
  if (sbox) { const x = X(sbox.a), w = (sbox.b - sbox.a) * pps; g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, sbox.y - sy, w, sbox.z - sbox.y); g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x + .5, sbox.y - sy + .5, w, sbox.z - sbox.y); }
  if (lifted) for (const b of boxes) if (b.o.id === lifted) { g.strokeStyle = '#ffd84d'; g.lineWidth = 4; g.strokeRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4); }
  if (drop !== null) { g.fillStyle = '#ff6a4d'; g.fillRect(X(drop) - 2, mr.y - sy - 4, 4, mr.h + 8); } if (snapX !== null) { g.fillStyle = '#ffd84d'; g.fillRect(X(snapX), 26, 1, H); }
  g.fillStyle = '#101112'; g.fillRect(0, 0, W, 24); font(11); g.textBaseline = 'middle'; const st = [.1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(s => s * pps > 64) || 1200;
  for (let t = Math.max(0, Math.floor(sx / pps / st) * st); t * pps - sx < W; t += st) { const x = X(t); g.fillStyle = '#5b5e64'; g.fillRect(x, 14, 1, 10); for (let k = 1; k < 5; k++) g.fillRect(x + k * st * pps / 5, 20, 1, 4); g.fillStyle = '#b4b7bd'; g.fillText(fmt(t, st < 1 ? 1 : 0), x + 4, 11); }
  const x = X(T); g.fillStyle = '#ff6a4d'; g.fillRect(x - 1, 0, 2, H); g.beginPath(); g.moveTo(x - 7, 0); g.lineTo(x + 7, 0); g.lineTo(x + 7, 10); g.lineTo(x, 18); g.lineTo(x - 7, 10); g.fill();
}
const tlPos = e => { const r = tc.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: Math.max(0, (e.clientX - r.left + tl.scrollLeft) / pps) }; };
const hitBox = p => { if (p.y < 24) return null; const l = boxes.filter(b => p.y >= b.y && p.y <= b.y + b.h && p.x >= b.x - 5 && p.x <= b.x + b.w + 5), b = l.find(b => sel.has(b.o.id)) || l.find(b => p.x >= b.x && p.x <= b.x + b.w) || l[0]; if (!b) return null; const z = Math.min(9, b.w / 3), edge = !sel.has(b.o.id) ? 0 : p.x < b.x + z ? -1 : p.x > b.x + b.w - z ? 1 : 0; return { ...b, edge }; };
function snapT(t, skip) { if (!snapOn) return null; let best = null, d = 8 / pps; const pts = [0, T]; for (const x of layMain(P)) if (!skip.has(x.c.id)) pts.push(x.t, x.e); for (const i of P.items) if (!skip.has(i.id)) pts.push(i.t, i.t + i.d); for (const p of pts) if (Math.abs(p - t) < d) { d = Math.abs(p - t); best = p; } return best; }
tc.onpointermove = e => hoverTL(e);
tc.onpointerdown = e => {
  document.activeElement?.blur?.(); if (e.button === 2) return paintDrag(e, true); if (e.button) return; const p = tlPos(e), re = p.y >= 24 ? edgeOfRange(p) : -1; if (re >= 0) return rangeEdge(e, re); let h = hitBox(p); const sm = seamAt(p); if (sm) { h = null; tc.busy = true; pause(); tc.setPointerCapture(e.pointerId); tc.onpointerup = tc.onpointercancel = m => { tc.busy = false; tc.onpointerup = tc.onpointercancel = null; if (m.type === 'pointerup') seamMenu(m.clientX, m.clientY, sm.k); }; return; } const was = h && sel.has(h.o.id); tc.setPointerCapture(e.pointerId); tc.busy = true; let mv = () => { }, up = () => { };
  if (!h && p.y >= 24) { mv = q => { if (Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 6) return; clearInterval(auto); boxDrag(e); }; up = () => { sel.clear(); if (hasRange()) range = [null, null]; panels(); seek(p.t, false); }; }
  else if (!h) { const was = playing; pause(); const go = q => { T = clamp(q.t, 0, total(P)); redraw(); }; go(p); mv = go; up = () => was && play(); }
  else {
    const id = h.o.id; if (e.shiftKey || e.ctrlKey || e.metaKey) sel.has(id) ? sel.delete(id) : sel.add(id); else if (!sel.has(id)) sel = new Set([id]); panels(); redraw();
    const snap = JSON.stringify(P); let on = false, target = null; if (h.o.hold && h.kind !== 'main') h.edge = 0; h.solo = !h.edge && (h.kind === 'main' || !was || !!h.o.hold), many = was && sel.size > 1; const wait = h.solo && !(h.o.hold && h.kind !== 'main') && !(h.kind === 'main' && P.main.length < 2) ? setTimeout(() => { if (!on) { h.solo = false; lifted = id; tc.style.cursor = 'grabbing'; redraw(); } }, 500) : 0;
    mv = q => {
      if (h.solo) { if (Math.abs(q.x - p.x) < 9) return; clearTimeout(wait); clearInterval(auto); return h.kind === 'main' ? paintDrag(e) : boxDrag(e); } if (!on && Math.abs(q.x - p.x) < 4) return; if (!on) { on = true; if (playing) pause(); } let dt = q.t - p.t; snapX = null;
      if (h.kind === 'main' && !h.edge) { const lay = layMain(P); target = lay.findIndex(x => q.t < (x.t + x.e) / 2); if (target < 0) target = lay.length; drop = target < lay.length ? lay[target].t : mainEnd(P); return redraw(); }
      P = JSON.parse(snap); const o = find(id), a = A.get(o.a);
      if (h.kind === 'mask') { const d = dt * h.c.speed; if (h.edge > 0) o.e = Math.max(o.s + .1, h.c.in + (h.e + dt - layMain(P).find(x => x.c.id === h.c.id).t) * h.c.speed); else if (h.edge < 0) o.s = clamp(h.c.in + (h.t + dt - layMain(P).find(x => x.c.id === h.c.id).t) * h.c.speed, 0, o.e - .1); else if (o.kf.length === 1) { o.s += d; o.e += d; if (o.s < 0) { o.e -= o.s; o.s = 0; } } return redraw(); }
      if (h.kind === 'main') ripple(P, () => {
        const max = a?.kind === 'image' || !a ? 3600 : a.dur; if (h.edge > 0) { const s = snapT(h.e + dt, new Set([id])); if (s !== null) { dt = s - h.e; snapX = s; } o.out = clamp(o.out + dt * o.speed, o.in + .1, max); }
        else { if (a?.kind === 'image') o.out = Math.max(.1, o.out - dt); else o.in = clamp(o.in + dt * o.speed, 0, o.out - .1); }
      }), T = clamp(h.edge > 0 ? layMain(P).find(x => x.c.id === id).e - .03 : h.t + .001, 0, total(P)); else if (h.edge) {
        const s = snapT((h.edge < 0 ? h.t : h.e) + dt, new Set([id])); if (s !== null) { dt = s - (h.edge < 0 ? h.t : h.e); snapX = s; } const lim = a && a.kind !== 'image' && !o.loop;
        if (h.edge > 0) o.d = clamp(o.d + dt, .1, lim ? a.dur - (o.in || 0) : 1e5); else { dt = clamp(dt, Math.max(-o.t, lim ? -(o.in || 0) : -1e5), o.d - .1); o.t += dt; o.d -= dt; if (lim) o.in = (o.in || 0) + dt; }
      } else {
        const its = [...sel].map(find).filter(i => i?.kind && i.kind !== 'mask'); const s1 = snapT(h.t + dt, sel), s2 = snapT(h.e + dt, sel); if (s1 !== null) { dt = s1 - h.t; snapX = s1; } else if (s2 !== null) { dt = s2 - h.e; snapX = s2; } dt = Math.max(dt, -Math.min(...its.map(i => i.t))); for (const i of its) i.t += dt;
      }
      redraw();
    };
    up = () => {
      clearTimeout(wait); lifted = null; drop = snapX = null; if (!on) { if (!(e.shiftKey || e.ctrlKey || e.metaKey)) { if (hasRange()) range = [null, null]; if (many) sel = new Set([id]); seek(p.t, false); panels(); } redraw(); return; }
      if (target !== null) { const n = target; edit(P => ripple(P, P => { const ids = sel.has(id) ? sel : new Set([id]), mvd = P.main.filter(c => ids.has(c.id)), ref = P.main.slice(n).find(c => !ids.has(c.id)); P.main = P.main.filter(c => !ids.has(c.id)); P.main.splice(ref ? P.main.indexOf(ref) : P.main.length, 0, ...mvd); })); return redraw(); }
      { const o = JSON.parse(snap); settle(P, bodyEnd(o), holdLen(o)); } undo.push(snap); redo.length = 0; lastTag = ''; changed();
    };
  }
  let cx = e.clientX, cy = e.clientY; const auto = setInterval(() => { const r = tc.getBoundingClientRect(), v = cx > r.right - 30 ? 1 : cx < r.left + 24 ? -1 : 0; if (v && tl.scrollLeft + v > 0) { tl.scrollLeft += v * 14; mv(tlPos({ clientX: cx, clientY: cy })); } }, 30);
  tc.onpointermove = m => { cx = m.clientX; cy = m.clientY; mv(tlPos(m)); };
  tc.onpointerup = tc.onpointercancel = () => { clearInterval(auto); tc.busy = false; up(); tc.onpointerup = tc.onpointercancel = null; tc.onpointermove = hoverTL; };
};
tc.ondblclick = e => { const h = hitBox(tlPos(e)); if (h?.o.text !== undefined) { seek(h.t + .01); const t = $('#insp textarea'); t?.focus(); t?.select(); } };
tl.onscroll = redraw;
/* 휠은 타임라인 어디서나 좌우로 움직인다. Shift를 누르면 위아래, Ctrl을 누르면 확대·축소 */
const wheelTL = e => { e.preventDefault(); tl.free = performance.now() + 4000; const u = e.deltaMode === 1 ? 30 : 1; if (e.ctrlKey || e.metaKey || e.altKey) zoom(Math.exp(-e.deltaY * u * .0025), e.currentTarget === tl ? tlPos(e) : null); else if (e.shiftKey && !e.deltaX) tl.scrollTop += e.deltaY * u; else tl.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * u; };
for (const q of ['#tl', '#tools', '#tlh']) $(q).addEventListener('wheel', wheelTL, { passive: false }); tl.addEventListener('pointerdown', () => tl.free = performance.now() + 4000);
function zoom(k, p) { const x = p ? p.x : T * pps - tl.scrollLeft, t = (x + tl.scrollLeft) / pps; pps = clamp(pps * k, .5, 600); drawTL(); tl.scrollLeft = t * pps - x; redraw(); }
function fit() { const e = total(P); if (e) { pps = clamp((tl.clientWidth - 40) / e, .5, 200); tl.scrollLeft = 0; redraw(); } }
let fitted = false; function fitOnce() { if (!fitted || total(P) * pps < tl.clientWidth * .3) { fitted = true; fit(); } }

/* ───────── 파일 넣기 ───────── */
async function importFiles(files, dropAt = null) {
  const wasEmpty = !P.main.length && !P.items.length;
  for (const { file, handle } of files) {
    try {
      const had = inBin().map(id => A.get(id)).find(a => a && !a.made && a.name === file.name && a.file?.size === file.size && a.file.lastModified === file.lastModified); if (had && !wasEmpty && !dropAt) { toast(`이미 넣은 영상입니다: ${file.name}`); continue; }
      busy(`${file.name} 불러오는 중`); const a = had || await loadAsset(file, { handle }); if (!had) { bin.push(a.id); DB.putFile(a); } if (a.warn) toast(a.warn, true); panels();
      if (!had) analyse(a, () => { redraw(); if (tab === 'media') binUI(); }).then(() => { redraw(); panels(); }).catch(e => { console.warn(e); toast(`${a.name}: 소리 분석을 마치지 못했습니다.`, true); });
      if (a.kind !== 'audio' && (wasEmpty || dropAt)) { if (dropAt?.over) addOverlay(a, dropAt.t); else addMain(a, dropAt ? insertAt(dropAt.t) : undefined); } else if (dropAt) addAudio(a, a.dur > 20 ? 'bgm' : 'sfx', dropAt.t);
    } catch (e) { toast(`${file.name}: ${e.message}`, true); }
  } busy(); save();
}
const insertAt = t => { const k = layMain(P).findIndex(x => t < (x.t + x.e) / 2); return k < 0 ? P.main.length : k; };
function busy(m) { $('#busy').hidden = !m; $('#busy').textContent = m || ''; }
async function pick(accept) {
  if (self.showOpenFilePicker) { try { const h = await showOpenFilePicker({ multiple: true }); return Promise.all(h.map(async handle => ({ file: await handle.getFile(), handle }))); } catch (e) { if (e.name === 'AbortError') return []; } }
  return new Promise(r => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = accept || 'video/*,audio/*,image/*'; i.hidden = true; document.body.append(i); i.oncancel = () => { i.remove(); r([]); }; i.onchange = () => { i.remove(); r([...i.files].map(file => ({ file }))); }; i.click(); });
}
addEventListener('dragover', e => { e.preventDefault(); const p = tlPos(e); if (e.target === tc) { drop = P.main.length ? layMain(P).find(x => p.t < (x.t + x.e) / 2)?.t ?? mainEnd(P) : 0; redraw(); } document.body.classList.toggle('drag', [...(e.dataTransfer?.types || [])].includes('Files')); });
addEventListener('dragleave', e => { if (!e.relatedTarget) { document.body.classList.remove('drag'); drop = null; redraw(); } });
addEventListener('drop', async e => {
  e.preventDefault(); document.body.classList.remove('drag'); drop = null; redraw(); const p = tlPos(e), mr = rows.find(r => r.kind === 'main'), at = e.target === tc ? { t: p.t, over: (p.y + tl.scrollTop > mr.y + mr.h + 4 || p.y + tl.scrollTop < mr.y - 4) && P.main.length > 0 } : null;
  const id = e.dataTransfer.getData('text/asset'); if (id) { if (!at) return; const a = madeAsset(id); if (a.kind === 'audio') addAudio(a, id.startsWith('sfx:') ? 'sfx' : a.dur > 20 || id.startsWith('bgm:') ? 'bgm' : 'sfx', at.t); else at.over ? addOverlay(a, at.t) : addMain(a, insertAt(at.t)); return; }
  const fs = await Promise.all([...e.dataTransfer.items].filter(i => i.kind === 'file').map(i => { const file = i.getAsFile(), h = i.getAsFileSystemHandle?.(); return (async () => ({ file, handle: await h?.catch(() => null) }))(); })); if (fs.length) importFiles(fs.filter(f => f.file), at);
});

/* ───────── 자동 저장 ───────── */
const DB = {
  open() { return this.db ||= new Promise((r, j) => { const q = indexedDB.open('hanseo-cut', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }); },
  async run(mode, fn) { const d = await this.open(); return new Promise((r, j) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => r(q?.result); t.onerror = t.onabort = () => j(t.error); }); },
  get(k) { return this.run('readonly', s => s.get(k)); }, set(k, v) { return this.run('readwrite', s => s.put(v, k)); },
  async putFile(a) { try { await this.set('file:' + a.id, { name: a.name, handle: a.handle || null, blob: a.handle ? null : a.file }); } catch (e) { a.unsaved = true; toast(`${a.name}: 용량이 커서 자동 저장에 담지 못했습니다. 다음에 열 때 파일을 다시 골라야 합니다.`, true); } },
};
let sv; function save() { if (!total(P) && !bin.length) return; $('#saved').textContent = '저장 중'; clearTimeout(sv); sv = setTimeout(saveNow, 500); }
async function saveNow() { clearTimeout(sv); if (!total(P) && !bin.length) return; try { let th = ''; try { const c = mkCanvas(160 * Math.min(1, P.w / P.h), 160 * Math.min(1, P.h / P.w)); c.getContext('2d').drawImage(stage, 0, 0, c.width, c.height); th = c.toDataURL('image/jpeg', .6); } catch { } await DB.set('p:' + P.id, { P, bin, at: Date.now(), dur: total(P), th, names: Object.fromEntries(bin.map(i => [i, A.get(i)?.name || missing.get(i)])) }); $('#saved').textContent = '자동 저장됨'; } catch { $('#saved').textContent = '자동 저장 안 됨'; } }
async function listWorks() {
  const old = await DB.get('project'); if (old?.P) { fixP(old.P); old.at = Date.now(); await DB.set('p:' + old.P.id, old); } if (old) await DB.run('readwrite', s => s.delete('project'));
  const ks = (await DB.run('readonly', s => s.getAllKeys())).filter(k => String(k).startsWith('p:')); return (await Promise.all(ks.map(k => DB.get(k)))).filter(d => d?.P).sort((a, b) => b.at - a.at);
}
async function dropWork(d) { await DB.run('readwrite', s => s.delete('p:' + d.P.id)); const used = new Set((await listWorks()).flatMap(x => x.bin)); for (const id of d.bin) if (!used.has(id)) await DB.run('readwrite', s => s.delete('file:' + id)); }
function clearWork() { pause(); clearTimeout(sv); for (const id of [...A.keys()]) if (!/^(sfx|bgm):/.test(id)) A.delete(id); bin = []; missing.clear(); blocks.clear(); F.close(); P = newP(); dressMine(P); undo.length = redo.length = 0; sel.clear(); T = 0; range = [null, null]; fitted = false; }
const missing = new Map();
async function restore(d) {
  clearWork(); P = fixP(d.P); bin = d.bin.filter(id => !P.out?.includes(id)); delete P.out; for (const i of P.items) if (/^(sfx|bgm):/.test(i.a || '')) madeAsset(i.a); busy('이전 작업을 불러오는 중');
  for (const id of bin) { try { const f = await DB.get('file:' + id); let file = f?.blob; if (f?.handle) { if (await f.handle.queryPermission() !== 'granted') await f.handle.requestPermission(); file = await f.handle.getFile(); } if (!file) throw 0; const a = await loadAsset(file, { id, handle: f.handle, name: f.name }); analyse(a, redraw).then(() => { redraw(); panels(); }); } catch { missing.set(id, d.names?.[id] || '파일'); } }
  busy(); syncTop(); changed(); fit(); if (missing.size) { setTab('media'); toast(`원본 ${missing.size}개를 찾지 못했습니다. 미디어 목록에서 다시 연결해 주세요.`, true); }
}
async function relink(id) { const [f] = await pick(); if (!f) return; try { const a = await loadAsset(f.file, { id, handle: f.handle }); missing.delete(id); DB.putFile(a); analyse(a, redraw).then(() => { redraw(); panels(); }); changed(); } catch (e) { toast(e.message, true); } }

/* ───────── 녹음 ───────── */
const REC = {
  on: false,
  async start() {
    try { this.st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return toast('마이크를 쓸 수 없습니다. 주소창 왼쪽 아이콘에서 마이크를 허용해 주세요.', true); }
    this.m = new MediaRecorder(this.st, { audioBitsPerSecond: 192000 }); this.ch = []; this.m.ondataavailable = e => this.ch.push(e.data);
    if (total(P) && T < total(P) - .05) { await play(); if (master) master.gain.value = $('#recmon')?.checked ? 1 : 0; } this.at = T; this.on = true; this.t0 = performance.now(); this.m.start(); recUI(); this.iv = setInterval(recUI, 200);
    this.m.onstop = async () => { clearInterval(this.iv); this.st.getTracks().forEach(t => t.stop()); if (master) master.gain.value = 1; try { const n = bin.filter(i => A.get(i)?.rec).length + 1, f = new File(this.ch, `녹음 ${n}.webm`, { type: this.m.mimeType }), a = await loadAsset(f, {}); a.rec = true; bin.push(a.id); DB.putFile(a); await analyse(a, redraw); addAudio(a, 'voice', this.at); toast('녹음한 음성을 타임라인에 넣었습니다.'); } catch (e) { toast('녹음을 읽지 못했습니다: ' + e.message, true); } };
  },
  stop() { if (!this.on) return; this.on = false; pause(); this.m.stop(); recUI(); },
};
