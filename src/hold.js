/* 나레이션 자리: 영상 사이에 멈춘 화면(hold)을 끼우고 그 위에서 AI 음성을 읽는다. 뒤의 영상·자막은 그만큼 저절로 밀려 목소리가 겹치지 않는다.
   멈춘 화면의 길이와 음성의 자리는 settle이 늘 맞춘다. 음성을 지우면 화면도, 화면을 버리면 음성도 사라진다. */
const HOLD = { head: .25, tail: .4, gap: .22, low: .12 }, INTRO = { on: false, pic: 'thumb' }, SAID = new Map();
const PLACE = { hold: '영상을 잠깐 멈추고 읽기', duck: '내 목소리를 작게 줄이고 읽기', over: '그대로 겹쳐 넣기' };
const holdLen = P => P.main.reduce((s, c) => s + (c.hold ? clen(c) : 0), 0), introOf = P => P.main.find(c => c.intro), holdVoices = (P, root) => P.items.filter(i => i.hold === root).sort((a, b) => a.hn - b.hn);
/* 썸네일 화면이 맨 앞에 있는 동안은 맨 위 제목을 띄우지 않는다 (글자가 겹친다) */
const coverEnd = P => { let s = 0; for (const c of P.main) { if (!c.cover) break; s += clen(c); } return s; };
const sameLook = (a, b) => ['x', 'y', 'scale', 'vol', 'mute', 'fit', 'rot', 'nr', 'fx'].every(k => a[k] === b[k]);

function settle(P, e0, h0) {
  if (P.items.some(i => i.hold || i.dg || i.cv) || P.main.some(c => c.hold || c.dk || c.hs)) syncHold(P);
  const d = holdLen(P) - h0; if (Math.abs(d) > .001) for (const i of P.items) if (i.role === 'bgm' && i.t + i.d >= e0 - .5) i.d = Math.max(.5, i.d + d);
  if (P.main.length) { const s = coverEnd(P), e = bodyEnd(P); for (const i of P.items) if (i.full) { i.t = s; i.d = Math.max(.1, e - s); } }
}
function syncHold(P) {
  const live = new Set(P.main.filter(c => c.hold).map(c => c.root)); P.items = P.items.filter(i => !i.hold || live.has(i.hold));
  const by = new Map(P.items.map(i => [i.id, i])); P.items = P.items.filter(i => !i.cv || by.has(i.cv)); const tied = P.items.filter(i => i.cv && by.get(i.cv).hold), rel = tied.map(c => c.t - by.get(c.cv).t);
  P.items = P.items.filter(i => !tied.includes(i));
  for (const root of live) {
    const vs = holdVoices(P, root), ps = P.main.filter(c => c.root === root); if (!vs.length) { ripple(P, P => P.main = P.main.filter(c => c.root !== root)); continue; }
    const need = HOLD.head + vs.reduce((s, v) => s + v.d, 0) + HOLD.gap * (vs.length - 1) + HOLD.tail, len = ps.reduce((s, c) => s + clen(c), 0);
    if (Math.abs(need - ps[0].hold) > .005 || len < need - .005) { const c = ps.at(-1); ripple(P, () => { c.out = Math.max(c.in + .1, c.out + need - len); }); for (const c of ps) c.hold = need; }
    let t = layMain(P).find(x => x.c.root === root).t + HOLD.head; for (const v of holdVoices(P, root)) { v.t = t; t += v.d + HOLD.gap; }
  }
  tied.forEach((c, i) => c.t = by.get(c.cv).t + rel[i]); P.items.push(...tied);
  // 작게 줄인 자리: 음성이 옮겨지거나 지워지면 따라간다
  for (const k of new Set(P.main.filter(c => c.dk).map(c => c.dk.k))) {
    const vs = P.items.filter(i => i.dg === k), l = layMain(P).filter(x => x.c.dk?.k === k), s = Math.min(...vs.map(i => i.t)), e = Math.max(...vs.map(i => i.t + i.d)), q = l[0].c.dk; if (vs.length && Math.abs(l[0].t - s - q.o) < .1 && Math.abs(l.at(-1).e - l[0].t - q.d) < .1) continue;
    for (const { c } of l) { c.vol = c.dk.v; delete c.dk; } heal(P); if (vs.length) quiet4(P, s, e, k);
  }
  heal(P);
}
/* 나레이션 때문에 갈라 둔 조각은 사이가 비면 다시 하나로 */
function heal(P) { for (let k = P.main.length - 2; k >= 0; k--) { const a = P.main[k], b = P.main[k + 1]; if (b.hs && a.root === b.root && a.speed === b.speed && Math.abs(a.out - b.in) < 1e-6 && a.dk?.k === b.dk?.k && sameLook(a, b)) P.main.splice(k, 2, { ...a, out: b.out, fo: b.fo }); } }
/* s~e 동안 원래 영상 소리를 작게 */
function quiet4(P, s, e, k) {
  const out = [], mid = []; for (const { c, t, e: z } of layMain(P)) {
    if (c.hold || c.dk || z <= s + .05 || t >= e - .05 || !A.get(c.a)?.hasA) { out.push(c); continue; }
    const at = x => c.in + (x - t) * c.speed, a = s - t < .05 ? t : s, b = z - e < .05 ? z : e, m = pieceOf(c, at(a), b === z ? c.out : at(b)); if (a > t) { const p = pieceOf(c, c.in, at(a)); p.id = c.id; out.push(p); m.hs = true; } else m.id = c.id;
    m.vol = +(c.vol * HOLD.low).toFixed(3); m.dk = { k, v: c.vol }; mid.push(m); out.push(m); if (b < z) out.push(Object.assign(pieceOf(c, at(b), c.out), { hs: true }));
  } P.main = out; const l = layMain(P).filter(x => x.c.dk?.k === k); for (const m of mid) Object.assign(m.dk, { o: l[0].t - s, d: l.at(-1).e - l[0].t });
}
/* 멈춘 화면을 t에 끼운다. vs는 읽을 음성, cs는 그 자막 */
function addHold(P, t, a, vs, cs = [], x = {}) {
  const lay = layMain(P), end = mainEnd(P), q = lay.find(x => t > x.t + .05 && t < x.e - .05), need = HOLD.head + vs.reduce((s, v) => s + v.d, 0) + HOLD.gap * (vs.length - 1) + HOLD.tail, slim = Math.max(P.w / P.h, P.h / P.w) > 1.5, c = Object.assign(mkClip(a, need), { fit: slim ? 'cover' : 'blur', hold: need }, x);
  let k = q ? lay.indexOf(q) : lay.findIndex(x => t <= x.t + .05); if (k < 0) k = lay.length; const late = P.items.filter(i => i.role !== 'bgm' && !i.full && i.t >= end - 1e-6);
  for (const i of P.items) if (i.kind === 'cap' && i.t < t - .02 && i.t + i.d > t + .02) i.d = Math.max(.1, t - i.t);
  ripple(P, P => { if (q) { const c = q.c, s = c.in + (t - q.t) * c.speed, a = pieceOf(c, c.in, s), b = pieceOf(c, s, c.out); a.id = c.id; b.hs = true; P.main.splice(k++, 1, a, b); } P.main.splice(k, 0, c); }); late.forEach(i => i.t += need);
  vs.forEach((v, n) => { v.hold = c.root; v.hn = n; }); P.items.push(...vs, ...cs); return c;
}
async function picAsset(c, name) { const a = await loadAsset(new File([await thBlob(c)], `나레이션 화면 - ${name}.jpg`, { type: 'image/jpeg' })); a.made = true; bin.push(a.id); DB.putFile(a); return a; }
/* t의 화면을 그대로 굳힌 사진 (가림막도 함께 굳는다) */
async function stillPic(t) { const l = layMain(P), x = l.find(x => t >= x.t - 1e-6 && t < x.e - .02) || l.at(-1), at = clamp(x.c.in + (t - x.t) * x.c.speed, x.c.in, Math.max(x.c.in, x.c.out - .06)); return picAsset(await thumbBase({ land: false }, P.w, P.h, { ...structuredClone(x.c), at }, null), '멈춤'); }
const coverPic = async () => picAsset(await thumbCanvas({ ...P.th, land: P.w > P.h }), '썸네일');
/* 썸네일을 고치면 맨 앞 화면도 바뀐다 */
let coverT; function freshCover() { clearTimeout(coverT); if (introOf(P)?.cover) coverT = setTimeout(async () => { if (job.on) return freshCover(); const id = P.id; if (!introOf(P)?.cover || !P.th) return; try { const a = await coverPic(); if (P.id !== id) return; for (const c of P.main) if (c.cover) c.a = a.id; save(); redraw(); } catch (e) { console.warn(e); } }, 700); }

const plainText = s => TTS.clean((s || '').replace(/\n/g, ' ')), introText = () => plainText(headOf(P).title || P.th?.text || headline(wordsOfCaps().ws) || headOf(P).subj);
/* 같은 글을 같은 목소리로 다시 읽을 때는 만들어 둔 것을 쓴다 */
async function sayLines(text) {
  const l = TTS.sentences(text), o = []; for (let i = 0; i < l.length; i++) { jobCheck(); jobSay(`나레이션 읽는 중 ${i + 1} / ${l.length}`, i / l.length); const k = [VO.voice, VO.speed, l[i]].join('|'); let a = A.get(SAID.get(k)); if (a) { if (!bin.includes(a.id)) { bin.push(a.id); DB.putFile(a); } } else { a = await TTS.asset(l[i], VO.voice, VO.speed, d => d.prog < 1 && dlProg(d)); SAID.set(k, a.id); } o.push(voiceItem(a, 0, { text: l[i], voice: VO.voice, speed: VO.speed })); }
  jobCheck(); let t = 0; for (const v of o) { v.t = t; t += v.d + HOLD.gap; } return o;
}
const capsOf = vs => vs.flatMap(v => capsFor(v.tts.text, v.t, v.d).map(c => Object.assign(c, { cv: v.id })));
const asOne = async fn => { const n = undo.length, s = JSON.stringify(P); try { return await fn(); } finally { if (undo.length > n) { undo.length = n; undo.push(s); lastTag = ''; panels(); } } };

/* 제목 읽고 시작: 맨 앞에 썸네일(또는 첫 장면)을 띄우고 제목을 읽는다 */
async function putIntro(text = introText()) {
  if (!P.main.length) throw new Error('영상을 먼저 넣어 주세요.'); if (!plainText(text)) throw new Error('읽을 제목이 없습니다. 제목을 적어 주세요.'); const vs = await sayLines(plainText(text)); let a, cover = false;
  if (INTRO.pic === 'thumb') { try { if (!P.th) { await ready(); const th = await thumbAuto(p => jobSay('썸네일에 쓸 장면을 고르는 중', p)); if (th) { if (!th.text) th.text = text; edit(P => P.th = th); } } if (P.th) { a = await coverPic(); cover = true; } } catch (e) { if (e.message === '취소') throw e; console.warn(e); } }
  a ||= await stillPic(P.main.filter(c => c.intro).reduce((s, c) => s + clen(c), 0) + .001); range = [null, null];
  edit(P => { ripple(P, P => P.main = P.main.filter(c => !c.intro)); addHold(P, 0, a, vs, [], { intro: true, cover }); });
}
const introNow = text => withJob('제목 읽고 시작하기', async () => { pause(); await asOne(() => putIntro(text)); sel.clear(); seek(0); toast('맨 앞에서 제목을 읽고 본론으로 넘어갑니다. 재생해서 들어 보세요.', false, true); }).then(() => tab === 'ai' && aiPanel());
function noIntro() { if (!introOf(P)) return; pause(); edit(P => ripple(P, P => P.main = P.main.filter(c => !c.intro))); seek(0); toast('바로 본론으로 시작합니다.', false, true); }

/* 재생 막대 자리에 나레이션 넣기 */
const talkIn = (s, e) => { const l = layMain(P), v = P.items.filter(i => i.role === 'voice'); let n = 0; for (let t = s; t < e; t += .04) if (voiceLevel(l, v, t)) n++; return n > 3; };
/* 말 중간이 끊기지 않도록 가까운 자막 경계나 조용한 곳으로 살짝 옮긴다 */
function calmAt(t) {
  const x = layMain(P).find(x => t >= x.t && t < x.e); if (!x) return t; if (x.c.hold) { const l = layMain(P).filter(y => y.c.root === x.c.root); return l.at(-1).e; } if (t - x.t < .3) return x.t; if (x.e - t < .3) return x.e;
  const c = caps().find(c => t > c.t && t < c.t + c.d); if (c) { const z = c.t + c.d, n = t - c.t < z - t ? c.t : z; if (Math.abs(n - t) < 1.2) t = clamp(n, x.t, x.e); }
  const a = A.get(x.c.a), s = x.c.in + (t - x.t) * x.c.speed; return a?.rms ? x.t + (dip(a, Math.max(x.c.in, s - .3), Math.min(x.c.out, s + .3)) - x.c.in) / x.c.speed : t;
}
/* 음성을 넣는다. 말소리와 겹치지 않으면 그냥 얹고, 겹치면 고른 방법대로 한다. 돌려주는 값은 한 일 */
async function layVoice(vs, at, cap) {
  const len = vs.at(-1).t + vs.at(-1).d; vs.forEach(v => v.t += at); const busy = VO.place !== 'over' && talkIn(at, at + len), how = busy ? VO.place : 'over', cs = cap ? capsOf(vs) : [], w = [at, at + len];
  if (how === 'hold') { const t = calmAt(at), a = await stillPic(Math.max(0, t - .02)); range = [null, null]; edit(P => { addHold(P, t, a, vs, cs); }); return 'hold'; }
  const hit = cs.length && caps().some(c => c.t < w[1] && c.t + c.d > w[0]); edit(P => { if (how === 'duck') { const g = uid(); vs.forEach(v => v.dg = g); quiet4(P, ...w, g); } P.items.push(...vs, ...(hit ? [] : cs)); }); return hit ? how + ' hit' : how;
}
const DID = { hold: '영상을 잠깐 멈추고 읽습니다. 뒤의 영상과 자막은 그만큼 뒤로 밀었습니다.', duck: '읽는 동안 원래 소리를 작게 줄였습니다.', over: '나레이션을 넣었습니다.' };
const readScript = () => withJob('AI 음성 만들기', async () => { const text = VO.text; if (!TTS.sentences(text).length) return toast('읽을 글을 적어 주세요.'); pause(); const at = T, vs = await sayLines(text), r = await layVoice(vs, at, VO.cap); const v = find(vs[0].id); sel = new Set(v.hold ? [P.main.find(c => c.root === v.hold).id] : vs.map(v => v.id)); fitOnce(); seek(Math.max(0, v.t - .2), false); panels(); redraw(); toast(DID[r.split(' ')[0]] + (r.includes('hit') ? ' 같은 자리에 자막이 있어 자막은 넣지 않았습니다.' : ''), false, true); });
/* 멈춘 화면의 글을 고쳐 다시 읽기 */
const holdSay = root => holdVoices(P, root).map(v => v.tts?.text || '').join(' ');
const holdAgain = (root, text) => withJob('다시 읽기', async () => { if (!TTS.sentences(text).length) throw new Error('읽을 글을 적어 주세요.'); pause(); const vs = await sayLines(text); edit(P => { const old = holdVoices(P, root), c = P.main.find(c => c.root === root); if (!c) return; const cap = P.items.some(i => i.cv && old.some(v => v.id === i.cv)); P.items = P.items.filter(i => !old.includes(i)); const t = layMain(P).find(x => x.c === c).t + HOLD.head; vs.forEach((v, n) => { v.t += t; v.hold = root; v.hn = n; }); P.items.push(...vs, ...(cap ? capsOf(vs) : [])); }); const x = layMain(P).find(x => x.c.root === root); if (x) seek(x.t, false); toast('새로 읽었습니다. 뒤의 영상도 길이에 맞춰 옮겼습니다.', false, true); }).then(() => { panels(); if (tab === 'ai') aiPanel(); });
const holdDrop = root => { edit(P => ripple(P, P => P.main = P.main.filter(c => c.root !== root))); sel.clear(); panels(); if (tab === 'ai') aiPanel(); toast('나레이션을 뺐습니다. 뒤의 영상은 제자리로 돌아왔습니다.', false, true); };
