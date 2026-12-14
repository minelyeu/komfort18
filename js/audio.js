/* Комфорт 18 — саундтрек и звуковой дизайн, синтезируются Web Audio API в OfflineAudioContext.
 * Одна и та же функция даёт звук для сайта (AudioBuffer) и WAV для экспорта MP4.
 * Темп 100 BPM: доля 0.6 с, такт 2.4 с — те же метки, что и в таймлайне сцены. */
(function () {
  'use strict';
  const BEAT = 0.6, BAR = 2.4, DUR = 75.2;
  const LAND = 16, VARB = 19, FIN = 29; // такты благоустройства (38.4), вариантов домов (45.6) и финала (69.6)
  const CLICKS = [48.0, 52.8, 57.6, 62.4, 67.2]; // клики курсора по карточкам (js/scene.js → VARS.clicks)
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Гармония по тактам (0..20): Dmaj9 Dmaj9 Bm7 Gmaj7 | D A Bm G | Em7 A | D A/C# Bm G | Em7 A | G Em A (сад) | D D
  const CH = {
    D: [50, 57, 64, 66, 69], Bm: [47, 57, 62, 66], G: [43, 59, 62, 66], A: [45, 57, 61, 64],
    Em: [40, 55, 59, 62], Ac: [49, 57, 61, 64],
  };
  const PROG = ['D', 'D', 'Bm', 'G', 'D', 'A', 'Bm', 'G', 'Em', 'A', 'D', 'Ac', 'Bm', 'G', 'Em', 'A', 'G', 'Em', 'A',
    'G', 'D', 'A', 'Bm', 'G', 'D', 'Em', 'A', 'G', 'A', // варианты домов
    'D', 'D'];

  async function render(sampleRate = 44100) {
    const ctx = new OfflineAudioContext(2, Math.ceil(DUR * sampleRate), sampleRate);
    const R = rng(1818);

    // --- шина: музыка и эффекты → компрессор → выход; реверб на посыле ---
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2; comp.knee.value = 8;
    const master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(ctx.destination);
    master.gain.setValueAtTime(0.9, DUR - 0.6); master.gain.linearRampToValueAtTime(0, DUR - 0.02);
    const verb = ctx.createConvolver();
    {
      const len = Math.floor(2.8 * sampleRate), ir = ctx.createBuffer(2, len, sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      verb.buffer = ir;
    }
    const verbIn = ctx.createGain(); verbIn.gain.value = 0.35; verbIn.connect(verb); verb.connect(master);
    const music = ctx.createGain(); music.gain.value = 0.8; music.connect(master);
    const sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);

    const noise = ctx.createBuffer(1, 2 * sampleRate, sampleRate);
    { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; }
    const noiseSrc = (t, dur) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(t, R() * 1.0); s.stop(t + dur); return s; };
    const env = (g, t, a, peak, dec, end = 0.0001) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + dec); };
    const pan = (node, p) => { const pn = ctx.createStereoPanner(); pn.pan.value = p; node.connect(pn); return pn; };

    // ===================== МУЗЫКА =====================
    function pad(notes, t, dur, vel) {
      for (const m of notes) for (const det of [-7, 7]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det + (R() - 0.5) * 4;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700 + vel * 900; f.Q.value = 0.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.018 * vel, t + 0.9);
        g.gain.setValueAtTime(0.018 * vel, t + dur - 0.2); g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.0);
        o.connect(f); f.connect(g); const p = pan(g, det < 0 ? -0.35 : 0.35); p.connect(music); p.connect(verbIn);
        o.start(t); o.stop(t + dur + 1.1);
      }
    }
    function pluck(m, t, vel, panv = 0) {
      const f0 = mtof(m);
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f0;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f0 * 2;
      const g = ctx.createGain(), g2 = ctx.createGain(); g2.gain.value = 0.3;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(900, t + 0.5);
      env(g, t, 0.004, 0.11 * vel, 0.9);
      o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
      const p = pan(g, panv); p.connect(music); p.connect(verbIn);
      o.start(t); o2.start(t); o.stop(t + 1.0); o2.stop(t + 1.0);
    }
    function bell(m, t, vel) {
      const f0 = mtof(m);
      [[1, 1, 2.2], [2.0, 0.45, 1.4], [2.76, 0.3, 0.9], [5.4, 0.12, 0.5]].forEach(([r, a, d]) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f0 * r;
        const g = ctx.createGain(); env(g, t, 0.003, 0.09 * vel * a, d);
        o.connect(g); g.connect(music); g.connect(verbIn); o.start(t); o.stop(t + d + 0.1);
      });
    }
    function bass(m, t, dur, vel) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m);
      const s = ctx.createOscillator(); s.type = 'sine'; s.frequency.value = mtof(m - 12);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * vel, t + 0.02);
      g.gain.setValueAtTime(0.16 * vel, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(lp); s.connect(lp); lp.connect(g); g.connect(music);
      o.start(t); s.start(t); o.stop(t + dur + 0.05); s.stop(t + dur + 0.05);
    }
    function kick(t, vel) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
      const g = ctx.createGain(); env(g, t, 0.002, 0.55 * vel, 0.38);
      o.connect(g); g.connect(music); o.start(t); o.stop(t + 0.45);
    }
    function hat(t, vel) {
      const s = noiseSrc(t, 0.08); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7500;
      const g = ctx.createGain(); env(g, t, 0.001, 0.07 * vel, 0.05);
      s.connect(hp); hp.connect(g); pan(g, 0.25).connect(music);
    }
    function clap(t, vel) {
      for (let k = 0; k < 3; k++) {
        const tt = t + k * 0.011, s = noiseSrc(tt, 0.25);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.9;
        const g = ctx.createGain(); env(g, tt, 0.001, 0.12 * vel, k === 2 ? 0.18 : 0.02);
        s.connect(bp); bp.connect(g); g.connect(music); g.connect(verbIn);
      }
    }
    function whoosh(t0, t1, vel) {
      const s = noiseSrc(t0, t1 - t0 + 0.1);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(250, t0); bp.frequency.exponentialRampToValueAtTime(5000, t1);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.14 * vel, t1 - 0.02); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.04);
      s.connect(bp); bp.connect(g); g.connect(music); g.connect(verbIn);
    }

    for (let b = 0; b < PROG.length; b++) {
      const t = b * BAR, ch = CH[PROG[b]];
      const last = b >= FIN, garden = b >= LAND && b < FIN;
      // пэд: держим два такта финала
      if (b < FIN) pad(ch, t, BAR, b < 2 ? 0.6 : b < 8 ? 0.8 : b < 10 ? 0.7 : garden ? 0.85 : 1.0);
      else if (b === FIN) pad(ch.concat([74, 78]), t, DUR - t - 1.2, 1.0);
      // бас
      if (b >= 4 && b < FIN && !(b === 8)) { bass(ch[0] - 12 + (ch[0] < 45 ? 12 : 0), t, BEAT * 1.6, 1); bass(ch[0] - 12 + (ch[0] < 45 ? 12 : 0), t + BEAT * 2.5, BEAT * 1.4, 0.8); }
      if (b === FIN) bass(38, t, 4.5, 1.1);
      // арпеджио: с 2-го такта восьмыми; на фундаменте (8–9) — четвертями; в финале замедляется
      if (b >= 1 && !last) {
        const tones = ch.slice(1).map((m) => m + 12);
        const patt = [0, 1, 2, 3, 2, 1, 2, 3];
        const step = (b === 1 || b === 8 || b === 9) ? 2 : 1;
        for (let i = 0; i < 8; i += step) {
          const m = tones[patt[i] % tones.length];
          pluck(m, t + i * BEAT / 2, (i % 2 ? 0.65 : 1) * (b === 1 ? 0.5 : 0.85), (i % 2 ? 0.3 : -0.3));
        }
      }
      if (b === FIN) [0, 1, 2, 3, 4, 5].forEach((i) => pluck([81, 78, 76, 74, 69, 66][i], t + 0.3 + i * BEAT, 0.8 - i * 0.08, (i % 2 ? 0.3 : -0.3)));
      // ударные
      if (b >= 4 && b < LAND && b !== 8) for (let k = 0; k < 4; k++) kick(t + k * BEAT, k === 0 ? 1 : 0.8);
      if (b === 9) { kick(t, 0.8); kick(t + 2 * BEAT, 0.8); }
      if (b >= 10 && b < FIN) for (let k = 0; k < 4; k++) hat(t + k * BEAT + BEAT / 2, 1);
      if (b >= 12 && b < LAND) { clap(t + BEAT, 0.9); clap(t + 3 * BEAT, 0.9); }
      if (garden) { // сад: грув легче — бочка на 1 и 3, хлопок на 3, шейкер шестнадцатыми
        kick(t, 0.9); kick(t + 2 * BEAT, 0.75); clap(t + 2 * BEAT, 0.6);
        for (let k = 0; k < 16; k++) hat(t + k * BEAT / 4, k % 4 === 2 ? 0.7 : 0.3);
      }
    }
    // акценты на смене глав (совпадают с монтажом: 4.8, 9.6, 19.2, 24.0, 33.6, 38.4, 45.6, 69.6)
    [[4.8, 81], [9.6, 81], [19.2, 83], [24.0, 86], [33.6, 83], [38.4, 86], [45.6, 83], [69.6, 86]].forEach(([t, m]) => bell(m, t, t === 69.6 ? 1.3 : 0.8));
    whoosh(8.4, 9.6, 0.8); whoosh(22.8, 24.0, 0.9); whoosh(36.6, 38.4, 1.0); whoosh(44.4, 45.6, 0.8); whoosh(45.9, 46.8, 0.5); whoosh(68.4, 69.6, 1.1);
    { // финальный «всплеск» тарелки на 69.6
      const s = noiseSrc(69.6, 3); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4500;
      const g = ctx.createGain(); env(g, 69.6, 0.005, 0.09, 2.6); s.connect(hp); hp.connect(g); g.connect(music); g.connect(verbIn);
      kick(69.6, 1.2);
    }

    // ===================== ЗВУКОВОЙ ДИЗАЙН =====================
    { // ветер
      const s = noiseSrc(0, DUR); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.05, 0); g.gain.linearRampToValueAtTime(0.11, 2.5); g.gain.linearRampToValueAtTime(0.04, 6); g.gain.setValueAtTime(0.04, 67); g.gain.linearRampToValueAtTime(0.07, 72);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.23; const lg = ctx.createGain(); lg.gain.value = 0.025; lfo.connect(lg); lg.connect(g.gain); lfo.start(0); lfo.stop(DUR);
      s.connect(lp); lp.connect(g); g.connect(sfx);
    }
    // птицы на рассвете
    [0.5, 0.75, 1.9, 2.15, 3.3, 4.1, 4.3, 6.2].forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const tt = t + k * 0.09, o = ctx.createOscillator(); o.type = 'sine';
        const f = 2800 + (i % 3) * 600 + R() * 300;
        o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 1.45, tt + 0.05);
        const g = ctx.createGain(); env(g, tt, 0.005, 0.03, 0.06);
        o.connect(g); pan(g, i % 2 ? 0.6 : -0.5).connect(sfx); o.start(tt); o.stop(tt + 0.09);
      }
    });
    { // дизель: громкость по удалённости трактора от камеры, обороты — по нагрузке
      const lvl = [[4.0, 0.0001], [6.0, 0.03], [8.6, 0.09], [10.2, 0.16], [14.5, 0.13], [16.5, 0.09], [19.2, 0.1], [21.5, 0.06], [24.6, 0.0001]];
      const pitch = [[4.0, 34], [9.4, 36], [10.0, 42], [12.6, 44], [15.0, 41], [18.8, 44], [19.4, 38], [21, 42], [24.6, 40]];
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0);
      lvl.forEach(([t, v]) => g.gain.exponentialRampToValueAtTime(v, t));
      const am = ctx.createGain(); am.gain.value = 0.65;
      const chug = ctx.createOscillator(); chug.type = 'sine'; chug.frequency.value = 11; const cg = ctx.createGain(); cg.gain.value = 0.35;
      chug.connect(cg); cg.connect(am.gain); chug.start(4); chug.stop(24.7);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 360; lp.Q.value = 1.4;
      [['sawtooth', 1, 1], ['square', 2, 0.4], ['sawtooth', 3.02, 0.25]].forEach(([type, mul, a]) => {
        const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(pitch[0][1] * mul, 0);
        pitch.forEach(([t, f]) => o.frequency.linearRampToValueAtTime(f * mul, t));
        const og = ctx.createGain(); og.gain.value = a; o.connect(og); og.connect(lp); o.start(4); o.stop(24.7);
      });
      lp.connect(am); am.connect(g); g.connect(sfx);
      // лязг гусениц
      const s = noiseSrc(4, 20.7); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 2.2;
      const tg = ctx.createGain(); tg.gain.setValueAtTime(0.0001, 0); lvl.forEach(([t, v]) => tg.gain.exponentialRampToValueAtTime(v * 0.55, t));
      const tam = ctx.createGain(); tam.gain.value = 0.5; const sq = ctx.createOscillator(); sq.type = 'square'; sq.frequency.value = 7.5;
      const sg = ctx.createGain(); sg.gain.value = 0.5; sq.connect(sg); sg.connect(tam.gain); sq.start(4); sq.stop(24.7);
      s.connect(bp); bp.connect(tam); tam.connect(tg); pan(tg, -0.1).connect(sfx);
    }
    { // отвал скребёт грунт, пока опущен (9.6–19.2)
      const s = noiseSrc(9.3, 10.5); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 230; bp.Q.value = 0.9;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.setValueAtTime(0.0001, 9.3); g.gain.exponentialRampToValueAtTime(0.2, 9.9); g.gain.setValueAtTime(0.2, 18.8); g.gain.exponentialRampToValueAtTime(0.0001, 19.6);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.7; const lg = ctx.createGain(); lg.gain.value = 0.07; lfo.connect(lg); lg.connect(g.gain); lfo.start(9.3); lfo.stop(19.7);
      s.connect(bp); bp.connect(g); g.connect(sfx);
    }
    function knock(t, f, vel) { // дерево: колышки
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.08);
      const g = ctx.createGain(); env(g, t, 0.001, 0.22 * vel, 0.1); o.connect(g); g.connect(sfx); g.connect(verbIn); o.start(t); o.stop(t + 0.15);
      const s = noiseSrc(t, 0.05); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 2;
      const g2 = ctx.createGain(); env(g2, t, 0.001, 0.1 * vel, 0.03); s.connect(bp); bp.connect(g2); g2.connect(sfx);
    }
    [19.5, 19.8, 20.1, 20.4].forEach((t, i) => knock(t, 520 + i * 40, 1));
    [20.4, 20.55, 20.7, 20.85].forEach((t) => { // натяжение шнура
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.12);
      const g = ctx.createGain(); env(g, t, 0.003, 0.03, 0.12); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.2);
    });
    function thud(t, f, vel, dec = 0.35) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + dec);
      const g = ctx.createGain(); env(g, t, 0.003, 0.4 * vel, dec); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dec + 0.05);
      const s = noiseSrc(t, 0.2); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      const g2 = ctx.createGain(); env(g2, t, 0.002, 0.18 * vel, 0.15); s.connect(lp); lp.connect(g2); g2.connect(sfx); g2.connect(verbIn);
    }
    { // бетон: нарастающий гул подъёма ленты + удар при посадке
      const s = noiseSrc(21.6, 1.5); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(200, 21.6); lp.frequency.exponentialRampToValueAtTime(900, 22.7);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.setValueAtTime(0.0001, 21.6); g.gain.exponentialRampToValueAtTime(0.22, 22.6); g.gain.exponentialRampToValueAtTime(0.0001, 22.95);
      s.connect(lp); lp.connect(g); g.connect(sfx);
      thud(22.8, 95, 1.1); thud(23.4, 80, 0.7);
    }
    // кирпичи: «клац» на каждую восьмую, пока растут стены
    for (let t = TL_WALL0; t < TL_WALL1; t += BEAT / 2) {
      const tt = t + 0.01, s = noiseSrc(tt, 0.06);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2000 + R() * 900; bp.Q.value = 3;
      const g = ctx.createGain(); env(g, tt, 0.001, 0.09 + R() * 0.05, 0.045);
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 700 + R() * 250;
      const og = ctx.createGain(); env(og, tt, 0.001, 0.05, 0.05);
      s.connect(bp); bp.connect(g); o.connect(og);
      const p = pan(g, (R() - 0.5) * 0.8); p.connect(sfx); og.connect(sfx); o.start(tt); o.stop(tt + 0.08);
    }
    // кровля: мауэрлат, стропила, листы на каждую восьмую, конёк
    thud(33.6, 120, 0.8, 0.25);
    for (let k = 0; k < 10; k++) {
      const t = 33.9 + k * 0.3;
      [1, 2.31, 3.9].forEach((r, i) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = (300 + k * 6) * r;
        const g = ctx.createGain(); env(g, t + 0.06, 0.002, [0.1, 0.05, 0.025][i], [0.22, 0.14, 0.08][i]);
        o.connect(g); g.connect(sfx); g.connect(verbIn); o.start(t + 0.06); o.stop(t + 0.4);
      });
    }
    thud(37.2, 150, 0.9, 0.3);
    // ===== благоустройство =====
    function tick(t, f, vel, q = 4, d = 0.03) { // короткий щелчок: плитка, планки, фонари
      const s = noiseSrc(t, d + 0.02); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const g = ctx.createGain(); env(g, t, 0.001, vel, d); s.connect(bp); bp.connect(g); pan(g, (R() - 0.5) * 0.9).connect(sfx);
    }
    function clank(t, f, vel) { // металл: столб забора
      [1, 2.76, 5.4].forEach((r, i) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
        const g = ctx.createGain(); env(g, t, 0.001, vel * [0.09, 0.05, 0.02][i], [0.25, 0.12, 0.06][i]);
        const p = pan(g, (R() - 0.5) * 0.8); p.connect(sfx); p.connect(verbIn); o.start(t); o.stop(t + 0.3);
      });
      tick(t, 1800, vel * 0.08, 2, 0.02);
    }
    for (let j = 0; j < 8; j++) tick(38.9 + j * 0.085, 1300 + R() * 300, 0.09, 3, 0.04); // плитка подъезда
    for (let k = 0; k < 8; k++) clank(39.6 + k * BEAT / 4 * 0.75 + 0.02, 520 + (k % 2) * 40, 1 - k * 0.06); // столбы
    for (let t = 39.8; t < 41.75; t += BEAT / 8) tick(t + R() * 0.02, 3200 + R() * 1400, 0.035 + 0.02 * Math.sin((t - 39.8) * 1.6), 5, 0.02); // планки волной
    { // шелест посадок
      const s = noiseSrc(41.3, 1.4); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.7;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 41.3); g.gain.exponentialRampToValueAtTime(0.06, 41.6); g.gain.exponentialRampToValueAtTime(0.0001, 42.6);
      s.connect(bp); bp.connect(g); pan(g, 0.2).connect(sfx);
      [41.4, 41.7, 42.0].forEach((t, i) => thud(t, 180 - i * 15, 0.35, 0.12));
    }
    // цветы распускаются: восходящие переливы в D-пентатонике
    [74, 76, 78, 81, 83, 86, 88, 90, 93, 95, 98].forEach((m, i) => bell(m, 42.0 + i * BEAT / 4, 0.22 + i * 0.012));
    for (let i = 0; i < 7; i++) tick(43.8 + i * 0.11, 900, 0.05, 6, 0.025); // фонарики встают
    // окна и фонари загораются
    for (let i = 0; i < 9; i++) bell(93 + [0, 2, 4, 7, 9, 7, 4, 2, 0][i], 45.6 + i * 0.15, 0.24); // окна загораются
    for (let i = 0; i < 7; i++) bell(105 - (i % 3) * 2, 46.1 + i * 0.12, 0.1);                      // фонари
    // варианты домов: щелчок курсора → старый дом складывается → новый поднимается, крыша ложится
    function sweep(t0, t1, f0, f1, vel) {
      const s = noiseSrc(t0, t1 - t0 + 0.1), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(f0, t0); bp.frequency.exponentialRampToValueAtTime(f1, t1);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.1 * vel, (t0 + t1) / 2); g.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.05);
      s.connect(bp); bp.connect(g); g.connect(sfx); g.connect(verbIn);
    }
    CLICKS.forEach((c, j) => {
      tick(c, 2400, 0.16, 3, 0.012); tick(c + 0.055, 1500, 0.1, 3, 0.012); // нажатие и отпускание
      sweep(c + 0.02, c + 0.42, 1800, 260, 0.7);                          // прежний дом уходит
      sweep(c + 0.3, c + 1.0, 220, 2400, 0.8);                            // новый поднимается
      thud(c + 1.33, 140, 0.55, 0.3); tick(c + 1.34, 700, 0.08, 5, 0.03);  // крыша ложится
      [81, 86, 90, 93].forEach((m, i) => bell(m + (j % 2 ? 2 : 0), c + 1.5 + i * 0.09, 0.2));
    });

    const buf = await ctx.startRendering();
    // нормализация пика к −1 dBFS
    let peak = 0; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); }
    const gain = peak > 0 ? 0.89 / peak : 1;
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= gain; }
    return buf;
  }
  const TL_WALL0 = 24.0, TL_WALL1 = 33.0;

  function toWav(buf) { // 16-bit PCM
    const nc = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate;
    const out = new DataView(new ArrayBuffer(44 + len * nc * 2));
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); out.setUint32(4, 36 + len * nc * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, nc, true); out.setUint32(24, sr, true);
    out.setUint32(28, sr * nc * 2, true); out.setUint16(32, nc * 2, true); out.setUint16(34, 16, true); ws(36, 'data'); out.setUint32(40, len * nc * 2, true);
    const ch = []; for (let c = 0; c < nc; c++) ch.push(buf.getChannelData(c));
    let o = 44;
    for (let i = 0; i < len; i++) for (let c = 0; c < nc; c++) { const v = Math.max(-1, Math.min(1, ch[c][i])); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
    return out.buffer;
  }

  window.KomfortAudio = { render, toWav, DURATION: DUR };
})();
