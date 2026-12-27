/* 효과음: 모두 코드로 합성하므로 저작권 걱정이 없다. */
const SFX = (() => {
  const TAU = Math.PI * 2;
  const make = (d, f) => { const n = d * SR | 0, o = new Float32Array(n); f(o, n); let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); const e = Math.min(n, 400); for (let i = 0; i < e; i++) o[n - 1 - i] *= i / e; for (let i = 0; i < n; i++) o[i] *= .8 / (m || 1); return o; };
  const tone = (o, at, d, f0, f1, amp, dec, shape = Math.sin) => { let p = 0; const s = at * SR | 0, n = d * SR | 0; for (let i = 0; i < n && s + i < o.length; i++) { const u = i / n; p += TAU * f0 * (f1 / f0) ** u / SR; o[s + i] += amp * shape(p) * Math.exp(-dec * i / SR) * Math.min(1, i / 60); } };
  const noise = (o, at, d, fc, bw, env) => { let l = 0, b = 0; const s = at * SR | 0, n = d * SR | 0; for (let i = 0; i < n && s + i < o.length; i++) { const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(.16, fc(u) / SR)), x = Math.random() * 2 - 1; l += f * b; const h = x - l - bw * b; b += f * h; o[s + i] += b * env(u); } };
  const sq = p => Math.tanh(Math.sin(p) * 4), bell = (o, at, f, a = 1, dec = 5) => { for (const [m, k] of [[1, 1], [2.76, .5], [5.4, .22], [8.9, .1]]) tone(o, at, 1.6, f * m, f * m, a * k, dec * (1 + m * .25)); };
  const D = {
    pop: ['뽁', .16, o => tone(o, 0, .14, 380, 1500, 1, 22)],
    snap: ['착', .22, o => { noise(o, 0, .03, () => 3800, .7, u => 1 - u); noise(o, .035, .16, () => 2200, .5, u => (1 - u) ** 3 * 1.5); }],
    whoosh: ['휙', .45, o => noise(o, 0, .45, u => 500 + 4200 * Math.sin(Math.PI * u) ** 2, .35, u => Math.sin(Math.PI * u) ** 2)],
    swish: ['슈웅', .8, o => noise(o, 0, .8, u => 300 + 5200 * u * u, .3, u => u ** 1.5 * (u > .9 ? (1 - u) * 10 : 1))],
    ding: ['띵', 1.5, o => bell(o, 0, 1318)],
    dingdong: ['딩동댕', 1.7, o => [784, 988, 1318].forEach((f, i) => bell(o, i * .19, f, 1, 4))],
    wrong: ['땡', 1.0, o => { tone(o, 0, .9, 196, 185, .8, 2.2, sq); tone(o, 0, .9, 277, 262, .6, 2.2, sq); }],
    sparkle: ['반짝', 1.2, o => [1568, 1976, 2349, 3136, 3951].forEach((f, i) => tone(o, i * .06, .8, f, f, .6, 7))],
    boom: ['쿵', 1.3, o => { tone(o, 0, 1.2, 130, 34, 1.4, 3.4); noise(o, 0, .3, () => 260, .8, u => (1 - u) ** 2 * 2); }],
    gavel: ['땅땅땅', 1.3, o => [0, .36, .72].forEach(t => { tone(o, t, .22, 420, 300, 1.1, 26); tone(o, t, .2, 980, 900, .5, 40); noise(o, t, .05, () => 1800, .6, u => (1 - u) ** 2 * 1.6); })],
    drum: ['두구두구', 1.9, o => { for (let t = 0, i = 0; t < 1.45; t += .055, i++) { const a = .4 + .6 * t / 1.45; tone(o, t, .09, 170, 90, a, 30); noise(o, t, .05, () => 900, .7, u => (1 - u) ** 2 * a * .6); } tone(o, 1.5, .4, 120, 45, 1.6, 7); noise(o, 1.5, .4, () => 5200, .4, u => (1 - u) ** 3 * 1.4); }],
    riser: ['두근두근 상승', 1.8, o => { tone(o, 0, 1.75, 160, 1500, .5, 0, sq); noise(o, 0, 1.75, u => 400 + 6000 * u * u, .4, u => u * u * 1.2); for (let i = 0; i < o.length; i++) o[i] *= (i / o.length) ** 1.6; }],
    beep: ['삐 처리', .8, o => tone(o, 0, .8, 1000, 1000, 1, 0)],
    shutter: ['찰칵', .3, o => { noise(o, 0, .04, () => 4200, .5, u => (1 - u) ** 2); noise(o, .1, .07, () => 2800, .5, u => (1 - u) ** 2 * 1.2); }],
    type: ['타자', .9, o => [0, .11, .19, .33, .42, .55, .64, .78].forEach(t => { noise(o, t, .025, () => 3000 + Math.random() * 1500, .4, u => (1 - u) ** 2); tone(o, t, .03, 210, 160, .5, 60); })],
    coin: ['띠링', .8, o => { tone(o, 0, .08, 988, 988, .7, 4, sq); tone(o, .08, .7, 1319, 1319, .7, 6, sq); }],
    sad: ['뚜둥', 1.6, o => { tone(o, 0, .5, 110, 104, 1, 3, sq); tone(o, .42, 1.1, 82, 76, 1.2, 2.4, sq); tone(o, .42, 1.1, 41, 38, 1, 2); }],
    question: ['뿅?', .4, o => { tone(o, 0, .12, 520, 620, .8, 6); tone(o, .13, .24, 640, 1250, 1, 5); }],
  };
  return { list: Object.entries(D).map(([k, v]) => ({ k, name: v[0], d: v[1] })), get(k) { const id = 'sfx:' + k; return A.get(id) || pcmAsset(id, D[k][0], make(D[k][1], D[k][2])); } };
})();
/* 배경음: 코드로 만든 반복 음악. 끝과 처음이 자연스럽게 이어진다. */
const BGM = (() => {
  const TAU = Math.PI * 2, hz = m => 440 * 2 ** ((m - 69) / 12);
  const seq = (bars, bpm, f) => { const beat = 60 / bpm, n = Math.round(bars * 4 * beat * SR), L = new Float32Array(n), R = new Float32Array(n);
    const add = (at, d, fn, pan = 0) => { const s = Math.round(at * beat * SR), m = d * SR | 0, l = Math.min(1, 1 - pan), r = Math.min(1, 1 + pan); for (let i = 0; i < m; i++) { const v = fn(i / SR, i / m), k = (s + i) % n; L[k] += v * l; R[k] += v * r; } };
    const I = {
      pad: (at, len, ms, a = .05) => ms.forEach((m, k) => { const f0 = hz(m), d = len * beat + .8; add(at, d, (t, u) => { const e = Math.min(1, t / .5) * Math.min(1, (d - t) / .8); return a * e * (Math.sin(TAU * f0 * t) + .5 * Math.sin(TAU * f0 * 1.004 * t) + .22 * Math.sin(TAU * 2 * f0 * t)); }, (k % 2 ? .3 : -.3)); }),
      pluck: (at, m, a = .12, dec = 5, pan = 0) => { const f0 = hz(m); add(at, 1.2, (t, u) => a * Math.exp(-dec * t) * Math.min(1, t * 400) * (1 - u) * (Math.sin(TAU * f0 * t) + .45 * Math.sin(TAU * 2 * f0 * t) * Math.exp(-6 * t) + .2 * Math.sin(TAU * 3 * f0 * t) * Math.exp(-10 * t)), pan); },
      bass: (at, len, m, a = .16) => { const f0 = hz(m), d = len * beat; add(at, d, (t, u) => a * Math.min(1, t * 90) * Math.min(1, (d - t) * 30) * Math.tanh(1.6 * Math.sin(TAU * f0 * t))); },
      kick: (at, a = .4) => add(at, .3, t => a * Math.exp(-11 * t) * Math.sin(TAU * (48 * t + 6 * (1 - Math.exp(-28 * t))))),
      hat: (at, a = .05) => { let p = 0; add(at, .06, t => { const x = Math.random() * 2 - 1, v = x - p; p = x; return a * v * Math.exp(-70 * t); }, .2); },
      clap: (at, a = .13) => { let b = 0; add(at, .16, t => { b += .45 * (Math.random() * 2 - 1 - b); return a * b * Math.exp(-24 * t) * (t < .02 ? Math.abs(Math.sin(t * 480)) : 1); }); },
    }; f(I); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i])); for (let i = 0; i < n; i++) { L[i] *= .7 / m; R[i] *= .7 / m; } return [L, R]; };
  const D = {
    calm: ['잔잔한 설명', () => seq(8, 76, I => [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]].forEach((c, k) => [0, 16].forEach(o => { const b = o + k * 4; I.pad(b, 4, c); I.bass(b, 3.6, c[0] - 24, .1); [0, 1, 1.5, 2, 3, 3.5].forEach((q, i) => I.pluck(b + q, c[(i * 2 + k) % 4] + 12, .09, 3.5, i % 2 ? .4 : -.4)); })))],
    bright: ['밝고 경쾌한', () => seq(8, 112, I => [[60, 64, 67], [67, 71, 74], [57, 60, 64], [65, 69, 72]].forEach((c, k) => [0, 16].forEach(o => { const b = o + k * 4; [0, .75, 1.5, 2.5, 3].forEach(q => c.forEach((m, i) => I.pluck(b + q, m, .08, 7, (i - 1) * .4))); [0, 1.5, 2, 3.5].forEach(q => I.bass(b + q, .45, c[0] - 24)); for (let q = 0; q < 4; q++) { I.kick(b + q, q % 2 ? .22 : .4); if (q % 2) I.clap(b + q); I.hat(b + q + .5, .07); } [2, 1, 2, 0].forEach((n, i) => I.pluck(b + i + .5, c[n] + 12, .1, 6, .3)); })))],
    news: ['뉴스·시사', () => seq(8, 104, I => [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]].forEach((c, k) => [0, 16].forEach(o => { const b = o + k * 4; I.pad(b, 4, c, .045); for (let q = 0; q < 16; q++) I.pluck(b + q / 4, c[[0, 2, 1, 2][q % 4]] + (q % 8 < 4 ? 0 : 12), q % 4 ? .055 : .1, 11, q % 2 ? .3 : -.3); [0, 2, 2.75].forEach(q => I.bass(b + q, .6, c[0] - 24, .2)); I.kick(b, .45); I.kick(b + 2, .35); for (let q = 0; q < 8; q++) I.hat(b + q / 2, .045); })))],
    tense: ['긴장되는 사건', () => seq(8, 66, I => [0, 8, 16, 24].forEach((b, k) => { I.pad(b, 8, [[33, 45, 48], [33, 45, 51], [32, 44, 48], [33, 45, 52]][k], .07); for (let q = 0; q < 8; q++) { I.kick(b + q, .3); I.kick(b + q + .28, .18); I.hat(b + q + .5, .035); } [69, 72, 68, 71].forEach((m, i) => i % 2 === k % 2 && I.pluck(b + i * 2 + 1, m, .07, 1.8, i % 2 ? .5 : -.5)); }))],
  };
  return { list: Object.entries(D).map(([k, v]) => ({ k, name: v[0] })), get(k) { const id = 'bgm:' + k; if (A.get(id)) return A.get(id); const [L, R] = D[k][1](); return pcmAsset(id, D[k][0], L, R); } };
})();
const madeAsset = id => id?.startsWith('sfx:') ? SFX.get(id.slice(4)) : id?.startsWith('bgm:') ? BGM.get(id.slice(4)) : A.get(id);
