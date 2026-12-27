/* 자동으로 해 주는 일: 한 번에 편집, 음량 맞추기, 군말 찾기, 가림막 따라가기, AI 음성 넣기, 대본으로 영상 만들기 */
const job = { on: false, msg: '', p: 0, stop: null };
function jobSay(m, p = job.p) { job.msg = m; job.p = p; $('#job').hidden = !job.on; $('#jobmsg').textContent = m; $('#jobbar').value = p; }
async function withJob(name, fn) {
  if (job.on || SO.run) return toast('지금 하는 일이 끝난 뒤에 눌러 주세요.'); job.on = true; job.cancel = false; jobSay(name, 0);
  try { return await fn(); } catch (e) { if (e.message !== '취소') { console.warn(e); toast(`${name} 중 문제가 생겼습니다. ` + (/fetch|network|import/i.test(e.message) ? '인터넷 연결을 확인해 주세요. 처음 한 번은 모델을 내려받아야 합니다.' : e.message), true); } else toast('그만두었습니다.'); } finally { job.on = false; jobSay('', 0); }
}
const jobCheck = () => { if (job.cancel) throw new Error('취소'); };
const dlProg = d => jobSay(`AI 모델 내려받는 중 ${Math.round(d.mb * d.prog)} / ${Math.round(d.mb)}MB (처음 한 번만)`, d.prog);
async function ready() { while (P.main.some(c => A.get(c.a)?.prog < 1)) { jobCheck(); jobSay('소리를 분석하는 중'); await sleep(150); } }

/* 말소리 크기를 방송에 알맞은 수준으로 맞춘다 */
function levelOf(c) { const a = A.get(c.a); if (!a?.rms) return 0; let q = 0, n = 0; for (let i = c.in * PK | 0; i < c.out * PK && i < a.rms.length; i++) if (a.rms[i] > a.thr) { q += a.rms[i] ** 2; n++; } return n > 10 ? Math.sqrt(q / n) : 0; }
function evenVol(P) { let k = 0; for (const c of [...P.main, ...P.items.filter(i => i.role === 'voice').map(i => ({ o: i, a: i.a, in: i.in || 0, out: (i.in || 0) + i.d }))]) { const l = levelOf(c); if (!l) continue; const v = +clamp(.13 / l, .2, 4).toFixed(2); if (c.dk) { c.dk.v = v; c.vol = +(v * HOLD.low).toFixed(3); } else (c.o || c).vol = v; k++; } return k; }
/* 군말: 자막에 따로 잡힌 "음", "어", "그" 따위 */

async function autoAll(o) {
  const n0 = undo.length, snap = JSON.stringify(P), done = []; let old = total(P);
  await withJob('한 번에 편집하기', async () => {
    if (!P.main.length) throw new Error('영상을 먼저 넣어 주세요.'); pause(); await ready();
    if (o.sound) { jobSay('말소리를 또렷하게 다듬는 중', .1); await sleep(30); edit(P => { evenVol(P); P.main.forEach(c => c.nr = true); }); done.push('소리 다듬기'); }
    if (o.cut) { jobSay('말 없는 구간을 컷하는 중', .2); await sleep(30); const m = silences(CUT); if (m.length) { edit(P => cutRanges(P, m)); done.push(`무음 ${m.length}곳 컷`); } }
    if (o.cap) { jobSay('자막을 만드는 중', .3); const n = await autoCap(m => { jobCheck(); jobSay('자막: ' + m, SO.p); }); if (n) done.push(`자막 ${n}개`); jobCheck(); }
    if (o.deco) { jobSay('제목을 넣고 꾸미는 중', .7); await sleep(30); const h = headOf(P); if (P.lk && P.items.some(i => i.deco) ? dress(h.title, h.subj).length : dress().length) done.push('제목과 꾸미기'); }
    if (o.thumb) { const th = await thumbAuto(p => jobSay('썸네일에 쓸 장면을 고르는 중', p)); if (th) { edit(P => P.th = th); done.push('썸네일'); } }
    if (INTRO.on) { await putIntro(); done.push('제목 읽고 시작'); }
  });
  if (undo.length > n0) { undo.length = n0; undo.push(snap); } sel.clear(); T = 0; panel(); panels(); fit();
  if (done.length) toast(`${done.join(', ')}까지 마쳤습니다. 길이 ${fmt(old, 0)} → ${fmt(total(P), 0)}. 마음에 안 들면 되돌리기 한 번으로 모두 취소됩니다.`);
}

/* 가린 곳을 다음 프레임에서 찾아가며 따라간다 (밝기 무늬 맞추기) */
async function trackMask(id) {
  const m = find(id), a = A.get(m.a); if (!a?.hasV) return toast('움직이는 영상에서만 쓸 수 있습니다.'); const x = layMain(P).find(x => T >= x.t && T < x.e && x.c.a === m.a); if (!x) return toast('가린 장면에 재생 막대를 놓아 주세요.');
  const s0 = Math.max(m.s, x.c.in + (T - x.t) * x.c.speed), end = Math.min(m.e, a.dur); let lost = null; const keys = []; pause();
  await withJob('가린 곳 따라가기', async () => {
    const W = Math.round(Math.min(360, a.w) * Math.min(1, a.w / a.h * 1.2)), H = Math.round(W * a.h / a.w), c = mkCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }), N = 24, r = maskAt(m, s0); let cx = (r.x + .5) * W, cy = (r.y + .5) * H, w = r.w * W, h = r.h * H, k = 1, tpl = null, tpl0 = null, vx = 0, vy = 0, last = -1, bad = 0, n = 0;
    const grab = (px, z, ox, oy) => { const o = new Float32Array(N * N); let q = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const X = Math.round(ox + ((i + .5) / N - .5) * w * .9 * z), Y = Math.round(oy + ((j + .5) / N - .5) * h * .9 * z), v = X < 0 || Y < 0 || X >= W || Y >= H ? 128 : px[Y * W + X]; o[j * N + i] = v; q += v; } q /= N * N; let e = 1e-3; for (let i = 0; i < o.length; i++) { o[i] -= q; e += o[i] ** 2; } e = Math.sqrt(e); for (let i = 0; i < o.length; i++) o[i] /= e; return o; };
    const ncc = (p, q) => { let v = 0; for (let i = 0; i < p.length; i++) v += p[i] * q[i]; return v; };
    for await (const f of a.vs.samples(a.off + s0, a.off + end + .02)) {
      const s = f.timestamp - a.off; if (s - last < 1 / 16 && last >= 0) { f.close(); continue; } last = s; f.draw(g, 0, 0, W, H); f.close(); jobCheck(); const d = g.getImageData(0, 0, W, H).data, px = new Uint8Array(W * H); for (let i = 0; i < px.length; i++) px[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
      if (!tpl) { tpl = tpl0 = grab(px, 1, cx, cy); keys.push({ s, x: r.x, y: r.y, w: r.w, h: r.h }); continue; }
      let best = -2, bx = cx, by = cy, bz = k; const R = Math.max(8, Math.min(w, h) * (bad ? .9 : .5)), st = Math.max(2, Math.min(w, h) / 12), px0 = cx + vx, py0 = cy + vy, score = (z, X, Y) => { const q = grab(px, z, X, Y); return ncc(tpl, q) * .7 + ncc(tpl0, q) * .3; }, seek = (X0, Y0, rr, dd, zs) => { for (const z of zs) for (let Y = Y0 - rr; Y <= Y0 + rr; Y += dd) for (let X = X0 - rr; X <= X0 + rr; X += dd) { const v = score(z, X, Y); if (v > best) { best = v; bx = X; by = Y; bz = z; } } };
      seek(px0, py0, R, st, [k]); seek(bx, by, st, Math.max(1, st / 3), [bz * .96, bz, bz * 1.04]);
      if (best < .75) seek(cx, cy, R * 1.6, st, [k]), seek(bx, by, st, Math.max(1, st / 3), [bz]);
      if (best < .45) { if (++bad > 6) { lost = keys.length > 7 ? keys.at(-7).s : s0; keys.splice(-6); break; } } else { bad = 0; vx = (bx - cx) * .6; vy = (by - cy) * .6; cx = bx; cy = by; k = clamp(bz, .3, 3.5); if (best > .7) { const q = grab(px, k, cx, cy); let e = 0; tpl = tpl.map((v, i) => { const z = v * .85 + q[i] * .15; e += z * z; return z; }); e = Math.sqrt(e); tpl = tpl.map(v => v / e); } }
      keys.push({ s, x: cx / W - .5, y: cy / H - .5, w: r.w * k * 1.12, h: r.h * k * 1.12 }); // 여유를 두고 덮는다
      if (++n % 6 === 0) { jobSay(`가린 곳 따라가는 중 ${fmt(s - s0)} / ${fmt(end - s0)}`, (s - s0) / (end - s0 || 1)); await sleep(0); }
    }
  });
  if (keys.length < 2) return toast('움직임을 찾지 못했습니다. 가릴 대상이 잘 보이는 장면에서 다시 눌러 주세요.', true);
  edit(P => { const q = P.masks.find(z => z.id === id); if (!q) return; q.kf = q.kf.filter(z => z.s < s0 - .02 && q.kf.length > 1).concat(keys); q.auto = true; });
  if (lost !== null) { const y = layMain(P).find(z => z.c.a === m.a && lost >= z.c.in && lost < z.c.out); if (y) seek(y.t + (lost - y.c.in) / y.c.speed); toast('여기서 대상을 놓쳤습니다. 가림막을 맞는 자리로 옮기고 "따라가기"를 다시 눌러 주세요.', true); } else toast('끝까지 따라갔습니다. 내보내기 전에 처음부터 끝까지 재생해 빠진 곳이 없는지 꼭 확인해 주세요.');
}

/* ───────── AI 음성 ───────── */
const VO = { voice: 'F1', speed: 1.05, cap: true, mute: true, text: '', place: 'hold' };
const voiceItem = (a, t, tts) => ({ id: uid(), kind: 'audio', role: 'voice', a: a.id, t, d: a.dur, in: 0, vol: 1, fi: 0, fo: 0, duck: false, nr: false, fx: 'none', loop: false, tts });
const capLen = () => SO.len || (P.h > P.w ? 14 : P.h === P.w ? 18 : 26);
function capsFor(text, t, d) { const w = text.split(/\s+/).filter(Boolean), n = w.reduce((a, b) => a + b.length + .6, 0); let u = 0; const ws = w.map(x => { const s = t + u / n * d; u += x.length + .6; return { text: x, s, e: t + u / n * d }; }); return STT.group(ws, capLen()).map((c, i, l) => ({ id: uid(), kind: 'cap', t: c.s, d: (i === l.length - 1 ? t + d : c.e) - c.s, text: c.text, w: c.w })); }
/* 이미 있는 자막을 읽는다: 이어지는 자막은 한 문장처럼 묶어 읽는다 */
const readCaps = () => withJob('자막 읽기', async () => {
  const l = caps().filter(c => !c.cv); if (!l.length) return toast('읽을 자막이 없습니다. 자막을 먼저 만들어 주세요.'); pause(); const G = []; for (const c of l) { const g = G.at(-1), x = TTS.clean(c.text.replace(/\n/g, ' ')); if (!x) continue; if (g && c.t - g.e < .35 && g.text.length + x.length < 60 && !/([.?!]|[가-힣](다|요|까|죠|네))$/.test(g.text)) { g.text += ' ' + x; g.e = c.t + c.d; } else G.push({ t: c.t, e: c.t + c.d, text: x }); }
  const out = []; let free = 0; for (let i = 0; i < G.length; i++) { jobCheck(); jobSay(`자막 읽는 중 ${i + 1} / ${G.length}`, i / G.length); const g = G[i], t = Math.max(g.t, free), room = (G[i + 1]?.t ?? Infinity) - t - .05; let sp = VO.speed, a = await TTS.asset(g.text, VO.voice, sp, d => d.prog < 1 && dlProg(d)); if (a.dur > room && sp < 1.45) { bin.splice(bin.indexOf(a.id), 1); DB.run('readwrite', s => s.delete('file:' + a.id)).catch(() => { }); sp = clamp(sp * a.dur / Math.max(.3, room), sp, 1.45); a = await TTS.asset(g.text, VO.voice, sp); } out.push(voiceItem(a, t, { text: g.text, voice: VO.voice, speed: sp, cap: true })); free = t + a.dur + .05; }
  edit(P => { P.items = P.items.filter(i => !i.tts?.cap).concat(out); if (VO.mute) P.main.forEach(c => c.mute = true); }); toast(`자막을 ${out.length}개 음성으로 읽었습니다.` + (VO.mute && P.main.length ? ' 원래 영상 소리는 껐습니다.' : ''));
});
const remake = id => withJob('다시 읽기', async () => { const { text, voice, speed } = find(id).tts; jobSay('다시 읽는 중', .3); const a = await TTS.asset(text, voice, speed, d => d.prog < 1 && dlProg(d)); edit(P => { const i = P.items.find(x => x.id === id); if (i) { i.a = a.id; i.in = 0; i.d = a.dur; if (P.items.some(c => c.cv === id)) P.items = P.items.filter(c => c.cv !== id).concat(capsOf([i])); } }); hear(a); });
const readOne = id => withJob('읽기', async () => { const o = find(id), text = TTS.clean(o.text.replace(/\n/g, ' ')); if (!text) return; jobSay('읽는 중', .3); const a = await TTS.asset(text, VO.voice, VO.speed, d => d.prog < 1 && dlProg(d)); const v = voiceItem(a, 0, { text, voice: VO.voice, speed: VO.speed }), r = await layVoice([v], o.t, false); if (r === 'hold' && !o.full && o.kind !== 'cap') edit(P => { const x = P.items.find(i => i.id === id), l = layMain(P).find(x => x.c.root === find(v.id).hold); if (x && l) x.t = l.t; }, ''); hear(a); toast(DID[r], false, true); });
