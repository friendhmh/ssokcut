/* 쇼츠 자동 꾸미기: 말한 내용에서 제목을 뽑고, 자막의 중요한 말을 색칠하고, 핵심 문장에서 화면을 키운다.
   다시 눌러도 겹치지 않게, 앞서 자동으로 넣은 것(deco)을 걷어 내고 새로 넣는다. */
const LOOKSET = {
  board: { n: '단정한 제목판', cap: 'basic', capx: { size: 80 }, title: { font: 'Noto Sans KR', size: 82, color: '#ffffff', hl: '#ffd84d', stroke: '', sw: 0, box: '#10284f', boxA: 1, rad: 0, sh: 0, wide: true, y: .13 }, tag: { size: 40, color: '#10284f', stroke: '', sw: 0, box: '#ffffff', boxA: .95, rad: 10, sh: 0 }, bar: '#ffd84d', bgm: 'calm', sfx: ['whoosh', 'pop'], on: { title: 1, mark: 1, zoom: 1, bar: 1, tag: 1, bgm: 0 } },
  fun: { n: '예능처럼', cap: 'fun', capx: { size: 88 }, title: { font: 'Black Han Sans', size: 104, color: '#ffe14a', hl: '#ff8f70', stroke: '#141414', sw: 24, sh: .5, y: .14 }, tag: { font: 'Jua', size: 44, color: '#ffffff', stroke: '', sw: 0, box: '#e5386d', boxA: 1, rad: 40, sh: 0 }, bar: '#e5386d', bgm: 'bright', sfx: ['pop', 'ding'], on: { title: 1, mark: 1, zoom: 1, bar: 1, tag: 1, bgm: 1 } },
  story: { n: '사건 이야기', cap: 'dim', capx: { size: 68, hl: '#ff9c8a' }, title: { font: 'Black Han Sans', size: 100, color: '#ffffff', hl: '#ff6b57', stroke: '#000000', sw: 20, sh: .7, y: .14 }, tag: { size: 40, color: '#ffffff', stroke: '', sw: 0, box: '#a02a20', boxA: 1, rad: 4, sh: 0 }, bar: '#ff6b57', bgm: 'tense', sfx: ['boom', 'boom'], on: { title: 1, mark: 1, zoom: 1, bar: 0, tag: 1, bgm: 1 } },
  calm: { n: '차분하게', cap: 'calm', capx: { size: 66 }, title: { font: 'Nanum Myeongjo', size: 80, color: '#ffffff', hl: '#f3dfae', stroke: '', sw: 0, box: '#1d1d1b', boxA: .72, rad: 0, sh: 0, wide: true, y: .13 }, tag: { font: 'Gowun Dodum', size: 40, color: '#1d1d1b', stroke: '', sw: 0, box: '#f4efe4', boxA: .95, rad: 6, sh: 0 }, bar: '#f3dfae', bgm: 'calm', sfx: ['swish', 'pop'], on: { title: 1, mark: 1, zoom: 0, bar: 0, tag: 1, bgm: 1 } },
};
LOOKSET.auto = { n: '알아서 고르기', auto: true, on: { title: 1, subj: 1, mark: 1, zoom: 1, num: 1, bar: 1, tag: 1, bgm: 0 } };
for (const k in LOOKSET) Object.assign(LOOKSET[k].on, { subj: 1, num: k === 'calm' ? 0 : 1 });
/* 말한 내용에 맞는 모양: 사건 이야기면 사건 이야기, 조언이면 제목판 */
const cnt = (t, re) => (t.match(re) || []).length, lookFor = t => cnt(t, /사건|피해자|범인|징역|구속|살인|폭행|충격|놀라|황당|맡았/g) > cnt(t, /하셔야|하시면|확인|방법|첫째|둘째|기억하|준비|신청|서류|주의/g) ? 'story' : 'board';
/* 주제: 말에 자주 나온 분야 이름. 뚜렷하지 않으면 비워 둔다. */
const FIELDS = [['전세 사기', /전세\s?사기/g, 3], ['전세·보증금', /전세|보증금|임대차|임차|집주인|세입자|확정일자/g], ['이혼', /이혼|위자료|재산\s?분할|양육/g], ['상속', /상속|유언|유류분/g], ['음주운전', /음주/g, 2], ['교통사고', /교통사고|뺑소니|블랙박스/g], ['성범죄', /성범죄|성폭력|성폭행|추행|불법\s?촬영/g], ['학교폭력', /학교\s?폭력|학폭/g, 2], ['마약', /마약|필로폰|대마/g], ['명예훼손', /명예\s?훼손|모욕|악플/g], ['살인 사건', /살인|살해/g], ['폭행', /폭행|상해/g], ['횡령·배임', /횡령|배임/g], ['사기', /사기/g], ['임금·해고', /해고|임금|퇴직금/g], ['회생·파산', /회생|파산|면책/g], ['스토킹', /스토킹/g, 2], ['층간소음', /층간\s?소음/g, 2], ['형량', /징역|벌금|형량|집행유예|양형/g], ['고소·수사', /고소|고발|수사|경찰|검찰|구속/g], ['계약', /계약/g]];
function subject(ws, main = '') { const t = (ws || []).map(w => w.text.trim()).join(' ').replace(/\*/g, ''); let b = FIELDS.some(f => f[0] === main && cnt(t, f[1])) ? main : '', v = 1.5; for (const [n, re, k = 1] of FIELDS) { const q = cnt(t, re) * k; if (q > v) { v = q; b = n; } } return b; }
const DECOS = { num: '숫자와 "첫째, 둘째"를 크게 띄우기', mark: '자막에서 중요한 말 색칠하기', zoom: '핵심 문장에서 화면 키우기', bar: '진행 막대', tag: '이름표', bgm: '배경음' };
let DO = null; const decoOpt = () => DO ||= (o => ({ look: o.look === 'none' || LOOKSET[o.look] ? o.look : 'auto', on: { ...LOOKSET[LOOKSET[o.look] ? o.look : 'auto'].on, ...o.on }, tag: o.tag || '', fx: o.fx }))(recall('deco', {}));
const decoSave = () => keep('deco', DO);
/* 자동 효과음: 처음에는 꺼 둔다. '' 넣지 않음, 'auto' 꾸미기 모양에 맞게, 그 밖에는 SFX 이름 */
const FXW = { start: ['썸네일이 끝나고 시작할 때', 0], key: ['핵심 문장에서 화면이 커질 때', 1] }, fxOpt = () => decoOpt().fx ||= { start: '', key: '', vol: .35 };
const fxOf = (w, K) => { const k = fxOpt()[w]; return k === 'auto' ? K.sfx[FXW[w][1]] : k; }, autoFxs = () => P.items.filter(i => i.deco && i.role === 'sfx');
/* 화면이 커지는 자리. 키운 조각이 없으면 핵심 문장 자리 */
const keyAt = P => { const o = []; let on = false; for (const { c, t } of layMain(P)) { if (c.dz && !on) o.push(t); on = !!c.dz; } return o.length ? o : keysOf(sentencesOf(wordsOfCaps().ws), bodyEnd(P) || total(P)).map(k => Math.max(0, k.s - .06)); };
function putFx(P, K) {
  P.items = P.items.filter(i => !(i.deco && i.role === 'sfx')); const end = bodyEnd(P) || total(P), put = (w, t) => { const k = fxOf(w, K); if (!k) return; const a = SFX.get(k), d = Math.min(a.dur, end - t); if (d > .1) P.items.push({ id: uid(), kind: 'audio', deco: true, role: 'sfx', a: a.id, t, d, in: 0, vol: fxOpt().vol, fi: 0, fo: 0, duck: false, nr: false, fx: 'none', loop: false }); };
  put('start', coverEnd(P)); if (fxOpt().key) keyAt(P).forEach(t => put('key', t));
}
const fxHTML = () => { const o = fxOpt(), n = autoFxs().length, L = { '': '넣지 않음', auto: '꾸미기 모양에 맞게', ...Object.fromEntries(SFX.list.map(s => [s.k, s.name])) }; return Object.entries(FXW).map(([w, [t]]) => `<label class="sel"><span>${t}</span><select data-fxw="${w}">${opts(L, o[w])}</select></label>`).join('') + (o.start || o.key ? `<label class="sel"><span>크기</span><input type="range" data-fxv min=".05" max="1" step=".05" value="${o.vol}"></label>` : '') + (n ? `<button type="button" class="wide" data-fxx>지금 들어 있는 자동 효과음 ${n}개 모두 빼기</button>` : ''); };
const fxUI = () => `<div class="fxbox">${fxHTML()}</div>`;
function fxPaint() { const h = fxHTML(); $$('.fxbox').forEach(b => { if (b.dataset.h === h || document.activeElement?.type === 'range' && b.contains(document.activeElement)) return; b.dataset.h = h; b.innerHTML = h; }); }
function bindFx() {
  fxPaint(); const live = tag => { decoSave(); if (P.main.length && P.lk && P.items.some(i => i.deco)) edit(P => putFx(P, LOOKSET[P.lk] || LOOKSET.board), tag); fxPaint(); };
  $$('.fxbox').forEach(b => { b.onchange = e => { const w = e.target.dataset.fxw; if (!w) return; fxOpt()[w] = e.target.value; const k = fxOf(w, LOOKSET[P.lk] || LOOKSET.board); if (k) hear(SFX.get(k)); live(); }; b.oninput = e => { if (e.target.dataset.fxv === undefined) return; fxOpt().vol = +e.target.value; live('fxv'); }; b.onclick = e => { if (e.target.dataset.fxx === undefined) return; Object.assign(fxOpt(), { start: '', key: '' }); decoSave(); edit(P => { P.items = P.items.filter(i => !(i.deco && i.role === 'sfx')); }); fxPaint(); toast('자동으로 들어간 효과음을 모두 뺐습니다. 다음 영상에도 넣지 않습니다.', false, true); }; });
}

/* 제목: 실제로 한 말에서만 뽑는다. 뜻이 뒤집히지 않도록 문장 앞의 조건은 빼지 않고, 길면 통째로 다른 문장을 고른다. */
const HEADS = /^((그런데|근데|그래서|그러니까|그리고|하지만|사실은?|이제|자|네|음|어|뭐|아니|일단|정말|제가)[,.]?\s+)+/;
function headline(ws) {
  let best = '', bv = -1e9; const S = sentencesOf(ws || []); S.forEach((x, i) => {
    let t = x.text.replace(/\*/g, '').replace(/\s+/g, ' ').trim().replace(HEADS, '').replace(/[.,!~…\s]+$/, '').replace(/(않았|했|였|았|었|있|없|됐|갔|왔)다는 (겁니다|거예요|것입니다|거죠)$/, '$1다'), n = t.length; if (n < 6) return;
    let v = 0; for (const [re, w] of HOOK) v += w * Math.min(2, (t.match(re) || []).length); v -= (t.match(DULL) || []).length * 5; if (/^(이|그|저)(걸|것|거|건|게|런|렇|분|때)/.test(t)) v -= 2; if (n > 34) v -= (n - 34) * .25; if (n < 12) v -= 1.5; if (/\d/.test(t)) v += 1; if (/\?$/.test(t)) v += 1; if (/(데요|는데|거든요|니까|니까요|고요|면서)$/.test(t)) v -= 3; v -= i * .05;
    if (v > bv) { bv = v; best = t; }
  });
  if (best.length > 40) { let c = ''; for (const w of best.split(' ')) { if ((c + ' ' + w).length > 36) break; c += (c ? ' ' : '') + w; } best = c + '…'; } return best;
}
/* 제목 줄을 고르게 나눈다 */
function balance(t, max = 13) { if (t.includes('\n')) return t; const n = Math.min(3, Math.ceil(t.replace(/\*/g, '').length / max)); if (n < 2) return t; const w = t.split(' ').filter(Boolean); let best = t, bv = 1e9; const go = (i, k, l) => { if (k === 1) { const a = [...l, w.slice(i).join(' ')], v = Math.max(...a.map(x => x.length)) + a.slice(0, -1).filter(x => /(^|\s)\S$/.test(x)).length * 2.5; if (w.length > i && v < bv) { bv = v; best = a.join('\n'); } return; } for (let j = i + 1; j < w.length; j++) go(j, k - 1, [...l, w.slice(i, j).join(' ')]); }; go(0, n, []); return best; }
const bareT = t => t.replace(/[*.,!?~…"'“”]+$/g, '').replace(/^[*"'“”]+/, '');
const NUMW = /^[^\d]{0,2}\d[\d,.]*\s*(만|억|천|백|원|명|년|개월|채|%|퍼센트|배|건|일|번|살|평|세)/, KEYW = /^(놀라|충격|황당|심각|억울|소름|의외|꼭$|반드시|절대|주의|조심|핵심|징역|벌금|구속|무죄|유죄|사기|횡령|폭행|이혼|위자료|보증금|손해배상|고소|처벌|피해자|공짜|불법|위험)/;
function markWords(text, n = 1) { if (text.includes('*')) return text; let k = 0; const p = text.split(/(\s+)/), hit = p.map(w => NUMW.test(w) ? 2 : KEYW.test(w) ? 1 : 0); for (const lv of [2, 1]) p.forEach((w, i) => { if (hit[i] !== lv || k >= n) return; k++; let j = i; while (lv === 2 && /[\d만억천백]$/.test(p[j]) && p[j + 1] === ' ' && /^(\d[\d,.]*\s*)?(만|억|천|백|원|명|년|개월|채|퍼센트|배|건)/.test(p[j + 2] || '')) { j += 2; hit[j] = 0; } hit[i] = 0; p[i] = '*' + p[i]; const e = p[j].match(/[.,!?~…]*$/)[0]; p[j] = p[j].slice(0, p[j].length - e.length) + '*' + e; }); return p.join(''); }
/* 지금 자막을 원본 시각의 낱말로 되돌린다 */
function wordsOfCaps() { const lay = layMain(P), o = []; for (const c of caps()) { const w = c.text.replace(/\*/g, '').split(/\s+/).filter(Boolean); w.forEach((x, i) => { const at = c.w?.length === w.length ? c.w[i] : c.d * i / w.length, nx = c.w?.length === w.length && i + 1 < w.length ? c.w[i + 1] : c.d * (i + 1) / w.length; o.push({ text: x, s: c.t + at, e: Math.max(c.t + at + .05, c.t + nx - .02) }); }); } return { ws: o, lay }; }

/* 이름표는 제목 바로 아래에 둔다. 얼굴과 자막을 가리지 않는 자리다. */
const tagY = (title, st, W, H) => { if (!title) return .07; const m = layText(mkCanvas(1, 1).getContext('2d'), title, st, W, H); return (st.y * H + m.h / 2 + m.px * (st.box ? .35 : .1) + 50 * m.u) / H; }, perLine = (st, land) => Math.round((land ? 1900 : 1080) / st.size);

/* 제목 크기는 글자 수에 맞춘다: 짧으면 크게, 길면 두 줄에 들어가게 */
const titleStyle = (K, t, k = 1) => { const n = (t || '').replace(/[*\n]/g, '').length; return headMine(K, { ...BASE, ...K.title, size: Math.round(K.title.size * k * (n <= 11 ? 1.22 : n <= 20 ? 1.05 : n <= 26 ? .92 : .84)), anim: 'none' }); };
const subjStyle = (K, TS, tx, W, H) => { const m = layText(mkCanvas(1, 1).getContext('2d'), tx, TS, W, H); return { font: TS.font, size: 46, color: K.title.hl, stroke: TS.stroke, sw: TS.sw * .6, sh: TS.sh, box: '', anim: 'none', y: +Math.max(.03, (TS.y * H - m.h / 2 - 34 * m.u) / H).toFixed(3) }; };

function undress(P) { P.items = P.items.filter(i => !i.deco); for (const i of P.items) if (i.mk) { i.text = i.text.replace(/\*/g, ''); delete i.mk; } const o = []; for (const c of P.main) { if (c.dz) { [c.x, c.y, c.scale] = c.dz; delete c.dz; } const l = o.at(-1); if (c.dcut && l && l.a === c.a && Math.abs(l.out - c.in) < 1e-6 && l.speed === c.speed) { l.out = c.out; l.fo = c.fo; } else o.push(c); delete c.dcut; } P.main = o; if (P.decoBar) { P.bar.on = false; delete P.decoBar; } }
/* 맨 위 제목: 영상이 나오는 동안 계속 떠 있다(full). 제목을 지우면 주제가 그 자리에 오고, 둘 다 지우면 아무것도 나오지 않는다. */
function putHead(P, K, title, subj, tag) {
  P.items = P.items.filter(i => !i.hd); const land = P.w > P.h, head = (title || subj || '').trim(), TS = titleStyle(K, head, land ? .8 : 1), tx = head ? balance(head, perLine(TS, land)) : '', done = [], put = (text, st, x) => P.items.push({ id: uid(), kind: 'text', deco: true, hd: true, full: true, t: 0, d: bodyEnd(P) || total(P), text, st: { ...BASE, ...st }, ...x }), about = title && subj && subj !== title ? subj : ''; if (about) { TS.y += .012; const m = layText(mkCanvas(1, 1).getContext('2d'), tx, TS, P.w, P.h); TS.y = +Math.max(TS.y, .035 + (m.h / 2 + 62 * m.u) / P.h).toFixed(3); } P.lk = Object.keys(LOOKSET).find(k => LOOKSET[k] === K);
  if (tx) { put(markWords(tx), TS, { dt: true }); done.push('제목'); } if (about) { put(about, subjStyle(K, TS, tx, P.w, P.h), { ds: true }); done.push('주제'); } if (tag) { put(tag, { ...K.tag, y: +tagY(tx, TS, P.w, P.h).toFixed(3), anim: 'none' }, { dg: true }); done.push('이름표'); } return done;
}
const headOf = P => { const g = k => P.items.find(i => i[k])?.text.replace(/\*/g, '').replace(/\n/g, ' ') || ''; return { title: g('dt'), subj: g('ds'), tag: g('dg') }; };
const reHead = P => { if (P.items.some(i => i.hd)) { const h = headOf(P); putHead(P, LOOKSET[P.lk] || LOOKSET.board, h.title || h.subj, h.title ? h.subj : '', h.tag); } };
const headUI = () => { const h = headOf(P); return `<h2>맨 위 제목</h2><p class="hint">영상이 나오는 동안 계속 떠 있습니다.</p><div class="tt"><div class="row"><input id="hdt" aria-label="제목" placeholder="제목 없음" value="${esc(h.title)}"><button id="hdx">지우기</button></div><input class="ttl" id="hds" aria-label="주제" placeholder="제목 위 작은 주제 (비워도 됨)" value="${esc(h.subj)}"></div><button class="wide" id="hdauto">말한 내용으로 다시 짓기</button><button class="wide" id="hdsay" ${introOf(P) ? '' : 'hidden'}>맨 앞 나레이션도 이 제목으로 다시 읽기</button>`; };
function bindHead() { if (!$('#hdt')) return; const set = () => { if (!P.main.length) return; edit(P => putHead(P, LOOKSET[P.lk] || LOOKSET.board, $('#hdt').value.trim(), $('#hds').value.trim(), headOf(P).tag), 'head'); }; $('#hdt').oninput = $('#hds').oninput = set; $('#hdsay').onclick = () => introNow(); $('#hdx').onclick = () => { $('#hdt').value = $('#hds').value = ''; set(); toast('제목을 지웠습니다.'); }; $('#hdauto').onclick = () => { const { ws } = wordsOfCaps(); if (!ws.length) return toast('자막이 있어야 제목을 지을 수 있습니다. "이 모양으로 꾸미기"를 누르면 자막부터 만듭니다.'); $('#hdt').value = headline(ws); $('#hds').value = subject(ws); set(); }; }
/* 핵심 문장: 전체의 3분의 1까지, 서로 떨어지게 */
function keysOf(S, end) { const V = S.map(x => { let v = 0; for (const [re, w] of HOOK) v += w * Math.min(2, (x.text.match(re) || []).length); return { ...x, v: v - (x.text.match(DULL) || []).length * 3 }; }).filter(x => x.v > .9 && x.e - x.s > .8 && x.s > 1).sort((a, b) => b.v - a.v), key = []; let sum = 0; for (const x of V) if (sum + x.e - x.s < end * .4 && key.length < Math.max(1, Math.round(end / 9)) && key.every(k => x.s > k.e + 1.2 || x.e < k.s - 1.2)) { key.push(x); sum += x.e - x.s; } return key; }
/* 지금 작업 P를 꾸민다. title이 null이면 자막에서 뽑고, ''이면 넣지 않는다. */
function dress(title = null, subj = null) {
  const o = decoOpt(), bare = o.look === 'none', on = bare ? {} : o.on, K = LOOKSET[o.look === 'auto' || bare ? lookFor(caps().map(c => c.text).join(' ')) : o.look]; edit(P => undress(P));
  const end = bodyEnd(P) || total(P), { ws } = wordsOfCaps(), S = sentencesOf(ws), done = [], land = P.w > P.h; if (!end) return done; const about = subj ?? subject(ws), head = title ?? headline(ws);
  const key = keysOf(S, end);
  edit(P => {
    if (!bare && P.capKey !== 'mine' && P.capOwn !== o.look) { const { x, y, kara } = P.cap; P.cap = { ...BASE, ...STYLES[K.cap][1], ...K.capx, x, y, kara }; P.capKey = K.cap; }
    done.push(...putHead(P, K, head, about, on.tag ? o.tag.trim() : ''));
    if (on.mark) { let n = 0; for (const i of P.items) if (i.kind === 'cap' && !i.text.includes('*')) { const t = markWords(i.text); if (t !== i.text) { i.text = t; i.mk = true; n++; } } if (n) done.push(`강조 ${n}곳`); }
    if (on.num) { let last = -9, n = 0; for (let i = 0; i < ws.length && n < 5; i++) { const w = bareT(ws[i].text), nx = ws[i + 1] ? bareT(ws[i + 1].text) : ''; let t = w.match(/^(첫째|둘째|셋째|넷째)$/)?.[0] || w.match(/^\d[\d,.]*\s?(만|억|천|백)*\s?(원|명|년|개월|채|%|퍼센트|배|건|평)/)?.[0] || ''; if (!t && /^\d[\d,.]*(만|억|천|백)*$/.test(w)) { const q = nx.match(/^(\d[\d,.]*)?(만|억|천|백)*\s?(원|명|년|개월|채|퍼센트|배|건|평)/)?.[0]; if (q) t = w + ' ' + q; } if (!t || ws[i].s - last < 2.5 || ws[i].s > end - .9) continue; last = ws[i].s; n++; P.items.push({ id: uid(), kind: 'text', deco: true, t: ws[i].s, d: Math.min(1.5, end - ws[i].s), text: t, st: { ...BASE, font: 'Black Han Sans', size: land ? 130 : 170, color: K.title.hl, stroke: '#141414', sw: 30, sh: .6, y: land ? .62 : .64, anim: 'pop' } }); } if (n) done.push(`큰 글씨 ${n}곳`); }
    if (on.zoom && key.length) {
      const out = []; let t = 0; for (const c of P.main) { const d = clen(c), pts = [0, d]; for (const k of key) for (const q of [k.s - .06, k.e + .08]) if (q > t + .35 && q < t + d - .35) pts.push(q - t); pts.sort((a, b) => a - b); for (let i = 0; i + 1 < pts.length; i++) { const s = pts[i], e = pts[i + 1], m = t + (s + e) / 2, q = i || pts.length > 2 ? structuredClone(c) : c; if (e - s < .02) continue; if (i) { q.id = uid(); q.tr = { type: 'none', d: .5 }; q.fi = 0; q.dcut = true; } if (i + 2 < pts.length) q.fo = 0; q.in = c.in + s * c.speed; q.out = c.in + e * c.speed;
        if (c.fit !== 'contain' && c.zoom === 'none' && key.some(k => m >= k.s - .06 && m <= k.e + .08)) { const z = c.fit === 'cover' ? 1.16 : 1.1, py = c.fit === 'cover' ? -.09 : 0; q.dz = [c.x, c.y, c.scale]; q.scale = +(c.scale * z).toFixed(3); q.x = c.x * z; q.y = py + (c.y - py) * z; } out.push(q); } t += d; } P.main = out; done.push(`확대 ${key.length}곳`); }
    if (on.bar && !P.bar.on) { P.bar = { ...P.bar, on: true, color: K.bar }; P.decoBar = true; done.push('진행 막대'); }
    const snd = (a, role, t, d, vol) => P.items.push({ id: uid(), kind: 'audio', deco: true, role, a: a.id, t, d, in: 0, vol, fi: role === 'bgm' ? .5 : 0, fo: role === 'bgm' ? 1.5 : 0, duck: role === 'bgm', nr: false, fx: 'none', loop: role === 'bgm' });
    if (on.bgm && !P.items.some(i => i.role === 'bgm')) { { const b = mySet()?.bgm; snd(BGM.get(b?.k || K.bgm), 'bgm', 0, end, b?.vol ?? .3); } done.push('배경음'); }
    if (!bare) { putFx(P, K); if (P.items.some(i => i.deco && i.role === 'sfx')) done.push('효과음'); }
  }); return done;
}

/* 고르는 화면: 쇼츠 따기와 자동 탭에서 함께 쓴다 */
const decoUI = () => { const o = decoOpt(); return `<div class="looks">${Object.entries({ auto: LOOKSET.auto, ...LOOKSET, none: { n: '제목만' } }).map(([k, l]) => `<button data-look="${k}" aria-pressed="${k === o.look}"><canvas width="216" height="384"></canvas><span>${l.n}</span></button>`).join('')}</div>${o.look === 'none' ? '' : `<input class="ttl" id="dctag" aria-label="이름표" placeholder="이름표 (예: ○○○ 변호사)" value="${esc(o.tag)}"><details data-d="dcopt" ${OPEN.has('dcopt') ? 'open' : ''}><summary>꾸밀 것 고르기</summary>${Object.entries(DECOS).map(([k, n]) => chk('dc-' + k, o.on[k], n)).join('')}<h3>자동 효과음</h3>${fxUI()}</details>`}`; };
function lookPic(c, k, g) {
  const o = decoOpt(), bare = k === 'none', L = k === 'auto' || bare ? LOOKSET[lookFor(g?.text || '')] : LOOKSET[k], x = c.getContext('2d'), W = c.width, H = c.height, d = () => { x.fillStyle = '#3a3f47'; x.fillRect(0, 0, W, H); const im = g?.im; if (im) { const s = Math.max(W / im.width, H / im.height); x.drawImage(im, W / 2 - (g.fx ?? .5) * im.width * s, (H - im.height * s) / 2, im.width * s, im.height * s); if ((g.fx ?? .5) * im.width * s < W / 2 || (1 - (g.fx ?? .5)) * im.width * s < W / 2) { const l = clamp(W / 2 - (g.fx ?? .5) * im.width * s, W - im.width * s, 0); x.drawImage(im, l, (H - im.height * s) / 2, im.width * s, im.height * s); } }
    const put = (t, st, kind = 'text') => drawText(x, W, H, { text: t, d: 9, kind }, { ...BASE, ...st, anim: 'none' }, 5); if (L) { const hd = g ? g.title || g.subj || '' : '여기에 제목이 들어갑니다', TS = titleStyle(L, hd), ti = hd ? balance(hd, perLine(TS)) : '', sb = g ? (g.title ? g.subj : '') : '주제'; if (sb) TS.y += .012; if (ti) put(markWords(ti), TS); if (ti && sb) put(sb, subjStyle(L, TS, ti, W, H)); if (!bare && o.on.tag && o.tag) put(o.tag, { ...L.tag, y: tagY(ti, TS, W, H) }); if (!bare && o.on.bar) { x.fillStyle = L.bar; x.fillRect(0, H - 5, W * .4, 5); } } put(!bare && o.on.mark ? '자막은 *이렇게*' : '자막은 이렇게', !bare ? { ...STYLES[L.cap][1], ...L.capx, y: .76 } : { ...STYLES.basic[1], y: .76 }, 'cap'); };
  d(); for (const f of new Set([L?.title.font, L && STYLES[L.cap][1].font, L?.tag.font, 'Noto Sans KR'].filter(Boolean))) document.fonts.load(`${FONTS[f][1]} 40px "${f}"`, '여기에 제목이 들어갑니다 주제 자막은 이렇게' + (g?.title || '') + (g?.subj || '') + o.tag).then(d).catch(() => { });
}
async function bindDeco(redo, g) {
  bindFx();
  $$('[data-look]').forEach(b => b.onclick = () => { const o = decoOpt(), k = b.dataset.look; o.look = k; if (LOOKSET[k]) o.on = { ...LOOKSET[k].on }; decoSave(); redo(); }); const all = () => $$('[data-look]').forEach(b => lookPic(b.querySelector('canvas'), b.dataset.look, g));
  for (const k in DECOS) { const e = $('#dc-' + k); if (e) e.onchange = () => { DO.on[k] = e.checked; decoSave(); all(); }; } if ($('#dctag')) $('#dctag').oninput = e => { DO.tag = e.target.value; decoSave(); all(); };
  if (g?.pic && !g.im) { const im = new Image; im.src = g.pic; await im.decode().catch(() => { }); if (im.width) g.im = im; } all();
}
const dressNow = () => withJob('영상 꾸미기', async () => { if (!P.main.length) throw new Error('영상을 먼저 넣어 주세요.'); pause(); await ready(); const n0 = undo.length, snap = JSON.stringify(P); let bad = ''; try { if (!caps().length && P.main.some(c => A.get(c.a)?.hasA)) await autoCap(m => { jobCheck(); jobSay('자막: ' + m, SO.p); }); } catch (e) { if (e.message === '취소') { undo.length = n0; P = JSON.parse(snap); panel(); redraw(); throw e; } console.warn(e); bad = ' 자막은 만들지 못했습니다.'; } const h = headOf(P), old = P.lk && P.items.some(i => i.deco), done = old ? dress(h.title, h.subj) : dress(); undo.length = n0; undo.push(snap); sel.clear(); panel(); panels(); redraw(); toast((decoOpt().look === 'none' ? '제목만 남기고 자동으로 꾸민 것을 걷어 냈습니다.' : done.length ? `꾸미기를 마쳤습니다: ${done.join(', ')}. 되돌리기 한 번이면 모두 취소됩니다.` : '넣을 것이 없습니다.') + bad); });
