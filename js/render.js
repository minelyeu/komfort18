/* Комфорт 18 — сборка страницы из content.js.
 * Весь пользовательский текст экранируется; HTML из контента не исполняется.
 * В режиме ?preview=1 страница слушает редактор (admin.html) и перерисовывается на лету. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const PREVIEW = new URLSearchParams(location.search).get('preview') === '1';

  // ---------- текст ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // экранирует и склеивает короткие слова со следующим (в, и, до, от…), переводы строк → <br>
  const typo = (s) => esc(String(s ?? '').trim()).replace(/(^|[\s(«])([а-яёА-ЯЁa-zA-Z0-9]{1,2}) /g, '$1$2 ').replace(/ — /g, ' — ').replace(/\n/g, '<br>');
  const paras = (s) => String(s ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${typo(p)}</p>`).join('');
  // картинка: data:image, http(s) или относительный путь; всё остальное (javascript: и т.п.) отбрасываем
  const safeUrl = (u) => {
    u = String(u ?? '').trim();
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(u)) return u;
    if (/^https?:\/\//i.test(u)) return u;
    if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u) && !u.startsWith('//')) return u;
    return '';
  };
  const safeId = (s, i) => (String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'block-' + i);
  const httpUrl = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u ?? '').trim()) ? String(u).trim() : '');
  const telHref = (p) => 'tel:' + String(p ?? '').replace(/[^\d+]/g, '');
  const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c ?? '')) ? c : '#9a9da2');

  function splitChars(el, text) {
    el.textContent = '';
    const chars = [];
    String(text).split(' ').forEach((word, wi, arr) => {
      const w = document.createElement('span'); w.className = 'w'; w.style.display = 'inline-block'; w.style.whiteSpace = 'nowrap';
      for (const ch of word) { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; w.appendChild(s); chars.push(s); }
      el.appendChild(w);
      if (wi < arr.length - 1) el.appendChild(document.createTextNode(' '));
    });
    return chars;
  }

  // ---------- иконки карточек ----------
  const ICONS = {
    plan: '<path d="M8 40V12l10-4 12 4 10-4v28l-10 4-12-4z"/><path d="M18 8v28M30 12v28"/>',
    ground: '<path d="M4 34h40"/><path d="M10 34l4-10h14l4 10"/><rect x="14" y="14" width="10" height="10"/><path d="M32 30h10v-6"/>',
    foundation: '<path d="M6 30h36v8H6z"/><path d="M10 30V20h28v10"/><path d="M6 38l-2 4M42 38l2 4"/>',
    wall: '<path d="M6 12h36v24H6z"/><path d="M6 20h36M6 28h36M18 12v8M30 12v8M12 20v8M24 20v8M36 20v8M18 28v8M30 28v8"/>',
    roof: '<path d="M4 26 24 10l20 16"/><path d="M10 22v16h28V22"/><path d="M14 18h20"/>',
    tools: '<path d="M24 6v10M16 16h16v8a8 8 0 0 1-16 0z"/><path d="M24 32v10"/>',
    garage: '<path d="M4 22 18 10l14 12"/><path d="M8 19v19h20V19"/><path d="M28 24h16v14H28"/><path d="M31 28h10M31 32h10"/>',
    fence: '<path d="M8 40V14l3-4 3 4v26M21 40V14l3-4 3 4v26M34 40V14l3-4 3 4v26"/><path d="M4 20h40M4 32h40"/>',
    garden: '<path d="M24 42V22"/><circle cx="24" cy="14" r="6"/><path d="M24 30c-6 0-10-4-10-9 6 0 10 4 10 9zM24 34c6 0 10-4 10-9-6 0-10 4-10 9z"/><path d="M8 42h32"/>',
    key: '<circle cx="16" cy="24" r="8"/><path d="M24 24h18M36 24v6M42 24v4"/>',
    doc: '<path d="M12 6h16l8 8v28H12z"/><path d="M28 6v8h8M17 24h14M17 30h14M17 36h8"/>',
    star: '<path d="M24 6l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z"/>',
  };
  const icon = (n) => `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true">${ICONS[n] || ICONS.star}</svg>`;
  const VK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="currentColor"/><text x="12" y="16.2" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="10.5" fill="var(--vk-ink, #fff)">VK</text></svg>';
  const playIco = '<span class="play-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>';
  const pad2 = (n) => String(n).padStart(2, '0');
  // моменты ролика для каждого варианта дома: когда этот дом появляется на участке
  const VARIANT_AT_FALLBACK = [23.8, 19.0, 20.2, 21.4, 22.6];
  function variantTimes() {
    return (window.KomfortTimeline && window.KomfortTimeline.VARIANT_AT) || VARIANT_AT_FALLBACK;
  }

  const head = (s, extra = '') => `<header class="sec-head reveal">${s.kicker ? `<p class="kicker">${typo(s.kicker)}</p>` : ''}${s.title ? `<h2>${typo(s.title)}</h2>` : ''}${s.lead ? `<p class="sec-lead">${typo(s.lead)}</p>` : ''}${extra}</header>`;
  const items = (s) => (Array.isArray(s.items) ? s.items : []);

  // ---------- разделы ----------
  const SECTIONS = {
    cards: (s) => `<div class="wrap">${head(s)}<div class="cards">${items(s).map((it, i) =>
      `<article class="card reveal" style="--d:${i % 6}">${icon(it.icon)}<h3>${typo(it.title)}</h3><p>${typo(it.text)}</p></article>`).join('')}</div></div>`,

    steps: (s, ctx) => `<div class="wrap">${head(s)}<ol class="steps">${items(s).map((it, i) =>
      `<li class="step reveal" style="--d:${i % 6}"><button data-film-at="${Number(it.at) || 0}"><span class="num">${pad2(i + 1)}</span><b>${typo(it.title)}</b><span>${typo(it.text)}</span></button></li>`).join('')}</ol>
      ${s.button ? `<div class="center reveal"><button class="btn btn-primary" data-film-at="0">${playIco}${typo(s.button)} · ${ctx.dur}&nbsp;с</button></div>` : ''}</div>`,

    projects: (s) => `<div class="wrap">${head(s)}<div class="projects">${items(s).map((it, i) => {
      const src = safeUrl(it.image);
      const meta = [it.area, it.price].filter((x) => String(x ?? '').trim()).map((x) => `<span>${typo(x)}</span>`).join('');
      return `<article class="project reveal" style="--d:${i % 6}"><div class="project-img">${src ? `<img src="${esc(src)}" alt="${esc(it.title)}" loading="lazy" decoding="async">` : '<span class="project-noimg">Фото проекта</span>'}</div>
        <div class="project-body"><h3>${typo(it.title)}</h3>${meta ? `<p class="project-meta">${meta}</p>` : ''}${it.text ? `<p>${typo(it.text)}</p>` : ''}</div></article>`;
    }).join('')}</div></div>`,

    variants: (s) => { // карточки открывают ролик на моменте, когда выбирают этот дом
      const at = variantTimes();
      return `<div class="wrap">${head(s)}<div class="vgrid">${items(s).slice(0, 5).map((it, i) => {
        const src = safeUrl(it.image);
        return `<article class="vcard reveal" style="--d:${i % 6}"><button type="button" data-film-at="${at[i]}" aria-label="${esc(`Посмотреть дом «${it.title || ''}» на участке`)}"><div class="vcard-img">${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ''}${playIco}</div>
          <div class="vcard-body"><span class="num">${pad2(i + 1)}</span><h3>${typo(it.title)}</h3>${it.text ? `<p>${typo(it.text)}</p>` : ''}</div></button></article>`;
      }).join('')}</div></div>`;
    },

    house: (s) => `<div class="wrap split"><div class="reveal">${s.kicker ? `<p class="kicker">${typo(s.kicker)}</p>` : ''}<h2>${typo(s.title)}</h2>${s.lead ? `<p class="sec-lead">${typo(s.lead)}</p>` : ''}
      <ul class="swatches">${items(s).map((it) => `<li><i style="--c:${color(it.color)}"></i><b>${typo(it.title)}</b><span>${typo(it.text)}</span></li>`).join('')}</ul></div>
      <div class="brickwall reveal" data-brickwall aria-hidden="true"></div></div>`,

    features: (s) => `<div class="wrap">${head(s)}<div class="why">${items(s).map((it, i) =>
      `<div class="why-item reveal" style="--d:${i % 6}"><span class="why-n">${pad2(i + 1)}</span><h3>${typo(it.title)}</h3><p>${typo(it.text)}</p></div>`).join('')}</div></div>`,

    text: (s) => {
      const src = safeUrl(s.image);
      return `<div class="wrap ${src ? 'split' : 'narrow'}"><div class="reveal">${s.kicker ? `<p class="kicker">${typo(s.kicker)}</p>` : ''}${s.title ? `<h2>${typo(s.title)}</h2>` : ''}<div class="rich">${paras(s.text)}</div></div>
        ${src ? `<figure class="text-img reveal"><img src="${esc(src)}" alt="${esc(s.title)}" loading="lazy" decoding="async"></figure>` : ''}</div>`;
    },

    contacts: (s, ctx) => {
      const c = ctx.c.contacts || {};
      const rows = [
        c.phone && `<li><span>Телефон</span><a href="${esc(telHref(c.phone))}">${esc(c.phone)}</a></li>`,
        c.email && `<li><span>Почта</span><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>`,
        c.address && `<li><span>Офис</span><b>${typo(c.address)}</b></li>`,
        c.hours && `<li><span>Часы работы</span><b>${typo(c.hours)}</b></li>`,
        httpUrl(c.vk) && `<li><span>ВКонтакте</span><a class="btn btn-vk" href="${esc(httpUrl(c.vk))}" target="_blank" rel="noopener">${VK_ICON}${typo(c.vkLabel || 'Наша группа в ВК')}</a></li>`,
      ].filter(Boolean).join('');
      return `<div class="wrap split"><div class="reveal">${s.kicker ? `<p class="kicker">${typo(s.kicker)}</p>` : ''}<h2>${typo(s.title)}</h2>${s.lead ? `<p class="sec-lead">${typo(s.lead)}</p>` : ''}<ul class="contacts">${rows}</ul></div>
        <form class="form reveal" id="lead-form" data-endpoint="${esc(c.endpoint || '')}" novalidate>
          <label>Имя<input name="name" autocomplete="name" required maxlength="80" placeholder="Как к вам обращаться"></label>
          <label>Телефон<input name="phone" type="tel" autocomplete="tel" required maxlength="30" placeholder="+7"></label>
          <label>Что хотите построить<textarea name="msg" rows="3" maxlength="1000" placeholder="Размер участка, площадь дома, сроки"></textarea></label>
          <label class="consent"><input type="checkbox" name="consent" required><span>Согласен на обработку персональных данных в соответствии с <a href="privacy.html" target="_blank" rel="noopener">политикой конфиденциальности</a></span></label>
          <button class="btn btn-primary" type="submit">${typo(s.button || 'Отправить заявку')}</button>
          <p class="form-note" role="status" aria-live="polite"></p>
        </form></div>`;
    },
  };
  const DARK = { steps: 1, contacts: 1 };

  function brickwall(wall) {
    wall.textContent = '';
    const greys = ['#a3a6aa', '#9a9da2', '#b0b3b6', '#8f9297', '#a8abaf'];
    let i = 0;
    for (let r = 0; r < 9; r++) {
      const row = document.createElement('div'); row.className = 'row';
      for (let b = 0; b < 9; b++, i++) {
        const br = document.createElement('i'); br.className = 'b';
        br.style.setProperty('--i', i); br.style.setProperty('--bc', greys[(r * 7 + b * 3) % greys.length]);
        br.style.setProperty('--r', ((b * 37 + r * 11) % 17 - 8) + 'deg');
        row.appendChild(br);
      }
      wall.appendChild(row);
    }
    const roof = document.createElement('div'); roof.className = 'roofline';
    roof.style.setProperty('--roof-delay', (i * 18 + 450) + 'ms');
    wall.appendChild(roof);
  }

  function render(c) {
    c = c || {};
    const brand = c.brand || {}, hero = c.hero || {}, film = c.film || {};
    const name = brand.name || 'Комфорт', num = brand.number || '';
    const dur = Math.round((window.KomfortTimeline && window.KomfortTimeline.DURATION) || 30);
    const ctx = { c, dur };
    if (c.meta?.title) document.title = c.meta.title;
    if (c.meta?.description) $('meta[name="description"]')?.setAttribute('content', c.meta.description);

    // логотипы
    document.querySelectorAll('[data-logo-word]').forEach((el) => { el.innerHTML = `${esc(name)}${num ? `<b>${esc(num)}</b>` : ''}`; });
    document.querySelectorAll('[data-logo-label]').forEach((el) => el.setAttribute('aria-label', `${name} ${num} — на главную`.trim()));

    // обложка
    $('#hero-kicker').innerHTML = typo(hero.kicker);
    const h1x = String(hero.h1Extra || '').trim();
    $('#hero-title').setAttribute('aria-label', `${name} ${num}`.trim() + (h1x ? ' ' + h1x : ''));
    $('#hero-h1x').textContent = h1x ? ' ' + h1x : '';
    splitChars($('#hero-word'), name).forEach((ch, i) => ch.style.setProperty('--i', i));
    $('#hero-num').hidden = !num; $('#hero-num span').textContent = num;
    $('#hero-lead').innerHTML = typo(hero.lead);
    $('#open-film-label').textContent = hero.filmButton || 'Как мы строим дома';
    $('#hero-second').textContent = hero.secondButton || ''; $('#hero-second').hidden = !hero.secondButton;
    $('#hero-facts').innerHTML = (hero.facts || []).map((f) => `<li><b>${typo(f.title)}</b><span>${typo(f.text)}</span></li>`).join('');

    // разделы и меню
    const secs = (c.sections || []).filter((s) => s && s.show !== false && SECTIONS[s.type]);
    // id считаем один раз и уникальными — по ним же строятся меню и ссылки на контакты
    const ids = new Map(), used = new Set();
    secs.forEach((s, i) => { let id = safeId(s.id, i), n = 2; while (used.has(id)) id = safeId(s.id, i) + '-' + n++; used.add(id); ids.set(s, id); });
    let light = 0;
    const html = secs.map((s) => {
      const id = ids.get(s), dark = DARK[s.type];
      const cls = dark ? 'dark' : 'light' + (light++ % 2 ? ' alt' : '');
      return `<section class="section ${cls}" id="${id}">${SECTIONS[s.type](s, ctx)}</section>`;
    }).join('');
    $('#sections').innerHTML = html;
    $('#nav-links').innerHTML = secs.filter((s) => String(s.nav ?? '').trim()).map((s) => `<a href="#${ids.get(s)}">${esc(s.nav)}</a>`).join('');
    const hasContacts = secs.some((s) => s.type === 'contacts');
    const toContacts = hasContacts ? '#' + ids.get(secs.find((s) => s.type === 'contacts')) : '#top';
    document.querySelectorAll('[data-to-contacts]').forEach((a) => a.setAttribute('href', toContacts));
    $('#scroll-hint').setAttribute('href', secs[0] ? '#' + ids.get(secs[0]) : '#top');
    document.querySelectorAll('[data-brickwall]').forEach(brickwall);

    // ссылка на группу ВК: шапка, подвал (кнопка в контактах — в разделе выше)
    const vk = httpUrl((c.contacts || {}).vk);
    document.querySelectorAll('[data-vk]').forEach((a) => { a.hidden = !vk; if (vk) a.setAttribute('href', vk); });
    const vkLabel = String((c.contacts || {}).vkLabel || 'Наша группа в ВК');
    document.querySelectorAll('[data-vk-label]').forEach((s) => { s.textContent = vkLabel; });
    document.querySelectorAll('.nav-vk').forEach((a) => { a.setAttribute('aria-label', vkLabel); a.title = vkLabel; });

    // подвал и финал ролика
    $('#footer-text').textContent = c.footer?.text || brand.tagline || '';
    $('#year').textContent = new Date().getFullYear();
    document.documentElement.classList.add('rendered');
    $('#end-tag').innerHTML = typo(film.endTag);
    $('#end-cta').textContent = film.endButton || 'Обсудить проект';

    document.dispatchEvent(new CustomEvent('komfort:rendered', { detail: c }));
  }

  const api = { render, splitChars, typo, esc, safeUrl, variantTimes, ICONS, content: window.KOMFORT_CONTENT, PREVIEW };
  window.KomfortRender = api;
  render(api.content);

  // ---------- предпросмотр для редактора ----------
  if (PREVIEW) {
    document.documentElement.classList.add('preview');
    addEventListener('message', (e) => {
      if (e.source !== window.parent || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'komfort-content') {
        const y = scrollY;
        api.content = e.data.content; render(api.content);
        scrollTo(0, y);
      } else if (e.data.type === 'komfort-scroll') {
        const el = document.getElementById(String(e.data.id || ''));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    window.parent.postMessage({ type: 'komfort-ready' }, '*');
  }
})();
