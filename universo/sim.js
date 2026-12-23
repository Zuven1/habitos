/* sim.js — las leyes. Sin gráficos: todo aquí es función de (semilla, destino, tiempo).
   Tiempo en pasos de 1 millón de años (My) para planetas; el reloj fino va aparte. */
'use strict';
const Sim = (() => {
  /* ───────── azar reproducible ───────── */
  const h32 = (a, b = 0, c = 0, d = 0) => {
    let h = 0x9e3779b9 ^ (a | 0);
    for (const v of [b, c, d]) {
      h = Math.imul(h ^ (v | 0), 0x85ebca6b); h ^= h >>> 13;
      h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; h = (h + 0x6d2b79f5) | 0;
    }
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
    return h >>> 0;
  };
  const rng = s => { s |= 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const gauss = r => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.28318 * r());
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const lerp = (a, b, k) => a + (b - a) * k;

  /* ───────── universo y destino ─────────
     salts = [[paso, sal], ...]: cada retroceso añade una sal nueva a partir de ese paso,
     así el pasado se conserva idéntico y el futuro se vuelve a tirar a los dados. */
  const U = { seed: 1, salts: [[0, 0]], ver: 2 }; // ver 1: universos creados antes de que carácter y habilidades influyeran en la evolución
  const saltAt = k => { const s = U.salts; let i = s.length - 1; while (i > 0 && s[i][0] > k) i--; return s[i][1]; };

  /* ───────── cosmología (Friedmann, ΛCDM plano) ───────── */
  const H0 = 6.89e-11, OM = 0.315, OL = 0.685, YS = 3.15576e7, TEQ = 5.1e4;
  const aMat = t => Math.cbrt(OM / OL) * Math.pow(Math.sinh(1.5 * Math.sqrt(OL) * H0 * t), 2 / 3);
  const scaleA = t => t > TEQ ? (t > 2e12 ? Infinity : aMat(t)) : aMat(TEQ) * Math.sqrt(Math.max(t, 1e-60) / TEQ);
  const tempCMB = t => 2.725 / scaleA(t);
  const hubble = t => { const a = scaleA(t); return a === Infinity ? 67.4 * Math.sqrt(OL) : 67.4 * Math.sqrt(9.2e-5 / a ** 4 + OM / a ** 3 + OL); };
  const ERAS = [
    [1e-32 / YS, 'Inflación', 'El espacio crece de forma brutal en una fracción de segundo'],
    [1e-6 / YS, 'Sopa de quarks', 'Demasiado calor para que existan ni siquiera los protones'],
    [1 / YS, 'Nacen protones y neutrones', 'Los quarks se unen al enfriarse'],
    [1200 / YS, 'Nucleosíntesis', 'Se forma el hidrógeno (75 %) y el helio (25 %)'],
    [3.8e5, 'Plasma opaco', 'La luz choca con los electrones y no puede escapar'],
    [1.2e8, 'Edad oscura', 'Primeros átomos. Aún no hay estrellas'],
    [1e9, 'Primeras estrellas', 'La gravedad enciende las primeras estrellas'],
    [9e9, 'Era de las galaxias', 'Las estrellas fabrican carbono, oxígeno y hierro'],
    [6e10, 'Era estelar', 'Planetas maduros y estrellas estables'],
    [1e13, 'Crepúsculo', 'Casi solo quedan enanas rojas'],
    [Infinity, 'Era degenerada', 'Las últimas estrellas se han apagado'],
  ];
  const era = t => ERAS.find(e => t < e[0]) || ERAS[ERAS.length - 1];

  /* ───────── nombres ───────── */
  const S1 = ['Ka', 'Ve', 'Lo', 'Tar', 'Ny', 'Or', 'Zan', 'Mi', 'Sel', 'Dra', 'Ul', 'Fen', 'Ira', 'Bel', 'Cor', 'Eth', 'Gal', 'Hes', 'Jun', 'Rho', 'Pas', 'Qui', 'Xe', 'Thal'];
  const S2 = ['ra', 'li', 'no', 'the', 'mor', 've', 'du', 'sa', 'ri', 'len', 'ba', 'ko', 'mi', 'tha', 'pho', 'ge'];
  const S3 = ['n', 'ris', 'x', 'dia', 'lon', 'mir', 's', 'th', 'ndra', 'ne', 'ros', 'ia', 'tus', 'l'];
  const word = s => { const r = rng(s); let w = S1[r() * S1.length | 0] + S2[r() * S2.length | 0]; if (r() < .35) w += S2[r() * S2.length | 0]; return w + S3[r() * S3.length | 0]; };
  const LET = 'bcdefghijklm';

  /* ───────── galaxias: red cósmica infinita ─────────
     Campo de densidad = suma de ondas planas; la materia se desplaza según Zel'dovich. */
  let waves = [];
  const makeWaves = () => {
    const r = rng(h32(U.seed, 77)); waves = [];
    for (let i = 0; i < 22; i++) {
      const k = .55 + 2.1 * Math.pow(r(), 1.5), z = 2 * r() - 1, f = 6.28318 * r(), s = Math.sqrt(1 - z * z);
      waves.push([s * Math.cos(f) * k, s * Math.sin(f) * k, z * k, 6.28318 * r(), .30 / Math.pow(k, 1.35) / k]);
    }
  };
  const displace = (x, y, z, o, i) => {
    let a = 0, b = 0, c = 0;
    for (const w of waves) { const s = Math.sin(w[0] * x + w[1] * y + w[2] * z + w[3]) * w[4]; a += w[0] * s; b += w[1] * s; c += w[2] * s; }
    o[i] = a; o[i + 1] = b; o[i + 2] = c;
  };
  const GPC = 3; // galaxias por celda
  const galaxy = id => { // id = "x,y,z,n"
    const [x, y, z, n] = id.split(',').map(Number), s = h32(h32(U.seed, x, y, z), n, 11), r = rng(s);
    const q = [x + r(), y + r(), z + r()], ty = r();
    const type = ty < .62 ? 0 : ty < .84 ? 1 : 2; // espiral, elíptica, irregular
    return { id, seed: s, q, type, birth: 180 + 700 * r(), size: .55 + .9 * r(), arms: 2 + (r() * 3 | 0), pitch: .22 + .25 * r(), bulge: .12 + .18 * r(), bar: r() < .4, hue: r(), N: 5200, bh: Math.pow(10, 5.8 + 3.6 * r()), name: word(h32(s, 3)) };
  };

  /* ───────── estrellas ───────── */
  const lifeMy = m => Math.max(3.2, 1e4 * Math.pow(m, -2.5));
  const starT = m => 5778 * Math.pow(m, .505);
  const starRec = (g, i, o) => { // propiedades básicas de la estrella i (rápido, sin crear objetos si se da o)
    const r = rng(h32(g.seed, i, 5)); o = o || {};
    o.m = Math.min(58, .12 * Math.pow(1 - r() * .99985, -1 / 1.3));
    const u = r();
    o.birth = g.birth + (g.type === 1 ? 2600 : 7200) * -Math.log(1 - u * .985) * .9;
    const lf = lifeMy(o.m); o.life = lf;
    o.per = o.m > 3 ? lf * 2.2 + 60 : 0; // la nube de gas vuelve a formar estrellas masivas
    if (o.per) o.birth = g.birth + r() * o.per; else r();
    // posición en el disco
    const R = g.size; let rr, th, zz;
    if (g.type === 1) { rr = R * Math.pow(r(), 1.7) * 1.1; const c = 2 * r() - 1, f = 6.28318 * r(), sn = Math.sqrt(1 - c * c); o.x = rr * sn * Math.cos(f); o.z = rr * sn * Math.sin(f); o.y = rr * c * .62; }
    else if (g.type === 2) { o.x = R * .62 * gauss(r) * .7 + R * .18; o.z = R * .5 * gauss(r) * .7; o.y = R * .1 * gauss(r); }
    else {
      if (r() < g.bulge) { rr = R * .2 * Math.pow(r(), .8); th = 6.28318 * r(); zz = R * .1 * gauss(r) * (1 - rr / (R * .2)); if (g.bar) { o.x = rr * Math.cos(th) * 1.7; o.z = rr * Math.sin(th) * .55; o.y = zz; } else { o.x = rr * Math.cos(th); o.z = rr * Math.sin(th); o.y = zz; } }
      else {
        rr = R * (.14 + .95 * Math.pow(r(), .72)); const arm = (r() * g.arms | 0) / g.arms * 6.28318, w = (o.m > 3 ? .1 : .34) * gauss(r);
        th = o.m < 3 && r() < .3 ? 6.28318 * r() : arm + Math.log(rr / (R * .12)) / g.pitch * .62 + w; o.x = rr * Math.cos(th); o.z = rr * Math.sin(th); o.y = R * .022 * gauss(r);
      }
    }
    return o;
  };
  const starGen = (o, k) => o.per ? Math.max(0, Math.floor((k - o.birth) / o.per)) : 0;
  const star = (gid, i, gen = 0) => { // objeto completo; id de sistema "gid/i.gen"
    const g = galaxy(gid), o = starRec(g, i), s = h32(g.seed, i, 9, gen);
    o.birth += gen * o.per; o.seed = s; o.id = gid + '/' + i + '.' + gen; o.gid = gid; o.i = i; o.gen = gen; o.g = g;
    o.death = o.birth + o.life; o.name = word(h32(s, 1)); o.T = starT(o.m); return o;
  };
  /* secuencia principal → gigante → remanente */
  const starState = (o, k) => {
    const age = k - o.birth, L0 = o.m < .43 ? .23 * Math.pow(o.m, 2.3) : o.m < 2 ? Math.pow(o.m, 4) : 1.4 * Math.pow(Math.min(o.m, 55), 3.5);
    if (age < 0) return { ph: 'nube', L: 0, T: 30, R: 0, age };
    if (age < 12) return { ph: 'proto', L: L0 * .5, T: 3400, R: 2.5 * Math.pow(o.m, .8), age };
    const u = age / o.life;
    if (u < .92) return { ph: 'principal', L: L0 * (.72 + .55 * u + .25 * u * u), T: o.T, R: Math.pow(o.m, .8) * (1 + .25 * u), age };
    if (u < 1) { const v = (u - .92) / .08; return { ph: 'gigante', L: L0 * lerp(1.45, o.m < 8 ? 900 : 9, v * v * v), T: lerp(o.T, 3500, Math.sqrt(v)), R: Math.pow(o.m, .8) * lerp(1.3, o.m < 8 ? 130 : 400, v * v), age }; }
    if (o.m < 8) { const c = age - o.life; return { ph: 'enana', L: .01 / Math.pow(1 + c / 300, 1.3), T: 3e3 + 6e4 / Math.pow(1 + c / 60, .7), R: .012, age }; }
    if (o.m < 22) return { ph: 'neutrones', L: .0004, T: 6e5, R: 2e-5, age };
    return { ph: 'agujero', L: 0, T: 0, R: 0, age, M: o.m * .35 };
  };
  const STARN = { nube: 'nube de gas', proto: 'protoestrella', principal: 'estrella', gigante: 'gigante roja', enana: 'enana blanca', neutrones: 'estrella de neutrones', agujero: 'agujero negro' };
  const starClass = T => T > 3e4 ? 'O, azul' : T > 1e4 ? 'B, azulada' : T > 7500 ? 'A, blanca' : T > 6000 ? 'F, blanco amarilla' : T > 5200 ? 'G, amarilla' : T > 3700 ? 'K, naranja' : 'M, roja';

  /* ───────── planetas ───────── */
  const planets = o => { // lista de sistemas planetarios, determinista
    if (o.pl) return o.pl;
    const r = rng(h32(o.seed, 21)), out = [], metal = clamp((o.birth - o.g.birth - 150) / 1400) * (.6 + .6 * r());
    let n = Math.round(metal * (2 + 7 * r())); if (o.m > 8) n = Math.min(n, 2);
    let d = (.12 + .32 * r()) * Math.pow(o.m, .85); const snow = 2.7 * Math.pow(o.m, 1.9);
    for (let j = 0; j < n; j++) {
      const u = r(), v = r(); let kind, m;
      if (d < snow) { if (u < .035 && j < 2) { kind = 'gas'; m = 80 + 500 * v; } else { kind = 'roca'; m = Math.pow(10, -.95 + 1.55 * Math.pow(v, .9)); } }
      else if (u < .42) { kind = 'gas'; m = 40 + 700 * v * v; } else if (u < .75) { kind = 'hielo'; m = 8 + 18 * v; } else { kind = 'roca'; m = Math.pow(10, -1.6 + 1.4 * v); }
      const R = kind === 'roca' ? Math.pow(m, .28) : kind === 'gas' ? 9 + 3 * Math.min(1, m / 300) : 3.2 + m / 25;
      const s = h32(o.seed, j, 31);
      out.push({
        id: o.id + '/' + j, j, star: o, seed: s, kind, m, R, d, e: .12 * r() * r(), w: 6.28 * r(), ph0: 6.28 * r(), inc: .05 * (r() - .5), tilt: .5 * r() + (r() < .1 ? 1 : 0),
        day: 8 + 40 * r() * r(), rings: kind !== 'roca' && r() < .45, moons: kind === 'roca' ? (r() < .35 ? 1 : 0) : 1 + (r() * 4 | 0),
        tf: Math.ceil(o.birth + 8 + 30 * r()), W0: Math.pow(10, -1.5 + 2.1 * Math.pow(r(), .8)) * (d > snow ? 6 : 1), N0: (.3 + 1.4 * r()) * Math.pow(m, .9), luck: Math.pow(10, -2.3 * r()), iron: .6 + .8 * r(), vk: 5.2 * Math.pow(10, .9 * (r() - .5)), hue: r(), name: o.name + ' ' + LET[j],
      });
      d *= 1.38 + .75 * r();
    }
    return o.pl = out;
  };
  const yearLen = p => Math.sqrt(p.d ** 3 / p.star.m); // Kepler, en años

  /* ───────── genoma ───────── */
  const G = { size: 0, photo: 1, carn: 2, land: 3, topt: 4, ttol: 5, speed: 6, armor: 7, sense: 8, brain: 9, social: 10, hue: 11, hue2: 12, len: 13, limbs: 14, fins: 15, pat: 16, fly: 17, fert: 18, tox: 19 }, GN = 20;
  const lim = (g, st, O2) => {
    const mx = st === 0 ? -5.2 : st === 1 ? -3.3 : clamp(-1 + 2.4 * smooth(.01, .22, O2) + (g[G.photo] > .5 ? .35 : 0), -2, 1.55), mn = st === 0 ? -6.3 : st === 1 ? -5.1 : -3.2;
    g[0] = clamp(g[0], mn, U.ver > 1 && st === 2 && g[3] > .4 && g[1] < .5 ? Math.min(mx, 1.15) : mx); g[4] = clamp(g[4], -15, 105); g[5] = clamp(g[5], 6, 32);
    for (let i = 0; i < GN; i++) if (i !== 0 && i !== 4 && i !== 5) g[i] = i === 11 || i === 12 ? (g[i] % 1 + 1) % 1 : clamp(g[i]);
    if (st === 2 && g[1] > .5) { g[6] = Math.min(g[6], .04); g[9] = Math.min(g[9], .02); g[2] = 0; g[17] = 0; }
    if (st < 2) { g[9] = Math.min(g[9], .05); g[17] = 0; g[3] = Math.min(g[3], .35); }
    if (g[3] < .3) g[17] = Math.min(g[17], .1); if (g[0] > .3) g[17] = Math.min(g[17], .3);
    return g;
  };
  const isPlant = s => s.g[1] > .5;

  /* nombres de especie: género heredado + epíteto que describe un rasgo real */
  const GEN = ['Vel', 'Mor', 'Crin', 'Lab', 'Pseud', 'Arct', 'Thal', 'Ner', 'Osc', 'Pel', 'Rhiz', 'Stel', 'Cor', 'Lum', 'Fil', 'Bra', 'Kel', 'Hydr', 'Xyl', 'Umb'], GE2 = ['oria', 'ella', 'odon', 'aspis', 'omyx', 'ura', 'ithes', 'ax', 'onema', 'idia', 'ops', 'una'];
  const genus = s => { const r = rng(s); return GEN[r() * GEN.length | 0] + (r() < .4 ? S2[r() * S2.length | 0] : '') + GE2[r() * GE2.length | 0]; };
  const epithet = (g, st, s) => {
    const c = []; const P = g[1] > .5;
    if (P) c.push('viridis', 'solaris', 'lucifera'); else if (g[2] > .6) c.push('vorax', 'rapax', 'ferox'); else c.push('pacifica', 'edulis', 'gregaria');
    if (g[6] > .65) c.push('velox', 'celer'); if (g[7] > .6) c.push('armata', 'loricata'); if (g[9] > .6) c.push('sapiens', 'callida'); if (g[17] > .5) c.push('volans', 'aerea');
    if (g[3] > .6) c.push('terrestris', 'arida'); else if (g[3] < .2) c.push('natans', 'abyssalis'); if (g[4] > 55) c.push('thermalis'); if (g[4] < 3) c.push('glacialis', 'nivalis');
    if (g[19] > .6) c.push('toxica', 'spinosa'); if (st === 2 && g[0] > .5) c.push('gigantea', 'magna'); if (g[0] < -5.6) c.push('minima'); return c[h32(s, 8) % c.length];
  };

  /* ───────── cuerpo, carácter y habilidades: se heredan con errores, igual que el genoma ───────── */
  const PLAN = ['vertebrado', 'artrópodo', 'gusano', 'con tentáculos', 'gelatinoso', 'con concha'];
  /* [nombre, qué hace, compatible(g, x, st), ataque, defensa] */
  const SK = [
    ['Camuflaje', 'Su piel imita el entorno y cuesta verlo si no se mueve', () => 1, .06, .2],
    ['Veneno', 'Su mordisco o su piel intoxican', g => g[19] > .35, .14, .14],
    ['Rueda bolas de estiércol', 'Recoge excrementos, hace bolas y las lleva a su refugio para alimentar a las crías', (g, x) => g[3] > .5 && g[0] < -1 && g[2] < .7, 0, .04],
    ['Aviso sonoro', 'Hace vibrar una parte del cuerpo para advertir de que es peligroso', g => g[19] > .3 || g[2] > .5, 0, .14],
    ['Hibernación', 'Se duerme durante las malas épocas', g => g[3] > .35, 0, .03],
    ['Descarga eléctrica', 'Aturde con electricidad dentro del agua', g => g[3] < .4, .17, .12],
    ['Nube de tinta', 'Suelta tinta para escapar', g => g[3] < .4, 0, .17],
    ['Bioluminiscencia', 'Brilla en la oscuridad para atraer presas o pareja', () => 1, .09, 0],
    ['Ecolocalización', 'Ve con el eco de sus propios chillidos', g => g[8] > .45, .13, .04],
    ['Se hace el muerto', 'Se queda inmóvil si lo atrapan', g => g[2] < .6, 0, .11],
    ['Suelta la cola', 'Entrega la cola al cazador y huye; luego le vuelve a crecer', (g, x) => x.tail > .4, 0, .13],
    ['Grandes saltos', 'Escapa o ataca de un brinco', g => g[3] > .4 && g[14] > .3, .06, .1],
    ['Excavador', 'Cava galerías donde se esconde', g => g[3] > .5, 0, .13],
    ['Trampero', 'Teje o prepara trampas y espera', g => g[2] > .5 && g[0] < -.6, .18, .02],
    ['Despensa', 'Guarda comida para cuando falte', g => g[9] > .25, 0, .04],
    ['Usa herramientas', 'Aprovecha piedras y ramas para llegar a la comida', g => g[9] > .5, .1, .06],
    ['Mimetismo', 'Se parece a una especie peligrosa para que lo dejen en paz', () => 1, 0, .13],
    ['Regeneración', 'Recupera partes perdidas del cuerpo', g => g[3] < .7, 0, .09],
    ['Caza en equipo', 'El grupo rodea a la presa', g => g[10] > .5 && g[2] > .5, .2, 0],
    ['Planeador', 'Se lanza desde lo alto y planea', g => g[3] > .5 && g[0] < .2 && g[17] < .5, .03, .1],
    ['Coraza enrollable', 'Se hace una bola que nadie puede abrir', g => g[7] > .5, 0, .2],
    ['Filtrador', 'Traga agua y se queda con lo que flota en ella', g => g[3] < .3, .02, 0],
  ];
  const TRAITS = ['agg', 'tim', 'cur', 'ter', 'cal', 'noct', 'care', 'fur', 'horn', 'crest', 'neck', 'snout', 'tail', 'bulk', 'legL', 'ear', 'nestG', 'form'];
  const pickR = (r, a) => a[r() * a.length | 0], has = (s, i) => s.x.sk.includes(i);
  const extra = (P, sp, par) => {
    const r = rng(h32(sp.s, 90)), g = sp.g, px = par && par.x, st = sp.st, anim = g[1] <= .5, x = { plan: -1, legs: 0, sk: [], sym: null, para: 0, trap: 0, nest: 0, sex: 1, egg: 1, of: 0, df: 0 };
    for (const k of TRAITS) x[k] = clamp((px ? px[k] : r()) + gauss(r) * (U.ver > 1 ? .17 : .11)); if (st < 2) return x;
    if (anim) {
      const fresh = !px || px.plan < 0; const u = r(); x.plan = fresh || r() < .075 ? (u < .4 ? 0 : u < .66 ? 1 : u < .75 ? 2 : u < .85 ? 3 : u < .92 ? 4 : 5) : px.plan; if (x.plan === 4 && g[3] > .4) x.plan = 2; if (x.plan === 3 && g[3] > .75) x.plan = 5;
      x.legs = !fresh && px.plan === x.plan && r() > .04 ? px.legs : x.plan === 0 ? pickR(r, [2, 2, 2, 2, 2, 1, 3]) : x.plan === 1 ? pickR(r, [3, 3, 3, 4, 4, 5, 8]) : 0; x.sex = fresh ? +(r() < .9) : px.sex; x.egg = fresh ? +(r() < .8) : r() < .03 ? 1 - px.egg : px.egg;
      if (g[4] < 8 && g[3] > .4) x.fur = clamp(x.fur + .1); if (g[4] > 32 || g[3] < .3) x.fur = clamp(x.fur - .12); if (g[2] > .6) x.agg = clamp(x.agg + .04);
      x.sk = (px ? px.sk : []).filter(i => SK[i][2](g, x) && r() > .04); if (r() < .27 && x.sk.length < 3) { const c = SK.map((_, i) => i).filter(i => !x.sk.includes(i) && SK[i][2](g, x)); if (c.length) x.sk.push(pickR(r, c)); }
      x.para = g[0] < -1.2 ? +(px && px.para ? r() > .1 : r() < .035) : 0; x.nest = x.nestG > .52 || x.sk.includes(12) ? (g[3] < .4 ? 4 : g[10] > .65 && g[0] < -.8 ? 3 : g[17] > .5 || x.nestG > .8 ? 2 : 1) : 0;
    } else x.trap = +(px && px.trap ? r() > .16 : g[19] > .35 && r() < .022);
    const alive = id => P.sp.find(q => q.id === id && q.st === 2); if (px && px.sym && alive(px.sym.id) && r() > .15) x.sym = px.sym; else if (r() < .07) { const c = P.sp.filter(q => q.st === 2 && q !== par); if (c.length) { const q = pickR(r, c), pl = q.g[1] > .5; x.sym = { id: q.id, t: anim ? (pl ? 'poliniza' : g[0] < q.g[0] - .6 ? 'limpia' : 'protege') : pl ? 'raices' : 'cobija' }; } }
    if (U.ver > 1 && st === 2 && anim) { if (g[3] > .5 && g[0] < -.2 && x.plan < 2 && g[17] < .5 && r() < .03) g[17] = .72; if (g[17] > .5) x.df += .16; }
    for (const i of x.sk) { x.of += SK[i][3]; x.df += SK[i][4]; } x.of += .1 * (x.agg - .5); x.df += .08 * (x.tim - .5) + .05 * x.horn; return x;
  };

  /* quién puede comerse a quién: depende de tamaño, velocidad, sentidos, defensa y hábitat */
  const eatK = (a, b) => {
    if (a === b) return 0; const x = a.g, y = b.g, hunger = 1 - x[1], v2 = U.ver > 1;
    if (v2 && a.x.trap) return b.g[1] > .5 || b.st < 2 || y[0] > x[0] - .4 ? 0 : .22 * Math.max(0, 1 - 1.35 * Math.abs(x[3] - y[3])) * (1 - .6 * y[9]); // plantas que cazan
    if (v2 && a.x.para && b.st === 2 && b.g[1] <= .5) return y[0] > x[0] + 1 ? .4 * Math.max(.3, 1 - 1.35 * Math.abs(x[3] - y[3])) * (1 - .4 * y[7]) : 0; // parásitos
    if (hunger < .3) return 0;
    const hab = Math.max(0, 1 - 1.35 * Math.abs(x[3] - y[3])), dz = x[0] - y[0];
    if (b.g[1] > .5) { const k = Math.exp(-(((dz - .3) / 1.7) ** 2)); return hunger * (1 - x[2]) * hab * k * (1.15 - .5 * y[7] - .45 * y[19]); }
    const k = Math.exp(-(((dz - .7) / .85) ** 2)), adv = x[6] + .5 * x[8] + .55 * x[9] + .3 * x[10] - (y[6] + .75 * y[7] + .45 * y[8] + .55 * y[19] + .3 * y[9] + .2 * y[10]) + (v2 ? a.x.of - b.x.df : 0);
    return hunger * x[2] * hab * k * 4.2 / (1 + Math.exp(-4.5 * adv));
  };
  const overlap = (a, b) => { const x = a.g, y = b.g; return Math.max(.12, 1 - Math.abs(x[3] - y[3]) * 1.4) * Math.exp(-(((x[0] - y[0]) / 1.5) ** 2)) * Math.exp(-(((x[4] - y[4]) / 28) ** 2)); };

  /* ───────── estado de un planeta ───────── */
  const newPlanet = p => ({
    p, k: p.tf, magma: 1, T: 2200, C: 3 * Math.pow(p.m, .5), N: p.N0, O: 0, W: p.W0, ice: 0, vap: 1, liq: 0, land: 1, F: 0, v: 3, B: 1, dust: 0, soup: 0, iron: p.iron, rogue: 0, gone: 0, age: 0, press: 5, Tb: 400,
    crat: [], sp: [], hist: [], nid: 1, life: 0, lifeT: 0, extT: 0, best: -1, phB: 0, anB: 0, ev: [], fl: {}, civ: null, rec: [], E: null,
  });
  const out = []; // cola de novedades para la interfaz
  const log = (P, k, kind, txt, big = 0, x) => { const e = { k, kind, txt, big, x }; P.ev.push(e); if (big || kind === 'imp') { out.push([P, e]); if (out.length > 400) out.splice(0, 200); } if (P.ev.length > 160) { const i = P.ev.findIndex(e => !e.big); P.ev.splice(i < 0 ? 0 : i, 1); } };
  /* matrices de interacción 32×32: cada especie ocupa un hueco y solo se calcula su fila y su columna al nacer */
  const NS = 48, link = (P, a, want) => {
    if (!P.E) { P.E = new Float32Array(NS * NS); P.OV = new Float32Array(NS * NS); } let z = want === undefined ? 0 : want; if (want === undefined) while (P.sp.some(q => q.slot === z)) z++; a.slot = z; const E = P.E, O = P.OV;
    for (const q of P.sp) { const y = q.slot, same = (q.g[1] > .5) === (a.g[1] > .5) ? overlap(a, q) : 0; E[z * NS + y] = eatK(a, q); E[y * NS + z] = eatK(q, a); O[z * NS + y] = O[y * NS + z] = same; } E[z * NS + z] = 0; O[z * NS + z] = 1;
  };
  const addSp = (P, k, g, st, B, par) => {
    const s = h32(P.p.seed, P.nid, saltAt(k)), r = rng(s);
    const gn = par && r() < .72 ? par.gn : genus(h32(s, 2)), sp = { id: P.nid++, par: par ? par.id : 0, b: k, d: 0, g, st, B, gn, s, sd: s, pa: par };
    sp.name = gn + ' ' + epithet(g, st, s); sp.x = extra(P, sp, par); if (U.ver > 1 && st === 2) { if (sp.x.plan === 1) g[0] = Math.min(g[0], (g[3] > .4 ? -1 : -.6) + 1.3 * clamp(P.O / .3)); if (sp.x.plan === 4) g[0] = Math.min(g[0], .35); { const q = rng(h32(s, 91)); g[11] = (g[11] + gauss(q) * .07 + 1) % 1; g[12] = (g[12] + gauss(q) * .07 + 1) % 1; g[16] = clamp(g[16] + gauss(q) * .12); } if (sp.x.trap) g[0] = Math.min(g[0], .45); if (g[3] < .4) g[4] = Math.max(g[4], -2); if (g[1] > .5) g[0] = Math.max(g[0], g[3] > .4 ? -1.5 : -1.2); } for (let i = 1; P.sp.some(q => q.name === sp.name) && i < 9; i++) sp.name = gn + ' ' + (i < 6 ? epithet(g, st, s + i) : epithet(g, st, s) + ' ' + 'II III IV V'.split(' ')[i - 6]); link(P, sp); P.sp.push(sp); P.hist.push(sp);
    if (P.hist.length > 420) prune(P); return sp;
  };
  const prune = P => { const kids = {}; for (const s of P.hist) kids[s.par] = 1; let q = P.hist.length - 330; P.hist = P.hist.filter(s => !(q > 0 && s.d && !kids[s.id] && (q--, true))); };
  const mutate = (g, r, st, O2, big = 1) => { const c = Float32Array.from(g); for (let i = 0; i < GN; i++) if (r() < .45) c[i] += gauss(r) * big * (i === 0 ? .3 : i === 4 ? 7 : i === 5 ? 2 : i === 11 || i === 12 ? .06 : .13); return lim(c, st, O2); };

  const kill = (P, k, f, r, why) => { // extinción: afecta más a los grandes, especializados y de tierra
    let n0 = P.sp.length, sv = [];
    for (const s of P.sp) { const vul = f * (s.st === 2 ? 1 : s.st === 1 ? .5 : .22) * (.65 + .35 * clamp((s.g[0] + 2) / 2.5)) * (1 - .25 * s.g[9] - .15 * (s.g[5] - 6) / 26) * (U.ver > 1 && (has(s, 4) || has(s, 12)) ? .65 : 1); if (r() < vul) { s.d = k; s.why = why; } else { s.B *= 1 - f * .7; sv.push(s); } }
    if (!sv.length && f < .985 && n0) { const s = P.sp.reduce((a, b) => a.g[0] < b.g[0] ? a : b); s.d = 0; s.B = .05; sv.push(s); }
    const lost = n0 - sv.length; P.sp = sv; if (n0 && lost / n0 > .45 && n0 > 4) log(P, k, 'ext', `Extinción masiva: desaparece el ${Math.round(100 * lost / n0)} % de las especies (${why})`, 1); return lost;
  };

  /* ───────── un millón de años en un planeta ───────── */
  const step = P => {
    const p = P.p, k = P.k++, r = rng(h32(p.seed, k, saltAt(k), 41)), st = starState(p.star, k), age = P.age = k - p.tf; if (P.gone) return;
    const rocky = p.kind === 'roca'; if (!P.sp.length && st.age > p.star.life + 400) P.still = 1; P.F = P.rogue ? 1e-6 : st.L / (p.d * p.d); // flujo estelar (ley del inverso del cuadrado)
    if (st.ph === 'gigante' && st.R * .00465 > p.d) { P.gone = 1; for (const s of P.sp) s.d = k; P.sp = []; log(P, k, 'fin', 'La gigante roja se ha tragado el planeta', 1); return; }
    if (st.ph === 'agujero' || st.ph === 'neutrones') { if (!P.fl.sn) { P.fl.sn = 1; P.N *= .02; P.C *= .02; P.O = 0; P.W *= .1; log(P, k, 'fin', 'Su estrella ha estallado en supernova', 1); if (P.sp.length) kill(P, k, 1, r, 'supernova'); } }
    else if (st.ph === 'gigante' && !P.fl.rg) { P.fl.rg = 1; log(P, k, 'sol', 'Su estrella empieza a hincharse: será una gigante roja', 1); }
    if (!rocky) return;
    const m = p.m, pot = m / p.R; // potencial de escape
    /* calor interno: formación + desintegración radiactiva */
    P.magma *= Math.exp(-1 / (55 * Math.pow(m, .3)));
    P.v = Math.pow(m, .4) * (.55 * Math.exp((4500 - age) / 2800) + .45 * Math.exp((4500 - age) / 9000));
    P.B = clamp(P.v * Math.min(1, m * 1.6) * 24 / p.day * .8, 0, 2); // campo magnético
    /* agua: presión, ebullición (Clausius-Clapeyron) y hielo */
    const pt = P.press = P.N + P.C + P.O + Math.min(P.W, 1) * P.vap * 20 + 1e-7;
    const Tb = P.Tb = 1 / Math.max(5e-4, 1 / 373 - 2.045e-4 * Math.log(Math.min(200, pt)));
    P.vap = pt < .006 && P.T > 200 ? 1 : clamp((P.T - Tb + 22) / 30); P.ice = clamp((290 - P.T) / 37); const iceG = smooth(.72, 1, P.ice);
    P.liq = P.W > .002 ? (1 - P.vap) * (1 - iceG * .97) * (1 - smooth(.02, .3, P.magma)) : 0;
    const sea = Math.min(.985, .72 * Math.pow(P.W, .42)); P.sea = sea; P.land = 1 - sea * (1 - P.vap);
    /* clima: Stefan-Boltzmann + efecto invernadero + albedo */
    P.dust *= .15; const alb = .12 + .17 * Math.min(1.6, P.liq * 1.15 + P.vap * 2.6 * Math.min(1, P.W)) + .25 * P.ice * Math.min(1, P.W * 4) + .25 * P.dust;
    const Teq = 278.5 * Math.pow(P.F * (1 - clamp(alb, .05, .78)), .25), wet = Math.min(1, P.W * 3);
    const tau = .18 * Math.pow(P.C / 4e-4, .42) * Math.min(1, pt * 2 + .1) + .656 * wet * Math.exp(clamp((P.T - 288) / 40, -4, 2)) * (P.liq > 0 || P.vap > 0 ? 1 : .1) + 9 * P.vap * Math.min(1, P.W);
    P.tau = tau; const Tc = Teq * Math.pow(1 + .75 * tau, .25); P.T += (Math.max(3, Tc + 1500 * P.magma + (P.rogue ? 25 * P.v : 0)) - P.T) * .35;
    /* escape atmosférico y pérdida de agua */
    const esc = 8e-5 * Math.min(60, P.F * (1 + 5 * Math.exp(-age / 300))) / Math.pow(pot, 3) / (1 + 1.6 * P.B); const kp = Math.exp(-esc); P.N *= kp; P.O *= kp; P.C *= Math.exp(-esc * .8);
    if (P.vap > .15) P.W *= 1 - Math.min(.05, .009 * P.F * P.vap); P.N += 2e-5 * P.v; P.W += 4e-6 * P.v;
    /* ciclo del carbono: volcanes frente a erosión */
    if (P.magma < .1) {
      const w = P.liq * Math.max(.12, P.land) / .28 * Math.pow(1.02 - P.ice, 1.3) * 1.15;
      if (w > .004) { const Ce = clamp(4e-4 * Math.pow(p.vk * P.v / (w * Math.exp((P.T - 288) / 13)) / (1 + .35 * P.phB), 2), 2e-5, 12); P.C *= Math.exp(clamp(Math.log(Ce / P.C) * .12, -.4, .25)); } else P.C = Math.min(95 * m, P.C + .012 * P.v * m);
    }
    /* hitos del planeta */
    const f = P.fl;
    if (!f.crust && P.magma < .25) { f.crust = 1; log(P, k, 'roca', 'La lava se enfría y aparece la primera corteza', 1); }
    if (!f.sea && P.liq > .45) { f.sea = 1; f.seak = k; log(P, k, 'agua', 'El vapor se condensa: llueve durante milenios y nacen los océanos', 1); }
    if (P.W > .05 && P.ice > .985 && !f.snow && f.sea) { f.snow = 1; if (k - (f.snk || -999) < 250) f.snow = 2; else f.snk = k; if (f.snow === 1) log(P, k, 'hielo', 'Bola de nieve: el planeta entero se congela', 1); } if (f.snow && P.ice < .6) { const q = f.snow; f.snow = 0; if (q === 1) log(P, k, 'agua', 'El CO₂ volcánico derrite la bola de nieve', 1); }
    if (!f.run && f.sea && k - f.seak > 200 && P.vap > .8) { f.run = 1; log(P, k, 'calor', 'Invernadero descontrolado: los océanos hierven', 1); } if (!f.air && pt < .004) { f.air = 1; log(P, k, 'aire', 'El planeta ha perdido casi toda su atmósfera', 1); }
    /* azar cósmico */
    let hit = 0; const lam = .017 + 2.6 * Math.exp(-age / 210);
    for (let n = 0; n < 4 && r() < lam / (n + 1); n++) hit = Math.max(hit, 7 * Math.pow(r() + 1e-4, -.62));
    if (hit) {
      hit = Math.min(hit, age < 150 ? 900 : 260); const c = { k, lon: 6.28318 * r(), z: 2 * r() - 1, d: hit }; P.crat.push(c); if (P.crat.length > 26) P.crat.splice(P.crat[0].d > 200 ? 1 : 0, 1); P.last = c;
      P.W += 1.2e-6 * hit * hit; if (hit > 260) P.magma = Math.min(1, P.magma + hit / 1500); P.dust = clamp(hit / 45, 0, 3); const x = 1 - Math.exp(-Math.pow(hit / 15, 1.6));
      if (hit > 9 && age > 250) log(P, k, 'imp', `Impacta un asteroide de ${Math.round(hit)} km`, hit > 14 ? 1 : 0, c); if (P.sp.length && x > .1) kill(P, k, Math.min(.97, x), r, 'impacto de asteroide');
    }
    if (r() < .0055 * P.v && P.magma < .05) { const x = .15 + .75 * r() * r(); P.C *= 1 + 3 * x; if (x > .4) log(P, k, 'volc', 'Supererupción: ríos de lava cubren una región entera', x > .6 ? 1 : 0); if (P.sp.length) kill(P, k, x * .8, r, 'vulcanismo'); }
    if (r() < 2.5e-4) { log(P, k, 'sn', 'Una supernova cercana baña el planeta en radiación', 1); if (P.sp.length) kill(P, k, .35 + .3 * r(), r, 'radiación de supernova'); }
    if (!P.rogue && r() < 2e-6) { P.rogue = 1; log(P, k, 'bh', 'Un agujero negro errante lo expulsa de su órbita: vagará a oscuras', 1); }
    /* química prebiótica → vida */
    const Cc = P.T - 273.15;
    if (!P.life) {
      const ok = P.liq > .08 && Cc > -12 && Cc < 98; P.soup = clamp(P.soup + (ok ? .0045 * p.luck * P.liq * (.35 * Math.min(3, P.v) + .6) * (1 - P.soup) : -.004));
      if (ok && P.soup > .15 && r() < .006 * P.soup ** 2) {
        P.life = 1; P.lifeT = k; const g = new Float32Array(GN); for (let i = 0; i < GN; i++) g[i] = r() * .5; g[0] = -6; g[1] = 0; g[2] = 0; g[3] = 0; g[4] = Cc + 6 * gauss(r); g[5] = 16; g[11] = r(); g[12] = r(); g[9] = 0; lim(g, 0, 0); addSp(P, k, g, 0, .3, null); P.best = 0;
        log(P, k, 'vida', 'Una molécula aprende a copiarse a sí misma: ha nacido la vida', 2);
      }
    }
    if (P.sp.length) bio(P, k, r, Cc); if ((k & 7) === 0) { P.rec.push([k, P.T, P.O, P.C, P.sp.length]); if (P.rec.length > 240) P.rec = P.rec.filter((_, i) => i & 1); } mark(P);
  };

  /* ───────── ecología y evolución ───────── */
  const bio = (P, k, r, Cc) => {
    let S = P.sp, n = S.length; const O2 = P.O, oz = smooth(.004, .03, O2), Aw = clamp(P.liq * 1.4) * Math.sqrt(P.sea), Al = clamp(P.land * 1.8) * oz * (P.vap < .5 ? 1 : 0) * (P.liq > .05 ? 1 : 0), lo = Cc - 28, hi = Cc + 16, light = clamp(P.F * 1.25, 0, 1.3) * (1 - .8 * clamp(P.dust)), chem = .3 + .11 * Math.min(3, P.v);
    const E = P.E, OV = P.OV, sl = S.map(q => q.slot * NS);
    const s = new Float32Array(n), ar = new Float32Array(n), B = new Float32Array(n), dl = new Float32Array(n);
    for (let i = 0; i < n; i++) { const g = S[i].g, d = g[4] < lo ? lo - g[4] : g[4] > hi ? g[4] - hi : 0; ar[i] = (1 - g[3]) * Aw + g[3] * Al; s[i] = Math.exp(-((d / (g[5] * .8)) ** 2)) * smooth(0, .12, ar[i]); ar[i] = 1 / (.06 + ar[i]); B[i] = S[i].B; }
    const cost = new Float32Array(n), sw = new Uint8Array(n); for (let i = 0; i < n; i++) { const g = S[i].g; sw[i] = S[i].slot; cost[i] = (S[i].st === 2 ? .19 * Math.pow(10, -.085 * (g[0] + 2)) : .16) + .1 * g[6] + .045 * g[9] + .07 * g[7] + .05 * g[8] + .06 * g[19] + .06 * g[17] + (s[i] < .04 ? .5 : 0); if (U.ver > 1 && g[0] > .15 && g[1] < .5) cost[i] += .09 * (g[0] - .15) ** 2; if (U.ver > 1 && S[i].x.sym && S.some(q => q.id === S[i].x.sym.id)) cost[i] *= .88; }
    for (let it = 0; it < 3; it++) {
      dl.fill(0); let dead = 0; for (let i = 0; i < n; i++) dead += B[i];
      for (let i = 0; i < n; i++) {
        const q = S[i], g = q.g, st = q.st, ph1 = g[1], z = sl[i]; let gain = 0, crowd = 0, food = 0;
        for (let j = 0; j < n; j++) { const k = z + sw[j], b = B[j]; crowd += b * OV[k]; food += b * E[k]; }
        crowd *= ar[i];
        if (ph1 > .02) gain += ph1 * light * (st === 2 ? 1.25 : 1) * s[i] / (1 + .75 * crowd);
        if (ph1 < .5 && st === 2) gain += .2 * Math.min(1.6, dead) * (1 - .5 * g[2]) * s[i] / (1 + 1.6 * crowd); // detritívoros
        if (ph1 < .7 && st < 2) gain += (1 - ph1) * (chem + .12 * dead * (st === 0 ? 1 : .5)) * s[i] / (1 + 1.6 * crowd) * (st === 0 ? 1 : .75);
        if (food > 1e-4) { const w = 1.05 * s[i] / (food + .45), c = w * B[i] * .85; gain += w * food * .8; for (let j = 0; j < n; j++) dl[j] -= c * E[z + sw[j]]; } // respuesta funcional de Holling
        dl[i] += gain - cost[i] - .05 * B[i];
      }
      for (let i = 0; i < n; i++) { const e = dl[i] * 1.6; B[i] = Math.min(6, B[i] * Math.exp(e < -1.1 ? -1.1 : e > .7 ? .7 : e)); }
    }
    let ph = 0, an = 0, alive = []; for (let i = 0; i < n; i++) { const q = S[i]; q.B = B[i]; q.s = s[i]; if (q.B < .0025) { q.d = k; q.why = q.why || (s[i] < .1 ? 'clima' : 'competencia'); } else { alive.push(q); if (q.g[1] > .5) ph += q.B; else an += q.B; } }
    S = P.sp = alive; P.phB = ph; P.anB = an; let tp = null; for (const q of alive) if (q.g[1] > .5 && (!tp || q.B * (1 + q.st) > tp.B * (1 + tp.st))) tp = q; if (tp) P.pig = tp.g[11];
    if (!S.length) { P.life = 2; P.extT = k; log(P, k, 'fin', 'La vida se ha extinguido en este mundo', 1); return; }
    /* oxígeno: primero oxida el hierro del mar, luego llena el aire */
    if (ph > .05) { if (P.iron > 0) { P.iron -= .0016 * Math.min(1.2, ph); if (P.iron <= 0) { log(P, k, 'oxi', 'Gran oxidación: el aire empieza a llenarse de oxígeno', 1); P.C *= .35; } } else P.O += (.13 * Math.min(2.2, ph) * Math.min(1.5, P.p.m ** .3) - P.O) * .0045; } else P.O *= .985;
    if (P.O > .33 * P.press) P.O *= .96; // con demasiado oxígeno, todo arde: los incendios lo frenan
    if (U.ver > 1) { // epidemias: cuanto más abundante es una especie, más fácil es el contagio
      const r2 = rng(h32(P.p.seed, k, saltAt(k), 47)); if (r2() < .0016 * S.length) { const q = S[r2() * S.length | 0], dens = clamp(q.B / 1.2); if (r2() < dens * (.4 + .6 * q.g[10])) { const f = .35 + .6 * r2(); q.B *= 1 - f; log(P, k, 'virus', `${f > .8 ? 'Una pandemia arrasa' : 'Un virus diezma'} a ${q.name}: muere el ${Math.round(f * 100)} %`, q.st === 2 && f > .75 ? 1 : 0); } }
    }
    /* especiación */
    const N = S.length, nm = S.reduce((a, q) => a + (q.st === 2), 0), nu = N - nm;
    for (let i = 0; i < N; i++) {
      const q = S[i], rate = (q.st === 0 ? .011 : q.st === 1 ? .022 : .034) * (1 + 2.2 * Math.exp(-(q.st === 2 ? nm : nu) / (U.ver > 2 && q.st === 2 ? 11 : 5))); if (r() > rate) continue;
      let st2 = q.st, g = mutate(q.g, r, q.st, O2), note = null; if (U.ver > 2 && q.st === 2 && r() < .3) g[4] = lerp(lo + 3, Math.max(lo + 4, hi - 3), r()); // coloniza otra latitud
      if (q.st === 0 && g[1] < .5 && r() < .06) { g[1] = .75 + .2 * r(); g[4] = clamp(q.g[4], lo + 4, hi - 4); if (!P.fl.pho) { P.fl.pho = 1; note = ['foto', 'Fotosíntesis: un microbio aprende a comer luz']; } }
      else if (q.st === 1 && r() < .05) g[1] = g[1] < .5 ? .85 : .1;
      if (q.st === 0 && O2 > .001 && r() < .02) { st2 = 1; g[0] = -4.6; g[2] = r(); if (!P.fl.euk) { P.fl.euk = 1; note = ['cel', 'Una célula engulle a otra y cooperan: nace la célula compleja']; } }
      if (q.st === 1 && O2 > .008 && r() < (U.ver > 2 ? .06 : .035)) { st2 = 2; g[0] = -2.6; if (g[1] < .5) { g[2] = r() < .5 ? .15 : .75; g[6] = .3 + .4 * r(); g[8] = .3; } if (!P.fl.mul) { P.fl.mul = 1; note = ['mult', 'Las células se organizan en cuerpos: primer ser pluricelular']; } }
      if (g[1] > .3 && g[1] < .5) g[1] = .2;
      if (st2 === 2 && q.st === 2 && r() < (U.ver > 2 ? .13 : .07)) { if (g[1] < .5) g[2] = g[2] < .5 ? .85 : .15; g[3] = clamp(g[3] + (r() < .6 ? .3 : -.3)); if (g[3] > .5 && r() < .25) g[17] = .7; }
      if (U.ver > 1 && st2 === 2 && g[1] < .5 && g[0] < 0) g[0] += .035; if (U.ver > 1 && st2 === 2 && g[1] > .5 && g[3] > .45 && g[0] < .9) g[0] += .09; // las plantas compiten por la luz: gana la más alta
      // el tamaño da ventaja mientras haya oxígeno (regla de Cope)
      lim(g, st2, O2); const pc = g[1] > .5, cls = P.sp.filter(z => (z.st === 2) === (st2 === 2) && (st2 < 2 || (z.g[1] > .5) === pc)); if (cls.length >= (st2 < 2 ? (U.ver > 2 ? 7 : 9) : pc ? (U.ver > 2 ? 9 : 7) : U.ver > 2 ? 20 : 12)) { const w = cls.reduce((a, b) => a.B < b.B ? a : b); w.d = k; w.why = 'competencia'; P.sp.splice(P.sp.indexOf(w), 1); }
      const c = addSp(P, k, g, st2, q.B * .16, q); q.B *= .86; P.best = Math.max(P.best, st2); if (note) log(P, k, note[0], note[1], 1);
      if (st2 === 2 && g[3] > .6 && !P.fl.lnd) { P.fl.lnd = 1; log(P, k, 'tierra', (isPlant(c) ? 'Las plantas' : 'Los animales') + ' salen del agua y conquistan la tierra', 1); } if (g[17] > .5 && !P.fl.fly) { P.fl.fly = 1; log(P, k, 'vuelo', 'Una especie aprende a volar', 1); }
    }
    /* inteligencia */
    if (P.civ) { if (P.civ.end <= k || !P.sp.some(q => q.id === P.civ.id)) { const w = P.civ.fate; log(P, k, 'civ', w < .45 ? 'La civilización se derrumba por sus propios actos' : w < .7 ? 'La civilización abandona el planeta y se marcha a las estrellas' : 'La civilización se apaga lentamente', 1); if (w < .45) { P.C *= 2.5; kill(P, k, .35, r, 'colapso de la civilización'); } P.civ = null; P.civT = k; } }
    else if (k - (P.civT || -999) > 160) for (const q of P.sp) if (q.st === 2 && q.g[9] > .66 && q.g[10] > .35 && q.g[3] > .4 && q.g[0] > -1.2 && r() < .012) { P.civ = { id: q.id, k, end: k + 1 + (r() * 3 | 0), fate: r(), n: (P.civN = (P.civN || 0) + 1) }; log(P, k, 'civ', `${q.name} domina el fuego y las herramientas: nace una civilización`, 2); break; }
  };

  /* ───────── puntos de control: permiten rebobinar sin recalcular desde el principio ───────── */
  const mark = P => {
    if (P.k & 15) return; const o = { k: P.k, n: {}, sp: P.sp.map(q => [q, q.B, q.slot]), crat: P.crat.slice(), fl: { ...P.fl }, civ: P.civ && { ...P.civ }, last: P.last }; for (const i in P) { const t = typeof P[i]; if (t === 'number') o.n[i] = P[i]; }
    (P.cp || (P.cp = [])).push(o); if (!(P.k & 127)) P.cp = P.cp.filter(c => c.k > P.k - 320 || !(c.k & 127) && c.k > P.k - 2560 || !(c.k & 1023));
  };
  const back = (P, k) => { // devuelve el planeta a como estaba en el paso k (o al punto de control anterior, y luego se avanza)
    if (P.k <= k) return P; const cps = (P.cp || []).filter(c => c.k <= k), c = cps[cps.length - 1], p = P.p, keep = P.keep, used = P.used, hist = P.hist, ev = P.ev, rec = P.rec;
    for (const i in P) delete P[i]; Object.assign(P, newPlanet(p)); P.keep = keep; P.used = used; P.cp = cps; if (!c) return P;
    Object.assign(P, c.n); P.keep = keep; P.used = used; P.crat = c.crat.slice(); P.fl = { ...c.fl }; P.civ = c.civ && { ...c.civ }; P.last = c.last; P.ev = ev.filter(e => e.k < c.k); P.rec = rec.filter(e => e[0] < c.k); P.hist = hist.filter(q => q.b < c.k);
    for (const q of P.hist) if (q.d >= c.k) { q.d = 0; q.why = undefined; } P.sp = []; for (const [q, B, z] of c.sp) { link(P, q, z); q.B = B; q.d = 0; q.why = undefined; P.sp.push(q); if (!P.hist.includes(q)) P.hist.push(q); } return P;
  };
  const backAll = k => { for (const P of reg.values()) back(P, k); out.length = 0; };
  /* copia ligera para adivinar qué pasará mientras la aplicación está cerrada (avisos) */
  const ghost = P => { const G2 = { ...P, sp: P.sp.map(q => ({ ...q })), hist: [], ev: [], rec: [], cp: [], crat: P.crat.slice(), fl: { ...P.fl }, civ: P.civ && { ...P.civ }, E: P.E && P.E.slice(), OV: P.OV && P.OV.slice() }; return G2; };
  /* ───────── llevar un planeta a otro móvil tal y como está: especies vivas, sus antepasados y su historia ───────── */
  const dump = P => {
    const o = {}, keepS = new Set(), r4 = v => typeof v === 'number' ? +v.toPrecision(6) : v; for (const i in P) if (!['p', 'E', 'OV', 'cp', 'sp', 'hist', 'ev', 'keep', 'used', 'rx', 'wait', 'rec'].includes(i)) o[i] = P[i];
    for (const s of P.sp) for (let q = s, n = 0; q && n < 400 && !keepS.has(q); q = q.pa, n++) keepS.add(q); const L = [...keepS].sort((a, b) => a.id - b.id);
    o.S = L.map(s => { const x = {}; for (const i in s.x) x[i] = r4(s.x[i]); return { ...s, g: [...s.g].map(r4), x, B: r4(s.B), pa: undefined }; }); o.L = P.sp.map(s => s.id); o.V = P.ev.slice(-60); o.R = P.rec.filter((_, i) => !(i % 3)); return o;
  };
  const undump = (P, o) => {
    const p = P.p, keep = P.keep, used = P.used; for (const i in P) delete P[i]; Object.assign(P, newPlanet(p)); const { S, L, V, R, ...n } = o; for (const i in n) if (i !== 'p') P[i] = n[i]; P.keep = keep; P.used = used; P.p = p; P.cp = [];
    const by = new Map(); for (const s of S) { s.g = Float32Array.from(s.g); by.set(s.id, s); } for (const s of S) s.pa = by.get(s.par) || null; P.hist = S; P.sp = L.map(i => by.get(i)).filter(Boolean); P.ev = V; P.rec = R; for (const s of P.sp) link(P, s, s.slot); return P;
  };
  /* ───────── registro de planetas vigilados ───────── */
  const reg = new Map(), starCache = new Map();
  const getStar = sid => { let s = starCache.get(sid); if (!s) { const q = sid.lastIndexOf('/'), [i, g] = sid.slice(q + 1).split('.').map(Number); s = star(sid.slice(0, q), i, g); if (starCache.size > 90) starCache.clear(); starCache.set(sid, s); } return s; };
  const getPlanet = (pid, keep = 0) => { let P = reg.get(pid); if (!P) { const q = pid.lastIndexOf('/'), p = planets(getStar(pid.slice(0, q)))[+pid.slice(q + 1)]; if (!p) return null; P = newPlanet(p); reg.set(pid, P); } if (keep) P.keep = keep; P.used = ++getPlanet.n; return P; }; getPlanet.n = 0;
  const trim = () => { if (reg.size < 110) return; const a = [...reg.entries()].filter(e => !e[1].keep).sort((x, y) => x[1].used - y[1].used); for (const [id] of a.slice(0, 30)) reg.delete(id); };
  const homeId = () => { for (let i = 0; i < 40; i++) { const id = `0,0,${i},0`, g = galaxy(id); if (g.type === 0) return id; } return '0,0,0,0'; };
  const watch = (n = 34) => { // mundos prometedores de la galaxia de origen
    const gid = homeId(), g = galaxy(gid), out = [], o = {};
    for (let i = 0; i < g.N && out.length < n; i++) { starRec(g, i, o); if (o.m < .62 || o.m > 1.25 || o.birth > 11000) continue; const s = getStar(gid + '/' + i + '.0'); for (const p of planets(s)) { const L = starState(s, s.birth + 2500).L, f = L / p.d ** 2; if (p.kind === 'roca' && p.m > .35 && p.m < 3.2 && f > .42 && f < 1.02) { getPlanet(p.id, 1); out.push(p.id); break; } } }
    return out;
  };
  const init = (seed, salts, ver = 3) => { U.ver = ver; U.seed = seed | 0; U.salts = salts || [[0, 0]]; reg.clear(); starCache.clear(); makeWaves(); };
  const resetAll = () => { for (const [id, P] of reg) { const N = newPlanet(P.p); N.keep = P.keep; N.used = P.used; reg.set(id, N); } };

  return { U, G, GN, h32, rng, gauss, clamp, smooth, lerp, scaleA, tempCMB, hubble, era, ERAS, word, displace, galaxy, GPC, starRec, starGen, star, getStar, starState, STARN, starClass, starT, lifeMy, planets, yearLen, newPlanet, step, out, getPlanet, reg, trim, watch, homeId, init, resetAll, isPlant, PLAN, SK, has, back, backAll, dump, undump, ghost, eatK, mutate, lim, YS, saltAt };
})();
if (typeof module !== 'undefined') module.exports = Sim;
