/* Комфорт 18 — 3D-сцена «Как мы строим дома».
 * Three.js r158 (classic build). Всё состояние мира — чистая функция времени t,
 * поэтому сцену можно проигрывать, перематывать и рендерить покадрово. */
(function () {
  'use strict';
  const T = THREE;

  // ---------- Таймлайн (100 BPM: доля 0.6 с, такт 2.4 с) ----------
  const BEAT = 0.6, BAR = 2.4;
  const { DURATION, VARS, CHAPTERS } = window.KomfortTimeline; // js/timeline.js
  const TL = {
    tractorIn: 4.8, levelStart: 9.6, levelEnd: 19.2, exitEnd: 25.0,
    stakes: 19.5, strings: 20.4, foundStart: 21.6, foundEnd: 22.8, slab: 22.8,
    wallStart: 24.0, wallEnd: 33.0,
    roofFrame: 33.6, roofBands: 33.9, roofStep: 0.3, ridge: 37.2,
    lawn: 38.6, drive: 38.9, posts: 39.6, slats: 39.75, slatsEnd: 42.0,
    plants: 41.4, beds: 41.7, flowers: 42.0, lamps: 43.8,
    dusk: 45.6, // свет в окнах и фонари: с начала вариантов домов и до конца ролика
  };

  // ---------- Утилиты ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const easeOutCubic = (k) => 1 - Math.pow(1 - clamp(k), 3);
  const easeOutBack = (k) => { k = clamp(k); const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const D2R = Math.PI / 180;
  function rng(seed) { // mulberry32 — детерминированный ГПСЧ
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

  // ---------- Рельеф ----------
  function hash2(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123; return s - Math.floor(s); }
  function vnoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }

  const ROAD_Z = 14;
  const PLOT = { hx: 10.5, hz: 7.5, edge: 1.6 };
  function plotMask(x, z) {
    const d = Math.max(Math.abs(x) - PLOT.hx, Math.abs(z) - PLOT.hz);
    return 1 - smooth(0, PLOT.edge, d);
  }
  const roadMask = (z) => 1 - smooth(2.4, 3.8, Math.abs(z - ROAD_Z));
  function baseHeight(x, z) {
    const r = Math.hypot(x, z);
    let h = (fbm(x * 0.22, z * 0.22) - 0.5) * 0.7;
    h += plotMask(x, z) * (0.75 * Math.exp(-((x - 3) ** 2 + (z - 1) ** 2) / 9) +
      0.55 * Math.exp(-((x + 5) ** 2 + (z + 2.5) ** 2) / 7) -
      0.3 * Math.exp(-((x - 6.5) ** 2 + (z + 4) ** 2) / 5));
    h *= 1 - roadMask(z) * 0.92;
    h += smooth(38, 120, r) * (fbm(x * 0.018 + 7.3, z * 0.018 - 2.1) * 16 - 3);
    return h;
  }

  // Сетка «когда по этой точке прошёл отвал» (считается один раз из пути трактора)
  const SW = { x0: -15, z0: -11, step: 0.25, nx: 121, nz: 89 };
  const sweepGrid = new Float32Array(SW.nx * SW.nz).fill(1e9);
  function sweepAt(x, z) {
    const i = Math.round((x - SW.x0) / SW.step), j = Math.round((z - SW.z0) / SW.step);
    if (i < 0 || j < 0 || i >= SW.nx || j >= SW.nz) return 1e9;
    return sweepGrid[j * SW.nx + i];
  }
  function flatAt(x, z, t) { const s = sweepAt(x, z); return s > 1e8 ? 0 : smooth(s, s + 0.6, t); }
  function heightAt(x, z, t) {
    const h = baseHeight(x, z), pm = plotMask(x, z);
    if (pm <= 0) return h;
    return lerp(h, h * (1 - pm), flatAt(x, z, t));
  }

  // ---------- Путь трактора ----------
  const P = (x, z) => V(x, 0, z);
  const pathPts = [
    P(-58, 14), P(-40, 14), P(-24, 13.6), P(-16, 11), P(-13, 7.5), P(-11, 4.7), // заезд
    P(-6, 4.7), P(0, 4.7), P(6, 4.7), P(11, 4.7), P(13.6, 3.9), P(14.4, 2.35), P(13.6, 0.8), P(11, 0),
    P(6, 0), P(0, 0), P(-6, 0), P(-11, 0), P(-13.6, -0.8), P(-14.4, -2.35), P(-13.6, -3.9), P(-11, -4.7),
    P(-6, -4.7), P(0, -4.7), P(6, -4.7), P(11, -4.7), // три прохода
    P(15.5, -3), P(17.5, 2), P(19, 8), P(22.5, 12.6), P(30, 14), P(45, 14), P(75, 14), // выезд
  ];
  const path = new T.CatmullRomCurve3(pathPts, false, 'centripetal');
  path.arcLengthDivisions = 3000;
  const pathLen = path.getLength();
  function distAlongTo(pt) {
    let best = 1e9, bu = 0;
    for (let i = 0; i <= 3000; i++) { const u = i / 3000; const d = path.getPointAt(u).distanceTo(pt); if (d < best) { best = d; bu = u; } }
    return bu * pathLen;
  }
  const dEnter = distAlongTo(P(-11, 4.7));
  const dLeave = distAlongTo(P(11, -4.7));
  // Монотонный кубический сплайн «время → пройденный путь» (без рывков скорости)
  const knots = [
    { t: TL.tractorIn, d: 0 }, { t: TL.levelStart, d: dEnter },
    { t: TL.levelEnd, d: dLeave }, { t: TL.exitEnd, d: pathLen },
  ];
  (function tangents() {
    const s = []; for (let i = 0; i < 3; i++) s.push((knots[i + 1].d - knots[i].d) / (knots[i + 1].t - knots[i].t));
    knots[0].m = s[0] * 1.1; knots[1].m = (s[0] + s[1]) / 2; knots[2].m = (s[1] + s[2]) / 2; knots[3].m = s[2] * 1.15;
  })();
  function tractorDist(t) {
    if (t <= knots[0].t) return 0;
    if (t >= knots[3].t) return pathLen;
    let i = 0; while (t > knots[i + 1].t) i++;
    const a = knots[i], b = knots[i + 1], h = b.t - a.t, s = (t - a.t) / h;
    const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = -2 * s ** 3 + 3 * s ** 2, h11 = s ** 3 - s ** 2;
    return h00 * a.d + h10 * h * a.m + h01 * b.d + h11 * h * b.m;
  }
  const bladeLow = (t) => smooth(9.1, 9.7, t) * (1 - smooth(19.0, 19.6, t));
  const _tp = V(), _tt = V();
  function tractorPose(t) {
    const d = clamp(tractorDist(t), 0, pathLen), u = d / pathLen;
    path.getPointAt(u, _tp); path.getTangentAt(u, _tt);
    return { x: _tp.x, z: _tp.z, fx: _tt.x, fz: _tt.z, heading: Math.atan2(-_tt.z, _tt.x), dist: d };
  }
  // Сглаженная позиция трактора для камеры (окно ±0.6 с — без дёрганий на разворотах)
  function tractorSmooth(t) {
    let x = 0, z = 0; const n = 9;
    for (let i = 0; i < n; i++) { const p = tractorPose(t - 0.6 + 1.2 * i / (n - 1)); x += p.x; z += p.z; }
    x /= n; z /= n;
    return V(x, heightAt(x, z, t) + 1.0, z);
  }

  // Растеризация следа отвала
  (function computeSweep() {
    for (let t = TL.levelStart - 0.7; t <= TL.levelEnd + 0.7; t += 0.012) {
      if (bladeLow(t) < 0.5) continue;
      const p = tractorPose(t);
      const bx = p.x + p.fx * 2.6, bz = p.z + p.fz * 2.6, rx = -p.fz, rz = p.fx;
      const i0 = Math.floor((bx - 3.2 - SW.x0) / SW.step), i1 = Math.ceil((bx + 3.2 - SW.x0) / SW.step);
      const j0 = Math.floor((bz - 3.2 - SW.z0) / SW.step), j1 = Math.ceil((bz + 3.2 - SW.z0) / SW.step);
      for (let j = Math.max(0, j0); j <= Math.min(SW.nz - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(SW.nx - 1, i1); i++) {
          const cx = SW.x0 + i * SW.step - bx, cz = SW.z0 + j * SW.step - bz;
          const f = cx * p.fx + cz * p.fz, r = cx * rx + cz * rz;
          if (Math.abs(f) < 0.8 && Math.abs(r) < 2.75) { const k = j * SW.nx + i; if (t < sweepGrid[k]) sweepGrid[k] = t; }
        }
      }
    }
  })();

  // ---------- Дом: размеры ----------
  const FOUND_TOP = 0.32;
  const BR = { L: 0.38, H: 0.115, gap: 0.014, D: 0.24 };
  const ROW = BR.H + BR.gap, ROWS = 22;
  const WALL_TOP = FOUND_TOP + ROWS * ROW;
  const HX = 6, HZ = 4.5, Dw = BR.D;
  // Пристрой (гараж) примыкает к правой стене дома
  const GX0 = HX, GX1 = 10, GZ0 = -1.5, GZ1 = HZ, EXT_ROWS = 18;
  const EXT_TOP = FOUND_TOP + EXT_ROWS * ROW;
  const inFoot = (x, z, m) => (Math.abs(x) < HX + m && Math.abs(z) < HZ + m) || (x > GX0 - m && x < GX1 + m && z > GZ0 - m && z < GZ1 + m);
  // Стены по часовой стрелке от левого переднего угла: начало, направление, длина, проёмы [u0,u1,ряд0,ряд1,тип]
  const WALLS = [
    { o: [-HX, HZ - Dw / 2], d: [1, 0], len: 2 * HX, open: [[2.0, 3.0, 0, 17, 'door'], [4.6, 6.4, 7, 18, 'win'], [7.8, 10.6, 7, 18, 'win']] },
    { o: [HX - Dw / 2, HZ - Dw], d: [0, -1], len: 2 * HZ - 2 * Dw, open: [[6.0, 7.6, 7, 18, 'win']] },
    { o: [HX, -HZ + Dw / 2], d: [-1, 0], len: 2 * HX, open: [[2.2, 3.8, 7, 18, 'win'], [5.4, 6.2, 11, 18, 'win'], [7.6, 9.2, 7, 18, 'win']] },
    { o: [-HX + Dw / 2, -HZ + Dw], d: [0, 1], len: 2 * HZ - 2 * Dw, open: [[3.4, 5.1, 7, 18, 'win']] },
    { o: [GX0, GZ1 - Dw / 2], d: [1, 0], len: GX1 - GX0, rows: EXT_ROWS, ext: true, open: [[0.5, 3.5, 0, 15, 'garage']] },
    { o: [GX1 - Dw / 2, GZ1 - Dw], d: [0, -1], len: GZ1 - GZ0 - 2 * Dw, rows: EXT_ROWS, ext: true, open: [[2.2, 3.6, 8, 15, 'win']] },
    { o: [GX1, GZ0 + Dw / 2], d: [-1, 0], len: GX1 - GX0, rows: EXT_ROWS, ext: true, open: [] },
  ];

  // Клумбы и подъезд: [x0, x1, z0, z1]; круглая клумба — отдельно
  const BEDS = [[-5.9, -4.3, 5.45, 6.3], [-2.7, 5.6, 5.45, 6.3], [-12.2, -11.4, -8.4, 9.8], [10.55, 12.1, 5.6, 10.2]];
  const ROUND_BED = { x: -8.2, z: 7.6, r: 1.3 };
  const DRIVE = [6.3, 9.7, GZ1 + 0.85, ROAD_Z - 2.6];
  const inRect = (x, z, r, m = 0) => x > r[0] - m && x < r[1] + m && z > r[2] - m && z < r[3] + m;
  const inLand = (x, z) => BEDS.some((b) => inRect(x, z, b, 0.1)) || inRect(x, z, DRIVE, 0.1) || Math.hypot(x - ROUND_BED.x, z - ROUND_BED.z) < ROUND_BED.r + 0.1;
  const FENCE = { x0: -12.5, x1: 12.5, z0: -9.5, z1: 11.0 };

  // ======================================================================
  function create(canvas, opts = {}) {
    const exportMode = !!opts.exportMode;
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: exportMode });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 1);

    const scene = new T.Scene();
    scene.fog = new T.Fog(0xcfe0ef, 45, 260);
    const camera = new T.PerspectiveCamera(42, 16 / 9, 0.1, 600);
    const prevCam = new T.PerspectiveCamera(42, 16 / 9, 0.1, 600);
    const _c = new T.Color(), _c2 = new T.Color();

    // ---------- Процедурные текстуры (рисуются на канвасе при запуске — без внешних файлов) ----------
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    function canvasTex(w, h, draw, srgb = true) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      draw(cv.getContext('2d'), w, h);
      const tx = new T.CanvasTexture(cv);
      if (srgb) tx.colorSpace = T.SRGBColorSpace;
      tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.anisotropy = Math.min(8, maxAniso);
      return tx;
    }
    // бесшовный многооктавный шум
    function tileNoise(w, h, octaves, seed, base = 4) {
      const R = rng(seed), out = new Float32Array(w * h);
      let amp = 1, tot = 0;
      for (let o = 0; o < octaves; o++) {
        const c = base << o, grid = new Float32Array(c * c); for (let i = 0; i < grid.length; i++) grid[i] = R();
        for (let y = 0; y < h; y++) {
          const fy = y / h * c, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), j0 = (iy % c) * c, j1 = ((iy + 1) % c) * c;
          for (let x = 0; x < w; x++) {
            const fx = x / w * c, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), i0 = ix % c, i1 = (ix + 1) % c;
            out[y * w + x] += amp * lerp(lerp(grid[j0 + i0], grid[j0 + i1], sx), lerp(grid[j1 + i0], grid[j1 + i1], sx), sy);
          }
        }
        tot += amp; amp *= 0.55;
      }
      for (let i = 0; i < out.length; i++) out[i] /= tot;
      return out;
    }
    // карта нормалей из поля высот (Собель)
    function normalTex(hf, w, h, strength) {
      return canvasTex(w, h, (g) => {
        const img = g.createImageData(w, h), d = img.data, H = (x, y) => hf[((y + h) % h) * w + ((x + w) % w)];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const dx = H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x - 1, y) - H(x - 1, y + 1);
          const dy = H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x, y - 1) - H(x + 1, y - 1);
          const nx = -dx * strength, ny = dy * strength, l = Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
          d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
      }, false);
    }
    const fieldTex = (hf, w, h, col) => canvasTex(w, h, (g) => {
      const img = g.createImageData(w, h), d = img.data;
      for (let i = 0; i < w * h; i++) { const c = col(hf[i], i); d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
      g.putImageData(img, 0, 0);
    });
    // детализация: грунт, бетон, плитка (светлая — умножается на цвет материала)
    const TEXS = {};
    {
      const w = 256, n = tileNoise(w, w, 6, 301, 4), sp = rng(302);
      const hf = n.map((v) => v + (sp() < 0.02 ? -0.25 * sp() : 0));
      TEXS.detail = fieldTex(hf, w, w, (v) => { const k = 150 + v * 105; return [k, k * 0.985, k * 0.95]; });
      TEXS.detailN = normalTex(hf, w, w, 2.2);
    }
    // кирпич: зерно, раковины, лёгкая фаска по краю
    {
      const w = 128, h = 48, n = tileNoise(w, h, 4, 311, 8), R = rng(312), hf = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const e = Math.min(x, w - 1 - x, y * 2.6, (h - 1 - y) * 2.6) / 6;
        hf[y * w + x] = n[y * w + x] * 0.5 + Math.min(1, e) * 0.5;
      }
      for (let k = 0; k < 70; k++) { const cx = R() * w, cy = R() * h, r = 0.6 + R() * 1.4; for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (x >= 0 && y >= 0 && x < w && y < h && Math.hypot(x - cx, y - cy) <= r) hf[y * w + x] -= 0.35; }
      TEXS.brick = fieldTex(hf, w, h, (v) => { const k = 185 + Math.max(-0.6, v - 0.6) * 110; return [k, k, k * 1.01]; });
      TEXS.brickN = normalTex(hf, w, h, 3.0);
      TEXS.brick.wrapS = TEXS.brick.wrapT = TEXS.brickN.wrapS = TEXS.brickN.wrapT = T.ClampToEdgeWrapping;
    }
    // листва кустов: пятна листьев
    {
      const w = 128, n = tileNoise(w, w, 5, 321, 8);
      TEXS.leaf = fieldTex(n, w, w, (v) => { const k = Math.pow(v, 1.6); return [40 + k * 120, 60 + k * 140, 25 + k * 60]; });
      TEXS.leafN = normalTex(n, w, w, 4);
    }
    // деревья-«импостеры»: силуэт с прозрачностью на скрещённых плоскостях
    function treeTex(kind) {
      const W = 256, H = 512, R = rng({ spruce: 401, birch: 402, crown: 403, thuja: 404 }[kind]);
      return canvasTex(W, H, (g) => {
        g.clearRect(0, 0, W, H);
        const cx = W / 2;
        const rgb = (r, gg, b, a = 1) => `rgba(${r | 0},${gg | 0},${b | 0},${a})`;
        if (kind === 'spruce') {
          g.fillStyle = rgb(58, 42, 30); g.fillRect(cx - 5, H * 0.6, 10, H * 0.4);
          for (let tier = 0; tier < 54; tier++) {
            const k = tier / 53, y = H * 0.03 + k * H * 0.84, span = W * 0.47 * Math.pow(k, 0.85) * (0.8 + R() * 0.35);
            for (const sd of [-1, 1]) for (let b = 0; b < 2; b++) {
              const yy = y + (R() - 0.5) * 8, sp2 = span * (0.75 + R() * 0.3);
              for (let t = 0; t < 1; t += 0.045) {
                const x = cx + sd * sp2 * t, yb = yy + sp2 * 0.28 * t * t + (R() - 0.5) * 3;
                for (let q = 0; q < 3; q++) {
                  const sh = 0.65 + 0.35 * (1 - t) * (q === 0 ? 1 : 0.7) + (R() - 0.5) * 0.25, l = 4 + R() * 7, a = sd * (0.5 + R() * 1.1) + Math.PI / 2 * (R() < 0.5 ? 1 : -0.2);
                  g.strokeStyle = rgb(24 * sh + R() * 10, 42 * sh + R() * 14, 30 * sh + R() * 8, 0.95);
                  g.lineWidth = 1.4 + R() * 1.6; g.beginPath(); g.moveTo(x, yb); g.lineTo(x + Math.cos(a) * l, yb + Math.abs(Math.sin(a)) * l * 0.8); g.stroke();
                }
              }
            }
          }
        } else if (kind === 'thuja') {
          for (let i = 0; i < 5200; i++) {
            const y = H * 0.02 + Math.pow(R(), 0.9) * H * 0.96, k = y / H;
            const half = W * 0.42 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.62) * (0.55 + 0.45 * Math.sqrt(R()));
            const x = cx + (R() * 2 - 1) * half, sh = 0.6 + 0.55 * R() * (x > cx ? 1.1 : 0.85);
            g.fillStyle = rgb(26 * sh, 50 * sh, 24 * sh, 0.95); g.beginPath(); g.ellipse(x, y, 3 + R() * 4, 5 + R() * 6, R() * 3, 0, 6.3); g.fill();
          }
        } else {
          const birch = kind === 'birch';
          if (birch) { // белый ствол с чёрными чечевичками
            g.fillStyle = rgb(222, 218, 205); g.fillRect(cx - 7, H * 0.35, 14, H * 0.65);
            for (let i = 0; i < 40; i++) { g.fillStyle = rgb(30, 28, 26, 0.9); g.fillRect(cx - 7 + R() * 8, H * 0.35 + R() * H * 0.65, 4 + R() * 8, 2 + R() * 3); }
          } else { g.fillStyle = rgb(70, 52, 38); g.fillRect(cx - 6, H * 0.7, 12, H * 0.3); }
          // крона: облако из кластеров листьев
          const top = birch ? H * 0.04 : H * 0.05, bot = birch ? H * 0.72 : H * 0.86, rx = W * (birch ? 0.36 : 0.44);
          const blobs = [];
          for (let i = 0; i < 26; i++) { const t = R(), y = lerp(top + 30, bot - 30, t); blobs.push([cx + (R() * 2 - 1) * rx * Math.sin(Math.PI * (0.15 + t * 0.85)), y, 22 + R() * 30]); }
          for (let i = 0; i < 7000; i++) {
            const bl = blobs[Math.floor(R() * blobs.length)], a = R() * 6.283, r = Math.sqrt(R()) * bl[2];
            const x = bl[0] + Math.cos(a) * r, y = bl[1] + Math.sin(a) * r * 0.85;
            const lit = 0.55 + 0.6 * (1 - (y - top) / (bot - top)) * 0.5 + (x - cx) / W * 0.6 + (R() - 0.5) * 0.35;
            g.fillStyle = birch ? rgb(70 * lit, 96 * lit, 38 * lit, 0.95) : rgb(52 * lit, 82 * lit, 30 * lit, 0.95);
            g.beginPath(); g.ellipse(x, y, 2 + R() * 3, 1.5 + R() * 2, R() * 3, 0, 6.3); g.fill();
          }
        }
      });
    }
    // три скрещённые плоскости, основание в нуле, нормали «вверх-наружу» — ровный свет без полос
    function crossGeo(planes = 3) {
      const pos = [], nor = [], uv = [], idx = [];
      for (let i = 0; i < planes; i++) {
        const a = i / planes * Math.PI, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5, b = pos.length / 3;
        pos.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 1, -cz);
        for (let k = 0; k < 4; k++) nor.push(0, 1, 0);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      return g;
    }
    function impostorMats(tex) {
      tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
      const mat = new T.MeshStandardMaterial({ map: tex, alphaTest: 0.42, side: T.DoubleSide, roughness: 0.9 });
      const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: tex, alphaTest: 0.42 });
      return { mat, depth };
    }

    // ---------- Свет ----------
    const sun = new T.DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    const hemi = new T.HemisphereLight(0xbcd4f0, 0x5c5446, 0.9);
    scene.add(hemi);

    // ---------- Небо ----------
    const skyU = {
      uTop: { value: new T.Color() }, uHor: { value: new T.Color() }, uBot: { value: new T.Color(0x4a5038) },
      uSunDir: { value: V(0, 1, 0) }, uSunCol: { value: new T.Color() },
    };
    const sky = new T.Mesh(new T.SphereGeometry(500, 32, 16), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 uTop,uHor,uBot,uSunDir,uSunCol; varying vec3 vDir;
        float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s; }
        void main(){ vec3 d=normalize(vDir); float y=d.y;
          vec3 c = y>0. ? mix(uHor,uTop,pow(clamp(y,0.,1.),0.5)) : mix(uHor,uBot,clamp(-y*6.,0.,1.));
          vec3 sd=normalize(uSunDir); float s=max(dot(d,sd),0.);
          // кучевые облака: проекция на плоскость неба, подсветка со стороны солнца
          if (y > 0.0) {
            vec2 uv = d.xz/(y+0.12)*1.6 + vec2(3.7,1.3);
            float n = fbm(uv*0.9) * 0.75 + fbm(uv*3.1)*0.25;
            float cov = smoothstep(0.50, 0.78, n) * smoothstep(0.0, 0.18, y);
            float lit = clamp(0.55 + 0.45*dot(normalize(vec3(d.x,0.3,d.z)), sd) + (n-0.6)*0.8, 0.2, 1.2);
            vec3 cloud = mix(uHor*0.78, uSunCol*1.6 + uHor*0.55, lit*0.8);
            c = mix(c, cloud, cov*0.9);
          }
          c += uSunCol*(pow(s,1400.)*40. + pow(s,60.)*0.5 + pow(s,5.)*0.16);
          gl_FragColor=vec4(c,1.); }`,
    }));
    sky.frustumCulled = false; sky.renderOrder = -1;
    scene.add(sky);

    // ---------- Рельеф (неравномерная сетка: плотная в центре, редкая к горизонту) ----------
    const GN = 260, gx = new Float32Array(GN + 1);
    for (let i = 0; i <= GN; i++) { const u = i / GN * 2 - 1; gx[i] = 25 * u + 125 * u * Math.abs(u) * Math.abs(u); }
    const tGeo = new T.BufferGeometry();
    const nV = (GN + 1) * (GN + 1);
    const tPos = new Float32Array(nV * 3), tCol = new Float32Array(nV * 3), tBase = new Float32Array(nV);
    const grassCol = (x, z, out) => {
      const n = fbm(x * 0.08 + 3, z * 0.08), m = fbm(x * 0.6, z * 0.6);
      out.setRGB(lerp(0.15, 0.27, n) * (0.85 + m * 0.3), lerp(0.22, 0.31, n) * (0.85 + m * 0.3), lerp(0.08, 0.11, n));
      return out;
    };
    const soil = new T.Color(0.33, 0.26, 0.19), roadC = new T.Color(0.40, 0.36, 0.30), lawnC = new T.Color(0.17, 0.28, 0.09), gravelC = new T.Color(0.50, 0.50, 0.49);
    for (let j = 0; j <= GN; j++) for (let i = 0; i <= GN; i++) {
      const k = j * (GN + 1) + i, x = gx[i], z = gx[j], h = baseHeight(x, z);
      tPos[k * 3] = x; tPos[k * 3 + 1] = h; tPos[k * 3 + 2] = z; tBase[k] = h;
      grassCol(x, z, _c).lerp(roadC, roadMask(z));
      tCol[k * 3] = _c.r; tCol[k * 3 + 1] = _c.g; tCol[k * 3 + 2] = _c.b;
    }
    const tIdx = new Uint32Array(GN * GN * 6);
    for (let j = 0, p = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const a = j * (GN + 1) + i, b = a + 1, c = a + GN + 1, d = c + 1;
      tIdx.set([a, c, b, b, c, d], p); p += 6;
    }
    tGeo.setIndex(new T.BufferAttribute(tIdx, 1));
    tGeo.setAttribute('position', new T.BufferAttribute(tPos, 3));
    tGeo.setAttribute('color', new T.BufferAttribute(tCol, 3));
    { const uv = new Float32Array(nV * 2); for (let k = 0; k < nV; k++) { uv[k * 2] = tPos[k * 3] / 2.6; uv[k * 2 + 1] = tPos[k * 3 + 2] / 2.6; } tGeo.setAttribute('uv', new T.BufferAttribute(uv, 2)); }
    tGeo.computeVertexNormals();
    const terrain = new T.Mesh(tGeo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, map: TEXS.detail, normalMap: TEXS.detailN, normalScale: new T.Vector2(0.9, 0.9), color: new T.Color(1.32, 1.32, 1.32), envMapIntensity: 0.6 }));
    terrain.receiveShadow = true;
    scene.add(terrain);
    // Вершины участка, которые меняются во времени
    const plotV = [];
    for (let j = 1; j < GN; j++) for (let i = 1; i < GN; i++) {
      const x = gx[i], z = gx[j];
      if (Math.abs(x) < 13 && Math.abs(z) < 10) {
        const k = j * (GN + 1) + i;
        plotV.push({ k, i, j, pm: plotMask(x, z), sw: sweepAt(x, z), g: grassCol(x, z, new T.Color()),
          house: inFoot(x, z, 1.0),
          path: Math.abs(x + 3.5) < 0.8 && z > HZ && z < ROAD_Z - 2 });
      }
    }
    const tNor = tGeo.attributes.normal.array;
    let terrainKey = null;
    const rowMin = Math.min(...plotV.map((v) => v.j)), rowMax = Math.max(...plotV.map((v) => v.j));
    const upd = { offset: rowMin * (GN + 1) * 3, count: (rowMax - rowMin + 1) * (GN + 1) * 3 };
    // r158 сбрасывает updateRange после каждой отправки — выставляем диапазон перед каждым needsUpdate
    function updateTerrain(t) {
      let key;
      if (t < 9.2) key = 'pre'; else if (t > 20.2 && t < TL.lawn) key = 'lev'; else if (t > TL.lawn + 2.2) key = 'lawn'; else key = t.toFixed(4);
      if (key === terrainKey) return; terrainKey = key;
      const lawnK = smooth(TL.lawn, TL.lawn + 2.0, t);
      for (const v of plotV) {
        const f = v.sw > 1e8 ? 0 : smooth(v.sw, v.sw + 0.6, t);
        const h = tBase[v.k];
        tPos[v.k * 3 + 1] = lerp(h, h * (1 - v.pm), f);
        const fk = f * v.pm;
        _c.copy(v.g).lerp(soil, fk);
        if (fk > 0) {
          if (v.house) _c.lerp(gravelC, lawnK * fk);
          else if (!v.path) { _c2.copy(lawnC).lerp(v.g, 0.35); _c.lerp(_c2, lawnK * fk); }
        }
        tCol[v.k * 3] = _c.r; tCol[v.k * 3 + 1] = _c.g; tCol[v.k * 3 + 2] = _c.b;
      }
      const W1 = GN + 1;
      for (const v of plotV) {
        const k = v.k;
        const hl = tPos[(k - 1) * 3 + 1], hr = tPos[(k + 1) * 3 + 1], hd = tPos[(k - W1) * 3 + 1], hu = tPos[(k + W1) * 3 + 1];
        const nx = -(hr - hl) / (gx[v.i + 1] - gx[v.i - 1]), nz = -(hu - hd) / (gx[v.j + 1] - gx[v.j - 1]);
        const il = 1 / Math.hypot(nx, 1, nz);
        tNor[k * 3] = nx * il; tNor[k * 3 + 1] = il; tNor[k * 3 + 2] = nz * il;
      }
      for (const n of ['position', 'color', 'normal']) { const at = tGeo.attributes[n]; at.updateRange.offset = upd.offset; at.updateRange.count = upd.count; at.needsUpdate = true; }
    }

    // Общие униформы для кастомных шейдеров (время, освещённость, туман)
    const envU = { uTime: { value: 0 }, uLight: { value: new T.Color(1, 1, 1) }, uFogCol: { value: new T.Color() }, uFogNear: { value: 45 }, uFogFar: { value: 260 } };

    // ---------- Трава (срезается отвалом, отрастает газоном в финале) ----------
    (function buildGrass() {
      const R = rng(7), N = exportMode ? 110000 : 80000;
      const root = new Float32Array(N * 9), shape = new Float32Array(N * 6), rnd = new Float32Array(N * 3), cut = new Float32Array(N * 3), lev = new Float32Array(N * 3), regrow = new Float32Array(N * 3);
      let n = 0;
      while (n < N) {
        const far = R() < 0.35;
        const x = far ? (R() * 2 - 1) * 60 : (R() * 2 - 1) * 26;
        const z = far ? -30 + R() * 72 : -10 + R() * 44;
        if (Math.abs(z - ROAD_Z) < 2.9) continue;
        const h = baseHeight(x, z), pm = plotMask(x, z);
        const onPath = (Math.abs(x + 3.5) < 0.9 && z > HZ && z < ROAD_Z) || inLand(x, z);
        let sw = pm > 0.02 ? sweepAt(x, z) : 1e9;
        if (onPath && sw > 1e8) sw = TL.lawn; // трава под дорожкой убирается, когда кладут плитку
        const inHouse = inFoot(x, z, 1.1) || onPath;
        const ht = (0.18 + R() * 0.32) * (1 + 0.5 * fbm(x * 0.2, z * 0.2));
        const w = 0.012 + R() * 0.018, rot = R() * Math.PI * 2;
        const rg = sw < 1e8 && !inHouse ? TL.lawn + 0.3 + R() * 1.6 : 1e9;
        const shp = [-w, 0, w, 0, 0, ht];
        for (let v = 0; v < 3; v++) {
          root[n * 9 + v * 3] = x; root[n * 9 + v * 3 + 1] = h; root[n * 9 + v * 3 + 2] = z;
          shape[n * 6 + v * 2] = shp[v * 2]; shape[n * 6 + v * 2 + 1] = shp[v * 2 + 1];
          rnd[n * 3 + v] = rot; cut[n * 3 + v] = sw; lev[n * 3 + v] = h * (1 - pm); regrow[n * 3 + v] = rg;
        }
        n++;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(root, 3));
      g.setAttribute('aShape', new T.BufferAttribute(shape, 2));
      g.setAttribute('aRnd', new T.BufferAttribute(rnd, 1));
      g.setAttribute('aCut', new T.BufferAttribute(cut, 1));
      g.setAttribute('aLev', new T.BufferAttribute(lev, 1));
      g.setAttribute('aRegrow', new T.BufferAttribute(regrow, 1));
      const m = new T.ShaderMaterial({
        uniforms: envU, side: T.DoubleSide,
        vertexShader: `attribute vec2 aShape; attribute float aRnd,aCut,aLev,aRegrow;
          uniform float uTime,uFogNear,uFogFar; varying float vH; varying float vFog; varying float vR;
          void main(){
            vR = fract(aRnd*7.13);
            float cutK = smoothstep(aCut, aCut+0.35, uTime);
            float grow = smoothstep(aRegrow, aRegrow+1.2, uTime);
            float hMul = mix(1.0, mix(0.0, 0.42, grow), cutK);
            vec3 p = position; p.y = mix(p.y, aLev, cutK);
            vec2 dir = vec2(cos(aRnd), sin(aRnd));
            float hf = aShape.y; float tipK = step(0.001, hf);
            float sway = sin(uTime*1.7 + p.x*0.35 + p.z*0.22 + aRnd)*0.10 + sin(uTime*0.6 + p.x*0.05)*0.08;
            p.xz += dir*aShape.x; p.y += hf*hMul;
            p.x += (sway + 0.06)*tipK*hMul; p.z += sway*0.6*tipK*hMul;
            vH = tipK;
            vec4 mv = modelViewMatrix*vec4(p,1.);
            vFog = smoothstep(uFogNear, uFogFar, -mv.z);
            gl_Position = projectionMatrix*mv;
          }`,
        fragmentShader: `uniform vec3 uLight, uFogCol; varying float vH; varying float vFog; varying float vR;
          void main(){ vec3 base=vec3(0.022,0.034,0.014);
            vec3 tip = mix(vec3(0.12,0.17,0.05), vec3(0.20,0.21,0.08), vR*vR);   // свежая → подсохшая
            tip = mix(tip, vec3(0.26,0.23,0.12), step(0.93, vR));                // редкие сухие травинки
            float hk = clamp(vH,0.,1.); vec3 c = mix(base, tip, hk*(1.25-0.25*hk))*uLight; c = mix(c, uFogCol, vFog); gl_FragColor=vec4(c,1.); }`,
      });
      const mesh = new T.Mesh(g, m); mesh.frustumCulled = false;
      scene.add(mesh);
    })();

    // ---------- Деревья, столбы ЛЭП ----------
    const matWoodDark = new T.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.9 });
    (function trees() {
      const R = rng(21), N = 190, geo = crossGeo(3);
      const sp = impostorMats(treeTex('spruce')), bi = impostorMats(treeTex('birch'));
      const spruce = new T.InstancedMesh(geo, sp.mat, N), birch = new T.InstancedMesh(geo, bi.mat, N);
      spruce.customDepthMaterial = sp.depth; birch.customDepthMaterial = bi.depth;
      const m = new T.Matrix4(), q = new T.Quaternion(), s = V(1, 1, 1), p = V(), up = V(0, 1, 0);
      let ns = 0, nb = 0;
      for (let i = 0; i < N; i++) {
        let x, z;
        do { const a = R() * Math.PI * 2, r = 40 + R() * 80; x = Math.cos(a) * r; z = Math.sin(a) * r * 0.8 - 8; } while (Math.abs(z - ROAD_Z) < 6 || (z > 8 && z < 34 && Math.abs(x - 3) < 20)); // перед участком — коридор камер
        const y = baseHeight(x, z), isB = R() < 0.28, sc = (isB ? 0.8 : 0.75) + R() * 0.8;
        q.setFromAxisAngle(up, R() * 6.28);
        const mtx = m.compose(p.set(x, y - 0.1, z), q, s.set((isB ? 6.5 : 5.2) * sc, (isB ? 11 : 12.5) * sc, (isB ? 6.5 : 5.2) * sc));
        const tone = 0.8 + R() * 0.3;
        if (isB) { birch.setMatrixAt(nb, mtx); birch.setColorAt(nb++, _c.setRGB(tone, tone, tone * 0.95)); }
        else { spruce.setMatrixAt(ns, mtx); spruce.setColorAt(ns++, _c.setRGB(tone * 0.95, tone, tone)); }
      }
      spruce.count = ns; birch.count = nb;
      spruce.castShadow = birch.castShadow = true;
      scene.add(spruce, birch);
    })();
    const polesGroup = (function poles() {
      const g = new T.Group(), cyl = new T.CylinderGeometry(0.13, 0.17, 8.5, 8), bar = new T.BoxGeometry(1.8, 0.12, 0.12);
      const tops = [];
      for (let x = -62.5; x <= 62.5; x += 25) { // пролёт смещён, чтобы столб не вставал перед камерой у участка
        const y = baseHeight(x, 17.6);
        const p = new T.Mesh(cyl, matWoodDark); p.position.set(x, y + 4.25, 17.6); p.castShadow = true;
        const b = new T.Mesh(bar, matWoodDark); b.position.set(x, y + 7.9, 17.6); b.castShadow = true;
        g.add(p, b); tops.push([x, y + 7.95]);
      }
      const wireMat = new T.LineBasicMaterial({ color: 0x222222 });
      for (const off of [-0.75, 0.75]) {
        const pts = [];
        for (let i = 0; i < tops.length - 1; i++) {
          const [x0, y0] = tops[i], [x1, y1] = tops[i + 1];
          for (let k = 0; k <= 16; k++) { const s = k / 16; pts.push(V(lerp(x0, x1, s) + off, lerp(y0, y1, s) - Math.sin(s * Math.PI) * 0.9, 17.6)); }
        }
        g.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), wireMat));
      }
      scene.add(g);
      return g;
    })();
    // Межевой колышек с лентой — герой первого плана
    const marker = new T.Group();
    const ribbonGeo = new T.PlaneGeometry(0.6, 0.09, 12, 1); ribbonGeo.translate(0.3, 0, 0);
    {
      const peg = new T.Mesh(new T.BoxGeometry(0.07, 1.3, 0.07), new T.MeshStandardMaterial({ color: 0xc49a6c, roughness: 0.8 }));
      peg.position.y = 0.55; peg.castShadow = true; marker.add(peg);
      const ribbon = new T.Mesh(ribbonGeo, new T.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.7, side: T.DoubleSide }));
      ribbon.position.y = 1.12; marker.add(ribbon);
      marker.position.set(-1.2, baseHeight(-1.2, 6.2), 6.2);
      scene.add(marker);
    }
    const ribbonBase = ribbonGeo.attributes.position.array.slice();
    const markerFocus = marker.position.clone().add(V(0, 1, 0));
    const markerSweep = sweepAt(marker.position.x, marker.position.z); // когда отвал дойдёт до колышка

    // ---------- Трактор (бульдозер) ----------
    const tractor = new T.Group();
    const TRACK_N = 44; let trackShoes;
    const _m2t = new T.Matrix4(), _q2t = new T.Quaternion(), _p2t = V(), _s2t = V(1, 1, 1), _e2t = new T.Euler();
    const wheels = [];
    const blade = new T.Group();
    let beacon;
    {
      const yellow = new T.MeshStandardMaterial({ color: 0xd89a24, roughness: 0.5, metalness: 0.15, map: TEXS.detail, normalMap: TEXS.detailN, normalScale: new T.Vector2(0.25, 0.25) });
      const dark = new T.MeshStandardMaterial({ color: 0x232527, roughness: 0.8 });
      const steel = new T.MeshStandardMaterial({ color: 0x4a4d50, roughness: 0.55, metalness: 0.7, map: TEXS.detail });
      const roller = new T.MeshStandardMaterial({ color: 0x2c2e30, roughness: 0.6, metalness: 0.6 });
      const glass = new T.MeshStandardMaterial({ color: 0x5a6e80, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.85 });
      const add = (geo, mat, x, y, z, parent = tractor) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
      for (const s of [-1, 1]) {
        add(new T.BoxGeometry(3.7, 0.78, 0.6), dark, -0.1, 0.42, s * 1.1);
        for (let i = 0; i < 5; i++) {
          const w = add(new T.CylinderGeometry(0.3, 0.3, 0.64, 18), roller, -1.6 + i * 0.75, 0.38, s * 1.1);
          w.rotation.x = Math.PI / 2; wheels.push(w);
        }
        add(new T.BoxGeometry(3.4, 0.06, 0.66), steel, -0.1, 0.84, s * 1.1);
      }
      add(new T.BoxGeometry(2.7, 0.95, 1.7), yellow, -0.2, 1.25, 0);
      add(new T.BoxGeometry(1.3, 0.75, 1.5), yellow, 1.1, 1.15, 0);
      add(new T.BoxGeometry(0.06, 0.55, 1.2), dark, 1.76, 1.15, 0);
      const cab = new T.Group(); cab.position.set(-0.75, 2.35, 0); tractor.add(cab);
      add(new T.BoxGeometry(1.35, 1.3, 1.45), glass, 0, 0, 0, cab);
      add(new T.BoxGeometry(1.5, 0.1, 1.6), yellow, 0, 0.7, 0, cab);
      for (const [x, z] of [[-0.66, -0.7], [0.66, -0.7], [-0.66, 0.7], [0.66, 0.7]]) add(new T.BoxGeometry(0.08, 1.32, 0.08), yellow, x, 0, z, cab);
      beacon = add(new T.CylinderGeometry(0.09, 0.09, 0.14, 10), new T.MeshStandardMaterial({ color: 0xff7a00, emissive: 0xff6a00, emissiveIntensity: 2 }), 0, 0.82, 0, cab);
      add(new T.CylinderGeometry(0.07, 0.08, 0.9, 10), dark, 0.55, 2.05, 0.55);
      blade.position.set(2.45, 0, 0); tractor.add(blade);
      const bl = add(new T.BoxGeometry(0.16, 1.05, 3.7), yellow, 0, 0.62, 0, blade); bl.rotation.z = 0.12;
      add(new T.BoxGeometry(0.2, 0.1, 3.7), steel, 0.1, 0.08, 0, blade);
      for (const s of [-1, 1]) { const arm = add(new T.BoxGeometry(1.6, 0.16, 0.16), yellow, -0.75, 0.55, s * 1.45, blade); arm.rotation.z = -0.12; }
      add(new T.BoxGeometry(0.35, 0.7, 0.12), dark, -2.05, 0.6, 0);
      // детали: решётка радиатора, фары, зеркала, гидроцилиндры, выхлоп, поручни
      for (let i = 0; i < 6; i++) add(new T.BoxGeometry(0.02, 0.5, 1.15), dark, 1.79, 1.15 - 0.0, -0.5 + i * 0.2);
      const lampMat = new T.MeshStandardMaterial({ color: 0xdfe6ea, emissive: 0xfff1c8, emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.3 });
      for (const z of [-0.55, 0.55]) { const l = add(new T.CylinderGeometry(0.09, 0.09, 0.08, 12), lampMat, 1.78, 1.5, z); l.rotation.z = Math.PI / 2; }
      for (const z of [-0.82, 0.82]) add(new T.BoxGeometry(0.04, 0.2, 0.12), dark, -0.05, 2.75, z);
      const chrome = new T.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.15, metalness: 1 });
      for (const sd of [-1, 1]) {
        const cyl = add(new T.CylinderGeometry(0.06, 0.06, 1.1, 10), dark, 1.65, 1.35, sd * 0.95); cyl.rotation.z = 1.05;
        const rod = add(new T.CylinderGeometry(0.03, 0.03, 0.7, 8), chrome, 2.05, 1.05, sd * 0.95); rod.rotation.z = 1.05;
        add(new T.BoxGeometry(1.2, 0.04, 0.04), dark, -0.75, 1.82, sd * 0.86);
      }
      add(new T.CylinderGeometry(0.1, 0.1, 0.06, 10), dark, 0.55, 2.52, 0.55);
      // траки: звенья бегут по контуру гусеницы
      const shoeGeo = new T.BoxGeometry(0.2, 0.05, 0.62);
      trackShoes = new T.InstancedMesh(shoeGeo, new T.MeshStandardMaterial({ color: 0x2a2b2c, roughness: 0.7, metalness: 0.5, map: TEXS.detail }), 2 * TRACK_N);
      trackShoes.castShadow = true; tractor.add(trackShoes);
      scene.add(tractor);
    }
    function updateTracks(dist) {
      const L = 3.7, R0 = 0.39, per = 2 * L + 2 * Math.PI * R0;
      let n = 0;
      for (const sd of [-1, 1]) for (let i = 0; i < TRACK_N; i++) {
        let u = ((i / TRACK_N) * per + dist) % per; if (u < 0) u += per;
        let x, y, a;
        if (u < L) { x = -1.95 + u; y = 0.42 + R0; a = 0; }
        else if (u < L + Math.PI * R0) { const th = (u - L) / R0; x = 1.75 + Math.sin(th) * R0; y = 0.42 + Math.cos(th) * R0; a = -th; }
        else if (u < 2 * L + Math.PI * R0) { x = 1.75 - (u - L - Math.PI * R0); y = 0.42 - R0; a = Math.PI; }
        else { const th = (u - 2 * L - Math.PI * R0) / R0; x = -1.95 - Math.sin(th) * R0; y = 0.42 - Math.cos(th) * R0; a = Math.PI - th; }
        _e2t.set(0, 0, a); _q2t.setFromEuler(_e2t);
        trackShoes.setMatrixAt(n++, _m2t.compose(_p2t.set(x - 0.1, y, sd * 1.1), _q2t, _s2t));
      }
      trackShoes.instanceMatrix.needsUpdate = true;
    }

    // ---------- Частицы: пыль и выхлоп (аналитические, зависят только от t) ----------
    function particles(N, seed, spawn, color, life, sizeK, alphaK) {
      const R = rng(seed);
      const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), birth = new Float32Array(N), rnd = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const s = spawn(i, N, R); birth[i] = s.t;
        pos.set(s.p, i * 3); vel.set(s.v, i * 3); rnd[i] = R();
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.setAttribute('aVel', new T.BufferAttribute(vel, 3));
      g.setAttribute('aBirth', new T.BufferAttribute(birth, 1));
      g.setAttribute('aRnd', new T.BufferAttribute(rnd, 1));
      const u = Object.assign({ uCol: { value: new T.Color(color) }, uLife: { value: life }, uSize: { value: sizeK }, uAlpha: { value: alphaK }, uPx: { value: 1000 } }, envU);
      const m = new T.ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false,
        vertexShader: `attribute vec3 aVel; attribute float aBirth,aRnd; uniform float uTime,uLife,uSize,uPx,uFogNear,uFogFar;
          varying float vA; varying float vFog;
          void main(){ float age=uTime-aBirth; float life=uLife*(0.7+0.6*aRnd);
            if(age<0.||age>life){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; vA=0.; vFog=0.; return; }
            float k=age/life; vec3 p=position+aVel*(1.-exp(-age*1.4))/1.4 + vec3(0.25*age,0.25*age,0.);
            vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
            gl_PointSize = min(uSize*(0.6+2.4*k)*uPx/(-mv.z), uPx*0.08);
            vA = smoothstep(0.,0.12,k)*pow(1.-k,1.6); vFog=smoothstep(uFogNear,uFogFar,-mv.z); }`,
        fragmentShader: `uniform vec3 uCol,uLight,uFogCol; uniform float uAlpha; varying float vA; varying float vFog;
          void main(){ vec2 c=gl_PointCoord-0.5; float d=dot(c,c)*4.; if(d>1.) discard;
            float a=(1.-d)*(1.-d)*vA*uAlpha; vec3 col=mix(uCol*uLight,uFogCol,vFog); gl_FragColor=vec4(col,a); }`,
      });
      const pts = new T.Points(g, m); pts.frustumCulled = false; scene.add(pts);
      return m;
    }
    const dustMat = particles(900, 3, (i, N, R) => {
      const t = TL.tractorIn + 0.3 + (i + R()) / N * (TL.exitEnd - 1.5 - TL.tractorIn);
      const p = tractorPose(t), rx = -p.fz, rz = p.fx, lv = bladeLow(t);
      const front = R() < 0.65 * lv;
      const side = (R() * 2 - 1) * (front ? 1.9 : 1.2), along = front ? 2.9 : -1.9;
      const x = p.x + p.fx * along + rx * side, z = p.z + p.fz * along + rz * side;
      const sp = front ? 1.6 : 0.7, dir = front ? 0.6 : -0.6;
      return { t, p: [x, heightAt(x, z, t) + 0.15, z], v: [(R() - 0.5) * sp + p.fx * dir, 0.6 + R() * 1.2, (R() - 0.5) * sp + p.fz * dir] };
    }, 0xb8a183, 2.6, 0.9, 0.55);
    const smokeMat = particles(260, 4, (i, N, R) => {
      const t = TL.tractorIn - 0.2 + (i + R()) / N * (TL.exitEnd - TL.tractorIn);
      const p = tractorPose(t), rx = -p.fz, rz = p.fx;
      const x = p.x + p.fx * 0.55 - rx * 0.55, z = p.z + p.fz * 0.55 - rz * 0.55;
      return { t, p: [x, heightAt(x, z, t) + 2.55, z], v: [(R() - 0.5) * 0.4, 1.4 + R() * 0.8, (R() - 0.5) * 0.4] };
    }, 0x4b4d50, 1.8, 0.5, 0.42);

    // ---------- Разметка: колышки и шнур ----------
    const stakes = [], strings = [];
    {
      const pegMat = new T.MeshStandardMaterial({ color: 0xc49a6c, roughness: 0.8 });
      const tapeMat = new T.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.6 });
      const corners = [[-HX - 0.9, HZ + 0.9], [GX1 + 0.9, HZ + 0.9], [GX1 + 0.9, -HZ - 0.9], [-HX - 0.9, -HZ - 0.9]];
      corners.forEach(([x, z], i) => {
        const g = new T.Group();
        const peg = new T.Mesh(new T.BoxGeometry(0.06, 0.9, 0.06), pegMat); peg.position.y = 0.3; peg.castShadow = true;
        const tape = new T.Mesh(new T.BoxGeometry(0.075, 0.08, 0.075), tapeMat); tape.position.y = 0.7;
        g.add(peg, tape); g.position.set(x, 0, z); g.userData.t = TL.stakes + i * 0.3; stakes.push(g); scene.add(g);
      });
      const strMat = new T.MeshBasicMaterial({ color: 0xf3f3f0 });
      const geo = new T.BoxGeometry(1, 0.012, 0.012); geo.translate(0.5, 0, 0);
      for (let i = 0; i < 4; i++) {
        const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
        const s = new T.Mesh(geo, strMat);
        s.position.set(x0, 0.6, z0); s.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
        s.userData = { len: Math.hypot(x1 - x0, z1 - z0), t: TL.strings + i * 0.15 };
        strings.push(s); scene.add(s);
      }
    }

    const CLASSIC0 = scene.children.length; // всё, что добавлено отсюда до благоустройства, — классический дом
    // ---------- Фундамент и плита ----------
    const concrete = new T.MeshStandardMaterial({ color: 0xbcbab4, roughness: 0.95, map: TEXS.detail, normalMap: TEXS.detailN, normalScale: new T.Vector2(0.5, 0.5) });
    const foundation = new T.Group();
    for (const wl of WALLS) {
      const h = 0.8, w = 0.46;
      const cx = wl.o[0] + wl.d[0] * wl.len / 2, cz = wl.o[1] + wl.d[1] * wl.len / 2;
      const len = wl.d[0] ? wl.len + 0.2 : wl.len + 0.5;
      const m = new T.Mesh(new T.BoxGeometry(wl.d[0] ? len : w, h, wl.d[0] ? w : len), concrete);
      m.position.set(cx, FOUND_TOP - h / 2, cz); m.castShadow = m.receiveShadow = true;
      foundation.add(m);
    }
    scene.add(foundation);
    const slab = new T.Mesh(new T.BoxGeometry(2 * HX - 0.4, 0.2, 2 * HZ - 0.4), concrete);
    slab.receiveShadow = true; scene.add(slab);
    { const gs = new T.Mesh(new T.BoxGeometry(GX1 - GX0 - 0.3, 0.2, GZ1 - GZ0 - 0.3), concrete); gs.position.set((GX0 + GX1) / 2, 0, (GZ0 + GZ1) / 2); gs.receiveShadow = true; slab.add(gs); }

    // ---------- Кирпичная кладка (перевязка со смещением полкирпича) ----------
    const bricks = [];
    for (let r = 0; r < ROWS; r++) {
      WALLS.forEach((wl, wi) => {
        if (r >= (wl.rows || ROWS)) return;
        let segs = [[0, wl.len]];
        for (const o of wl.open) {
          if (r < o[2] || r >= o[3]) continue;
          const next = [];
          for (const [a, b] of segs) { if (o[1] <= a || o[0] >= b) { next.push([a, b]); continue; } if (o[0] > a) next.push([a, o[0]]); if (o[1] < b) next.push([o[1], b]); }
          segs = next;
        }
        const step = BR.L + BR.gap, off = (r % 2) * step / 2 + wi * 0.13;
        for (const [a, b] of segs) {
          for (let s = Math.floor((a + off) / step) * step - off; s < b; s += step) {
            const u0 = Math.max(a, s), u1 = Math.min(b, s + BR.L);
            if (u1 - u0 < 0.05) continue;
            const uc = (u0 + u1) / 2;
            bricks.push({ x: wl.o[0] + wl.d[0] * uc, z: wl.o[1] + wl.d[1] * uc, y: FOUND_TOP + r * ROW + BR.H / 2, len: u1 - u0, rotY: wl.d[0] ? 0 : Math.PI / 2, row: r });
          }
        }
      });
    }
    const NB = bricks.length;
    const brickDt = (TL.wallEnd - TL.wallStart) / NB;
    const rowStartIdx = []; bricks.forEach((b, i) => { if (rowStartIdx[b.row] === undefined) rowStartIdx[b.row] = i; });
    const brickMat = new T.MeshStandardMaterial({ color: new T.Color(1.28, 1.28, 1.28), roughness: 0.86, metalness: 0, map: TEXS.brick, normalMap: TEXS.brickN, normalScale: new T.Vector2(0.8, 0.8), envMapIntensity: 0.5 });
    const brickMesh = new T.InstancedMesh(new T.BoxGeometry(1, BR.H, BR.D), brickMat, NB);
    brickMesh.castShadow = brickMesh.receiveShadow = true; brickMesh.frustumCulled = false;
    {
      const R = rng(11);
      for (let i = 0; i < NB; i++) {
        const g = 0.36 + R() * 0.1 + (R() < 0.08 ? -0.06 : 0); // серый кирпич с лёгким разбросом тона
        brickMesh.setColorAt(i, _c.setRGB(g, g * 1.01, g * 1.04));
      }
    }
    const _m = new T.Matrix4(), _q = new T.Quaternion(), _s = V(1, 1, 1), _p = V(), _e = new T.Euler();
    function brickMatrix(i, dy, rz) {
      const b = bricks[i];
      _e.set(0, b.rotY, rz); _q.setFromEuler(_e);
      return _m.compose(_p.set(b.x, b.y + dy, b.z), _q, _s.set(b.len, 1, 1));
    }
    for (let i = 0; i < NB; i++) brickMesh.setMatrixAt(i, brickMatrix(i, 0, 0));
    scene.add(brickMesh);
    const mortar = new T.InstancedMesh(new T.BoxGeometry(1, BR.H + BR.gap * 1.6, BR.D * 0.7), new T.MeshStandardMaterial({ color: 0x9c9d9b, roughness: 1, map: TEXS.detail }), NB);
    mortar.receiveShadow = true; mortar.frustumCulled = false;
    for (let i = 0; i < NB; i++) { brickMatrix(i, 0, 0); _s.x += BR.gap * 1.6; mortar.setMatrixAt(i, _m.compose(_p, _q, _s)); }
    scene.add(mortar);
    let brickDirty = [];
    const DROP = 0.32;
    function updateBricks(t) {
      for (const i of brickDirty) brickMesh.setMatrixAt(i, brickMatrix(i, 0, 0));
      brickDirty = [];
      const n = clamp(Math.floor((t - TL.wallStart) / brickDt) + 1, 0, NB);
      brickMesh.count = n;
      mortar.count = clamp(Math.floor((t - DROP - TL.wallStart) / brickDt) + 1, 0, NB);
      const first = Math.max(0, Math.floor((t - DROP - TL.wallStart) / brickDt));
      for (let i = first; i < n; i++) {
        const age = t - (TL.wallStart + i * brickDt);
        if (age >= DROP) continue;
        const k = age / DROP;
        brickMesh.setMatrixAt(i, brickMatrix(i, (1 - easeOutCubic(k)) * 0.55, (1 - k) * 0.25 * (i % 2 ? 1 : -1)));
        brickDirty.push(i);
      }
      brickMesh.instanceMatrix.needsUpdate = true;
    }
    const rowTime = (r) => TL.wallStart + (r < ROWS ? rowStartIdx[r] : NB) * brickDt;

    // ---------- Окна и дверь ----------
    const frameMat = new T.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.5, metalness: 0.2 });
    const sillMat = new T.MeshStandardMaterial({ color: 0xd2d0cb, roughness: 0.8 });
    const doorMat = new T.MeshStandardMaterial({ color: 0x3d4045, roughness: 0.55, metalness: 0.15 });
    const handleMat = new T.MeshStandardMaterial({ color: 0xc8c8c8, metalness: 1, roughness: 0.3 });
    const garageMat = new T.MeshStandardMaterial({ color: 0x4a4e54, roughness: 0.45, metalness: 0.35 });
    const openings = [];
    WALLS.forEach((wl) => {
      for (const o of wl.open) {
        const w = o[1] - o[0], y0 = FOUND_TOP + o[2] * ROW, y1 = FOUND_TOP + o[3] * ROW - BR.gap, h = y1 - y0;
        const uc = (o[0] + o[1]) / 2;
        const g = new T.Group();
        g.position.set(wl.o[0] + wl.d[0] * uc, y0, wl.o[1] + wl.d[1] * uc);
        g.rotation.y = wl.d[0] ? (wl.d[0] > 0 ? 0 : Math.PI) : (wl.d[1] < 0 ? Math.PI / 2 : -Math.PI / 2);
        const inner = new T.Group(); g.add(inner);
        const fr = 0.07, dep = 0.12;
        const box = (bw, bh, bd, x, y, z, mat) => { const m = new T.Mesh(new T.BoxGeometry(bw, bh, bd), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; inner.add(m); return m; };
        box(w, fr, dep, 0, h - fr / 2, 0, frameMat); box(fr, h, dep, -w / 2 + fr / 2, h / 2, 0, frameMat); box(fr, h, dep, w / 2 - fr / 2, h / 2, 0, frameMat);
        let glassMat;
        if (o[4] === 'garage') {
          box(w - 2 * fr, h - fr, 0.06, 0, (h - fr) / 2, 0, garageMat);
          for (let k = 1; k < 6; k++) box(w - 2 * fr - 0.04, 0.025, 0.075, 0, (h - fr) * k / 6, 0, frameMat).castShadow = false;
          glassMat = new T.MeshStandardMaterial({ emissive: 0xffbd6e, emissiveIntensity: 0 }); // у ворот нет стекла
        } else if (o[4] === 'door') {
          box(w - 2 * fr, h - fr, 0.06, 0, (h - fr) / 2, 0, doorMat);
          box(0.03, 0.22, 0.05, w / 2 - 0.2, 1.0, 0.06, handleMat).castShadow = false;
          glassMat = new T.MeshStandardMaterial({ color: 0x15191e, roughness: 0.05, metalness: 0.5, emissive: 0xffbd6e, emissiveIntensity: 0 });
          box(0.25, h * 0.6, 0.065, -w / 2 + 0.28, h * 0.45, 0.005, glassMat);
        } else {
          box(w, fr, dep, 0, fr / 2, 0, frameMat);
          glassMat = new T.MeshStandardMaterial({ color: 0x18202a, roughness: 0.04, metalness: 0.65, emissive: 0xffbd6e, emissiveIntensity: 0 });
          box(w - 2 * fr, h - 2 * fr, 0.02, 0, h / 2, 0, glassMat).castShadow = false;
          const nm = Math.max(0, Math.round(w / 0.95) - 1);
          for (let k = 1; k <= nm; k++) box(0.05, h - 2 * fr, 0.08, -w / 2 + w * k / (nm + 1), h / 2, 0.01, frameMat);
          box(w + 0.14, 0.05, 0.26, 0, -0.025, 0.12, sillMat);
        }
        g.userData = { t: rowTime(o[3]) + 0.05, inner, glassMat, delay: openings.length };
        openings.push(g); scene.add(g);
      }
    });

    // ---------- Кровля (вальмовая, тёмно-серая) ----------
    const RB = WALL_TOP + 0.12, RH = 2.35, OX = HX + 0.55, OZ = HZ + 0.55, RX = OX - OZ;
    const roofWood = new T.MeshStandardMaterial({ color: 0xb08656, roughness: 0.85 });
    const mauerlat = new T.Group();
    for (const wl of WALLS.filter((w) => !w.ext)) {
      const cx = wl.o[0] + wl.d[0] * wl.len / 2, cz = wl.o[1] + wl.d[1] * wl.len / 2;
      const m = new T.Mesh(new T.BoxGeometry(wl.d[0] ? wl.len : 0.2, 0.14, wl.d[0] ? 0.2 : wl.len), roofWood);
      m.position.set(cx, WALL_TOP + 0.07, cz); m.castShadow = true; mauerlat.add(m);
    }
    scene.add(mauerlat);
    const EXT_HI = RB - 0.25, EXT_LO = EXT_HI - (EXT_HI - EXT_TOP - 0.02) * (GX1 + 0.45 - GX0) / (GX1 - GX0);
    const extRoofY = (x) => EXT_HI + (EXT_LO - EXT_HI) * (x - GX0) / (GX1 + 0.45 - GX0);
    const FL = V(-OX, RB, OZ), FR = V(OX, RB, OZ), BRc = V(OX, RB, -OZ), BL = V(-OX, RB, -OZ), R1 = V(-RX, RB + RH, 0), R2 = V(RX, RB + RH, 0);
    const rafters = [];
    {
      const geo = new T.BoxGeometry(1, 0.15, 0.07); geo.translate(0.5, 0, 0);
      const ax = V(1, 0, 0), DROPV = V(0, -0.16, 0);
      const addR = (a, b, i) => {
        const m = new T.Mesh(geo, roofWood); m.castShadow = true;
        a = a.clone().add(DROPV); b = b.clone().add(DROPV);
        m.position.copy(a); const d = b.clone().sub(a); const len = d.length();
        m.quaternion.setFromUnitVectors(ax, d.normalize());
        m.userData = { len, t: TL.roofFrame + 0.04 + i * 0.006 };
        rafters.push(m); scene.add(m);
      };
      let i = 0;
      addR(FL, R1, i++); addR(FR, R2, i++); addR(BRc, R2, i++); addR(BL, R1, i++); addR(R1, R2, i++);
      for (let x = -OX + 0.9; x < OX - 0.4; x += 0.9) {
        for (const sgn of [1, -1]) {
          const a = V(x, RB, sgn * OZ);
          let b;
          if (Math.abs(x) <= RX) b = V(x, RB + RH, 0);
          else { const s = (OX - Math.abs(x)) / OZ; b = V(x, RB + RH * s, sgn * (OZ - OZ * s)); }
          addR(a, b, i++);
        }
      }
    }
    const fasciaMat = new T.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.6 });
    const fascia = new T.Group();
    {
      const fb = (w, d, x, z) => { const m = new T.Mesh(new T.BoxGeometry(w, 0.22, d), fasciaMat); m.position.set(x, RB - 0.05, z); m.castShadow = true; fascia.add(m); };
      fb(2 * OX + 0.04, 0.04, 0, OZ); fb(2 * OX + 0.04, 0.04, 0, -OZ); fb(0.04, 2 * OZ, OX, 0); fb(0.04, 2 * OZ, -OX, 0);
      const soffit = new T.Mesh(new T.BoxGeometry(2 * OX, 0.03, 2 * OZ), fasciaMat); soffit.position.y = RB - 0.14; fascia.add(soffit);
      // пристрой: фронтоны-зашивка между стеной и скатом + лобовая доска
      const gab = [];
      for (const z of [GZ1 + 0.01, GZ0 - 0.01]) {
        const a = [GX0, EXT_TOP, z], b = [GX1, EXT_TOP, z], c = [GX1, extRoofY(GX1), z], d = [GX0, extRoofY(GX0), z];
        gab.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
      const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(gab, 3)); gg.computeVertexNormals();
      const gm = new T.Mesh(gg, new T.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.7, side: T.DoubleSide })); gm.castShadow = true; fascia.add(gm);
      const eb = new T.Mesh(new T.BoxGeometry(0.04, 0.2, GZ1 - GZ0 + 0.94), fasciaMat); eb.position.set(GX1 + 0.45, EXT_LO - 0.05, (GZ0 + GZ1) / 2); fascia.add(eb);
      scene.add(fascia);
    }
    // Полосы кровли появляются по восьмым долям — время появления хранится в атрибуте вершины
    const roofU = { uRoofT: { value: 0 } };
    const roofPatch = (shader) => {
      shader.uniforms.uRoofT = roofU.uRoofT;
      shader.vertexShader = 'attribute float aBand;\nuniform float uRoofT;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
         float rk = clamp((uRoofT - aBand)/0.28, 0., 1.);
         transformed.y += (1.-rk)*(1.-rk)*0.9;
         if (uRoofT < aBand) transformed = vec3(0.,-50.,0.);`);
    };
    const roofMat = new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.25, side: T.DoubleSide, envMapIntensity: 0.28, map: TEXS.detail });
    roofMat.onBeforeCompile = roofPatch;
    const roofDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    roofDepth.onBeforeCompile = roofPatch;
    const NBANDS = 10;
    {
      const pos = [], col = [], band = [];
      const faces = [[FL, R1, FR, R2], [BRc, R2, BL, R1], [FR, R2, BRc, R2], [BL, R1, FL, R1],
        [V(GX1 + 0.45, EXT_LO, GZ1 + 0.45), V(GX0, EXT_HI, GZ1 + 0.45), V(GX1 + 0.45, EXT_LO, GZ0 - 0.45), V(GX0, EXT_HI, GZ0 - 0.45)]];
      const pushV = (v, c, b) => { pos.push(v.x, v.y, v.z); col.push(c, c, c * 1.06); band.push(b); };
      for (let k = 0; k < NBANDS; k++) {
        const s0 = k / NBANDS, s1 = (k + 1) / NBANDS, bt = TL.roofBands + k * TL.roofStep;
        for (const [la, lb, ra, rb] of faces) {
          const L0 = la.clone().lerp(lb, s0), L1 = la.clone().lerp(lb, s1), Rr0 = ra.clone().lerp(rb, s0), Rr1 = ra.clone().lerp(rb, s1);
          const n = Rr0.clone().sub(L0).cross(L1.clone().sub(L0)).normalize();
          const slope = L1.clone().sub(L0).normalize();
          const push0 = n.clone().multiplyScalar(0.05).addScaledVector(slope, -0.04);
          const A = L0.clone().add(push0), B = Rr0.clone().add(push0);
          const c = 0.055 + (k % 2) * 0.006;
          // торец ступени: закрывает щель, иначе в ней видна изнанка листа
          { const cr = c * 0.55; pushV(A, cr, bt); pushV(Rr0, cr, bt); pushV(B, cr, bt); pushV(A, cr, bt); pushV(L0, cr, bt); pushV(Rr0, cr, bt); }
          if (L1.distanceTo(Rr1) < 1e-4) { pushV(A, c, bt); pushV(B, c, bt); pushV(Rr1, c * 1.1, bt); }
          else { pushV(A, c, bt); pushV(B, c, bt); pushV(Rr1, c * 1.1, bt); pushV(A, c, bt); pushV(Rr1, c * 1.1, bt); pushV(L1, c * 1.1, bt); }
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      g.setAttribute('aBand', new T.Float32BufferAttribute(band, 1));
      g.computeVertexNormals();
      const roof = new T.Mesh(g, roofMat); roof.castShadow = true; roof.receiveShadow = true;
      roof.customDepthMaterial = roofDepth; roof.frustumCulled = false;
      scene.add(roof);
    }
    const ridgeCaps = new T.Group();
    {
      const capMat = new T.MeshStandardMaterial({ color: 0x24272b, roughness: 0.5, metalness: 0.3 });
      const ax = V(1, 0, 0);
      const cap = (a, b) => {
        const d = b.clone().sub(a), len = d.length();
        const m = new T.Mesh(new T.BoxGeometry(len, 0.1, 0.2), capMat);
        m.position.copy(a).add(b).multiplyScalar(0.5).add(V(0, 0.06, 0));
        m.quaternion.setFromUnitVectors(ax, d.normalize()); m.castShadow = true; ridgeCaps.add(m);
      };
      cap(R1, R2); cap(FL, R1); cap(FR, R2); cap(BRc, R2); cap(BL, R1);
      cap(V(GX0 + 0.05, EXT_HI, GZ0 - 0.45), V(GX0 + 0.05, EXT_HI, GZ1 + 0.45)); // примыкание кровли пристроя к стене
      scene.add(ridgeCaps);
    }

    const CLASSIC1 = scene.children.length;
    // ---------- Благоустройство: отмостка и дорожка ----------
    const blind = new T.Group();
    {
      const bm = new T.MeshStandardMaterial({ color: 0x9a9b98, roughness: 0.95, map: TEXS.detail, normalMap: TEXS.detailN });
      const b = (w, d, x, z) => { const m = new T.Mesh(new T.BoxGeometry(w, 0.06, d), bm); m.position.set(x, 0.03, z); m.receiveShadow = true; blind.add(m); };
      b(GX1 + HX + 1.8, 0.8, (GX1 - HX) / 2, HZ + 0.45); b(2 * HX + 1.8, 0.8, 0, -HZ - 0.45); b(0.8, 2 * HZ, -HX - 0.45, 0);
      b(0.8, GZ0 + HZ, HX + 0.45, (GZ0 - HZ) / 2);
      b(0.8, GZ1 - GZ0, GX1 + 0.45, (GZ0 + GZ1) / 2); b(GX1 - GX0 + 0.9, 0.8, (GX0 + GX1) / 2 + 0.45, GZ0 - 0.45);
      scene.add(blind);
    }
    const pavers = [];
    {
      const pm = new T.MeshStandardMaterial({ color: 0xa8a8a5, roughness: 0.9, map: TEXS.detail, normalMap: TEXS.detailN });
      const pg = new T.BoxGeometry(1.2, 0.06, 0.55);
      for (let z = HZ + 1.15, i = 0; z < ROAD_Z - 2.6; z += 0.62, i++) {
        const m = new T.Mesh(pg, pm); m.position.set(-3.5, heightAt(-3.5, z, DURATION) + 0.03, z); m.receiveShadow = true;
        m.userData.t = TL.lawn + 0.2 + i * 0.07; pavers.push(m); scene.add(m);
      }
    }


    // ---------- Благоустройство: подъезд, забор, сад, клумбы, цветы, фонари ----------
    // Всё появляется «волнами»: у каждого экземпляра своё время t, анимация — функция от времени.
    const Hf = (x, z) => heightAt(x, z, DURATION);
    const _m2 = new T.Matrix4(), _q2 = new T.Quaternion(), _p2 = V(), _s2 = V(), _e2 = new T.Euler();
    const poppers = [];
    function popper(geo, mat, items, dur, place, opts = {}) {
      items.sort((a, b) => a.t - b.t);
      const mesh = new T.InstancedMesh(geo, mat, items.length);
      mesh.castShadow = opts.shadow !== false; mesh.receiveShadow = true; mesh.frustumCulled = false;
      if (opts.color) items.forEach((it, i) => mesh.setColorAt(i, opts.color(it, _c)));
      const t0 = items[0].t, t1 = items[items.length - 1].t + dur;
      let state = null;
      const write = (t) => {
        let n = 0;
        for (let i = 0; i < items.length; i++) {
          const k = clamp((t - items[i].t) / dur);
          if (k <= 0) break;
          place(items[i], k); mesh.setMatrixAt(i, _m2.compose(_p2, _q2, _s2)); n = i + 1;
        }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
      };
      scene.add(mesh);
      const pp = { mesh, update(t) { const st = t < t0 ? 0 : t >= t1 ? 2 : 1; if (st === 1 || st !== state) write(t); state = st; } };
      poppers.push(pp);
      return pp;
    }
    const setRot = (ry) => _q2.setFromEuler(_e2.set(0, ry, 0));

    // Подъезд к гаражу: плитка ложится рядами от ворот гаража к дороге
    {
      const tiles = [], R = rng(41), cw = (DRIVE[1] - DRIVE[0]) / 4;
      for (let j = 0, z = DRIVE[2] + 0.42; z < DRIVE[3]; z += 0.86, j++)
        for (let i = 0; i < 4; i++) {
          const x = DRIVE[0] + cw * (i + 0.5);
          tiles.push({ x, z, y: Hf(x, z) + 0.035, t: TL.drive + j * 0.085 + i * 0.025, g: 0.5 + R() * 0.06 });
        }
      popper(new T.BoxGeometry(cw - 0.04, 0.07, 0.82), new T.MeshStandardMaterial({ color: new T.Color(1.2, 1.2, 1.2), roughness: 0.88, map: TEXS.detail, normalMap: TEXS.detailN }), tiles, 0.3, (it, k) => {
        const e = easeOutBack(k); _p2.set(it.x, it.y + (1 - easeOutCubic(k)) * 0.5, it.z); setRot(0); _s2.set(Math.max(1e-3, e), 1, Math.max(1e-3, e));
      }, { shadow: false, color: (it, c) => c.setRGB(it.g, it.g, it.g * 1.02) });
    }

    // Забор из серого евроштакетника: столбы забиваются, затем планки бегут волной от ворот
    {
      const { x0, x1, z0, z1 } = FENCE;
      const GAPS = [[-4.55, -2.45], [5.95, 10.05]]; // калитка и ворота
      const sides = [ // от ворот по часовой: перед → право → зад → лево → перед
        { a: [x0, z1], b: [x1, z1], h: 1.3, front: true }, { a: [x1, z1], b: [x1, z0], h: 1.7 },
        { a: [x1, z0], b: [x0, z0], h: 1.7 }, { a: [x0, z0], b: [x0, z1], h: 1.7 },
      ];
      const P = sides.reduce((s, sd) => s + Math.hypot(sd.b[0] - sd.a[0], sd.b[1] - sd.a[1]), 0);
      const sOrigin = 8.0 - x0; // середина ворот на передней стороне
      const wave = (sv) => { const d = Math.abs(sv - sOrigin); return Math.min(d, P - d) / (P / 2); };
      const slats = [], posts = [], rails = [];
      let s0 = 0;
      for (const sd of sides) {
        const L = Math.hypot(sd.b[0] - sd.a[0], sd.b[1] - sd.a[1]), dx = (sd.b[0] - sd.a[0]) / L, dz = (sd.b[1] - sd.a[1]) / L;
        const ry = -Math.atan2(dz, dx);
        const inGap = (x) => sd.front && GAPS.some((g) => x > g[0] && x < g[1]);
        // столбы: каждые ~2.5 м и по краям проёмов
        const marks = [];
        const n = Math.round(L / 2.5);
        for (let i = 0; i <= n; i++) marks.push(i * L / n);
        if (sd.front) for (const g of GAPS) { marks.push(g[0] - x0, g[1] - x0); }
        marks.sort((a, b) => a - b);
        const pts = marks.filter((u, i) => i === 0 || u - marks[i - 1] > 0.3).map((u) => {
          const x = sd.a[0] + dx * u, z = sd.a[1] + dz * u;
          return { u, x, z, y: Hf(x, z) };
        });
        for (const q of pts) posts.push({ x: q.x, z: q.z, y: q.y, h: sd.h + 0.18, t: TL.posts + wave(s0 + q.u) * 1.0, ry });
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i], b = pts[i + 1], mx = (a.x + b.x) / 2;
          if (inGap(mx)) continue;
          const len = Math.hypot(b.x - a.x, b.z - a.z), t = TL.posts + 0.25 + wave(s0 + (a.u + b.u) / 2) * 1.0;
          for (const hy of [0.3, sd.h - 0.25]) rails.push({ x: a.x, z: a.z, y: lerp(a.y, b.y, 0.5) + hy, len, ry, t });
        }
        for (let u = 0.12; u < L - 0.06; u += 0.17) {
          const x = sd.a[0] + dx * u, z = sd.a[1] + dz * u;
          if (inGap(x) || (sd.front && GAPS.some((g) => Math.abs(x - g[0]) < 0.1 || Math.abs(x - g[1]) < 0.1))) continue;
          slats.push({ x, z, y: Hf(x, z) + 0.06, h: sd.h - 0.06 * ((Math.round(u / 0.17)) % 2), ry, t: TL.slats + wave(s0 + u) * (TL.slatsEnd - TL.slats - 0.3) });
        }
        s0 += L;
      }
      const postMat = new T.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.45, metalness: 0.45 });
      const slatMat = new T.MeshStandardMaterial({ color: 0x7c8086, roughness: 0.38, metalness: 0.5 });
      const pg = new T.BoxGeometry(0.08, 1, 0.08); pg.translate(0, 0.5, 0);
      popper(pg, postMat, posts, 0.22, (it, k) => {
        const f = 1 - easeOutCubic(k); _p2.set(it.x, it.y - 0.25 + f * f * 1.6, it.z); setRot(it.ry); _s2.set(1, it.h + 0.25, 1);
      });
      const rg = new T.BoxGeometry(1, 0.04, 0.04); rg.translate(0.5, 0, 0);
      popper(rg, postMat, rails, 0.3, (it, k) => {
        _p2.set(it.x, it.y, it.z); setRot(it.ry); _s2.set(Math.max(1e-3, easeOutCubic(k) * it.len), 1, 1);
      }, { shadow: false });
      const sg = new T.BoxGeometry(0.115, 1, 0.022); sg.translate(0, 0.5, 0.03);
      popper(sg, slatMat, slats, 0.28, (it, k) => {
        const e = easeOutBack(k); _p2.set(it.x, it.y + (1 - easeOutCubic(k)) * 0.45, it.z); setRot(it.ry); _s2.set(1, Math.max(1e-3, e) * it.h, 1);
      });
    }

    // Сад: туи вдоль заднего забора, кусты, три яблони
    {
      const R = rng(51), thujas = [], shrubs = [], trunks = [], crowns = [];
      for (let x = FENCE.x0 + 1.1, i = 0; x < FENCE.x1 - 0.9; x += 1.45, i++) {
        const z = FENCE.z0 + 0.85 + (R() - 0.5) * 0.15;
        thujas.push({ x, z, y: Hf(x, z), h: 2.0 + R() * 0.5, r: 0.42 + R() * 0.08, t: TL.plants + i * 0.045, c: R() });
      }
      for (const z of [-4.5, -1.5, 1.5]) thujas.push({ x: FENCE.x1 - 0.8, z, y: Hf(FENCE.x1 - 0.8, z), h: 1.9 + R() * 0.4, r: 0.4, t: TL.plants + 0.5 + (z + 5) * 0.03, c: R() });
      const hedge = (xa, xb) => { for (let x = xa; x <= xb; x += 0.95) shrubs.push({ x, z: FENCE.z1 - 0.6, y: Hf(x, FENCE.z1 - 0.6), r: 0.38 + R() * 0.12, t: TL.plants + 0.3 + Math.abs(x - 2) * 0.03, c: R() }); };
      hedge(-10.8, -5.4); hedge(-1.6, 5.2);
      for (const [x, z] of [[-6.6, -6.4], [-3.0, -6.4], [4.2, -6.4], [7.4, -6.6], [11.6, 3.6]]) shrubs.push({ x, z, y: Hf(x, z), r: 0.5 + R() * 0.15, t: TL.plants + 0.6 + R() * 0.3, c: R() });
      for (const [x, z] of [[-9.0, -5.6], [-9.4, -1.2], [-8.8, 3.2]]) {
        const tt = TL.plants + 0.15 + (z + 6) * 0.04, sc = 0.9 + R() * 0.25;
        trunks.push({ x, z, y: Hf(x, z), sc, t: tt });
        crowns.push({ x, z, y: Hf(x, z) + 2.0 * sc, sc, t: tt + 0.18, c: R() });
      }
      const leafMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: TEXS.leaf, normalMap: TEXS.leafN });
      const th = impostorMats(treeTex('thuja')), cr = impostorMats(treeTex('crown')), xg = crossGeo(4);
      popper(xg, th.mat, thujas, 0.45, (it, k) => {
        const e = Math.max(1e-3, easeOutBack(k)); _p2.set(it.x, it.y - 0.05, it.z); setRot(it.c * 6); _s2.set(it.r * 2.6 * e, it.h * 1.05 * e, it.r * 2.6 * e);
      }, { color: (it, c) => c.setRGB(0.85 + it.c * 0.2, 0.9 + it.c * 0.15, 0.85 + it.c * 0.15) }).mesh.customDepthMaterial = th.depth;
      const bg = new T.IcosahedronGeometry(1, 3);
      { const a = bg.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), f = 1 + (fbm(x * 2.1 + 5, z * 2.1 + y * 1.3) - 0.5) * 0.45; a.setXYZ(i, x * f, y * f, z * f); } bg.computeVertexNormals(); }
      popper(bg, leafMat, shrubs, 0.4, (it, k) => {
        const e = Math.max(1e-3, easeOutBack(k)); _p2.set(it.x, it.y + it.r * 0.55 * e, it.z); setRot(it.c * 6); _s2.set(it.r * e, it.r * 0.8 * e, it.r * e);
      }, { color: (it, c) => c.setRGB(0.55 + it.c * 0.25, 0.62 + it.c * 0.2, 0.5 + it.c * 0.15) });
      const trg = new T.CylinderGeometry(0.07, 0.11, 1, 6); trg.translate(0, 0.5, 0);
      popper(trg, matWoodDark, trunks, 0.3, (it, k) => {
        _p2.set(it.x, it.y, it.z); setRot(0); _s2.set(it.sc, Math.max(1e-3, easeOutCubic(k)) * 2.1 * it.sc, it.sc);
      });
      popper(xg, cr.mat, crowns, 0.45, (it, k) => {
        const e = Math.max(1e-3, easeOutBack(k)); _p2.set(it.x, it.y - 0.75 * it.sc, it.z); setRot(it.c * 6); _s2.set(3.0 * it.sc * e, 3.3 * it.sc * e, 3.0 * it.sc * e);
      }, { color: (it, c) => c.setRGB(0.9 + it.c * 0.15, 0.95, 0.85) }).mesh.customDepthMaterial = cr.depth;
    }

    // Клумбы: бортовой камень + земля; круглая клумба у калитки
    const beds = [];
    {
      const kerbMat = new T.MeshStandardMaterial({ color: 0xb4b5b1, roughness: 0.85, map: TEXS.detail, normalMap: TEXS.detailN });
      const soilMat = new T.MeshStandardMaterial({ color: 0x4a3626, roughness: 1, map: TEXS.detail, normalMap: TEXS.detailN, normalScale: new T.Vector2(2, 2) });
      BEDS.forEach((b, i) => {
        const g = new T.Group(), w = b[1] - b[0], d = b[3] - b[2], cx = (b[0] + b[1]) / 2, cz = (b[2] + b[3]) / 2;
        const kerb = new T.Mesh(new T.BoxGeometry(w + 0.16, 0.1, d + 0.16), kerbMat); kerb.position.y = 0.05; kerb.receiveShadow = true;
        const soil = new T.Mesh(new T.BoxGeometry(w, 0.1, d), soilMat); soil.position.y = 0.07; soil.receiveShadow = true;
        g.add(kerb, soil); g.position.set(cx, Hf(cx, cz), cz); g.userData.t = TL.beds + i * 0.12;
        beds.push(g); scene.add(g);
      });
      const g = new T.Group(), rb = ROUND_BED;
      const kerb = new T.Mesh(new T.CylinderGeometry(rb.r + 0.08, rb.r + 0.08, 0.1, 40), kerbMat); kerb.position.y = 0.05; kerb.receiveShadow = true;
      const soil = new T.Mesh(new T.CylinderGeometry(rb.r, rb.r, 0.1, 40), soilMat); soil.position.y = 0.07; soil.receiveShadow = true;
      g.add(kerb, soil); g.position.set(rb.x, Hf(rb.x, rb.z), rb.z); g.userData.t = TL.beds + 0.2;
      beds.push(g); scene.add(g);
    }

    // Цветы: стебель + бутон + листья; распускаются волной от крыльца
    {
      const R = rng(61), stems = [], heads = [], leaves = [];
      const PAL = [
        [[0.92, 0.92, 0.88], [0.62, 0.52, 0.86], [0.78, 0.66, 0.92]], // перед домом: белые и лавандовые
        [[0.92, 0.92, 0.88], [0.62, 0.52, 0.86], [0.78, 0.66, 0.92]],
        [[0.95, 0.42, 0.50], [0.98, 0.80, 0.25], [0.92, 0.92, 0.88], [0.70, 0.40, 0.85]], // вдоль забора: пёстрые
        [[0.62, 0.40, 0.86], [0.98, 0.80, 0.25], [0.95, 0.60, 0.70]],
        [[0.92, 0.22, 0.28], [0.98, 0.55, 0.62], [0.98, 0.84, 0.30]], // круглая: красные, розовые, жёлтые
      ];
      const add = (x, z, pal) => {
        const y = Hf(x, z) + 0.12, h = 0.18 + R() * 0.28, d = Math.hypot(x + 3.5, z - HZ);
        const t = TL.flowers + d * 0.055 + R() * 0.25, c = pal[Math.floor(R() * pal.length)], v = 0.85 + R() * 0.25;
        stems.push({ x, z, y, h, t, lean: (R() - 0.5) * 0.25, ry: R() * 6.28 });
        heads.push({ x, z, y: y + h, t: t + 0.18, r: 0.045 + R() * 0.035, col: [c[0] * v, c[1] * v, c[2] * v], ry: R() * 6.28 });
        if (R() < 0.45) leaves.push({ x: x + (R() - 0.5) * 0.12, z: z + (R() - 0.5) * 0.12, y, t: t - 0.05, r: 0.05 + R() * 0.04, ry: R() * 6.28, c: R() });
      };
      BEDS.forEach((b, bi) => {
        const area = (b[1] - b[0]) * (b[3] - b[2]), n = Math.round(area * 26);
        for (let i = 0; i < n; i++) add(b[0] + 0.08 + R() * (b[1] - b[0] - 0.16), b[2] + 0.08 + R() * (b[3] - b[2] - 0.16), PAL[bi]);
      });
      { const rb = ROUND_BED, n = Math.round(Math.PI * rb.r * rb.r * 30);
        for (let i = 0; i < n; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * (rb.r - 0.1); add(rb.x + Math.cos(a) * r, rb.z + Math.sin(a) * r, PAL[4]); } }
      const stemMat = new T.MeshStandardMaterial({ color: 0x24391b, roughness: 0.8 });
      const sg = new T.CylinderGeometry(0.008, 0.012, 1, 4); sg.translate(0, 0.5, 0);
      popper(sg, stemMat, stems, 0.45, (it, k) => {
        _p2.set(it.x, it.y, it.z); _q2.setFromEuler(_e2.set(it.lean, it.ry, 0)); _s2.set(1, Math.max(1e-3, easeOutCubic(k)) * it.h, 1);
      }, { shadow: false });
      const hg = new T.CylinderGeometry(1, 0.25, 0.55, 7, 1, true); hg.translate(0, 0.2, 0);
      popper(hg, new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: T.DoubleSide }), heads, 0.4, (it, k) => {
        const e = Math.max(1e-3, easeOutBack(k)) * it.r; _p2.set(it.x, it.y, it.z); setRot(it.ry); _s2.set(e, e, e);
      }, { shadow: false, color: (it, c) => c.setRGB(it.col[0], it.col[1], it.col[2]) });
      popper(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), leaves, 0.35, (it, k) => {
        const e = Math.max(1e-3, easeOutBack(k)) * it.r; _p2.set(it.x, it.y + e * 0.3, it.z); setRot(it.ry); _s2.set(e, e * 0.6, e);
      }, { shadow: false, color: (it, c) => c.setRGB(0.05 + it.c * 0.03, 0.10 + it.c * 0.04, 0.035) });
    }

    // Садовые фонарики вдоль дорожки и подъезда — зажигаются в сумерках
    const lamps = [];
    {
      const postMat = new T.MeshStandardMaterial({ color: 0x2b2e32, roughness: 0.5, metalness: 0.4 });
      const pos = [[-4.5, 7.0], [-2.5, 8.6], [-4.5, 10.2], [10.15, 6.4], [10.15, 8.4], [10.15, 10.3], [-2.5, 5.9]];
      pos.forEach(([x, z], i) => {
        const g = new T.Group();
        const post = new T.Mesh(new T.BoxGeometry(0.11, 0.62, 0.11), postMat); post.position.y = 0.31; post.castShadow = true;
        const mat = new T.MeshStandardMaterial({ color: 0x1b1d20, emissive: 0xffc070, emissiveIntensity: 0, roughness: 0.3 });
        const head = new T.Mesh(new T.BoxGeometry(0.15, 0.12, 0.15), mat); head.position.y = 0.66;
        const cap = new T.Mesh(new T.BoxGeometry(0.2, 0.03, 0.2), postMat); cap.position.y = 0.735;
        g.add(post, head, cap); g.position.set(x, Hf(x, z), z);
        g.userData = { t: TL.lamps + i * 0.11, mat, on: TL.dusk + 0.5 + i * 0.12 };
        lamps.push(g); scene.add(g);
      });
    }


    // ---------- Варианты домов ----------
    const classic = new T.Group();
    { const parts = scene.children.slice(CLASSIC0, CLASSIC1); parts.push(blind); for (const o of parts) classic.add(o); scene.add(classic); }
    // текстуры: кирпичная стена (плитка 1×1 м), доска, фальц, плитка мощения
    {
      const W = 512, R = rng(501), hf = new Float32Array(W * W), tone = new Float32Array(W * W), n = tileNoise(W, W, 5, 502, 8);
      const rows = 13, rh = W / rows, bw = W / 4;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * bw / 2, tones = [0, 1, 2, 3].map(() => 0.84 + R() * 0.3);
        for (let y = Math.floor(r * rh); y < Math.floor((r + 1) * rh); y++) for (let x = 0; x < W; x++) {
          const xx = (x + off) % W, bi = Math.floor(xx / bw), lx = xx - bi * bw, ly = y - r * rh, i = y * W + x;
          const joint = lx < 5 || ly < 5;
          hf[i] = joint ? 0 : 0.6 + n[i] * 0.4; tone[i] = joint ? -1 : tones[bi];
        }
      }
      TEXS.wall = fieldTex(hf, W, W, (v, i) => { if (tone[i] < 0) return [172, 172, 168]; const k = Math.min(250, 205 * tone[i] * (0.84 + 0.16 * v)); return [k, k, k * 1.01]; });
      TEXS.wallN = normalTex(hf, W, W, 2.4);
    }
    function plankTex(vertical, seed) {
      const W = 256, P = 8, n = tileNoise(W, W, 4, seed, 4), R = rng(seed + 1), pt = [], hf = new Float32Array(W * W), tn = new Float32Array(W * W);
      for (let k = 0; k < P; k++) pt.push(0.78 + R() * 0.32);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const a = vertical ? x : y, pi = Math.floor(a / (W / P)), la = a - pi * W / P, i = y * W + x;
        const grain = 0.5 + 0.5 * Math.sin(a * 0.9 + n[i] * 14);
        hf[i] = la < 3 ? 0 : 0.75 + 0.25 * grain; tn[i] = pt[pi] * (0.78 + 0.22 * grain);
      }
      return { map: fieldTex(hf, W, W, (v, i) => { if (v <= 0) return [55, 47, 40]; const k = Math.min(250, 228 * tn[i]); return [k, k * 0.97, k * 0.93]; }), n: normalTex(hf, W, W, 1.6) };
    }
    {
      const W = 256, hf = new Float32Array(W * W), n = tileNoise(W, W, 4, 511, 4);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const r = Math.abs(x - 10); hf[y * W + x] = (r < 6 ? 1 - (r / 6) * 0.35 : 0.3) + n[y * W + x] * 0.04; }
      TEXS.seam = fieldTex(hf, W, W, (v) => { const k = 168 + v * 70; return [k, k, k * 1.02]; });
      TEXS.seamN = normalTex(hf, W, W, 3.2);
    }
    {
      const W = 256, hf = new Float32Array(W * W), n = tileNoise(W, W, 5, 521, 4), R = rng(522), tt = [0, 1, 2, 3].map(() => 0.9 + R() * 0.15);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const lx = x % 128, ly = y % 128, i = y * W + x; hf[i] = lx < 3 || ly < 3 ? 0 : (0.7 + n[i] * 0.3) * tt[(x >> 7) + 2 * (y >> 7)]; }
      TEXS.tiles = fieldTex(hf, W, W, (v) => { if (v <= 0) return [120, 120, 118]; const k = 150 + v * 80; return [k, k, k * 0.98]; });
      TEXS.tilesN = normalTex(hf, W, W, 2);
    }
    // UV в метрах по мировой проекции: текстура ложится непрерывно по всем граням
    function worldUV(geo, tile = 1) {
      const pos = geo.attributes.position, nrm = geo.attributes.normal, uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i));
        let u, v;
        if (ay >= ax && ay >= az) { u = pos.getX(i); v = pos.getZ(i); } else if (ax >= az) { u = pos.getZ(i); v = pos.getY(i); } else { u = pos.getX(i); v = pos.getY(i); }
        uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
      }
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      return geo;
    }
    const boxW = (x0, x1, y0, y1, z0, z1, tile = 1) => {
      const g = new T.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return worldUV(g, tile);
    };
    // скат кровли толщиной th: верх ABCD (AB — карниз), UV — вдоль карниза и вверх по скату
    function slabGeo(A, B, C, D, th, tile = 0.5) {
      const e = B.clone().sub(A).normalize();
      const n = B.clone().sub(A).cross(D.clone().sub(A)).normalize(); if (n.y < 0) n.negate();
      const up = n.clone().cross(e).normalize(); if (up.dot(D.clone().sub(A)) < 0) up.negate();
      const top = [A, B, C, D], bot = top.map((q) => q.clone().addScaledVector(n, -th));
      const pos = [], uv = [];
      const tri = (a, b, c) => { for (const q of [a, b, c]) { pos.push(q.x, q.y, q.z); const d = q.clone().sub(A); uv.push(d.dot(e) / tile, d.dot(up) / tile); } };
      const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
      quad(top[0], top[1], top[2], top[3]); quad(bot[0], bot[3], bot[2], bot[1]);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(bot[i], bot[j], top[j], top[i]); }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals(); return g;
    }
    // фронтон: треугольная призма толщиной th, основание a0..a1 на высоте y0; axis — ось, вдоль которой стоит фасад
    function gableGeo(axis, a0, a1, at, y0, rise, th = 0.3) {
      const sh = new T.Shape(); sh.moveTo(a0, y0); sh.lineTo(a1, y0); sh.lineTo((a0 + a1) / 2, y0 + rise); sh.closePath();
      const g = new T.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false });
      if (axis === 'z') g.translate(0, 0, at - th / 2);
      else { g.rotateY(-Math.PI / 2); g.translate(at + th / 2, 0, 0); }
      g.computeVertexNormals(); return worldUV(g, 1);
    }
    const vm = (c, map, nmap, o = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.9, map: map || null, normalMap: nmap || null }, o));
    const brickWallMat = (c) => vm(c, TEXS.wall, TEXS.wallN, { roughness: 0.88 });
    const seamMat = (c) => vm(c, TEXS.seam, TEXS.seamN, { roughness: 0.5, metalness: 0.35, side: T.DoubleSide, envMapIntensity: 0.4 });
    const planksH = plankTex(false, 531), planksV = plankTex(true, 541);
    const VM = {
      glass: new T.MeshStandardMaterial({ color: 0x18202a, roughness: 0.05, metalness: 0.65, envMapIntensity: 1.0, emissive: 0xffbd6e, emissiveIntensity: 2.4 }), // в доме горит свет
      frame: vm(0x2b2e33, null, null, { roughness: 0.5 }), frameW: vm(0xe4e4e1, null, null, { roughness: 0.5 }),
      sill: vm(0xbdbebb, TEXS.detail, null, { roughness: 0.7 }), door: vm(0x2a2d31, TEXS.detail, TEXS.detailN, { roughness: 0.55, metalness: 0.3 }),
      handle: vm(0xc8c8c8, null, null, { roughness: 0.3, metalness: 1 }),
      wood: vm(0xb48558, planksH.map, planksH.n), woodV: vm(0xb48558, planksV.map, planksV.n), woodDarkV: vm(0x46484c, planksV.map, planksV.n, { roughness: 0.7 }),
      garage: vm(0x7b7f84, planksH.map, planksH.n, { roughness: 0.55, metalness: 0.25 }),
      concrete: vm(0xb6b5b0, TEXS.detail, TEXS.detailN, { roughness: 0.95 }), tiles: vm(0xb3b2ad, TEXS.tiles, TEXS.tilesN, { roughness: 0.9 }),
      stone: vm(0x847e74, TEXS.detail, TEXS.detailN, { roughness: 0.95, normalScale: new T.Vector2(3, 3) }),
      plaster: vm(0xe2ded5, TEXS.detail, TEXS.detailN, { roughness: 0.95, normalScale: new T.Vector2(0.35, 0.35) }),
      steel: vm(0x33363a, null, null, { roughness: 0.45, metalness: 0.6 }),
    };
    const G0 = Hf(2, 0);
    const variants = [];
    function makeVariant(build) {
      const g = new T.Group(), walls = new T.Group(), roof = new T.Group(), det = new T.Group();
      g.add(walls, roof, det);
      const M = (geo, mat, grp = walls, shadow = true) => { const m = new T.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; grp.add(m); return m; };
      // окно/дверь на фасаде: face = { axis: 'z'|'x', at, s } — плоскость фасада и сторона «наружу»
      const win = (face, a0, a1, y0, y1, o = {}) => {
        const fb = (b0, b1, yy0, yy1, d0, d1, mat, grp = walls) => {
          const c0 = face.at + face.s * d0, c1 = face.at + face.s * d1;
          M(face.axis === 'z' ? boxW(b0, b1, yy0, yy1, c0, c1) : boxW(c0, c1, yy0, yy1, b0, b1), mat, grp, false);
        };
        const fr = o.white ? VM.frameW : VM.frame, fw = o.garage ? 0.06 : 0.075;
        if (o.garage) fb(a0, a1, y0, y1, 0.0, 0.03, VM.garage);
        else if (o.door) { fb(a0, a1, y0, y1, 0.0, 0.035, o.door === true ? VM.door : o.door); fb(a1 - 0.2, a1 - 0.16, y0 + 0.95, y0 + 1.25, 0.03, 0.08, VM.handle); }
        else fb(a0, a1, y0, y1, 0.0, 0.012, VM.glass);
        fb(a0 - fw, a0, y0, y1, 0, 0.07, fr); fb(a1, a1 + fw, y0, y1, 0, 0.07, fr);
        fb(a0 - fw, a1 + fw, y1, y1 + fw, 0, 0.07, fr);
        if (!o.door && !o.garage) {
          fb(a0 - fw, a1 + fw, y0 - fw, y0, 0, 0.07, fr);
          fb(a0 - 0.1, a1 + 0.1, y0 - fw - 0.05, y0 - fw, 0, 0.13, VM.sill);
          for (let k = 1; k <= (o.split || 0); k++) { const a = lerp(a0, a1, k / ((o.split || 0) + 1)); fb(a - 0.035, a + 0.035, y0, y1, 0, 0.06, fr); }
          if (o.bar) fb(a0, a1, o.bar - 0.03, o.bar + 0.03, 0, 0.06, fr);
        }
      };
      const base = (x0, x1, z0, z1, h = 0.3, mat = VM.concrete) => {
        M(boxW(x0 - 0.08, x1 + 0.08, -0.3, h, z0 - 0.08, z1 + 0.08), mat);
        M(boxW(x0 - 0.7, x1 + 0.7, -0.2, 0.05, z0 - 0.7, z1 + 0.7), VM.concrete, walls, false);
      };
      // площадка вокруг дома: там, где стоял классический дом, не остаётся голой земли
      M(boxW(-6.9, 7.0, -0.2, 0.025, -5.4, 5.4, 1), VM.tiles, det, false);
      M(boxW(7.0, 10.9, -0.2, 0.025, -2.4, 5.4, 1), VM.tiles, det, false);
      build({ walls, roof, det, M, win, base });
      g.visible = false; g.position.y = G0; scene.add(g);
      const v = { g, walls, roof, det }; variants.push(v); return v;
    }
    const P3 = (x, y, z) => V(x, y, z);
    const gableRoofX = (M, mat, x0, x1, z0, z1, e, rise, ox, oz, th = 0.14) => { // конёк вдоль x
      const zc = (z0 + z1) / 2, k = rise / ((z1 - z0) / 2), ye = e - k * oz, yr = e + rise;
      M(slabGeo(P3(x0 - ox, ye, z1 + oz), P3(x1 + ox, ye, z1 + oz), P3(x1 + ox, yr, zc), P3(x0 - ox, yr, zc), th), mat);
      M(slabGeo(P3(x1 + ox, ye, z0 - oz), P3(x0 - ox, ye, z0 - oz), P3(x0 - ox, yr, zc), P3(x1 + ox, yr, zc), th), mat);
      M(boxW(x0 - ox, x1 + ox, yr - 0.06, yr + 0.07, zc - 0.14, zc + 0.14), mat);
    };
    const gableRoofZ = (M, mat, x0, x1, z0, z1, e, rise, ox, oz, th = 0.14) => { // конёк вдоль z
      const xc = (x0 + x1) / 2, k = rise / ((x1 - x0) / 2), ye = e - k * ox, yr = e + rise;
      M(slabGeo(P3(x0 - ox, ye, z0 - oz), P3(x0 - ox, ye, z1 + oz), P3(xc, yr, z1 + oz), P3(xc, yr, z0 - oz), th), mat);
      M(slabGeo(P3(x1 + ox, ye, z1 + oz), P3(x1 + ox, ye, z0 - oz), P3(xc, yr, z0 - oz), P3(xc, yr, z1 + oz), th), mat);
      M(boxW(xc - 0.14, xc + 0.14, yr - 0.06, yr + 0.07, z0 - oz, z1 + oz), mat);
    };
    const hipRoof = (M, mat, x0, x1, z0, z1, e, rise, o, th = 0.14) => { // вальмовая, конёк вдоль длинной оси x
      const X0 = x0 - o, X1 = x1 + o, Z0 = z0 - o, Z1 = z1 + o, h = (Z1 - Z0) / 2, k = rise / ((z1 - z0) / 2);
      const ye = e - k * o, yr = ye + k * h, zc = (Z0 + Z1) / 2, r0 = X0 + h, r1 = X1 - h;
      M(slabGeo(P3(X0, ye, Z1), P3(X1, ye, Z1), P3(r1, yr, zc), P3(r0, yr, zc), th), mat);
      M(slabGeo(P3(X1, ye, Z0), P3(X0, ye, Z0), P3(r0, yr, zc), P3(r1, yr, zc), th), mat);
      M(slabGeo(P3(X0, ye, Z0), P3(X0, ye, Z1), P3(r0, yr, zc), P3(r0, yr, zc), th), mat);
      M(slabGeo(P3(X1, ye, Z1), P3(X1, ye, Z0), P3(r1, yr, zc), P3(r1, yr, zc), th), mat);
      M(boxW(r0, r1, yr - 0.05, yr + 0.06, zc - 0.12, zc + 0.12), mat);
    };

    // 1. Барнхаус: длинный объём, крутая двускатная кровля без свесов, панорамные окна, графитовые фронтоны
    makeVariant(({ roof, det, M, win, base }) => {
      const x0 = -6.5, x1 = 9.5, z0 = -3.6, z1 = 3.6, e = 3.0, rise = 3.3;
      base(x0, x1, z0, z1);
      M(boxW(x0, x1, 0.3, e, z0, z1), brickWallMat(0xc6c7c9));
      M(gableGeo('x', z0, z1, x0 + 0.15, e, rise), VM.woodDarkV); M(gableGeo('x', z0, z1, x1 - 0.15, e, rise), VM.woodDarkV);
      gableRoofX((g, m) => M(g, m, roof), seamMat(0x303337), x0, x1, z0, z1, e, rise, 0.25, 0.2);
      const F = { axis: 'z', at: z1, s: 1 }, B = { axis: 'z', at: z0, s: -1 }, L = { axis: 'x', at: x0, s: -1 }, Rr = { axis: 'x', at: x1, s: 1 };
      M(boxW(-4.7, -2.5, 0.3, e, z1, z1 + 0.04), VM.woodDarkV);
      win({ axis: 'z', at: z1 + 0.04, s: 1 }, -4.05, -3.05, 0.3, 2.45, { door: true });
      win(F, -1.9, 1.9, 0.5, 2.7, { split: 2 }); win(F, 2.6, 4.8, 0.9, 2.7, { split: 1 });
      win(F, 6.3, 9.1, 0.3, 2.55, { garage: true });
      win(B, -3.2, -0.4, 0.9, 2.5, { split: 1 }); win(B, 1.5, 4.5, 0.9, 2.5, { split: 1 });
      win(L, -1.3, 1.3, 0.5, 2.7, { split: 1 }); win(L, -0.45, 0.45, 3.4, 5.2);
      win(Rr, -0.45, 0.45, 3.4, 5.2);
      M(boxW(-4.6, -2.6, 0, 0.16, z1, z1 + 0.95), VM.concrete, det);
    });
    // 2. Г-образный с террасой: два крыла под двускатными кровлями, деревянная терраса под навесом
    makeVariant(({ roof, det, M, win, base }) => {
      const e = 3.0, rise = 2.0, bm = brickWallMat(0xbcb1a3), rm = seamMat(0x3b3430);
      base(-6.5, 4.2, -4.2, 1.6); base(4.2, 9.9, -4.2, 4.5);
      M(boxW(-6.5, 4.2, 0.3, e, -4.2, 1.6), bm); M(boxW(4.2, 9.9, 0.3, e, -4.2, 4.5), bm);
      M(gableGeo('x', -4.2, 1.6, -6.5 + 0.15, e, rise), bm);
      M(gableGeo('z', 4.2, 9.9, 4.5 - 0.15, e, rise), bm); M(gableGeo('z', 4.2, 9.9, -4.2 + 0.15, e, rise), bm);
      const R = (g, m) => M(g, m, roof);
      gableRoofX(R, rm, -6.5, 7.05 + 0.5, -4.2, 1.6, e, rise, 0.5, 0.5);
      gableRoofZ(R, rm, 4.2, 9.9, -4.2, 4.5, e, rise, 0.5, 0.45);
      const F = { axis: 'z', at: 1.6, s: 1 };
      win(F, -4.05, -3.05, 0.35, 2.5, { door: VM.woodV }); win(F, -1.8, 1.6, 0.35, 2.55, { split: 2 }); win(F, 2.4, 3.7, 0.9, 2.5);
      win({ axis: 'z', at: 4.5, s: 1 }, 5.55, 8.55, 0.3, 2.6, { garage: true });
      win({ axis: 'z', at: 4.5, s: 1 }, 6.65, 7.45, 3.35, 4.05);
      win({ axis: 'x', at: 4.2, s: -1 }, 2.3, 3.8, 0.9, 2.5);
      win({ axis: 'x', at: 9.9, s: 1 }, -2.6, -0.6, 0.9, 2.5, { split: 1 });
      win({ axis: 'z', at: -4.2, s: -1 }, -5.0, -3.0, 0.9, 2.5, { split: 1 }); win({ axis: 'z', at: -4.2, s: -1 }, -0.5, 1.8, 0.9, 2.5, { split: 1 });
      win({ axis: 'x', at: -6.5, s: -1 }, -2.6, -0.6, 0.9, 2.5, { split: 1 });
      // терраса
      M(boxW(-6.5, 4.2, 0.05, 0.34, 1.6, 4.5), VM.wood, det);
      for (const x of [-6.3, -2.9, 0.6, 3.95]) M(boxW(x - 0.08, x + 0.08, 0.34, 2.72, 4.22, 4.38), VM.wood, det);
      M(boxW(-6.6, 4.2, 2.58, 2.74, 4.2, 4.42), VM.wood, det);
      M(boxW(-6.75, 4.2, 2.74, 2.88, 1.6, 4.75), rm, det);
      M(boxW(-4.3, -2.7, 0, 0.2, 4.5, 5.2), VM.concrete, det);
    });
    // 3. Шале: каменный цоколь, светлая штукатурка, пологая кровля с большими свесами, деревянный фронтон с остеклением
    makeVariant(({ roof, det, M, win }) => {
      const x0 = -5.5, x1 = 7.0, z0 = -4.3, z1 = 4.3, e = 3.1, rise = 2.4, xc = (x0 + x1) / 2;
      M(boxW(x0 - 0.06, x1 + 0.06, -0.3, 0.8, z0 - 0.06, z1 + 0.06), VM.stone);
      M(boxW(x0 - 0.6, x1 + 0.6, -0.2, 0.05, z0 - 0.6, z1 + 0.6), VM.concrete, undefined, false);
      M(boxW(x0, x1, 0.8, e, z0, z1), VM.plaster);
      M(gableGeo('z', x0, x1, z1 - 0.15, e, rise), VM.woodV); M(gableGeo('z', x0, x1, z0 + 0.15, e, rise), VM.woodV);
      gableRoofZ((g, m) => M(g, m, roof), seamMat(0x2e3135), x0, x1, z0, z1, e, rise, 1.2, 1.0, 0.24);
      const yAt = (x) => e + rise * (1 - Math.abs(x - xc) / ((x1 - x0) / 2)) - 0.24;
      for (const x of [-3.2, xc, 4.7]) M(boxW(x - 0.1, x + 0.1, yAt(x) - 0.3, yAt(x) - 0.02, z1 - 0.2, z1 + 1.0), VM.wood, roof);
      const F = { axis: 'z', at: z1, s: 1 }, W = { white: true };
      win(F, -4.0, -3.0, 0.8, 2.85, { door: VM.woodV, white: true });
      win(F, -1.9, 0.2, 1.1, 2.8, { split: 1, white: true }); win(F, 1.3, 3.4, 1.1, 2.8, { split: 1, white: true }); win(F, 4.4, 6.2, 1.1, 2.8, W);
      win(F, -0.9, 2.4, 3.3, 4.6, { split: 2, white: true });
      win({ axis: 'x', at: x1, s: 1 }, -2.0, 0.0, 1.1, 2.8, W); win({ axis: 'x', at: x0, s: -1 }, -1.0, 1.0, 1.1, 2.8, W);
      win({ axis: 'z', at: z0, s: -1 }, -2.5, 0, 1.1, 2.8, { split: 1, white: true }); win({ axis: 'z', at: z0, s: -1 }, 2, 4.5, 1.1, 2.8, { split: 1, white: true });
      M(boxW(-4.6, -2.4, 0, 0.4, z1, z1 + 0.95), VM.stone, det); M(boxW(-4.6, -2.4, 0.4, 0.8, z1, z1 + 0.5), VM.stone, det);
    });
    // 4. Компакт: небольшой дом под вальмовой кровлей, козырёк над входом, навес для машины
    makeVariant(({ roof, det, M, win, base }) => {
      const x0 = -5.2, x1 = 3.4, z0 = -3.6, z1 = 3.6, e = 2.9;
      base(x0, x1, z0, z1);
      M(boxW(x0, x1, 0.3, e, z0, z1), brickWallMat(0x8f9196));
      hipRoof((g, m) => M(g, m, roof), seamMat(0x2a2c30), x0, x1, z0, z1, e, 1.8, 0.6);
      const F = { axis: 'z', at: z1, s: 1 };
      win(F, -4.0, -3.0, 0.3, 2.3, { door: true }); win(F, -1.6, 0.8, 0.8, 2.45, { split: 1 }); win(F, 1.5, 2.8, 0.8, 2.45);
      win({ axis: 'x', at: x1, s: 1 }, -1.0, 1.0, 0.8, 2.45, { split: 1 }); win({ axis: 'x', at: x0, s: -1 }, -1.2, 0.6, 0.8, 2.45);
      win({ axis: 'z', at: z0, s: -1 }, -3.5, -1.5, 0.8, 2.45, { split: 1 }); win({ axis: 'z', at: z0, s: -1 }, 0, 2, 0.8, 2.45, { split: 1 });
      // крыльцо с козырьком
      M(boxW(-4.7, -2.3, 0, 0.2, z1, 5.2), VM.concrete, det);
      for (const x of [-4.55, -2.45]) M(boxW(x - 0.05, x + 0.05, 0.2, 2.5, 4.6, 4.7), VM.steel, det);
      M(boxW(-4.75, -2.25, 2.5, 2.62, z1, 4.85), seamMat(0x2a2c30), det);
      // навес для машины
      M(boxW(5.9, 10.1, -0.2, 0.045, -1.5, 5.4, 1), VM.tiles, det, false);
      for (const x of [6.05, 9.95]) for (const z of [-1.35, 4.55]) M(boxW(x - 0.06, x + 0.06, 0, 2.55, z - 0.06, z + 0.06), VM.steel, det);
      for (const x of [6.05, 9.95]) M(boxW(x - 0.07, x + 0.07, 2.4, 2.56, -1.45, 4.65), VM.steel, det);
      M(boxW(5.75, 10.25, 2.56, 2.7, -1.8, 5.0), seamMat(0x2a2c30), det);
    });

    // смена домов: старый «складывается», новый поднимается из земли, крыша опускается сверху
    const easeIn2 = (k) => clamp(k) * clamp(k);
    function updateVariants(t) {
      const C = VARS.clicks, O = VARS.order;
      // кто на участке: до первого клика — классический, дальше — выбранный последним
      let cur = 0, curAt = -1e9, prev = -1;
      for (let j = 0; j < C.length; j++) if (t >= C[j]) { prev = cur; cur = O[j]; curAt = C[j]; }
      const outK = curAt > 0 ? easeIn2((t - curAt) / 0.4) : 1;
      // классический
      if (cur === 0) {
        const k = curAt > 0 ? easeOutBack((t - curAt - 0.3) / 0.8) : 1;
        classic.visible = k > 0; classic.scale.set(1, Math.max(1e-3, k), 1);
      } else if (prev === 0 && outK < 1) { classic.visible = true; classic.scale.set(1, Math.max(1e-3, 1 - outK), 1); }
      else classic.visible = false;
      variants.forEach((v, idx) => {
        const i = idx + 1;
        if (i === cur) {
          const kw = easeOutCubic((t - curAt - 0.3) / 0.7), kr = easeOutBack((t - curAt - 0.85) / 0.55), kd = easeOutBack((t - curAt - 1.1) / 0.45);
          v.g.visible = kw > 0; v.g.scale.set(1, 1, 1);
          v.walls.scale.y = Math.max(1e-3, kw);
          v.roof.visible = kr > 0; v.roof.position.y = (1 - kr) * 3.2;
          v.det.visible = kd > 0; v.det.scale.y = Math.max(1e-3, kd);
        } else if (i === prev && outK < 1) {
          v.g.visible = true; v.g.scale.set(1, Math.max(1e-3, 1 - outK), 1);
          v.walls.scale.y = 1; v.roof.visible = true; v.roof.position.y = 0; v.det.visible = true; v.det.scale.y = 1;
        } else v.g.visible = false;
      });
    }

    // ---------- Отражения: карта окружения из того же неба (пересчёт раз в 2 с времени суток) ----------
    const pmrem = new T.PMREMGenerator(renderer);
    const envScene = new T.Scene(); envScene.add(new T.Mesh(sky.geometry, sky.material));
    // карта строится один раз (дневное небо); дальше яркость отражений плавно масштабируется по яркости текущего неба —
    // без ступенек и без пересборки PMREM в кадре
    let envRef = 0, envMats = null;
    const skyLum = () => { const a = skyU.uHor.value, b = skyU.uTop.value; return 0.6 * (0.2126 * a.r + 0.7152 * a.g + 0.0722 * a.b) + 0.4 * (0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b); };
    function buildEnv() {
      const rt = pmrem.fromScene(envScene, 0, 1, 1000);
      scene.environment = rt.texture; envRef = skyLum();
    }
    function updateEnv() {
      if (!envRef) return;
      if (!envMats) { // материалы собираются после построения сцены
        const set = new Set();
        scene.traverse((o) => { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) if (m && m.isMeshStandardMaterial) set.add(m); });
        envMats = [...set]; for (const m of envMats) m.userData.envBase = m.envMapIntensity;
      }
      const k = clamp(skyLum() / envRef, 0.15, 1.4);
      for (const m of envMats) m.envMapIntensity = m.userData.envBase * k;
    }

    // ---------- Время суток: рассвет → день → золотой час → сумерки ----------
    const TOD = [
      { t: 0, el: 9, az: 115, sun: [1.0, 0.70, 0.48], si: 2.4, hs: [0.62, 0.70, 0.85], hg: [0.35, 0.31, 0.25], hi: 0.75, top: [0.20, 0.36, 0.66], hor: [0.95, 0.74, 0.55], exp: 1.0 },
      { t: 8, el: 38, az: 60, sun: [1.0, 0.95, 0.86], si: 3.2, hs: [0.74, 0.83, 0.94], hg: [0.36, 0.33, 0.27], hi: 0.95, top: [0.16, 0.38, 0.78], hor: [0.74, 0.84, 0.94], exp: 1.0 },
      { t: 43, el: 30, az: 10, sun: [1.0, 0.92, 0.80], si: 3.1, hs: [0.74, 0.83, 0.94], hg: [0.36, 0.33, 0.27], hi: 0.9, top: [0.16, 0.37, 0.76], hor: [0.78, 0.84, 0.90], exp: 1.0 },
      { t: 47.6, el: 8, az: -35, sun: [1.0, 0.84, 0.70], si: 2.0, hs: [0.62, 0.68, 0.84], hg: [0.26, 0.25, 0.24], hi: 0.75, top: [0.14, 0.24, 0.50], hor: [0.93, 0.70, 0.55], exp: 1.08 },
      { t: 69.6, el: 8, az: -35, sun: [1.0, 0.84, 0.70], si: 2.0, hs: [0.62, 0.68, 0.84], hg: [0.26, 0.25, 0.24], hi: 0.75, top: [0.14, 0.24, 0.50], hor: [0.93, 0.70, 0.55], exp: 1.08 },
      { t: 75.2, el: 3, az: -45, sun: [0.95, 0.74, 0.62], si: 1.2, hs: [0.52, 0.58, 0.78], hg: [0.20, 0.20, 0.21], hi: 0.7, top: [0.08, 0.13, 0.32], hor: [0.80, 0.55, 0.50], exp: 1.2 },
    ];
    const post = { exposure: 1 };
    const _dir = V();
    function applyTOD(t) {
      let i = 0; while (i < TOD.length - 2 && t > TOD[i + 1].t) i++;
      const a = TOD[i], b = TOD[i + 1], k = smooth(a.t, b.t, t);
      const L = (x, y) => lerp(x, y, k);
      const setRGB = (col, x, y) => col.setRGB(L(x[0], y[0]), L(x[1], y[1]), L(x[2], y[2]));
      const el = L(a.el, b.el) * D2R, az = L(a.az, b.az) * D2R;
      _dir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
      sun.position.copy(_dir).multiplyScalar(70); sun.target.position.set(0, 0, 0);
      setRGB(sun.color, a.sun, b.sun); sun.intensity = L(a.si, b.si);
      setRGB(hemi.color, a.hs, b.hs); setRGB(hemi.groundColor, a.hg, b.hg); hemi.intensity = L(a.hi, b.hi);
      setRGB(skyU.uTop.value, a.top, b.top); setRGB(skyU.uHor.value, a.hor, b.hor);
      skyU.uSunDir.value.copy(_dir); skyU.uSunCol.value.copy(sun.color).multiplyScalar(0.6);
      skyU.uBot.value.copy(skyU.uHor.value).multiplyScalar(0.55);
      scene.fog.color.copy(skyU.uHor.value).lerp(skyU.uTop.value, 0.15);
      envU.uFogCol.value.copy(scene.fog.color);
      const li = sun.intensity / 3.2 * Math.max(0.25, Math.sin(el) * 1.6) + hemi.intensity * 0.45;
      hemi.intensity *= 0.5; // остальное заполнение даёт небо через карту окружения
      envU.uLight.value.copy(sun.color).multiplyScalar(li * 0.9).lerp(hemi.color, 0.25);
      post.exposure = L(a.exp, b.exp);
      updateEnv();
    }
    applyTOD(8); buildEnv();

    // ---------- Состояние мира в момент t ----------
    function applyWorld(t, todT) {
      applyTOD(todT ?? t);
      envU.uTime.value = t;
      updateTerrain(t);
      const rb = ribbonGeo.attributes.position.array;
      for (let v = 0; v < rb.length; v += 3) {
        const x = ribbonBase[v]; rb[v + 2] = Math.sin(t * 6 + x * 9) * 0.1 * x; rb[v + 1] = ribbonBase[v + 1] - x * 0.25;
      }
      ribbonGeo.attributes.position.needsUpdate = true;
      // отвал сбивает колышек: он падает вперёд и уходит под грунт
      const mk0 = smooth(markerSweep - 0.15, markerSweep + 0.25, t);
      marker.visible = t < markerSweep + 0.5;
      marker.rotation.z = -mk0 * 1.45;
      marker.position.y = lerp(baseHeight(marker.position.x, marker.position.z), heightAt(marker.position.x, marker.position.z, t), mk0) - mk0 * 0.35;
      // трактор
      const vis = t > TL.tractorIn - 0.3 && t < TL.exitEnd - 0.05;
      tractor.visible = vis;
      if (vis) {
        const p = tractorPose(t);
        const y = heightAt(p.x, p.z, t);
        const yf = heightAt(p.x + p.fx * 1.6, p.z + p.fz * 1.6, t), yb = heightAt(p.x - p.fx * 1.6, p.z - p.fz * 1.6, t);
        tractor.position.set(p.x, y + Math.sin(t * 17) * 0.012, p.z);
        tractor.rotation.set(0, p.heading, 0);
        tractor.rotateZ(Math.atan2(yf - yb, 3.2) + Math.sin(t * 9.3) * 0.004);
        const lv = bladeLow(t);
        blade.position.y = lerp(0.45, -0.05, lv);
        blade.rotation.z = lerp(-0.08, 0, lv);
        for (const w of wheels) w.rotation.y = -p.dist / 0.3;
        updateTracks(-p.dist);
        beacon.material.emissiveIntensity = 1 + 3 * Math.pow(Math.max(0, Math.sin(t * 9)), 4);
      }
      // разметка
      for (const s of stakes) {
        const k = easeOutBack((t - s.userData.t) / 0.25), out = smooth(35.0, 35.5, t);
        s.visible = t > s.userData.t && out < 1;
        s.position.y = lerp(-0.9, 0, k) - out * 1.2;
      }
      for (const s of strings) {
        const k = easeOutCubic((t - s.userData.t) / 0.45), out = smooth(35.0, 35.4, t);
        s.visible = k > 0 && out < 1;
        s.scale.x = Math.max(1e-3, k * s.userData.len); s.position.y = 0.6 - out;
      }
      // фундамент
      const fk = easeOutCubic((t - TL.foundStart) / (TL.foundEnd - TL.foundStart));
      foundation.visible = t > TL.foundStart; foundation.position.y = (1 - fk) * -0.82;
      const sk = easeOutCubic((t - TL.slab) / 0.7);
      slab.visible = t > TL.slab; slab.position.y = FOUND_TOP - 0.1 - (1 - sk) * 0.4;
      // кладка и проёмы
      updateBricks(t);
      for (const o of openings) {
        const k = easeOutBack((t - o.userData.t) / 0.4);
        o.visible = t > o.userData.t;
        o.userData.inner.scale.set(1, Math.max(0.001, k), 1);
        const t0 = TL.dusk + o.userData.delay * 0.15;
        o.userData.glassMat.emissiveIntensity = smooth(t0, t0 + 0.5, t) * 2.6;
      }
      // кровля
      const mk = easeOutCubic((t - TL.roofFrame) / 0.3);
      mauerlat.visible = t > TL.roofFrame; mauerlat.position.y = (1 - mk) * 0.6;
      const roofDone = t > TL.roofBands + NBANDS * TL.roofStep + 0.4; // под готовой кровлей стропила не видны — и не просвечивают в стыках
      for (const r of rafters) {
        const k = easeOutCubic((t - r.userData.t) / 0.35);
        r.visible = k > 0 && !roofDone; r.scale.x = Math.max(1e-3, k * r.userData.len);
      }
      const fak = easeOutCubic((t - (TL.roofBands - 0.1)) / 0.3);
      fascia.visible = fak > 0; fascia.position.y = (1 - fak) * 0.5;
      roofU.uRoofT.value = t;
      const rk = easeOutBack((t - TL.ridge) / 0.35);
      ridgeCaps.visible = t > TL.ridge; ridgeCaps.position.y = (1 - rk) * 0.6;
      // благоустройство
      const bk = easeOutCubic((t - TL.lawn) / 0.6);
      blind.visible = bk > 0; blind.scale.set(lerp(0.9, 1, bk), Math.max(1e-3, bk), lerp(0.9, 1, bk));
      for (const p of pavers) { const k = easeOutBack((t - p.userData.t) / 0.3); p.visible = t > p.userData.t; p.scale.setScalar(Math.max(1e-3, k)); }
      for (const pp of poppers) pp.update(t);
      for (const b of beds) { const k = easeOutBack((t - b.userData.t) / 0.35); b.visible = t > b.userData.t; b.scale.set(1, Math.max(1e-3, k), 1); }
      for (const l of lamps) {
        const k = easeOutBack((t - l.userData.t) / 0.3); l.visible = t > l.userData.t; l.scale.set(1, Math.max(1e-3, k), 1);
        l.userData.mat.emissiveIntensity = smooth(l.userData.on, l.userData.on + 0.4, t) * 3.2;
      }
      updateVariants(t);
      dustMat.uniforms.uTime.value = t; smokeMat.uniforms.uTime.value = t;
    }

    // ---------- Камера: планы со смешиванием (непрерывная траектория без жёстких склеек) ----------
    function hermiteKeys(keys, t, field) { // Catmull-Rom по неравномерным ключам
      const n = keys.length;
      if (t <= keys[0].t) return V(...keys[0][field]);
      if (t >= keys[n - 1].t) return V(...keys[n - 1][field]);
      let i = 0; while (t > keys[i + 1].t) i++;
      const P = (j) => V(...keys[clamp(j, 0, n - 1)][field]), Tt = (j) => keys[clamp(j, 0, n - 1)].t;
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      const t0 = Tt(i - 1), t1 = Tt(i), t2 = Tt(i + 1), t3 = Tt(i + 2);
      const m1 = i === 0 ? p2.clone().sub(p1).multiplyScalar(0.5 / (t2 - t1)) : p2.clone().sub(p0).multiplyScalar(1 / (t2 - t0));
      const m2 = i + 2 >= n ? p2.clone().sub(p1).multiplyScalar(0.5 / (t2 - t1)) : p3.clone().sub(p1).multiplyScalar(1 / (t3 - t1));
      const h = t2 - t1, s = (t - t1) / h, s2 = s * s, s3 = s2 * s;
      return p1.multiplyScalar(2 * s3 - 3 * s2 + 1).add(m1.multiplyScalar((s3 - 2 * s2 + s) * h)).add(p2.multiplyScalar(-2 * s3 + 3 * s2)).add(m2.multiplyScalar((s3 - s2) * h));
    }
    const ORIGIN = V();
    const orbitPos = (th, r, h) => V(Math.cos(th * D2R) * r, h, Math.sin(th * D2R) * r);
    const OPEN_KEYS = [
      { t: 0, p: [3.8, 1.05, 31], q: [-1.0, 0.9, 10] },
      { t: 2.8, p: [2.6, 1.25, 21.5], q: [-0.6, 0.7, 6] },
      { t: 5.2, p: [-1.8, 2.5, 13.5], q: [-1.2, 0.7, 4] },
      { t: 7.8, p: [-6.2, 2.4, 11.2], q: [-14, 1, 10] },
      { t: 11.4, p: [-6.0, 1.6, 10.8], q: [-4, 1, 6] },
    ];
    const MACRO_KEYS = [{ t: 24.2, p: [-9.4, 1.4, 9.0], q: [-5.6, 0.6, 4.4] }, { t: 28.6, p: [-8.2, 2.3, 8.8], q: [-4.8, 1.6, 4.2] }];
    const LAND_KEYS = [
      { t: 38.4, p: [18.3, 7.6, 3.9], q: [0.5, 3.6, 0] },
      { t: 40.6, p: [21, 14.5, 22], q: [1.0, 0, 0.8] },
      { t: 42.5, p: [6.8, 4.8, 17.5], q: [0.5, 0.6, 4.5] },
      { t: 43.6, p: [1.6, 2.5, 12.2], q: [0.8, 0.5, 5.6] },
      { t: 44.6, p: [-0.3, 1.0, 9.5], q: [1.6, 0.45, 5.9] },
      { t: 46.4, p: [-0.9, 0.95, 9.0], q: [1.2, 0.5, 5.9] },
    ];
    // варианты домов: от цветов назад и вверх, затем медленная дуга перед участком (дом — над бегущей строкой)
    const CAR_C = [1.8, 0, 0.2];
    const carPos = (th, r, h) => [CAR_C[0] + Math.cos(th * D2R) * r, h, CAR_C[2] + Math.sin(th * D2R) * r];
    const CAR_Q = [1.8, -0.2, 0.2];
    const CAR_KEYS = [
      { t: 45.6, p: [-0.7, 1.0, 9.2], q: [1.4, 0.5, 5.9] },
      { t: 46.4, p: [0.4, 2.6, 11.8], q: [1.8, 1.2, 4.6] },
      { t: 47.6, p: carPos(101, 22.5, 6.6), q: CAR_Q },
      { t: 53.2, p: carPos(97, 22.5, 6.4), q: CAR_Q },
      { t: 58.0, p: carPos(92, 22.5, 6.6), q: CAR_Q },
      { t: 62.8, p: carPos(87, 22.5, 6.4), q: CAR_Q },
      { t: 67.6, p: carPos(83, 22.5, 6.6), q: CAR_Q },
      { t: 69.6, p: carPos(81, 23, 6.6), q: CAR_Q },
    ];
    const FINAL_KEYS = [
      { t: 69.6, p: carPos(81, 23, 6.6), q: CAR_Q },
      { t: 72.4, p: [6.8, 5.8, 25.5], q: [2.4, 2.0, 0.2] },
      { t: 75.2, p: [9.6, 5.4, 27.5], q: [3.0, 4.3, 0] },
    ];
    const SHOTS = [
      { a: 0, b: 11.4, f(t) { // пролёт над полем → разворот к дороге → трактор
        const pos = hermiteKeys(OPEN_KEYS, t, 'p'), q = hermiteKeys(OPEN_KEYS, t, 'q');
        const tp = tractorSmooth(t).add(V(0, 0.3, 0));
        q.lerp(tp, smooth(5.0, 7.6, t));
        const fd = lerp(pos.distanceTo(markerFocus), pos.distanceTo(tp), smooth(4.0, 6.5, t));
        return { pos, target: q, fov: lerp(46, 38, smooth(5, 10, t)), focus: fd, ap: lerp(1.0, 0.75, smooth(4, 8, t)) };
      } },
      { a: 10.4, b: 15.2, f(t) { // бортовое сопровождение
        const tp = tractorSmooth(t);
        const pos = tp.clone().add(V(-2.5, 1.6, 7.4));
        return { pos, target: tp.clone().add(V(1.2, -0.1, 0)), fov: 38, focus: pos.distanceTo(tp), ap: 0.8 };
      } },
      { a: 14.2, b: 20.4, f(t) { // кран над участком
        const k = (t - 14.2) / 6.2;
        const pos = orbitPos(lerp(98, 138, k), lerp(19, 21, k), lerp(8.5, 12, smooth(0, 1, k)));
        const target = ORIGIN.clone().lerp(tractorSmooth(t), lerp(0.5, 0.15, k));
        return { pos, target, fov: 42, focus: pos.distanceTo(target), ap: 0.35 };
      } },
      { a: 19.4, b: 25.0, f(t) { // разметка и фундамент
        const k = (t - 19.4) / 5.6;
        const pos = orbitPos(lerp(138, 148, k), lerp(20.5, 15, easeOutCubic(k)), lerp(11, 4.2, smooth(0, 1, k)));
        const target = V(lerp(0, -2.5, k), lerp(0.1, 0.6, k), lerp(0, 1.5, k));
        return { pos, target, fov: 40, focus: pos.distanceTo(target), ap: 0.45 };
      } },
      { a: 24.2, b: 28.6, f(t) { // макро: кирпичи падают в угол
        const pos = hermiteKeys(MACRO_KEYS, t, 'p'), target = hermiteKeys(MACRO_KEYS, t, 'q');
        return { pos, target, fov: 34, focus: pos.distanceTo(V(-6, lerp(0.6, 1.8, (t - 24.2) / 4.4), 4.5)), ap: 1.6 };
      } },
      { a: 27.8, b: 34.4, f(t) { // облёт стен
        const k = (t - 27.8) / 6.6;
        const pos = orbitPos(lerp(130, 245, k), lerp(14.5, 17, k), lerp(2.8, 6.2, k));
        const target = V(0, lerp(1.4, 2.2, k), 0);
        return { pos, target, fov: 40, focus: pos.distanceTo(target) - 3, ap: 0.5 };
      } },
      { a: 33.6, b: 39.2, f(t) { // кровля
        const k = (t - 33.6) / 5.6;
        const pos = orbitPos(lerp(240, 372, k), lerp(17, 18.5, k), lerp(6.4, 7.6, Math.sin(k * Math.PI)));
        const target = V(0, lerp(2.6, 3.6, k), 0);
        return { pos, target, fov: 40, focus: pos.distanceTo(target) - 2, ap: 0.45 };
      } },
      { a: 38.4, b: 46.4, f(t) { // благоустройство: подъём над участком → спуск к цветам
        const pos = hermiteKeys(LAND_KEYS, t, 'p'), target = hermiteKeys(LAND_KEYS, t, 'q');
        const fk = smooth(42.6, 44.2, t);
        return { pos, target, fov: lerp(40, 36, fk), focus: pos.distanceTo(target), ap: lerp(0.35, 0.9, fk) };
      } },
      { a: 45.6, b: 70.4, f(t) { // варианты домов
        const pos = hermiteKeys(CAR_KEYS, t, 'p'), target = hermiteKeys(CAR_KEYS, t, 'q');
        const w = smooth(45.9, 47.6, t);
        return { pos, target, fov: lerp(40, 38, w), focus: lerp(pos.distanceTo(V(2, 1.5, 1)) * 0.45, pos.distanceTo(V(2, 1.8, 0.5)), w), ap: lerp(0.8, 0.3, w) };
      } },
      { a: 69.6, b: DURATION, f(t) { // финал: дом в сумерках, камера поднимается под логотип
        const k = clamp((t - 69.6) / (DURATION - 69.6)), e = 1 - Math.pow(1 - k, 2.2);
        const tt = 69.6 + e * (DURATION - 69.6);
        const pos = hermiteKeys(FINAL_KEYS, tt, 'p'), target = hermiteKeys(FINAL_KEYS, tt, 'q');
        return { pos, target, fov: lerp(38, 40, e), focus: pos.distanceTo(V(2, 1.5, 1)), ap: lerp(0.3, 0.5, e) };
      } },
    ];
    const BLEND = 0.9;
    function cameraAt(t) {
      const pos = V(), target = V(); let fov = 0, focus = 0, ap = 0, ws = 0;
      for (const s of SHOTS) {
        if (t < s.a - 1e-6 || t > s.b + 1e-6) continue;
        const w = (s.a <= 0 ? 1 : smooth(s.a, s.a + BLEND, t)) * (s.b >= DURATION ? 1 : 1 - smooth(s.b - BLEND, s.b, t)) + 1e-6;
        const c = s.f(t);
        pos.addScaledVector(c.pos, w); target.addScaledVector(c.target, w);
        fov += c.fov * w; focus += c.focus * w; ap += c.ap * w; ws += w;
      }
      return { pos: pos.multiplyScalar(1 / ws), target: target.multiplyScalar(1 / ws), fov: fov / ws, focus: focus / ws, ap: ap / ws };
    }
    function setCam(cam, c) {
      cam.position.copy(c.pos); cam.fov = c.fov; cam.lookAt(c.target);
      cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    }
    // Обложка: медленный облёт готового дома; shift сдвигает дом вправо под текст
    function heroCam(time, shift) {
      // центр композиции — дом вместе с пристроем; камера выше забора, чтобы был виден сад
      const C = V(2, 0, 0.5);
      const th = 72 + Math.sin(time * 0.045) * 13, r = 35 + Math.sin(time * 0.031) * 1.5;
      const pos = orbitPos(th, r, 5.4 + Math.sin(time * 0.06) * 0.5).add(C);
      const target = V(0, 2.5, 0).add(C);
      const fwd = target.clone().sub(pos).normalize(), right = V(-fwd.z, 0, fwd.x).normalize();
      target.addScaledVector(right, -shift);
      return { pos, target, fov: 38, focus: pos.distanceTo(V(0, 2, 0).add(C)), ap: 0.45 };
    }

    // ---------- Постобработка: смаз в движении → ГРИП → тон/виньетка/зерно ----------
    const rtScene = new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType, samples: 4, depthBuffer: true });
    rtScene.depthTexture = new T.DepthTexture(2, 2); rtScene.depthTexture.type = T.UnsignedIntType;
    const rtMB = new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType, depthBuffer: false });
    const rtAO = new T.WebGLRenderTarget(2, 2, { depthBuffer: false });
    const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new T.PlaneGeometry(2, 2);
    const fsVert = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
    const depthFn = `uniform float uNear,uFar; float viewDist(float d){ return -(uNear*uFar)/((uFar-uNear)*d - uFar); }`;
    // Контактные тени (SSAO): затемнение в углах, под карнизом, у основания стен и травы
    const aoMat = new T.ShaderMaterial({
      uniforms: { tDepth: { value: null }, uProj: { value: new T.Matrix4() }, uInvProj: { value: new T.Matrix4() }, uRes: { value: new T.Vector2(2, 2) }, uRadius: { value: 0.9 } },
      vertexShader: fsVert, depthTest: false, depthWrite: false, extensions: { derivatives: true }, // dFdx/dFdy в WebGL1
      fragmentShader: `uniform sampler2D tDepth; uniform mat4 uProj,uInvProj; uniform vec2 uRes; uniform float uRadius; varying vec2 vUv;
        vec3 vpos(vec2 uv){ float d=texture2D(tDepth,uv).x; vec4 p=uInvProj*vec4(uv*2.-1., d*2.-1., 1.); return p.xyz/p.w; }
        float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          float d0=texture2D(tDepth,vUv).x;
          if(d0>0.99995){ gl_FragColor=vec4(1.); return; }
          vec3 P=vpos(vUv);
          vec3 cr=cross(dFdx(P), dFdy(P));
          if(dot(cr,cr) < 1e-14){ gl_FragColor=vec4(1.); return; }
          vec3 N=normalize(cr);
          float ssR = clamp(uRadius*uProj[1][1]*uRes.y*0.5/(-P.z), 2., 60.);
          float rnd = hash(gl_FragCoord.xy)*6.2831, occ=0.;
          for(int i=0;i<12;i++){
            float fi=float(i); float a=rnd+fi*2.39996; float r=ssR*(fi+0.5)/12.;
            vec3 Q=vpos(vUv+vec2(cos(a),sin(a))*r/uRes); vec3 v=Q-P; float vv=dot(v,v);
            occ += max(0., dot(v, N)*inversesqrt(vv+1e-4) - 0.12) * clamp(1.-vv/(uRadius*uRadius*4.), 0., 1.);
          }
          float ao = clamp(1. - occ/12.*1.9, 0., 1.);
          if(!(ao >= 0. && ao <= 1.)) ao = 1.;
          gl_FragColor=vec4(ao, ao, ao, 1.);
        }`,
    });
    const mbMat = new T.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, tAO: { value: null }, uAORes: { value: new T.Vector2(2, 2) }, uInvVP: { value: new T.Matrix4() }, uPrevVP: { value: new T.Matrix4() }, uNear: { value: camera.near }, uFar: { value: camera.far }, uFocus: { value: 10 }, uShutter: { value: 0.5 } },
      vertexShader: fsVert, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tColor,tDepth,tAO; uniform vec2 uAORes; uniform mat4 uInvVP,uPrevVP; uniform float uFocus,uShutter; varying vec2 vUv; ${depthFn}
        void main(){
          float d = texture2D(tDepth,vUv).x;
          vec4 wp = uInvVP*vec4(vUv*2.-1., d*2.-1., 1.); wp/=wp.w;
          vec4 pp = uPrevVP*wp; vec2 puv = pp.xy/pp.w*0.5+0.5;
          vec2 vel = (vUv-puv)*uShutter;
          float w = clamp(abs(viewDist(d)-uFocus)/(uFocus*0.5),0.,1.); // объект в фокусе остаётся резким
          vel *= w; float l=length(vel); if(l>0.035) vel*=0.035/l;
          vec3 c=vec3(0.); for(int i=0;i<12;i++){ c+=texture2D(tColor, vUv+vel*(float(i)/11.-0.5)).rgb; }
          vec2 at = 1./uAORes; float ao = 0.;
          ao += texture2D(tAO,vUv).r*2.; ao += texture2D(tAO,vUv+vec2(at.x,0.)).r; ao += texture2D(tAO,vUv-vec2(at.x,0.)).r;
          ao += texture2D(tAO,vUv+vec2(0.,at.y)).r; ao += texture2D(tAO,vUv-vec2(0.,at.y)).r; ao/=6.;
          if(!(ao >= 0. && ao <= 1.)) ao = 1.;
          gl_FragColor=vec4(c/12.*mix(1., ao, 0.85),1.);
        }`,
    });
    const finalMat = new T.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uNear: { value: camera.near }, uFar: { value: camera.far }, uFocus: { value: 10 }, uAperture: { value: 0.5 }, uRes: { value: new T.Vector2(2, 2) }, uExposure: { value: 1 }, uTime: { value: 0 }, uMaxBlur: { value: 12 }, uStep: { value: exportMode ? 1.2 : 2.2 } },
      vertexShader: fsVert, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tColor,tDepth; uniform float uFocus,uAperture,uExposure,uTime,uMaxBlur,uStep; uniform vec2 uRes; varying vec2 vUv; ${depthFn}
        float coc(float dist){ return clamp(uAperture*abs(dist-uFocus)/max(dist,0.1)*uMaxBlur*1.6, 0., uMaxBlur); }
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.); }
        float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec2 texel = 1./uRes;
          float cd = viewDist(texture2D(tDepth,vUv).x);
          float cs = coc(cd);
          vec3 col = texture2D(tColor,vUv).rgb; float tot=1.;
          float radius = 0.6; float ang = 0.;
          for(int i=0;i<96;i++){
            if(radius >= uMaxBlur) break;
            vec2 tc = vUv + vec2(cos(ang),sin(ang))*texel*radius;
            vec3 sc = texture2D(tColor,tc).rgb;
            float sd = viewDist(texture2D(tDepth,tc).x);
            float ss = coc(sd);
            if(sd > cd) ss = clamp(ss, 0., cs*2.);
            float m = smoothstep(radius-0.5, radius+0.5, ss);
            col += mix(col/tot, sc, m); tot += 1.;
            radius += uStep/radius; ang += 2.39996323;
          }
          col /= tot;
          col = aces(col*uExposure);
          col = pow(col, vec3(1./2.2));
          float lum = dot(col, vec3(0.2126,0.7152,0.0722));
          col = mix(vec3(lum), col, 0.86);
          col = mix(col, col*col*(3.-2.*col), 0.22);
          col += vec3(0.010,0.004,-0.008)*lum - vec3(0.004,0.0,-0.007)*(1.-lum);
          vec2 q = vUv-0.5; col *= 1. - dot(q,q)*0.55;
          col += (hash(vUv*uRes + fract(uTime*7.31)*100.)-0.5)*0.018;
          gl_FragColor = vec4(col,1.);
        }`,
    });
    const mbScene = new T.Scene(), finalScene = new T.Scene(), aoScene = new T.Scene();
    { const q = new T.Mesh(quadGeo, aoMat); q.frustumCulled = false; aoScene.add(q); }
    const mbQuad = new T.Mesh(quadGeo, mbMat), finalQuad = new T.Mesh(quadGeo, finalMat);
    mbQuad.frustumCulled = finalQuad.frustumCulled = false;
    mbScene.add(mbQuad); finalScene.add(finalQuad);

    function resize(w, h, dpr) {
      const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
      renderer.setPixelRatio(1); renderer.setSize(W, H, false);
      rtScene.setSize(W, H); rtMB.setSize(W, H);
      const aw = Math.max(2, W >> 1), ah = Math.max(2, H >> 1); rtAO.setSize(aw, ah);
      aoMat.uniforms.uRes.value.set(aw, ah); mbMat.uniforms.uAORes.value.set(aw, ah);
      camera.aspect = prevCam.aspect = W / H;
      finalMat.uniforms.uRes.value.set(W, H);
      finalMat.uniforms.uMaxBlur.value = 13 * H / 1080;
      dustMat.uniforms.uPx.value = smokeMat.uniforms.uPx.value = H * 0.9;
    }

    const _vp = new T.Matrix4();
    function draw(c, cPrev, t) {
      setCam(camera, c); setCam(prevCam, cPrev);
      renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
      _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      mbMat.uniforms.uInvVP.value.copy(_vp).invert();
      mbMat.uniforms.uPrevVP.value.multiplyMatrices(prevCam.projectionMatrix, prevCam.matrixWorldInverse);
      aoMat.uniforms.tDepth.value = rtScene.depthTexture;
      aoMat.uniforms.uProj.value.copy(camera.projectionMatrix); aoMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      renderer.setRenderTarget(rtAO); renderer.render(aoScene, quadCam);
      mbMat.uniforms.tAO.value = rtAO.texture;
      mbMat.uniforms.tColor.value = rtScene.texture; mbMat.uniforms.tDepth.value = rtScene.depthTexture;
      mbMat.uniforms.uFocus.value = c.focus;
      renderer.setRenderTarget(rtMB); renderer.render(mbScene, quadCam);
      const fu = finalMat.uniforms;
      fu.tColor.value = rtMB.texture; fu.tDepth.value = rtScene.depthTexture;
      fu.uFocus.value = c.focus; fu.uAperture.value = c.ap; fu.uExposure.value = post.exposure; fu.uTime.value = t;
      renderer.setRenderTarget(null); renderer.render(finalScene, quadCam);
    }

    const FRAME = 1 / 60;
    function renderAt(t) {
      t = clamp(t, 0, DURATION);
      polesGroup.visible = true;
      applyWorld(t);
      draw(cameraAt(t), cameraAt(Math.max(0, t - FRAME)), t);
    }
    function renderHero(time, shift = 0) {
      polesGroup.visible = false; // на обложке столб перерезал бы заголовок
      applyWorld(DURATION, 69.0);
      envU.uTime.value = DURATION + time; // трава продолжает колыхаться
      draw(heroCam(time, shift), heroCam(time - FRAME, shift), time);
    }
    function dispose() { renderer.dispose(); }

    return { renderer, renderAt, renderHero, resize, dispose, stats: { bricks: NB, pathLen } };
  }

  window.Komfort = { create, DURATION, TL, CHAPTERS, BEAT, BAR, VARS };
})();
