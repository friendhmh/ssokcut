/* 저장 이름과 폴더: 날짜_프로그램_쇼츠1.mp4, 날짜_프로그램_쇼츠1_썸네일.jpg. 폴더는 한 번 고르면 기억하고, 이미 있는 파일은 덮어쓰지 않는다. */
const SV = { d: null, p: localStorage.getItem('hc-prog') || '', dir: null };
const today = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const safeName = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim(), svNow = () => ({ d: SV.d ?? today(), p: SV.p.trim() });
function fileBase(P) { const s = P.sv || svNow(), nm = P.name || '영상'; return safeName([s.d, s.p, s.p && s.auto === nm ? `쇼츠${s.no}` : nm].filter(Boolean).join('_')).slice(0, 120); }
const dirReady = DB.get('savedir').then(h => { SV.dir = h || null; }).catch(() => { });
async function pickDir() { const h = await showDirectoryPicker({ id: 'ssokcut', mode: 'readwrite', startIn: 'videos' }); SV.dir = h; DB.set('savedir', h).catch(() => { }); svPaint(); return h; }
/* 기억한 폴더를 쓴다. 없거나 지워졌으면 고르게 한다. false면 사용자가 그만둔 것, null이면 내려받기로 저장 */
async function saveDir() {
  if (!self.showDirectoryPicker) return null; await dirReady;
  try { const h = SV.dir; if (h && (await h.queryPermission({ mode: 'readwrite' }) === 'granted' || await h.requestPermission({ mode: 'readwrite' }) === 'granted')) { for await (const _ of h.keys()) break; return h; } } catch (e) { console.warn(e); }
  try { return await pickDir(); } catch (e) { if (e.name === 'AbortError') return false; console.warn(e); return null; }
}
const inDir = async (dir, n) => { try { await dir.getFileHandle(n); return true; } catch (e) { return e.name !== 'NotFoundError'; } };
/* 같은 이름이 있으면 (2), (3)을 붙인다. 영상과 썸네일은 같은 번호를 쓴다 */
async function freeBase(dir, base, tails) { if (!dir) return base; for (let n = 1; ; n++) { const b = n > 1 ? `${base} (${n})` : base; let hit = false; for (const t of tails) hit ||= await inDir(dir, b + t); if (!hit) return b; } }
async function freeNo(dir, P, no) { for (; ; no++) { P.sv.no = no; P.name = P.sv.auto = `${P.sv.src} 쇼츠 ${no}`; const b = fileBase(P); if (!dir || !(await inDir(dir, b + '.mp4') || await inDir(dir, b + THT))) return no; } }
const THT = '_썸네일.jpg';
async function putFile(dir, name, blob) { if (!dir) return dl(blob, name); const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close(); }
/* 영상을 폴더에 쓴다. 중간에 멈추면 만들다 만 파일을 치운다 */
async function putVideo(dir, name, P, opt, onProg, ctl) {
  if (!dir) { const r = await exportVideo(P, opt, onProg, ctl); dl(r.blob, name); return r; }
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); try { return await exportVideo(P, { ...opt, writable: w }, onProg, ctl); } catch (e) { await w.abort().catch(() => { }); await dir.removeEntry(name).catch(() => { }); throw e; }
}
/* 날짜·프로그램 입력칸: 쇼츠 따기, 썸네일, 내보내기 창에서 함께 쓴다 */
const saveUI = (id, own) => { const s = own && P.sv || svNow(); return `<div class="svbox" id="${id}" ${own ? 'data-own' : ''}><label class="sel"><span>날짜</span><input type="date" data-sv="d" value="${esc(s.d)}"></label><label class="sel"><span>프로그램</span><input data-sv="p" placeholder="예: 방송 이름 (비워도 됨)" value="${esc(s.p)}"></label><p class="hint" data-sv="n"></p>${self.showDirectoryPicker ? '<div class="row"><span class="hint" data-sv="f"></span><button type="button" data-sv="b">폴더 바꾸기</button></div>' : ''}</div>`; };
function svPaint() {
  $$('.svbox').forEach(b => { const q = k => b.querySelector(`[data-sv=${k}]`), base = b.dataset.own !== undefined ? fileBase(P) : fileBase({ name: `${CLP.a && A.get(CLP.a)?.name.replace(/\.\w+$/, '') || '영상'} 쇼츠 1`, sv: { ...svNow(), no: 1, auto: `${CLP.a && A.get(CLP.a)?.name.replace(/\.\w+$/, '') || '영상'} 쇼츠 1` } }); q('n').innerHTML = `${esc(base)}.mp4<br>${esc(base + THT)}`; if (q('f')) { q('f').textContent = SV.dir ? `저장 폴더: ${SV.dir.name}` : '저장할 때 폴더를 한 번 고르면 다음부터 그 폴더에 바로 저장합니다.'; q('b').hidden = !SV.dir; } });
}
function bindSave(id) {
  const b = $('#' + id); if (!b) return; const own = b.dataset.own !== undefined, q = k => b.querySelector(`[data-sv=${k}]`), set = () => { const d = q('d').value, p = q('p').value.trim(); SV.p = p; localStorage.setItem('hc-prog', p); if (own) { P.sv = { ...P.sv, d, p }; save(); } else SV.d = d === today() ? null : d; svPaint(); };
  q('d').onchange = q('p').oninput = set; if (q('b')) q('b').onclick = () => pickDir().catch(e => e.name !== 'AbortError' && toast('폴더를 열지 못했습니다: ' + e.message, true)); dirReady.then(svPaint); svPaint();
}
