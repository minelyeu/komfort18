/* Комфорт 18 — сайт: шапка, появление блоков, обложка с 3D-домом и плеер «Как мы строим дома». */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const easeOut = (k) => 1 - Math.pow(1 - clamp(k), 3);
  const easeIn = (k) => Math.pow(clamp(k), 2);
  const easeBack = (k) => { k = clamp(k); const c1 = 1.7, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } },
  };
  const params = new URLSearchParams(location.search);
  const EXPORT = params.get('export') === '1';
  if (params.get('prerender') === '1') return; // tools/render.mjs --dump: сохраняем только разметку из render.js
  const RN = window.KomfortRender;
  const PREVIEW = RN.PREVIEW; // предпросмотр в редакторе: без WebGL, только вёрстка
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const K = window.KomfortTimeline; // таймлайн; сам 3D-движок (window.Komfort) подгружается позже
  const DUR = K.DURATION;

  const splitChars = RN.splitChars;
  const content = () => RN.content || {};

  // ---------- появление при прокрутке (разделы пересобираются из контента — наблюдаем заново) ----------
  const io = 'IntersectionObserver' in window && !reduceMotion && !PREVIEW
    ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.18, rootMargin: '0px 0px -40px 0px' })
    : null;
  function observeReveals() { $$('.reveal:not(.in)').forEach((el) => (io ? io.observe(el) : el.classList.add('in'))); }
  observeReveals();
  document.addEventListener('komfort:rendered', observeReveals);
  window.KomfortApp = true; // для страховки в <head>: появление блоков работает, класс js можно оставить

  // ---------- шапка ----------
  const nav = $('#nav'), burger = $('#burger'), links = $('#nav-links');
  let lastY = 0;
  addEventListener('scroll', () => {
    const y = scrollY;
    nav.classList.toggle('solid', y > 40);
    nav.classList.toggle('hide', y > 400 && y > lastY && !links.classList.contains('open'));
    lastY = y;
  }, { passive: true });
  const setMenu = (open) => { links.classList.toggle('open', open); burger.setAttribute('aria-expanded', String(open)); };
  burger.addEventListener('click', () => setMenu(!links.classList.contains('open')));
  links.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });

  // ---------- форма заявки (делегирование: форма пересоздаётся при смене контента) ----------
  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('#lead-form'); if (!form) return;
    e.preventDefault();
    const note = form.querySelector('.form-note');
    const name = form.elements.name, phone = form.elements.phone, consent = form.elements.consent;
    const okName = name.value.trim().length >= 2, okPhone = (phone.value.match(/\d/g) || []).length >= 6;
    name.setAttribute('aria-invalid', String(!okName)); phone.setAttribute('aria-invalid', String(!okPhone));
    note.className = 'form-note';
    if (!okName || !okPhone) { note.classList.add('err'); note.textContent = !okName ? 'Укажите, как к вам обращаться.' : 'Проверьте номер телефона.'; (okName ? phone : name).focus(); return; }
    if (consent && !consent.checked) { note.classList.add('err'); note.textContent = 'Подтвердите согласие на обработку персональных данных.'; consent.focus(); return; }
    const endpoint = form.dataset.endpoint;
    if (!endpoint) { note.classList.add('err'); note.textContent = 'Отправка заявок пока не подключена — напишите нам в группу ВКонтакте или позвоните.'; return; }
    const btn = form.querySelector('button'); btn.disabled = true;
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.value.trim(), phone: phone.value.trim(), msg: form.elements.msg.value.trim() }) });
      if (!res.ok) throw new Error(res.status);
      form.reset(); note.classList.add('ok'); note.textContent = 'Спасибо! Мы свяжемся с вами в ближайшее время.';
    } catch {
      note.classList.add('err'); note.textContent = 'Не удалось отправить. Попробуйте ещё раз или позвоните нам.';
    } finally { btn.disabled = false; }
  });

  // ======================================================================
  // 3D-сцена: один WebGL-контекст, канвас переезжает между обложкой и плеером
  const canvas = $('#scene-canvas'), heroStage = $('#hero-stage');
  const film = $('#film'), filmStage = $('#film-stage');
  // Сцена строится ~1 с (рельеф, трава, шейдеры) — на сайте откладываем это до конца анимации заголовка
  let scene = null, sceneTried = false;
  // three.min.js (650 КБ) + scene.js + audio.js не задерживают текст страницы: грузим их после отрисовки
  let enginePromise = null;
  function loadEngine() {
    if (enginePromise) return enginePromise;
    const load = (src) => new Promise((ok, fail) => {
      const el = document.createElement('script'); el.src = src; el.async = false;
      el.onload = ok; el.onerror = () => fail(new Error('не загрузился ' + src));
      document.head.appendChild(el);
    });
    enginePromise = (window.Komfort ? Promise.resolve() : load('vendor/three.min.js').then(() => load('js/scene.js')))
      .then(() => (!EXPORT || window.KomfortAudio ? 0 : load('js/audio.js'))); // звук нужен только для записи старого 3D-ролика
    enginePromise.catch(() => { enginePromise = null; }); // при сбое сети можно попробовать ещё раз
    return enginePromise;
  }
  function initScene() {
    if (PREVIEW || !window.Komfort) return null;
    if (sceneTried) return scene; sceneTried = true;
    try { scene = window.Komfort.create(canvas, { exportMode: EXPORT }); }
    catch (err) { console.warn('WebGL недоступен', err); }
    if (scene && !EXPORT) setupHero();
    return scene;
  }

  const maxDpr = EXPORT ? 1 : Math.min(devicePixelRatio || 1, 1.5);
  let dpr = maxDpr;
  function fit() {
    if (!scene) return;
    const host = canvas.parentElement;
    const w = EXPORT ? 1920 : host.clientWidth, h = EXPORT ? 1080 : host.clientHeight;
    if (w && h) scene.resize(w, h, dpr);
  }
  addEventListener('resize', () => { fit(); if (!filmOpen && !heroRunning && scene) drawHeroOnce(); });

  // ---------- обложка ----------
  let heroRunning = false, heroVisible = true, filmOpen = false, heroArmed = false;
  let frameEMA = 16, slowFrames = 0, lastFrame = 0, heroRaf = 0;
  const heroShift = () => (innerWidth > 760 ? 7.5 : 0);
  function drawHeroOnce(time = 0) { scene.renderHero(time, heroShift()); }
  function heroLoop(now) {
    if (!heroRunning) return;
    scene.renderHero(now / 1000, heroShift());
    adapt(now);
    heroRaf = requestAnimationFrame(heroLoop);
  }
  // Адаптивное качество: по реальному интервалу между кадрами (учитывает и время GPU)
  function adapt(now) {
    if (lastFrame) {
      frameEMA = frameEMA * 0.9 + Math.min(200, now - lastFrame) * 0.1;
      slowFrames = frameEMA > 34 ? slowFrames + 1 : 0;
      if (slowFrames > 20 && dpr > 0.5) { dpr = Math.max(0.5, dpr * 0.8); slowFrames = 0; frameEMA = 16; fit(); }
    }
    lastFrame = now;
  }
  function updateHeroLoop() {
    const should = !!scene && !EXPORT && heroArmed && !filmOpen && heroVisible && !document.hidden && !reduceMotion;
    if (should && !heroRunning) { heroRunning = true; lastFrame = 0; heroRaf = requestAnimationFrame(heroLoop); }
    else if (!should && heroRunning) { heroRunning = false; cancelAnimationFrame(heroRaf); heroRaf = 0; }
  }
  function setupHero() {
    fit(); if (!filmOpen) drawHeroOnce();
    requestAnimationFrame(() => canvas.classList.add('on'));
    new IntersectionObserver((es) => { heroVisible = es[0].isIntersecting; updateHeroLoop(); }).observe($('.hero'));
    document.addEventListener('visibilitychange', updateHeroLoop);
    // облёт стартует после анимации заголовка, чтобы не отнимать у неё кадры
    heroArmed = true; updateHeroLoop();
  }
  if (!EXPORT && !PREVIEW) {
    const t0 = performance.now();
    const boot = () => loadEngine().then(() => {
      // облёт стартует после анимации заголовка, чтобы не отнимать у неё кадры
      const wait = Math.max(0, (reduceMotion ? 0 : 1900) - (performance.now() - t0));
      setTimeout(() => requestAnimationFrame(initScene), wait);
    }).catch((e) => console.warn('3D-сцена недоступна', e));
    if (document.readyState === 'complete') boot(); else addEventListener('load', boot, { once: true });
  }

  // ======================================================================
  // Плеер
  // время показа подписей привязано к анимации; тексты берутся из content.js (film.captions)
  const CAP_TIMES = [[0.8, 4.4], [5.4, 9.2], [10.2, 18.4], [19.6, 23.6], [24.6, 32.8], [34.0, 38.0], [39.2, 45.0]];
  const capText = (content().film && content().film.captions) || [];
  const CAPS = CAP_TIMES.map(([a, b], i) => ({ a, b, k: String(capText[i]?.k ?? ''), t: String(capText[i]?.t ?? '') })).filter((c) => c.t.trim() || c.k.trim());
  const capsEl = $('#captions');
  for (const c of CAPS) {
    const el = document.createElement('div'); el.className = 'cap'; el.style.display = 'none';
    el.innerHTML = '<div class="cap-k"><i></i><span></span></div><div class="cap-t"></div>';
    el.querySelector('.cap-k span').textContent = c.k;
    c.el = el; c.line = el.querySelector('.cap-k i'); c.kick = el.querySelector('.cap-k span');
    c.chars = splitChars(el.querySelector('.cap-t'), c.t);
    capsEl.appendChild(el);
  }

  // ---------- бегущая строка вариантов домов: карточки плывут, курсор выбирает дом ----------
  // всё вычисляется от t, поэтому одинаково и при просмотре, и при перемотке, и в покадровом экспорте
  const VARS = K.VARS;
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const easeInOut = (k) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
  const vstrip = $('#vstrip'), vrail = vstrip.querySelector('.vstrip-rail'), vtrack = $('#vstrip-track'), vcursor = $('#vcursor'), vring = vcursor.querySelector('i'), vnameEl = $('#vstrip-name');
  $('#vstrip-k').textContent = (content().film && content().film.variantsTitle) || 'Варианты домов';
  const V_DEF = ['Классика', 'Барнхаус', 'Г-образный с террасой', 'Шале', 'Компакт'];
  const vSec = (content().sections || []).find((x) => x && x.type === 'variants');
  const vItems = V_DEF.map((n, i) => {
    const it = (vSec && Array.isArray(vSec.items) && vSec.items[i]) || {};
    return { title: String(it.title || n), text: String(it.text || ''), image: RN.safeUrl(String(it.image || '')) || `images/house-${i + 1}.jpg` };
  });
  const vAt = RN.variantTimes();
  const NV = 5, COPIES = 3, PITCH = 32; // карточка 30vh + промежуток 2vh
  const vCards = [];
  for (let c = 0; c < NV * COPIES; c++) {
    const it = vItems[c % NV], b = document.createElement('button');
    b.type = 'button'; b.className = 'vcard-f'; b.tabIndex = -1; b.dataset.v = String(c % NV);
    b.setAttribute('aria-label', `Показать дом «${it.title}»`);
    b.innerHTML = '<img alt="" decoding="async"><b></b><span></span>';
    b.querySelector('img').dataset.src = it.image; b.querySelector('b').textContent = it.title; b.querySelector('span').textContent = it.text;
    vtrack.appendChild(b); vCards.push(b);
  }
  const loadStripImages = () => vCards.forEach((b) => { const im = b.querySelector('img'); if (!im.src && im.dataset.src) im.src = im.dataset.src; });
  const vNames = vItems.map((it) => { const sp = document.createElement('span'); sp.style.display = 'none'; vnameEl.appendChild(sp); return { el: sp, chars: splitChars(sp, it.title) }; });
  // смещение ленты = интеграл скорости; перед кликом лента почти останавливается, чтобы курсор попал в карточку
  const V_T0 = VARS.start, V_STEP = 1 / 120;
  const vSpeed = (t) => { let slow = 0; for (const c of VARS.clicks) slow = Math.max(slow, smooth(c - 1.1, c - 0.4, t) * (1 - smooth(c + 0.5, c + 1.4, t))); return 5.2 * (1 - 0.9 * slow); };
  const vOff = new Float32Array(Math.ceil((VARS.end + 1 - V_T0) / V_STEP) + 2);
  for (let i = 1; i < vOff.length; i++) vOff[i] = vOff[i - 1] + vSpeed(V_T0 + (i - 0.5) * V_STEP) * V_STEP;
  const offAt = (t) => { const x = clamp((t - V_T0) / V_STEP, 0, vOff.length - 1.001), i = Math.floor(x); return vOff[i] + (vOff[i + 1] - vOff[i]) * (x - i); };
  const IN_T = V_T0 + 0.9, OUT_T = VARS.end - 0.7;
  function vCurrent(t) { // какой дом сейчас на участке и с какого момента
    let cur = 0, at = IN_T, j = -1;
    VARS.clicks.forEach((c, i) => { if (t >= c) { cur = VARS.order[i]; at = c; j = i; } });
    return { cur, at, j };
  }
  // На широком кадре нужная карточка и так проезжает у центра; на узком экране ленту дополнительно сдвигаем
  // перед каждым кликом (плавно, пока лента едет быстро), чтобы выбранная карточка оказалась в видимой зоне.
  let plan = null;
  function planFor(vh, W) {
    const key = `${Math.round(vh * 100)}x${Math.round(W)}`;
    if (plan && plan.key === key) return plan;
    const startX = 0.06 * W, P_ = PITCH * vh, lim = Math.max(0, 0.5 * W - 20 * vh), ms = [], acc = [];
    let sh = 0;
    VARS.clicks.forEach((c, j) => {
      const v = VARS.order[j], base = startX - offAt(c) * vh - sh + 15 * vh;
      const m = v + NV * Math.round(((0.5 * W - base) / P_ - v) / NV), d = base + m * P_ - 0.5 * W;
      if (Math.abs(d) > lim) sh += d - Math.sign(d) * lim;
      ms.push(m); acc.push(sh);
    });
    plan = { key, ms, acc, startX, P_ };
    return plan;
  }
  function shiftAt(t, pl) { // накопленный сдвиг ленты (px)
    let s = 0;
    VARS.clicks.forEach((c, j) => { const prev = j ? pl.acc[j - 1] : 0, a0 = Math.max(c - 2.6, IN_T + 0.1); s += (pl.acc[j] - prev) * smooth(a0, c - 1.15, t); });
    return s;
  }
  function cursorAt(t, vh, W) { // в координатах .vstrip
    const pl = planFor(vh, W), cy = 13.75 * vh;
    const tgt = (j, tt) => [pl.startX - offAt(tt) * vh - shiftAt(tt, pl) + pl.ms[j] * pl.P_ + 15 * vh, cy];
    let rest = [0.74 * W, -6 * vh];
    const A0 = Math.min(IN_T + 0.7, VARS.clicks[0] - 0.9); // курсор появился — дальше плавно едет к первой карточке
    if (t < A0) { const k = easeOut((t - IN_T - 0.1) / (A0 - IN_T - 0.1)); return { x: rest[0] + (1 - k) * 0.12 * W, y: rest[1] + (1 - k) * 34 * vh, a: k }; }
    for (let j = 0; j < VARS.clicks.length; j++) {
      const c = VARS.clicks[j], a = j === 0 ? Math.max(A0, c - 1.3) : c - 1.3;
      if (t < a) return { x: rest[0], y: rest[1], a: 1 };
      if (t < c) { const k = easeInOut((t - a) / (c - a)), p = tgt(j, t); return { x: rest[0] + (p[0] - rest[0]) * k, y: rest[1] + (p[1] - rest[1]) * k, a: 1 }; }
      if (t < c + 0.35) { const p = tgt(j, t); return { x: p[0], y: p[1], a: 1 }; }
      const p1 = tgt(j, c + 0.35), nrest = [clamp(p1[0] + 7 * vh, 0.12 * W, 0.88 * W), -5 * vh];
      if (t < c + 1.0) { const k = easeInOut((t - c - 0.35) / 0.65); return { x: p1[0] + (nrest[0] - p1[0]) * k, y: p1[1] + (nrest[1] - p1[1]) * k, a: 1 }; }
      rest = nrest;
    }
    const o = easeIn((t - OUT_T) / 0.6);
    return { x: rest[0], y: rest[1] + o * 24 * vh, a: 1 - o };
  }
  let vVisible = false;
  function updateStrip(t) {
    const vis = t > IN_T - 0.05 && t < OUT_T + 0.65;
    if (vis !== vVisible) { vVisible = vis; vstrip.style.visibility = vis ? 'visible' : 'hidden'; if (!vis) vCards.forEach((b) => { b.tabIndex = -1; }); }
    if (!vis) return;
    // единица размеров — 1% высоты плеера (а не CSS vh: на телефонах они различаются); её же видит CSS через --fu
    const H = film.clientHeight || innerHeight, W = film.clientWidth || innerWidth, vh = H / 100;
    if (vstrip.dataset.fu !== String(vh)) { vstrip.dataset.fu = String(vh); vstrip.style.setProperty('--fu', vh + 'px'); }
    if (vrail.scrollLeft) vrail.scrollLeft = 0; // фокус клавиатурой не должен прокручивать ленту
    const kin = easeOut((t - IN_T) / 0.8), kout = easeIn((t - OUT_T) / 0.6);
    vstrip.style.opacity = (clamp(kin * 1.4) * (1 - kout)).toFixed(3);
    vstrip.style.transform = `translate3d(0,${(((1 - kin) * 8 + kout * 10) * vh).toFixed(1)}px,0)`;
    const pl = planFor(vh, W), L = NV * PITCH * vh, raw = offAt(t) * vh + shiftAt(t, pl), trackX = 0.06 * W - (((raw % L) + L) % L);
    vtrack.style.transform = `translate3d(${trackX.toFixed(1)}px,0,0)`;
    const { cur, at, j } = vCurrent(t);
    const pressK = j >= 0 ? smooth(at - 0.06, at, t) * (1 - smooth(at + 0.06, at + 0.3, t)) : 0;
    const best = new Array(NV).fill(-1), bestD = new Array(NV).fill(Infinity);
    vCards.forEach((b, c) => { const d = Math.abs(trackX + (c + 0.5) * PITCH * vh - 0.5 * W), v = c % NV; if (d < bestD[v]) { bestD[v] = d; best[v] = c; } });
    vCards.forEach((b, c) => {
      const v = c % NV, x = trackX + c * PITCH * vh;
      const ti = best[v] === c ? 0 : -1; if (b.tabIndex !== ti) b.tabIndex = ti;
      const kc = easeBack((t - IN_T - 0.3 * clamp(x / W)) / 0.7);
      const on = v === cur;
      const sc = 1 + (on ? 0.035 * easeOut((t - at) / 0.35) : 0) - (on ? 0.07 * pressK : 0);
      b.style.transform = `translate3d(0,${((1 - kc) * 14 * vh).toFixed(1)}px,0) scale(${sc.toFixed(4)})`;
      b.classList.toggle('on', on);
    });
    // название выбранного дома над лентой
    vNames.forEach((n, i) => {
      const show = i === cur; n.el.style.display = show ? '' : 'none';
      if (!show) return;
      n.chars.forEach((ch, k) => {
        const kk = easeBack((t - at - 0.15 - k * 0.022) / 0.45);
        ch.style.transform = `translate3d(0,${((1 - kk) * 0.7).toFixed(3)}em,0)`;
        ch.style.opacity = clamp(kk * 1.6).toFixed(3);
      });
    });
    const cp = cursorAt(t, vh, W), press = 1 - 0.18 * pressK;
    vcursor.style.transform = `translate3d(${cp.x.toFixed(1)}px,${cp.y.toFixed(1)}px,0) scale(${press.toFixed(3)})`;
    vcursor.style.opacity = clamp(cp.a).toFixed(3);
    const rk = j >= 0 ? (t - at) / 0.5 : -1;
    vring.style.opacity = rk >= 0 && rk <= 1 ? ((1 - rk) * 0.95).toFixed(3) : '0';
    vring.style.transform = `scale(${(0.3 + clamp(rk) * 1.3).toFixed(3)})`;
  }
  const endLogo = $('#end-logo'), endTag = $('#end-tag'), filmEnd = $('#film-end');
  const brand = content().brand || {};
  const logoChars = splitChars(endLogo, brand.name || 'Комфорт');
  endLogo.setAttribute('aria-label', `${brand.name || 'Комфорт'} ${brand.number || ''}`.trim());
  const logoNum = document.createElement('span'); logoNum.className = 'num ch'; logoNum.textContent = brand.number || ''; endLogo.appendChild(logoNum);
  if (!brand.number) logoNum.hidden = true;
  const END_T = 70.2;

  function updateOverlay(t) {
    updateStrip(t);
    for (const c of CAPS) {
      const vis = t > c.a - 0.05 && t < c.b + 0.7;
      c.el.style.display = vis ? '' : 'none';
      if (!vis) continue;
      const outBase = c.b - 0.45;
      c.chars.forEach((ch, i) => {
        const kin = easeBack((t - c.a - i * 0.028) / 0.55), kout = easeIn((t - outBase - i * 0.012) / 0.4);
        const y = (1 - kin) * 0.75 - kout * 0.45, rot = (1 - kin) * -10;
        ch.style.transform = `translate3d(0,${y.toFixed(3)}em,0) rotate(${rot.toFixed(2)}deg)`;
        ch.style.opacity = (clamp(kin * 1.8) * (1 - kout)).toFixed(3);
        const blur = clamp(1 - kin) * 8 + kout * 6;
        ch.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none';
      });
      const ko = easeIn((t - outBase) / 0.4);
      c.line.style.transform = `scaleX(${(easeOut((t - c.a) / 0.6) * (1 - ko)).toFixed(3)})`;
      c.kick.style.opacity = (clamp((t - c.a - 0.15) / 0.4) * (1 - ko)).toFixed(3);
    }
    // финальный логотип: буквы ложатся как кирпичи, «18» — табличка
    const endVis = t > END_T - 0.1;
    filmEnd.style.visibility = endVis ? 'visible' : 'hidden';
    filmEnd.style.setProperty('--shade', clamp((t - END_T + 0.4) / 1.2).toFixed(3));
    if (endVis) {
      logoChars.forEach((ch, i) => {
        const k = easeBack((t - END_T - i * 0.075) / 0.5);
        ch.style.transform = `translate3d(0,${((1 - k) * -1.1).toFixed(3)}em,0) rotate(${((1 - k) * (i % 2 ? 8 : -8)).toFixed(2)}deg)`;
        ch.style.opacity = clamp((t - END_T - i * 0.075) / 0.18).toFixed(3);
      });
      const kn = easeBack((t - END_T - 0.75) / 0.55);
      logoNum.style.transform = `scale(${Math.max(0, kn).toFixed(3)}) rotate(${((1 - kn) * -14).toFixed(2)}deg)`;
      logoNum.style.opacity = clamp((t - END_T - 0.75) / 0.15).toFixed(3);
      const kt = easeOut((t - END_T - 1.4) / 0.8);
      endTag.style.opacity = kt.toFixed(3); endTag.style.transform = `translateY(${((1 - kt) * 14).toFixed(1)}px)`;
    }
  }

  // ---------- экспорт (покадровый рендер MP4) ----------
  if (EXPORT) {
    document.body.classList.add('export-mode');
    $$('body > :not(.film):not(script)').forEach((el) => { el.style.display = 'none'; });
    film.hidden = false; film.classList.add('open', 'export');
    filmStage.appendChild(canvas); canvas.classList.add('on');
    loadStripImages();
    window.__renderAt = (t) => { scene.renderAt(t); updateOverlay(t); };
    window.__renderAudioWav = async () => {
      const buf = await window.KomfortAudio.render(44100);
      const bytes = new Uint8Array(window.KomfortAudio.toWav(buf));
      let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const imgs = () => Promise.all(vCards.map((b) => b.querySelector('img').decode().catch(() => 0)));
    Promise.all([loadEngine().then(() => { initScene(); fit(); }), document.fonts.load('800 72px Unbounded'), document.fonts.load('600 14px Manrope')])
      .then(() => document.fonts.ready).then(imgs).then(() => { window.__ready = !!scene; }, (e) => console.error(e));
    return;
  }

  // ---------- воспроизведение: ролик — видеофайл video/komfort18.mp4 ----------
  // подписи этапов, бегущая строка домов и логотип вшиты в видео; плеер только управляет им
  const video = $('#film-video');
  const ui = {
    play: $('#film-play'), sound: $('#film-sound'), close: $('#film-close'), time: $('#film-time'),
    fill: $('#tl-fill'), timeline: $('#timeline'), marks: $('#tl-marks'), chapter: $('#film-chapter'), status: $('#film-status'),
  };
  ui.timeline.setAttribute('aria-valuemax', String(Math.round(DUR)));
  K.CHAPTERS.forEach((c) => { const m = document.createElement('span'); m.style.left = (c.t / DUR * 100) + '%'; m.dataset.label = c.title; ui.marks.appendChild(m); });
  const P = { playing: false, muted: store.get('k18-muted') === '1', opener: null, raf: 0, pending: null };
  film.classList.toggle('muted', P.muted);
  video.muted = P.muted;
  ui.sound.setAttribute('aria-label', P.muted ? 'Включить звук' : 'Выключить звук');

  const vDur = () => (isFinite(video.duration) && video.duration > 0 ? video.duration : DUR);
  // пока видео не загрузило заголовок, перемотку запоминаем и применяем после
  function now() { return P.pending != null ? P.pending : (video.currentTime || 0); }
  function setTime(t) {
    if (video.readyState >= 1) { P.pending = null; try { video.currentTime = t; } catch { P.pending = t; } }
    else P.pending = t;
  }
  video.addEventListener('loadedmetadata', () => { if (P.pending != null) { const t = P.pending; P.pending = null; video.currentTime = t; } });

  function play() {
    if (now() >= vDur() - 0.05) setTime(0);
    P.playing = true; film.classList.remove('paused', 'ended');
    ui.play.setAttribute('aria-label', 'Пауза');
    const pr = video.play();
    if (pr && pr.catch) pr.catch((e) => {
      if (!e || e.name === 'AbortError') return; // остановили раньше, чем видео успело начаться
      if (e.name === 'NotAllowedError' && !video.muted) { setMuted(true); video.play().catch(() => pause()); return; }
      pause();
    });
    poke();
  }
  function pause(ended = false) {
    P.playing = false; video.pause();
    film.classList.add('paused'); film.classList.toggle('ended', ended); film.classList.remove('idle');
    ui.play.setAttribute('aria-label', 'Смотреть');
  }
  function seek(t) {
    setTime(clamp(t, 0, vDur()));
    film.classList.toggle('ended', now() >= vDur() - 0.05 && !P.playing);
    if (!P.raf) render();
  }
  function setMuted(m) {
    P.muted = m; store.set('k18-muted', m ? '1' : '0'); film.classList.toggle('muted', m);
    ui.sound.setAttribute('aria-label', m ? 'Включить звук' : 'Выключить звук');
    video.muted = m;
  }
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  function render() {
    const t = now();
    ui.fill.style.width = (clamp(t / vDur()) * 100) + '%';
    ui.time.textContent = fmt(t);
    ui.timeline.setAttribute('aria-valuenow', t.toFixed(1));
    let ch = K.CHAPTERS[0]; for (const c of K.CHAPTERS) if (t >= c.t) ch = c;
    if (ui.chapter.dataset.n !== ch.n) { ui.chapter.dataset.n = ch.n; ui.chapter.textContent = `${ch.n} · ${ch.title}`; }
  }
  function loop() {
    if (!filmOpen) { P.raf = 0; return; }
    render();
    P.raf = requestAnimationFrame(loop);
  }
  video.addEventListener('ended', () => { if (filmOpen) { pause(true); render(); } });
  video.addEventListener('waiting', () => { if (P.playing) ui.status.textContent = 'Загружаем видео…'; });
  ['playing', 'canplay', 'seeked'].forEach((ev) => video.addEventListener(ev, () => { ui.status.textContent = ''; }));
  // ошибка источника приходит на <source>, а не на <video>: ловим на погружении
  video.addEventListener('error', (e) => {
    const srcs = $$('source', video);
    if (e.target !== video && e.target !== srcs[srcs.length - 1]) return;
    ui.status.textContent = 'Не удалось загрузить видео. Проверьте интернет и попробуйте ещё раз.';
    pause();
  }, true);

  // скрытие панели при бездействии
  let idleTimer = 0;
  function poke() {
    film.classList.remove('idle'); clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (P.playing) film.classList.add('idle'); }, 2600);
  }

  function openFilm(at, opener) {
    P.opener = opener || null;
    filmOpen = true; updateHeroLoop();
    film.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    requestAnimationFrame(() => film.classList.add('open'));
    ui.status.textContent = '';
    setTime(clamp(at, 0, DUR)); play(); // play() — прямо в обработчике клика, иначе браузер не даст звук
    if (!P.raf) P.raf = requestAnimationFrame(loop);
    ui.close.focus({ preventScroll: true });
  }
  function closeFilm() {
    pause(); filmOpen = false;
    film.classList.remove('open', 'ended', 'idle');
    document.documentElement.style.overflow = '';
    setTimeout(() => {
      if (filmOpen) return;
      film.hidden = true;
      if (scene) { fit(); drawHeroOnce(); }
      updateHeroLoop();
    }, 450);
    if (P.opener) P.opener.focus({ preventScroll: true });
  }

  // кнопки «смотреть с этапа» пересоздаются вместе с разделами — слушаем на документе
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-film-at]'); if (!b || PREVIEW) return;
    openFilm(parseFloat(b.dataset.filmAt) || 0, b);
  });
  ui.close.addEventListener('click', closeFilm);
  filmStage.addEventListener('click', () => { if (filmOpen) { P.playing ? pause() : play(); poke(); } });
  ui.play.addEventListener('click', () => (P.playing ? pause() : play()));
  ui.sound.addEventListener('click', () => setMuted(!P.muted));
  $('#end-replay').addEventListener('click', () => { setTime(0); play(); });
  $('#end-cta').addEventListener('click', () => closeFilm());
  ['pointermove', 'pointerdown', 'focusin', 'keydown'].forEach((ev) => film.addEventListener(ev, poke));
  film.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { // ловушка фокуса внутри диалога
      const f = $$('button, a[href], [tabindex="0"]', film).filter((el) => el.tabIndex >= 0 && el.offsetParent !== null &&
        getComputedStyle(el).visibility !== 'hidden' && (!el.closest('.end-actions') || film.classList.contains('ended')));
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  document.addEventListener('keydown', (e) => {
    if (!filmOpen) return;
    if (e.key === 'Escape') closeFilm();
    else if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); P.playing ? pause() : play(); }
    else if (e.key === 'ArrowRight') { seek(now() + 5); poke(); }
    else if (e.key === 'ArrowLeft') { seek(now() - 5); poke(); }
    else if (e.key === 'm' || e.key === 'ь') setMuted(!P.muted);
  });
  // перемотка мышью/пальцем
  let scrubbing = false, wasPlaying = false;
  const tAt = (e) => { const r = ui.timeline.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width) * vDur(); };
  ui.timeline.addEventListener('pointerdown', (e) => {
    scrubbing = true; wasPlaying = P.playing; if (P.playing) pause();
    ui.timeline.setPointerCapture(e.pointerId); seek(tAt(e));
  });
  ui.timeline.addEventListener('pointermove', (e) => { if (scrubbing) seek(tAt(e)); });
  const endScrub = () => { if (!scrubbing) return; scrubbing = false; if (wasPlaying && now() < vDur() - 0.05) play(); };
  ui.timeline.addEventListener('pointerup', endScrub);
  ui.timeline.addEventListener('pointercancel', endScrub);
})();
