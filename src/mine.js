/* 내 설정: 이번에 쓴 설정을 이름 붙여 기억하고, 다음 영상에 그대로 쓴다. 이 브라우저에만 저장한다. */
const MY = { list: [], cur: '', raw: false }; try { Object.assign(MY, JSON.parse(localStorage.getItem('hc-sets'))); } catch { }
const myKeep = () => keep('sets', { list: MY.list, cur: MY.cur }), mySet = () => MY.list.find(s => s.name === MY.cur), pickK = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
const CLK = ['mode', 'hide', 'pick', 'top', 'max', 'hard', 'bridge', 'trim', 'layout', 'cap', 'thumb', 'cut', 'file', 'one'], VOK = ['voice', 'speed', 'cap', 'mute', 'place'], STK = ['font', 'size', 'color', 'hl', 'stroke', 'sw', 'box', 'boxA', 'rad', 'sh', 'anim'];
const diffSt = (a, b) => STK.filter(k => a[k] !== b[k]);
function mineNow(name) {
  const o = structuredClone(decoOpt()), old = mySet() || {}, s = { name, clip: pickK(CLP, CLK), cut: { ...CUT }, auto: { ...AUTO }, vo: pickK(VO, VOK), intro: { ...INTRO }, so: { lang: SO.lang, len: SO.len }, deco: o };
  if (!P.main.length) return { ...pickK(old, ['cap', 'bar', 'th', 'head', 'bgm', 'land']), ...s };
  const K = P.lk && LOOKSET[P.lk], done = P.items.some(i => i.deco && !i.hd), base = done && K ? { ...BASE, ...STYLES[K.cap][1], ...K.capx } : { ...BASE, ...STYLES.basic[1] };
  s.land = P.w > P.h; s.cap = { x: P.cap.x, y: P.cap.y, kara: !!P.cap.kara }; if (diffSt(P.cap, base).length) s.cap.st = { ...pickK(P.cap, STK), key: P.capKey };
  s.bar = P.bar.on && !P.decoBar ? { ...P.bar } : null; if (P.th) s.th = pickK(P.th, ['look', 'size', 'y']); else s.th = old.th;
  const d = P.items.find(i => i.dt); if (d && K) { const Q = structuredClone(P), h = headOf(P); MY.raw = true; try { putHead(Q, K, h.title, h.subj, h.tag); } finally { MY.raw = false; } const q = Q.items.find(i => i.dt)?.st, df = q && diffSt(d.st, q).filter(k => k !== 'size'), k = q ? d.st.size / q.size : 1, dy = q ? d.st.y - q.y : 0; s.head = q && (df.length || Math.abs(k - 1) > .02 || Math.abs(dy) > .004) ? { lk: P.lk, st: pickK(d.st, df), k, dy } : null; } else s.head = old.head;
  const b = P.items.find(i => i.role === 'bgm' && /^bgm:/.test(i.a)); if (b) { o.on.bgm = true; if (!K || b.a !== 'bgm:' + K.bgm || Math.abs(b.vol - .3) > .01) s.bgm = { k: b.a.slice(4), vol: b.vol }; } else if (done) o.on.bgm = false; if (done && !P.items.some(i => i.deco && i.role === 'sfx')) o.on.sfx = false;
  return s;
}
function useMine(s, now = true) { Object.assign(CLP, s.clip); Object.assign(CUT, s.cut); Object.assign(AUTO, s.auto); Object.assign(VO, s.vo); Object.assign(INTRO, s.intro); Object.assign(SO, s.so); DO = structuredClone(s.deco); decoSave(); MY.cur = s.name; myKeep(); if (now) { CLP.list?.forEach(g => delete g.intro); if (!P.main.length) dressMine(P); panel(); panels(); redraw(); } }
/* 새로 시작하는 작업에 자막 모양과 진행 막대를 입힌다. 가로·세로가 다르면 자막 높이는 건드리지 않는다 */
function dressMine(P) { const s = mySet(); if (!s?.cap) return; const { st, x, y, kara } = s.cap; P.cap.kara = kara; if (s.land === P.w > P.h) Object.assign(P.cap, { x, y }); if (st) { const { key, ...q } = st; Object.assign(P.cap, q); P.capKey = key; P.capOwn = s.deco.look; } if (s.bar) P.bar = { ...s.bar }; }
/* 손으로 고친 제목 모양: 같은 꾸미기를 쓸 때만 따라간다 */
function headMine(K, st) { const h = !MY.raw && mySet()?.head; if (h && LOOKSET[h.lk] === K) { Object.assign(st, h.st); st.size = Math.round(st.size * h.k); st.y += h.dy; } return st; }
const myLine = s => [s.deco.look === 'none' ? '제목만' : (LOOKSET[s.deco.look]?.n || '꾸미기 자동'), s.intro.on ? `제목 읽고 시작 (${TTS.VOICES[s.vo.voice].split(' · ')[0]})` : '바로 본론', `${s.clip.max}초 안팎`, s.clip.hide === 'none' ? '' : '다른 얼굴 가림'].filter(Boolean).join(' · ');
function myDlg() {
  const paint = () => { const nm = $('#myname').value.trim(); $('#mysave').textContent = MY.list.some(s => s.name === nm) ? '이 이름에 덮어쓰기' : '지금 설정 기억하기'; }, draw = () => { $('#mylist').innerHTML = MY.list.length ? MY.list.map((s, i) => `<div class="item"><div><b>${esc(s.name)}</b><small>${esc(myLine(s))}</small></div>${s.name === MY.cur ? '<small class="now">쓰는 중</small>' : `<button class="go" data-mu="${i}">쓰기</button>`}<button data-md="${i}">지우기</button></div>`).join('') : '<p class="hint">아직 기억한 설정이 없습니다.</p>'; $$('[data-mu]').forEach(b => b.onclick = () => { const s = MY.list[b.dataset.mu]; useMine(s); draw(); toast(`"${s.name}" 설정을 쓰고 있습니다.`); }); $$('[data-md]').forEach(b => b.onclick = () => { const [s] = MY.list.splice(b.dataset.md, 1); if (MY.cur === s.name) MY.cur = ''; myKeep(); draw(); paint(); panel(); }); };
  $('#myname').value = MY.cur && INTRO.on === mySet()?.intro.on ? MY.cur : INTRO.on ? '제목 읽고 시작' : '바로 본론'; $('#myname').oninput = paint; $('#mysave').onclick = () => { const name = $('#myname').value.trim(); if (!name) return $('#myname').focus(); const s = mineNow(name), i = MY.list.findIndex(x => x.name === name); i < 0 ? MY.list.push(s) : MY.list[i] = s; MY.cur = name; DO = structuredClone(s.deco); decoSave(); myKeep(); draw(); paint(); panel(); toast(`"${name}" 설정을 기억했습니다. 다음에도 이 설정으로 시작합니다.`); };
  draw(); paint(); $('#mydlg').showModal();
}
/* 기억한 설정으로 처음부터 끝까지 */
async function shortsNow() {
  if (job.on || SO.run) return toast('지금 하는 일이 끝난 뒤에 눌러 주세요.'); if (CLP.file && await saveDir() === false) return; setTab('clip'); CLP.run = true;
  if (!CLP.people || !A.get(CLP.a)) await scanFaces(); else if (!CLP.list && CLP.me.size) return partsJob(); runOn();
}
function runOn() { if (!CLP.run) return; if (!CLP.people || CLP.me.size && !CLP.list) { CLP.run = false; return; } if (!CLP.list) return toast('본인 얼굴을 누르고 "쇼츠 후보 찾기"를 누르면 끝까지 만들어 줍니다.'); CLP.run = false; return makeShorts(); }
const mineUI = () => MY.list.length ? `<h2>내 설정으로 바로 만들기</h2><select id="myset" aria-label="쓸 설정">${MY.cur ? '' : '<option value="">설정 고르기</option>'}${MY.list.map((s, i) => `<option value="${i}" ${s.name === MY.cur ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>${MY.cur ? `<p class="hint">${esc(myLine(mySet()))}</p>${longVideos().length ? '<button class="big" id="mygo">쇼츠까지 한 번에 만들기</button>' : ''}<button class="${longVideos().length ? 'wide' : 'big'}" id="myed">이 영상 전체를 편집하기</button>` : ''}` : '';
function paintMine() { const e = $('#mybox'); if (!e) return; const h = P.main.length || longVideos().length ? mineUI() : ''; if (e.dataset.h === h) return; e.dataset.h = h; e.innerHTML = h; if ($('#myset')) $('#myset').onchange = x => x.target.value !== '' && useMine(MY.list[x.target.value]); if ($('#mygo')) $('#mygo').onclick = shortsNow; if ($('#myed')) $('#myed').onclick = () => autoAll(AUTO); }
