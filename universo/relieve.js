/* relieve.js — la forma de los mundos: cordilleras, precipicios, cañones, volcanes, dunas, llanuras, playas y ríos que nacen en las montañas.
   Todo sale de funciones continuas y de la semilla del lugar: no hay mapas guardados. */
'use strict';
const Relieve = vn => {
  const { h32, rng, clamp, smooth, lerp } = Sim, TAU = 6.283185, RC = 900;
  /* carácter del lugar: cuánto pesa cada forma. Depende del planeta (magma, agua, gravedad) y del azar */
  const init = S => {
    const r = rng(h32(S.seed, 4242)), P = S.P, g = Math.pow(S.g || 1, .45), hot = clamp((P.magma || 0) * 1.6), dry = 1 - clamp(S.moist * 1.4), w = () => .55 + .9 * r();
    S.rl = { mt: (230 + 430 * r()) * w() / g, cl: w(), ca: (34 + 60 * r()) * w(), vo: clamp(.1 + hot + .25 * r()), du: clamp(dry * 1.5 - .25), pl: r(), sh: r() * 700, sh2: r() * 700, st: 16 + 22 * r(), hi: 24 + 40 * r() };
    S.rv = new Map(); S.rk = ''; S.pool = []; S.rq = []; S.sg = new Map(); S.rn = 0; S.tl = 190 + 260 * r() * clamp(S.moist + .3); S.land0 = S.dry ? 20 : clamp(S.base, -120, 60);
  };
  const volc = (S, i, j) => { const k = h32(S.seed, 811, i, j), a = k / 4294967296, r = rng(k); if (r() > S.rl.vo * .75) return null; const x = (i + .2 + .6 * r()) * 2600, z = (j + .2 + .6 * r()) * 2600; if (Math.hypot(x, z) < 520) return null; const R = 330 + 380 * r(); return { x, z, R, h: R * (.5 + .22 * r()), c: R * (.13 + .06 * r()), a }; };
  const volcs = (S, x, z) => { const i = Math.floor(x / 2600), j = Math.floor(z / 2600), k = i * 7919 + j; if (S.vk !== k) { S.vk = k; const L = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const v = S.vm ? S.vm.get((i + a) + ',' + (j + b)) : undefined; let q = v; if (q === undefined) { q = volc(S, i + a, j + b); (S.vm || (S.vm = new Map())).set((i + a) + ',' + (j + b), q); } if (q) L.push(q); } S.vl = L; } return S.vl; };
  /* altura sin los arroyos */
  const H1 = (S, x, z) => {
    const t = S.t, L = S.rl, sh = L.sh; const w1 = vn(t, x / 900 + 7, z / 900 + 3) - .5, w2 = vn(t, x / 900 + 57, z / 900 + 33) - .5, X = x + w1 * 260, Z = z + w2 * 260;
    /* continente: de aquí salen mares, costas y calas */ let h = S.land0 * .75 + (S.dry ? 60 : 105) * (vn(t, X / 2300 + sh, Z / 2300) - .47) + 26 * (vn(t, X / 610 + 5, Z / 610 + sh) - .5);
    const near = smooth(1500, 250, Math.hypot(x, z)); if (!S.dry && S.e >= 0 && near > 0) h = lerp(h, Math.max(h, 5 + .3 * Math.abs(h)), near); /* el sitio elegido siempre es tierra */
    const land = S.dry ? 1 : smooth(-14, 14, h), mm = smooth(.45, .7, vn(t, X / 1750 + 90, Z / 1750 + L.sh2)), hill = smooth(.2, .58, vn(t, X / 980 + 31, Z / 980 + 70));
    h += L.hi * hill * land * (vn(t, X / 170 + 5, Z / 170 + 9) - .3) * 1.5;
    if (mm > 0) { const q = 1 - Math.abs(2 * vn(t, X / 560 + 21, Z / 560 + 60) - 1), q2 = 1 - Math.abs(2 * vn(t, X / 190 + 41, Z / 190 + 12) - 1), q3 = 1 - Math.abs(2 * vn(t, x / 62 + 3, z / 62 + 81) - 1), r1 = q * q; h += mm * (.25 + .75 * land) * L.mt * (.2 + r1 * (.55 + .3 * q2 * q2 + .12 * q3)); h += mm * r1 * 9 * (vn(t, x / 21, z / 21 + 7) - .5); }
    /* precipicios: la ladera se parte en escalones */ const ck = smooth(.55, .68, vn(t, X / 830 + 140, Z / 830 + 11)) * land * Math.min(1, L.cl); if (ck > .01) { const s = L.st * (.8 + .5 * vn(t, x / 1300, z / 1300 + 200)), v = (h + 7 * (vn(t, x / 48 + 9, z / 48) - .5)) / s, f = v - Math.floor(v), e = Math.floor(v) * s + s * (f < .72 ? f * .16 : .115 + .885 * smooth(.72, .9, f)); h = lerp(h, e, ck * .93); }
    /* cañones y grietas */ const cm = smooth(.5, .66, vn(t, x / 1500 + 200, z / 1500 + 50)); if (cm > .01) { const d = Math.abs(vn(t, (X + w2 * 90) / 560 + 130, Z / 560 + 150) - .5) * 560, k = 1 - smooth(9, 30, d); if (k > 0) h -= cm * k * L.ca * land; } { const d = Math.abs(vn(t, x / 330 + 230, z / 330 + 90) - .5) * 330, k = smooth(.64, .74, vn(t, x / 700 + 77, z / 700 + 177)) * (1 - smooth(2.2, 6.5, d)); if (k > 0) h -= k * (10 + .5 * L.ca) * land; }
    /* ríos anchos que llegan al mar */ if (!S.dry && h > -7) { const q = Math.abs(vn(t, (x + S.river) / 620 + 130, z / 620 + 50) - .5) * 620, lim = 40 + 50 * mm; if (h < lim) { const k = 1 - smooth(6, 60, q); if (k > 0) h = lerp(h, Math.min(h, -2.8 + 1.4 * vn(t, x / 26 + 3, z / 26)), Math.pow(k, .7) * smooth(lim, lim * .35, h)); } }
    /* playas tendidas */ if (!S.dry && h < 9 && h > -9) { const a = Math.abs(h) / 9; h *= lerp(1, .3 + .7 * a * a, 1 - ck); }
    /* dunas */ const dn = L.du * smooth(.38, .6, vn(t, x / 1200 + 11, z / 1200 + 240)) * (1 - mm) * land; if (dn > .02) { const u = (x * .8 + z * .6) / 74 + 2.2 * vn(t, x / 210, z / 210 + 60), f = u - Math.floor(u); h += dn * (f < .7 ? f / .7 : (1 - f) / .3) * (6 + 11 * vn(t, x / 330 + 19, z / 330)); }
    for (const v of volcs(S, x, z)) { const d = Math.hypot(x - v.x, z - v.z) * (1 + .22 * (vn(t, x / 130 + 60, z / 130 + 90) - .5)); if (d < v.R * 1.5) { const u = d / v.R; let c = v.h * Math.pow(clamp(1 - u / 1.5), 2.1) * 1.55; const rim = v.h * Math.pow(1 - (v.c / v.R) / 1.5, 2.1) * 1.55; if (d < v.c) c = rim - (rim * .2 + 14) * (1 - (d / v.c) ** 3); h = Math.max(h, h * smooth(0, 1, u) + c); } }
    /* detalle fino */ return h + (1.2 + 2.2 * hill) * (vn(t, x / 31, z / 31 + 77) - .5) + .34 * (vn(t, x / 5.2 + 31, z / 5.2) - .5) + .05 * (vn(t, x / .9, z / .9 + 13) - .5) + .008 * (vn(t, x * 7, z * 7) - .5);
  };

  /* ───────── arroyos: nacen en lo alto y bajan por donde más cuesta abajo hay ───────── */
  const SG = 32, put = (S, a, b) => { const x0 = Math.floor((Math.min(a.x, b.x) - 14) / SG), x1 = Math.floor((Math.max(a.x, b.x) + 14) / SG), z0 = Math.floor((Math.min(a.z, b.z) - 14) / SG), z1 = Math.floor((Math.max(a.z, b.z) + 14) / SG); for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i * 65536 + j; let l = S.sg.get(k); if (!l) S.sg.set(k, l = []); l.push(a, b); } };
  const trace = (S, i, j) => {
    const r = rng(h32(S.seed, 1777, i, j)), out = { p: [] }; if (!S.wet && !(S.T > 262 && S.moist > .25)) return out; if (r() > .25 + .6 * clamp(S.moist)) return out; let b = null; for (let n = 0; n < 14; n++) { const x = (i + r()) * RC, z = (j + r()) * RC, y = H1(S, x, z); if (!b || y > b[1]) b = [x, y, z]; } if (b[1] < 55 || S.T - b[1] * .0065 < 262) return out;
    let [x, y, z] = b, vx = 0, vz = 0, wy = y - .4, up = 0; const sea = S.wet ? 0 : -1e9; for (let n = 0; n < 260; n++) { const e = 11, gx = H1(S, x + e, z) - H1(S, x - e, z), gz = H1(S, x, z + e) - H1(S, x, z - e), l = Math.hypot(gx, gz) || 1; vx = vx * .6 - gx / l * .4; vz = vz * .6 - gz / l * .4; const m = Math.hypot(vx, vz) || 1; vx /= m; vz /= m; const w = 1.7 + Math.min(4.6, n * .035); out.p.push({ x, z, y: wy, w }); const st = 7 + w * .5; x += vx * st; z += vz * st; const h = H1(S, x, z); if (h > wy + 1.5) { if (++up > 7 || h > wy + 9) break; } else up = 0; wy = Math.min(wy - .03, h - .45); if (wy < sea + .1) { out.p.push({ x, z, y: Math.max(wy, sea - .2), w: w * 1.5 }); out.sea = 1; break; } }
    if (out.p.length < 8) out.p = []; else if (!out.sea) { const q = out.p[out.p.length - 1], R = 13 + 26 * r(); out.lake = { x: q.x, z: q.z, y: q.y - .15, r: R }; } return out;
  };
  const H = (S, x, z) => {
    let h = H1(S, x, z); const l = S.sg.get(Math.floor(x / SG) * 65536 + Math.floor(z / SG)); if (l) { let bd = 1e9, by = 0, bw = 1; for (let i = 0; i < l.length; i += 2) { const a = l[i], b = l[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)), w = lerp(a.w, b.w, t), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) / w; if (d < bd) { bd = d; by = lerp(a.y, b.y, t); bw = w; } } if (bd < 1) h = Math.min(h, by - (.25 + .22 * bw) * (1 - bd * bd)); else { const e = (bd - 1) * bw; h = Math.min(h, by + .12 + e * 1.1); if (e < 3) h = Math.max(h, by + .14 - e * .8); } }
    if (S.pool.length) for (const p of S.pool) { const d = Math.hypot(x - p.x, z - p.z) / p.r; if (p.lava || d > 1.5) continue; const n = d + .22 * (vn(S.t, x / 11 + 4, z / 11) - .5); if (n < 1) h = Math.min(h, p.y - 3.4 * Math.pow(1 - n * n, .7) - .05); else h = Math.max(Math.min(h, p.y + .1 + (n - 1) * p.r * 1.2), n < 1.22 ? p.y + .15 : -1e9); } return h;
  };
  /* se generan de a poco alrededor de donde estás */
  const step = (S, x, z, all) => {
    const ci = Math.floor(x / RC), cj = Math.floor(z / RC), k = ci + ',' + cj; if (S.rk !== k) { S.rk = k; S.rq = []; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (!S.rv.has((ci + a) + ',' + (cj + b))) S.rq.push([ci + a, cj + b]); S.rq.sort((p, q) => Math.hypot(q[0] - ci, q[1] - cj) - Math.hypot(p[0] - ci, p[1] - cj)); }
    let ch = 0; while (S.rq.length) { const [i, j] = S.rq.pop(), R = trace(S, i, j); S.rv.set(i + ',' + j, R); if (R.p.length) { S.rnew = 1; for (let n = 1; n < R.p.length; n++) put(S, R.p[n - 1], R.p[n]); if (R.lake) S.pool.push(R.lake); } if (!all) break; }
    const vk = Math.floor(x / 2600) + ',' + Math.floor(z / 2600); if (S.vq !== vk) { S.vq = vk; for (const v of volcs(S, x, z).slice()) if (!v.d) { v.d = 1; if (S.P.magma > .02 || v.a < .55) { const rim = H1(S, v.x, v.z); S.pool.push({ x: v.x, z: v.z, r: v.c * .86, y: rim + .34 * (v.h * Math.pow(1 - (v.c / v.R) / 1.5, 2.1) * .31 + 14), lava: 1 }); S.rnew = 1; } } S.vk = null; }
    if (!S.rq.length && S.rnew) { S.rnew = 0; S.rn++; S.ver++; ch = 1; } return ch;
  };
  /* nivel del agua de lagos; lo usan los pies, la nave y las plantas */
  const lake = (S, x, z) => { for (const p of S.pool || []) if (Math.abs(x - p.x) < p.r * 1.3 && Math.abs(z - p.z) < p.r * 1.3 && Math.hypot(x - p.x, z - p.z) < p.r * 1.25) return p; return null; };
  /* cintas de los arroyos y discos de los lagos, listos para dibujar */
  const mesh = S => { const V = [], I = []; let n = 0; S.falls = []; for (const R of S.rv.values()) { const P = R.p; let len = 0; for (let i = 0; i < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], q = P[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, sl = (a.y - b.y) / l, w = q.w * 1.1; if (i) len += Math.hypot(q.x - P[i - 1].x, q.z - P[i - 1].z, q.y - P[i - 1].y); for (const s of [-1, 1]) V.push(q.x - dz / l * w * s, q.y, q.z + dx / l * w * s, s, len, sl, 0); if (i) I.push(n - 2, n - 1, n, n, n - 1, n + 1); n += 2; if (sl > .8 && i > 1) S.falls.push([q.x, q.y, q.z, w, sl]); } }
    for (const p of S.pool) { const c = n; V.push(p.x, p.y, p.z, 0, 0, 0, p.lava ? 1 : .5); n++; for (let i = 0; i <= 26; i++) { const a = i / 26 * TAU, r = p.r * 1.3; V.push(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 0, 0, 0, p.lava ? 1 : .5); if (i) I.push(c, n - 1, n); n++; } } return { V: new Float32Array(V), I: new Uint16Array(I), n: I.length }; };
  const brook = (S, x, z) => { const l = S.sg.get(Math.floor(x / SG) * 65536 + Math.floor(z / SG)); let m = 1e9; if (l) for (let i = 0; i < l.length; i += 2) { const a = l[i], b = l[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)); m = Math.min(m, Math.hypot(x - a.x - dx * t, z - a.z - dz * t) / lerp(a.w, b.w, t)); } return m; };
  return { init, H, H1, step, lake, mesh, brook };
};
