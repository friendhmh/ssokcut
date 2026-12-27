/* 쉬운 자르기: 오른쪽 클릭 메뉴, 끌어서 구간 버리기, 버릴 곳 미리 보기. 자르는 계산은 app.js의 split/cutRanges를 그대로 쓴다. */
const secs = d => d < 60 ? `${d.toFixed(1)}초` : `${Math.floor(d / 60)}분 ${Math.round(d % 60)}초`;
const hasRange = () => range[0] !== null && range[1] !== null, kindOf = i => i.kind === 'cap' ? '자막' : i.kind === 'text' ? '글자' : i.kind === 'overlay' ? '겹친 화면' : i.kind === 'mask' ? '가리기' : { voice: '음성', sfx: '효과음', bgm: '배경음' }[i.role] || '소리';
/* 지금 버튼이 무엇에 듣는지: 고른 자막·소리가 재생 막대 아래 있으면 그것, 아니면 영상 조각 */
function aim() { const i = [...sel].map(find).find(i => i?.kind && i.kind !== 'mask' && T > i.t + .05 && T < i.t + i.d - .05); if (i) return { i, t: i.t, e: i.t + i.d, n: kindOf(i) }; const x = clipAt(T); return x && { c: x.c, t: x.t, e: x.e, n: '' }; }
const dropped = (d, w = '') => toast(`${w}${secs(d)}를 버렸습니다.`, false, true);
function trimTo(side) {
  const x = aim(); if (!x) return toast('버릴 곳의 경계에 재생 막대를 놓아 주세요.'); const d = side < 0 ? T - x.t : x.e - T; ghost = null;
  if (x.i) edit(P => { const i = P.items.find(q => q.id === x.i.id), k = T - i.t; if (side > 0) { i.d = k; if ('fo' in i) i.fo = 0; } else { i.t = T; i.d -= k; if (i.in !== undefined && !i.loop) i.in += k; if ('fi' in i) i.fi = 0; } });
  else { sel.clear(); edit(P => cutRanges(P, [side < 0 ? [x.t, T] : [T, x.e]])); if (side < 0) seek(x.t); } dropped(d, x.n && x.n + ' ');
}
function dropRange(r) { range = [null, null]; ghost = null; sel.clear(); edit(P => cutRanges(P, [r])); seek(r[0]); panels(); dropped(r[1] - r[0]); }
function keepRange(r) { const e = mainEnd(P), d = r[0] + Math.max(0, e - r[1]); range = [null, null]; ghost = null; sel.clear(); edit(P => cutRanges(P, [[0, r[0]], [r[1], e]])); seek(0); panels(); dropped(d, '나머지 '); }
function clearRange() { range = [null, null]; panels(); redraw(); }
function dropPiece(id) { const x = layMain(P).find(x => x.c.id === id); if (!x) return; range = [null, null]; sel = new Set([id]); del(); seek(x.t); dropped(x.e - x.t, '이 조각 '); }
const setIn = () => { range[0] = T; if (range[1] !== null && range[1] <= T) range[1] = null; sel.clear(); panels(); redraw(); };
const setOut = () => { range[1] = T; if (range[0] === null) range[0] = 0; if (range[0] >= T) range[0] = null; sel.clear(); panels(); redraw(); };

/* 다시 붙이기: 이어진 두 조각을 하나로. 사이를 버렸으면 버린 부분을 되살려 붙인다 */
function canJoin(k) { const a = P.main[k], b = P.main[k + 1]; if (!a || !b || a.a !== b.a || a.speed !== b.speed || a.dk?.k !== b.dk?.k) return null; const gap = b.in - a.out; return gap < -.05 || gap > .05 && a.root !== b.root ? null : { k, gap: gap > .05 ? gap / a.speed : 0 }; }
function join(k) { const q = canJoin(k); if (!q) return; const t = layMain(P)[k].e, f = P => { const [a, b] = P.main.slice(k, k + 2); P.main.splice(k, 2, { ...a, out: b.out, fo: b.fo }); }; sel.clear(); seamOn = null; edit(P => q.gap ? ripple(P, f) : f(P)); seek(t, false); panels(); toast(q.gap ? `버린 ${secs(q.gap)}를 되살려 붙였습니다.` : '다시 붙였습니다.', false, true); }
const plain = () => P.main.map((_, k) => canJoin(k)).filter(q => q && !q.gap);
function joinAll() { const n = plain().length; edit(P => { for (let k = P.main.length - 2; k >= 0; k--) { const q = canJoin(k); if (q && !q.gap) { const [a, b] = P.main.slice(k, k + 2); P.main.splice(k, 2, { ...a, out: b.out, fo: b.fo }); } } }); sel.clear(); panels(); toast(`컷 ${n}곳을 다시 붙였습니다.`, false, true); }
/* 재생 막대가 있는 조각에서 가장 가까운, 붙일 수 있는 컷 */
function nearSeam() { const lay = layMain(P); let i = lay.findIndex(x => T >= x.t && T < x.e); if (i < 0) i = lay.length - 1; return [i - 1, i].filter(canJoin).sort((a, b) => Math.abs(lay[a].e - T) - Math.abs(lay[b].e - T))[0] ?? null; }
const seamAt = p => seams.find(s => Math.abs(s.x - p.x) < 13 && Math.abs(s.y - p.y) < 11), joinItem = (k, n) => { const q = canJoin(k); return q && [q.gap ? `${n}버린 부분 되살려 붙이기` : `${n}다시 붙이기`, q.gap ? '+' + secs(q.gap) : '', 'J', () => join(k), null, k]; };
function movePiece(id, d) { const k = P.main.findIndex(c => c.id === id), n = k + d; if (!P.main[n]) return; edit(P => ripple(P, P => { const [c] = P.main.splice(k, 1); P.main.splice(n, 0, c); })); seek(layMain(P)[n].t); }
function seamMenu(x, y, k) { const t = layMain(P)[k].e; seek(t, false); openMenu(x, y, '컷한 자리', [joinItem(k, ''), plain().length > 1 && ['컷 모두 다시 붙이기', `${plain().length}곳`, '', joinAll], null, ['앞뒤 조각 자리 바꾸기', '', '', () => movePiece(P.main[k].id, 1)], ...common()]); }

/* 메뉴 */
const cm = $('#ctx'); let cmBack = null;
function closeMenu() { if (cm.hidden) return; cm.hidden = true; ghost = null; seamOn = null; redraw(); }
/* 항목: [이름, 설명, 단축키, 할 일, 버릴 구간] 또는 null(줄) */
function openMenu(x, y, head, list) {
  list = list.filter((v, i, a) => v !== false && v !== undefined).filter((v, i, a) => v || (i && i < a.length - 1 && a[i - 1])); cm.innerHTML = (head ? `<p>${esc(head)}</p>` : '') + list.map((v, i) => v ? `<button role="menuitem" data-m="${i}" ${v[4] ? 'class="cut"' : ''}><span>${esc(v[0])}</span>${v[1] ? `<small>${esc(v[1])}</small>` : ''}${v[2] ? `<kbd>${v[2]}</kbd>` : ''}</button>` : '<hr>').join('');
  cm.hidden = false; const r = cm.getBoundingClientRect(); cm.style.left = Math.max(8, Math.min(x + 2, innerWidth - r.width - 8)) + 'px'; cm.style.top = Math.max(8, y + r.height + 8 > innerHeight ? Math.max(8, y - r.height) : y + 2) + 'px'; cmBack = document.activeElement;
  $$('#ctx button').forEach(b => { const v = list[b.dataset.m], show = () => { ghost = v[4] || null; seamOn = v[5] ?? null; redraw(); }; b.onpointerenter = () => b.focus({ preventScroll: true }); b.onfocus = show; b.onclick = () => { closeMenu(); v[3](); }; }); cm.focus({ preventScroll: true });
}
cm.onkeydown = e => { const l = $$('#ctx button'), i = l.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); l[(i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + l.length) % l.length]?.focus(); } else if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeMenu(); cmBack?.focus?.(); } else if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) closeMenu(); };
addEventListener('pointerdown', e => { if (!cm.contains(e.target)) closeMenu(); }, true); addEventListener('resize', closeMenu); addEventListener('blur', closeMenu); tl.addEventListener('scroll', () => { if (!tc.busy) closeMenu(); });
const rangeMenu = (x, y) => { const r = [...range], e = mainEnd(P), a = Math.min(r[0], e), b = Math.min(r[1], e); if (b - a < .03) return clearRange(); openMenu(x, y, `고른 구간 ${secs(b - a)}`, [['이 구간 버리기', '', 'Del', () => dropRange([a, b]), [[a, b]]], (a > .03 || b < e - .03) && ['이 구간만 남기기', `나머지 ${secs(a + e - b)} 버림`, '', () => keepRange([a, b]), [[0, a], [b, e]]], null, layMain(P).some(x => x.t < b && x.e > a && !x.c.mute) ? ['이 구간 소리 끄기', '', '', () => muteRange([a, b], true)] : ['이 구간 소리 켜기', '', '', () => muteRange([a, b], false)], ['이 구간 오려 두기', '옮길 때', 'Ctrl+X', () => takeRange([a, b])], null, ['이 구간만 들어 보기', '', '', () => { seek(a); stopAt = b; play(); }], ['이 구간만 내보내기', '', '', () => $('#export').click()], null, ['구간 고르기 취소', '', 'Esc', clearRange]]); };
const common = () => [clip.length && ['여기에 붙여넣기', '', 'Ctrl+V', () => paste()], undo.length && ['되돌리기', '', 'Ctrl+Z', () => hist(undo, redo)]];
function itemMenu(x, y, i) {
  const n = kindOf(i), txt = i.text !== undefined, inside = i.kind !== 'mask' && T > i.t + .05 && T < i.t + i.d - .05; sel = new Set([i.id]); panels(); redraw();
  openMenu(x, y, n, [txt && [`${n} 고치기`, '', '', () => { const t = $('#insp textarea'); t?.focus(); t?.select(); }], inside && [`여기서 ${n} 컷`, '', 'S', split], inside && ['이 앞 버리기', secs(T - i.t), 'Q', () => trimTo(-1)], inside && ['이 뒤 버리기', secs(i.t + i.d - T), 'W', () => trimTo(1)], null, i.kind !== 'mask' && ['복제', '', 'Ctrl+D', dupSel], [`${n} 지우기`, '', 'Del', del], null, ...common()]);
}
function holdMenu(x, y, k, lay) {
  const c = lay[k].c, r = c.root; openMenu(x, y, c.intro ? '맨 앞 제목 읽기' : '나레이션', [['읽는 글 고치기', '', '', () => { const t = $('#insp textarea'); t?.focus(); t?.select(); }], [c.intro ? '빼고 바로 본론으로 시작' : '나레이션 빼기', '', 'Del', () => holdDrop(r), [[lay[k].t, lay[k].e]]], null, k > 0 && ['앞으로 옮기기', '', '', () => movePiece(c.id, -1)], k < lay.length - 1 && ['뒤로 옮기기', '', '', () => movePiece(c.id, 1)], null, ...common()]);
}
function clipMenu(x, y) {
  const lay = layMain(P), k = lay.findIndex(q => T >= q.t && T < q.e), q = lay[k], end = mainEnd(P); if (!q) return openMenu(x, y, '', [...common(), ['영상 처음으로', '', 'Home', () => seek(0)], ['전체 보기', '', 'F', fit]]); sel = new Set([q.c.id]); panels(); redraw(); if (q.c.hold) return holdMenu(x, y, k, lay);
  const inside = !!clipAt(T), many = lay.length > 1, t = T, st = range[0];
  openMenu(x, y, `${fmt(T)} 위치`, [
    inside && ['여기서 컷', '', 'S', () => { sel.clear(); split(); }], inside && [many ? '이 조각의 앞 버리기' : '이 앞 버리기', secs(t - q.t), 'Q', () => trimTo(-1), [[q.t, t]]], inside && [many ? '이 조각의 뒤 버리기' : '이 뒤 버리기', secs(q.e - t), 'W', () => trimTo(1), [[t, q.e]]], many && ['이 조각 버리기', secs(q.e - q.t), 'Del', () => dropPiece(q.c.id), [[q.t, q.e]]], null, joinItem(k - 1, '앞 조각과 '), joinItem(k, '뒤 조각과 '), plain().length > 1 && ['컷 모두 다시 붙이기', `${plain().length}곳`, '', joinAll], null,
    st !== null && range[1] === null && t > st + .05 ? ['표시한 곳부터 여기까지 버리기', secs(t - st), '', () => dropRange([st, t]), [[st, t]]] : false, st !== null && ['구간 고르기 취소', '', 'Esc', clearRange],
    many && k > 0 && t > .05 && ['처음부터 여기까지 모두 버리기', secs(t), '', () => dropRange([0, t]), [[0, t]]], many && k < lay.length - 1 && ['여기부터 끝까지 모두 버리기', secs(end - t), '', () => dropRange([t, end]), [[t, end]]], null,
    [q.c.mute ? '이 조각 소리 켜기' : '이 조각 소리 끄기', '', '', () => edit(P => { const c = P.main.find(c => c.id === q.c.id); c.mute = !c.mute; })], ['이 조각 오려 두기', '옮길 때', 'Ctrl+X', () => { sel = new Set([q.c.id]); copy(); del(); toast('오려 두었습니다. 넣을 곳에서 오른쪽 클릭해 붙여넣으세요.', false, true); }], ['이 조각 복제', '', 'Ctrl+D', () => { sel = new Set([q.c.id]); dupSel(); }], ['여기에 나레이션 넣기', 'AI 음성', '', () => { sel.clear(); setTab('ai'); $('#vot').focus(); }], null, ...common()]);
}
function menuAt(e) {
  if (!total(P)) return; pause(); const p = tlPos(e), h = hitBox(p), sm = seamAt(p); if (sm) return seamMenu(e.clientX, e.clientY, sm.k); if (hasRange() && p.t >= range[0] && p.t <= range[1] && (!h || h.kind === 'main')) return rangeMenu(e.clientX, e.clientY);
  seek(p.t, false); if (h && h.kind !== 'main') return itemMenu(e.clientX, e.clientY, h.o); clipMenu(e.clientX, e.clientY);
}
/* 고른 구간의 양 끝을 컷하고 그 안의 조각에 fn을 한다 */
function inRange(P, r, fn) { const o = []; for (const { c, t, e } of layMain(P)) { const a = Math.max(t, r[0]), b = Math.min(e, r[1]); if (c.hold || b - a < .03) { o.push(c); continue; } const s = x => c.in + (x - t) * c.speed, l = a - t > .03, z = e - b > .03; if (l) o.push(Object.assign(pieceOf(c, c.in, s(a)), { id: c.id })); const m = pieceOf(c, l ? s(a) : c.in, z ? s(b) : c.out); if (!l) m.id = c.id; fn(m); o.push(m); if (z) o.push(pieceOf(c, s(b), c.out)); } P.main = o; }
function muteRange(r, v) { edit(P => inRange(P, r, c => c.mute = v)); range = [null, null]; panels(); toast(v ? `고른 ${secs(r[1] - r[0])}의 소리를 껐습니다.` : '소리를 다시 켰습니다.', false, true); }
function takeRange(r) { const Q = JSON.parse(JSON.stringify(P)), ids = new Set(); inRange(Q, r, c => ids.add(c.id)); const keepP = P, keepS = sel; P = Q; sel = ids; copy(); P = keepP; sel = keepS; dropRange(r); toast('오려 두었습니다. 넣을 곳에서 오른쪽 클릭해 붙여넣으세요.', false, true); }
/* 빈 곳이나 자막 줄에서 끌면 상자가 그려지고, 상자에 닿은 자막·글자·소리·조각이 모두 골라진다 */
function boxDrag(e) {
  const p0 = tlPos(e), y0 = p0.y + tl.scrollTop, t0 = p0.t; pause(); tc.busy = true; range = [null, null]; let cx = e.clientX, cy = e.clientY; const base = e.shiftKey || e.ctrlKey || e.metaKey ? [...sel] : [];
  const go = () => { const q = tlPos({ clientX: cx, clientY: cy }), y1 = Math.max(24, q.y) + tl.scrollTop; sbox = { a: Math.min(t0, q.t), b: Math.max(t0, q.t), y: Math.min(y0, y1), z: Math.max(y0, y1) }; sel = new Set([...base, ...boxes.filter(b => b.y + tl.scrollTop < sbox.z && b.y + tl.scrollTop + b.h > sbox.y && b.t < sbox.b && b.e > sbox.a && !(b.kind !== 'main' && b.o.hold)).map(b => b.o.id)]); redraw(); };
  const auto = setInterval(() => { const r = tc.getBoundingClientRect(), v = cx > r.right - 30 ? 1 : cx < r.left + 24 ? -1 : 0; if (v) { tl.scrollLeft += v * 14; go(); } }, 30); tc.onpointermove = m => { cx = m.clientX; cy = m.clientY; go(); };
  tc.onpointerup = tc.onpointercancel = () => { clearInterval(auto); sbox = null; tc.busy = false; tc.onpointerup = tc.onpointercancel = null; tc.onpointermove = hoverTL; panels(); redraw(); if (sel.size > 1) toast(`${sel.size}개를 골랐습니다. Delete로 지우거나, 고른 것을 끌어 함께 옮기세요.`); }; go();
}
/* 영상 위를 끌면 지나간 프레임이 한꺼번에 지정되고, 놓으면 메뉴가 나온다. 오른쪽 단추로 끌어도 같다 */
let rbAt = 0;
function paintDrag(e, right) {
  if (!P.main.length) return; const p = tlPos(e); { const s = snapT(p.t, new Set()); if (s !== null) p.t = s; } pause(); tc.setPointerCapture(e.pointerId); tc.busy = true; let on = false, cx = e.clientX; const old = [...range], go = m => { const q = tlPos(m); if (!on && Math.abs(q.x - p.x) < 6) return; on = true; const end = mainEnd(P), f = t => { const s = snapT(t, new Set()); return clamp(Math.round((s ?? t) * 30) / 30, 0, end); }, a = f(p.t), b = clamp(Math.round(q.t * 30) / 30, 0, end); range = [Math.min(a, b), Math.max(a, b)]; T = clamp(b, 0, total(P)); sel.clear(); redraw(); };
  const auto = setInterval(() => { const r = tc.getBoundingClientRect(), v = cx > r.right - 30 ? 1 : cx < r.left + 24 ? -1 : 0; if (v && on) { const t0 = tl.scrollLeft; tl.scrollLeft += v * 14; p.x -= tl.scrollLeft - t0; go({ clientX: cx, clientY: e.clientY }); } }, 30);
  tc.onpointermove = m => { cx = m.clientX; go(m); }; const done = m => { clearInterval(auto); tc.busy = false; tc.onpointerup = tc.onpointercancel = null; tc.onpointermove = hoverTL; rbAt = performance.now(); if (m.type === 'pointercancel') { range = old; return redraw(); } if (on) { panels(); if (range[1] - range[0] > .05) rangeMenu(m.clientX, m.clientY); else clearRange(); } else if (right) menuAt(m); }; tc.onpointerup = tc.onpointercancel = done;
}
/* 칠한 구간의 양 끝을 잡아 고친다 */
const edgeOfRange = p => { if (!hasRange()) return -1; const k = range.findIndex(t => Math.abs(t * pps - tl.scrollLeft - p.x) < 7); return k; };
function rangeEdge(e, k) { pause(); tc.setPointerCapture(e.pointerId); tc.busy = true; tc.onpointermove = m => { const t = clamp(tlPos(m).t, 0, mainEnd(P)); range[k] = k ? Math.max(t, range[0] + .05) : Math.min(t, range[1] - .05); T = range[k]; redraw(); }; tc.onpointerup = tc.onpointercancel = m => { tc.busy = false; tc.onpointerup = tc.onpointercancel = null; tc.onpointermove = hoverTL; panels(); rangeMenu(m.clientX, m.clientY); }; }
function hoverTL(e) { if (tc.busy) return; const p = tlPos(e), h = hitBox(p); tc.style.cursor = seamAt(p) ? 'pointer' : edgeOfRange(p) >= 0 || h?.edge ? 'ew-resize' : 'pointer'; }
tc.oncontextmenu = e => { e.preventDefault(); if (tc.busy || performance.now() - rbAt < 700 && rbAt) return; menuAt(e.clientX || e.clientY ? e : (r => ({ clientX: r.left + T * pps - tl.scrollLeft, clientY: r.top + 60 }))(tc.getBoundingClientRect())); };
stage.oncontextmenu = e => {
  e.preventDefault(); if (!total(P)) return; pause(); const r = stage.getBoundingClientRect(), k = stage.width / r.width, px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k, h = [...hits].reverse().find(h => { const a = -h.rot * Math.PI / 180, x = px - h.cx, y = py - h.cy; return Math.abs(x * Math.cos(a) - y * Math.sin(a)) < h.w / 2 && Math.abs(x * Math.sin(a) + y * Math.cos(a)) < h.h / 2; }), o = h && h.kind !== 'main' && find(h.id); o ? itemMenu(e.clientX, e.clientY, o) : clipMenu(e.clientX, e.clientY);
};
/* 도구줄: 무엇이 얼마나 버려지는지 단추에 적고, 올려놓으면 타임라인에 붉게 보여 준다 */
let barKey = '';
function toolbar() {
  const x = aim(), r = hasRange(), ids = [...sel], one = ids.map(find).find(Boolean), k = [x?.n, x && T - x.t, x && x.e - T, r && range.join(), ids.join(), P.main.length, nearSeam(), extras(), allRows, pps].join(); if (k === barKey) return; barKey = k; const n = x?.n ? x.n + ' ' : '', put = (id, a, b) => { const e = $(id); e.querySelector('span').textContent = a; const s = e.querySelector('small'); if (s) s.textContent = b || ''; };
  put('#split', n + '컷'); put('#tl1', n + '앞 버리기', x ? secs(T - x.t) : ''); put('#tl2', n + '뒤 버리기', x ? secs(x.e - T) : ''); for (const i of ['#split', '#tl1', '#tl2']) $(i).classList.toggle('off', !x);
  const j = nearSeam(), q = j !== null && canJoin(j); put('#joinb', q?.gap ? '되살려 붙이기' : '다시 붙이기', q?.gap ? '+' + secs(q.gap) : ''); $('#joinb').classList.toggle('off', !q); const ex = extras(); $('#rowsb').hidden = !ex; $('#rowsb').textContent = allRows ? '글자·소리 줄 접기' : `글자·소리 줄 펼치기 ${ex}`; $('#rowsb').setAttribute('aria-expanded', allRows);
  const dr = r && !ids.length; $('#zr').value = Math.log(pps); put('#del', dr ? '구간 버리기' : ids.length > 1 ? `${ids.length}개 버리기` : one?.kind ? kindOf(one) + ' 지우기' : '조각 버리기', dr ? secs(range[1] - range[0]) : one && !one.kind ? secs(clen(one)) : ''); $('#del').classList.toggle('off', !dr && !ids.length);
}
for (const [id, f] of [['#tl1', x => [[x.t, T]]], ['#tl2', x => [[T, x.e]]]]) { const b = $(id); b.onpointerenter = b.onfocus = () => { const x = aim(); ghost = x && !x.i ? f(x) : null; redraw(); }; b.onpointerleave = b.onblur = () => { ghost = null; redraw(); }; }
$('#del').onpointerenter = () => { ghost = hasRange() && !sel.size ? [[...range]] : layMain(P).filter(x => sel.has(x.c.id)).map(x => [x.t, x.e]); redraw(); }; $('#del').onpointerleave = () => { ghost = null; redraw(); };
cm.oncontextmenu = e => e.preventDefault();
const joinHere = () => { const k = nearSeam(); k === null ? toast('붙일 컷이 없습니다. 컷한 자리 가까이에 재생 막대를 놓아 주세요.') : join(k); };
$('#joinb').onclick = joinHere; $('#joinb').onpointerenter = () => { seamOn = nearSeam(); redraw(); }; $('#joinb').onpointerleave = () => { seamOn = null; redraw(); }; $('#rowsb').onclick = () => { allRows = !allRows; barKey = ''; const h = allRows ? layoutRows() + 16 : 0; document.body.style.setProperty('--tl', allRows ? `min(44vh,${Math.max(224, h)}px)` : ''); redraw(); };
