/* 받은 영상 폴더: 고른 폴더에 들어온 영상을 최신순으로 보여 주고, 누르면 바로 넣는다. 읽기만 하고 파일을 고치지 않는다. */
const INB = { dir: null, ok: false, bad: '', list: [], known: new Map(), seen: null, all: false, busy: false, sig: '' };
const INVID = /\.(mp4|mov|m4v|webm|mkv)$/i, OURS = /(_쇼츠\d+| 쇼츠 \d+)( \(\d+\))?\.mp4$/;
const inReady = DB.get('indir').then(async h => { INB.dir = h || null; INB.ok = !!h && await h.queryPermission({ mode: 'read' }) === 'granted'; }).catch(() => { });
const ago = t => { const m = (Date.now() - t) / 60000, d = new Date(t); return m < 1 ? '방금' : m < 60 ? `${m | 0}분 전` : m < 1440 && d.getDate() === new Date().getDate() ? `${m / 60 | 0}시간 전` : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const mega = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'GB' : Math.max(1, Math.round(n / 1e6)) + 'MB';
async function inPick() {
  try { const h = await showDirectoryPicker({ id: 'ssokcut-in', mode: 'read', startIn: 'videos' }); Object.assign(INB, { dir: h, ok: true, bad: '', list: [], seen: null, all: false }); INB.known.clear(); DB.set('indir', h).catch(() => { }); await inScan(true); }
  catch (e) { if (e.name !== 'AbortError') toast('폴더를 열지 못했습니다: ' + e.message, true); }
}
async function inOpen() { try { INB.ok = await INB.dir.requestPermission({ mode: 'read' }) === 'granted'; } catch (e) { console.warn(e); } if (INB.ok) await inScan(true); else inboxUI(); }
/* 이미 살펴본 파일은 다시 열지 않는다. 크기가 아직 변하는 파일은 받는 중으로 본다. */
async function inScan(full = false) {
  if (!INB.dir || !INB.ok || INB.busy) return; INB.busy = true; const dir = INB.dir;
  try {
    const now = new Map(); for await (const [n, h] of dir.entries()) {
      if (h.kind !== 'file' || !INVID.test(n) || OURS.test(n) || n.startsWith('.')) continue; const o = INB.known.get(n); if (o?.done && !full) { now.set(n, o); continue; }
      try { const f = await h.getFile(); const k = o && o.size === f.size ? o.k + 1 : 0; now.set(n, { n, h, size: f.size, t: f.lastModified, k, fresh: o?.fresh, wait: o?.wait, done: f.size > 0 && (o ? k > 0 && o.done || k > 1 : Date.now() - f.lastModified > 10000) }); } catch { }
    }
    if (dir !== INB.dir) return; INB.known = now; INB.bad = ''; INB.list = [...now.values()].sort((x, y) => y.t - x.t);
    const fin = INB.list.filter(x => x.done).map(x => x.n); if (INB.seen) { const add = fin.filter(n => !INB.seen.has(n)); if (add.length) toast(add.length > 1 ? `받은 영상 폴더에 새 영상 ${add.length}개가 들어왔습니다.` : `새 영상이 들어왔습니다: ${add[0]}`); add.forEach(n => { INB.seen.add(n); now.get(n).fresh = true; }); } else INB.seen = new Set(fin);
  } catch (e) { console.warn(e); if (dir === INB.dir) { if (e.name === 'NotAllowedError') INB.ok = false; else INB.bad = '폴더를 찾을 수 없습니다. 옮겼거나 지웠으면 다시 골라 주세요.'; INB.list = []; } }
  finally { INB.busy = false; } inboxUI();
}
async function inTake(n) {
  const x = INB.known.get(n); if (!x || x.wait) return; x.wait = true; inboxUI();
  try { const file = await x.h.getFile(); await importFiles([{ file, handle: x.h }]); x.fresh = false; } catch (e) { toast(e.name === 'NotFoundError' ? '파일이 폴더에 없습니다.' : '영상을 넣지 못했습니다: ' + e.message, true); } x.wait = false; inScan(true);
}
function inboxUI() {
  const e = $('#inbox'); if (!e || !self.showDirectoryPicker) return; let h;
  if (!INB.dir) h = '<h2>받은 영상 폴더</h2><button class="wide plain" data-ib="pick">폴더 고르기</button><p class="hint">한 번 골라 두면 그 폴더에 받은 영상이 여기에 바로 뜹니다. "다운로드" 폴더 자체는 브라우저가 막으니 그 안에 폴더를 하나 만들어 고르세요.</p>';
  else if (!INB.ok) h = `<h2>받은 영상 폴더</h2><button class="wide plain" data-ib="open">"${esc(INB.dir.name)}" 폴더 열기</button><p class="hint">브라우저가 물으면 허용해 주세요. "방문할 때마다 허용"이 보이면 그것을 고르면 다음부터 묻지 않습니다.</p>`;
  else {
    const used = new Set(inBin().map(id => A.get(id)?.name)), L = INB.all ? INB.list : INB.list.slice(0, 5);
    h = `<div class="ibh"><h2>받은 영상 폴더</h2><button data-ib="pick" title="지금 폴더: ${esc(INB.dir.name)}">바꾸기</button></div>` + (INB.bad ? `<p class="hint">${INB.bad}</p>` : !L.length ? `<p class="hint">"${esc(INB.dir.name)}" 폴더에 영상이 없습니다. 영상이 들어오면 바로 뜹니다.</p>` : `<div class="ibl">${L.map(x => `<button data-in="${esc(x.n)}" title="${esc(x.n)}" ${x.done && !x.wait ? '' : 'disabled'}><b>${esc(x.n)}</b><small>${x.fresh ? '<em>새 영상</em> ' : ''}${x.wait ? '넣는 중' : x.done ? `${ago(x.t)} · ${mega(x.size)}${used.has(x.n) ? ' · 넣음' : ''}` : '받는 중'}</small></button>`).join('')}</div>${INB.list.length > 5 ? `<button class="wide plain" data-ib="all">${INB.all ? '접기' : `${INB.list.length - 5}개 더 보기`}</button>` : ''}`);
  }
  if (e.innerHTML && INB.sig === h) return; INB.sig = h; e.innerHTML = h;
  e.onclick = ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.in !== undefined) inTake(b.dataset.in); else if (b.dataset.ib === 'pick') inPick(); else if (b.dataset.ib === 'open') inOpen(); else { INB.all = !INB.all; inboxUI(); } };
}
inReady.then(() => INB.ok ? inScan(true) : inboxUI());
setInterval(() => { if (!document.hidden && tab === 'media' && !job.on) inScan(); }, 4000);
addEventListener('focus', () => { if (!job.on) inScan(true); });
