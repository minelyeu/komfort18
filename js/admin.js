/* Комфорт 18 — редактор сайта.
 * Работает без сервера: правит данные из content.js, показывает предпросмотр в iframe,
 * держит черновик в localStorage и сохраняет content.js в папку сайта (Chrome/Edge)
 * либо отдаёт его на скачивание. Пользовательский текст в DOM редактора — только через textContent/value. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const DRAFT_KEY = 'k18-admin-draft';
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let published = clone(window.KOMFORT_CONTENT || { sections: [] }); // обновляется после каждого сохранения
  let state = clone(published);
  // раздел «Варианты домов» связан с роликом и не удаляется; если его нет (старый черновик или файл) — берём из опубликованного
  const DEFAULT_VARIANTS = clone((published.sections || []).find((x) => x && x.type === 'variants') || null);
  function ensureVariants(c) {
    if (!c || !Array.isArray(c.sections) || !DEFAULT_VARIANTS || c.sections.some((x) => x && x.type === 'variants')) return c;
    const hi = c.sections.findIndex((x) => x && (x.type === 'house' || x.type === 'contacts'));
    c.sections.splice(hi < 0 ? c.sections.length : hi, 0, clone(DEFAULT_VARIANTS));
    return c;
  }
  let dirty = false, dirHandle = null, tab = 'main';
  const openState = new WeakMap(); // какие карточки раскрыты (переживает перерисовку формы)

  // ---------- справочники ----------
  const CHAPTERS = [ // совпадают с главами ролика video/komfort18.mp4 (js/timeline.js → CHAPTERS)
    [0, '01 · Участок'], [2.6, '02 · Техника'], [4.8, '03 · Планировка'], [7.6, '04 · Фундамент'],
    [9.8, '05 · Стены'], [12.8, '06 · Кровля'], [15.4, '07 · Благоустройство'], [19, '08 · Варианты домов'], [25, '09 · Финал'],
  ];
  const ICONS = [['plan', 'Проект'], ['ground', 'Участок'], ['foundation', 'Фундамент'], ['wall', 'Кирпич'], ['roof', 'Кровля'], ['tools', 'Инженерия'],
    ['garage', 'Гараж'], ['fence', 'Забор'], ['garden', 'Сад'], ['key', 'Ключ'], ['doc', 'Документ'], ['star', 'Звезда']];
  const F = (key, label, type = 'text', hint = '') => ({ key, label, type, hint });
  const HEAD = [F('nav', 'Пункт меню', 'text', 'Пусто — раздел не попадёт в меню'), F('kicker', 'Надзаголовок'), F('title', 'Заголовок'), F('lead', 'Подзаголовок', 'area')];
  const TYPES = {
    cards: { name: 'Карточки услуг', fields: HEAD, item: [F('icon', 'Иконка', 'icon'), F('title', 'Заголовок'), F('text', 'Текст', 'area')], itemName: 'карточку', newItem: () => ({ icon: 'star', title: 'Новая услуга', text: '' }) },
    steps: { name: 'Этапы', fields: [...HEAD, F('button', 'Кнопка «смотреть целиком»')], item: [F('title', 'Название'), F('text', 'Описание', 'area'), F('at', 'С какого момента ролика', 'chapter')], itemName: 'этап', newItem: () => ({ title: 'Новый этап', text: '', at: 0 }) },
    projects: { name: 'Проекты с фото', fields: HEAD, item: [F('image', 'Фото', 'image'), F('title', 'Название'), F('area', 'Площадь', 'text', 'например: 120 м²'), F('price', 'Цена', 'text', 'например: от 4,5 млн ₽'), F('text', 'Описание', 'area')], itemName: 'проект', newItem: () => ({ image: '', title: 'Новый проект', area: '', price: '', text: '' }) },
    variants: { name: 'Варианты домов', fields: HEAD, item: [F('image', 'Картинка', 'image'), F('title', 'Название'), F('text', 'Описание', 'area')], itemName: 'вариант', fixed: true,
      note: 'Пять вариантов совпадают с домами в ролике по порядку: 1 — классический, 2 — барнхаус, 3 — Г-образный, 4 — шале, 5 — компакт. Названия, описания и картинки можно менять, добавлять и удалять варианты нельзя.' },
    house: { name: 'Палитра дома', fields: HEAD, item: [F('color', 'Цвет', 'color'), F('title', 'Название'), F('text', 'Подпись')], itemName: 'цвет', newItem: () => ({ color: '#9a9da2', title: 'Новый цвет', text: '' }) },
    features: { name: 'Преимущества', fields: HEAD, item: [F('title', 'Заголовок'), F('text', 'Текст', 'area')], itemName: 'пункт', newItem: () => ({ title: 'Новое преимущество', text: '' }) },
    text: { name: 'Текст с фото', fields: [F('nav', 'Пункт меню', 'text', 'Пусто — раздел не попадёт в меню'), F('kicker', 'Надзаголовок'), F('title', 'Заголовок'), F('text', 'Текст', 'area', 'Пустая строка между абзацами — новый абзац'), F('image', 'Фото справа', 'image')] },
    contacts: { name: 'Контакты и форма', fields: [...HEAD, F('button', 'Текст кнопки формы')], note: 'Телефон, почта и адрес — на вкладке «Основное».' },
  };
  const ADDABLE = ['text', 'projects', 'cards', 'features'];

  // ---------- состояние и сохранение черновика ----------
  const status = $('#status');
  function setStatus(text, cls = '') { status.textContent = text; status.className = 'ad-status ' + cls; }
  let pushT = 0, draftT = 0;
  function changed() {
    dirty = true; setStatus('Есть несохранённые изменения', 'dirty');
    clearTimeout(pushT); pushT = setTimeout(pushPreview, 220);
    clearTimeout(draftT); draftT = setTimeout(saveDraft, 600);
    warnings();
  }
  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), content: state })); }
    catch { setStatus('Черновик не помещается в память браузера — сохраните изменения в файл', 'err'); }
  }
  const dropDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* нет доступа */ } };

  // ---------- предпросмотр ----------
  const frame = $('#preview');
  let frameReady = false;
  function pushPreview() { if (frameReady) frame.contentWindow.postMessage({ type: 'komfort-content', content: state }, '*'); }
  function scrollPreview(id) { if (frameReady && id) frame.contentWindow.postMessage({ type: 'komfort-scroll', id }, '*'); }
  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data) return;
    if (e.data.type === 'komfort-ready') { frameReady = true; pushPreview(); }
  });
  // страховка: сигнал готовности мог уйти раньше, чем появился слушатель выше
  frame.addEventListener('load', () => { frameReady = true; pushPreview(); });
  document.querySelectorAll('.ad-seg button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.ad-seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    frame.style.width = b.dataset.w; $('.ad-frame-wrap').classList.toggle('phone', b.dataset.w !== '100%');
  }));

  // ---------- построители полей ----------
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null) n.setAttribute(k, v);
    }
    for (const k of kids) if (k) n.append(k);
    return n;
  };

  async function fileToDataUrl(file, max = 1600) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    return c.toDataURL('image/jpeg', 0.84);
  }

  function field(def, obj, onStruct) {
    const id = 'f' + Math.random().toString(36).slice(2, 9);
    const wrap = el('div', { class: 'ad-field' });
    wrap.append(el('span', { text: def.label }));
    const set = (v) => { obj[def.key] = v; changed(); };
    const val = obj[def.key] ?? '';
    if (def.type === 'area') {
      const t = el('textarea', { id, rows: 3 }); t.value = val; t.addEventListener('input', () => set(t.value)); wrap.append(t);
    } else if (def.type === 'icon' || def.type === 'chapter') {
      const s = el('select', { id });
      const opts = def.type === 'icon' ? ICONS : CHAPTERS.map(([t, n]) => [String(t), n]);
      for (const [v, n] of opts) s.append(el('option', { value: v, text: n }));
      s.value = String(val || (def.type === 'icon' ? 'star' : '0'));
      s.addEventListener('change', () => set(def.type === 'chapter' ? Number(s.value) : s.value)); wrap.append(s);
    } else if (def.type === 'color') {
      const c = el('input', { type: 'color', id }), t = el('input', { type: 'text', maxlength: 9 });
      c.value = /^#[0-9a-f]{6}$/i.test(val) ? val : '#9a9da2'; t.value = val;
      c.addEventListener('input', () => { t.value = c.value; set(c.value); });
      t.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(t.value)) c.value = t.value; set(t.value); });
      wrap.append(el('div', { class: 'ad-color' }, c, t));
    } else if (def.type === 'image') {
      const thumb = el('div', { class: 'thumb' });
      const url = el('input', { type: 'text', placeholder: 'images/photo.jpg или https://…' });
      const show = (v) => { url.value = v.startsWith('data:') ? '(загруженное фото)' : v; thumb.style.backgroundImage = v ? `url("${v.replace(/"/g, '%22')}")` : ''; };
      show(String(val));
      url.addEventListener('input', () => { set(url.value.trim()); thumb.style.backgroundImage = url.value ? `url("${url.value.replace(/"/g, '%22')}")` : ''; });
      const file = el('input', { type: 'file', accept: 'image/*', hidden: '' });
      file.addEventListener('change', async () => {
        const f = file.files[0]; if (!f) return;
        try { const d = await fileToDataUrl(f); set(d); show(d); setStatus('Фото добавлено — не забудьте сохранить', 'dirty'); }
        catch { setStatus('Не удалось прочитать фото', 'err'); }
        file.value = '';
      });
      const up = el('label', { class: 'ad-btn small' }, 'Загрузить фото', file);
      const rm = el('button', { class: 'ad-btn small', type: 'button', text: 'Убрать', onclick: () => { set(''); show(''); } });
      wrap.append(el('div', { class: 'ad-img' }, thumb, el('div', {}, url, el('div', { class: 'row' }, up, rm))));
    } else {
      const i = el('input', { type: 'text', id }); i.value = val; i.addEventListener('input', () => set(i.value)); wrap.append(i);
    }
    wrap.querySelector('span').setAttribute('id', id + 'l');
    const ctl = wrap.querySelector('input,textarea,select'); if (ctl) ctl.setAttribute('aria-labelledby', id + 'l');
    if (def.hint) wrap.append(el('small', { text: def.hint }));
    return wrap;
  }

  const ctrlBtn = (label, title, fn, disabled, cls) => el('button', { type: 'button', title, 'aria-label': title, class: cls || '', text: label, disabled: disabled ? '' : null, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); } });
  function move(arr, i, d) { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }

  function listEditor(arr, defs, { itemName, newItem, label, fixed }) {
    const box = el('div', { class: 'ad-list' });
    arr.forEach((it, i) => {
      const d = el('details', { class: 'ad-item' });
      if (openState.get(it)) d.open = true;
      d.addEventListener('toggle', () => openState.set(it, d.open));
      const title = el('span', { class: 't', text: label(it, i) });
      d.append(el('summary', {}, title, fixed ? null : el('span', { class: 'ad-ctrl' },
        ctrlBtn('↑', 'Выше', () => { move(arr, i, -1); changed(); build(); }, i === 0),
        ctrlBtn('↓', 'Ниже', () => { move(arr, i, 1); changed(); build(); }, i === arr.length - 1),
        ctrlBtn('✕', 'Удалить', () => { if (confirm(`Удалить ${itemName} «${label(it, i)}»?`)) { arr.splice(i, 1); changed(); build(); } }, false, 'del'))));
      const body = el('div', { class: 'body' });
      for (const def of defs) {
        const f = field(def, it);
        if (def.key === 'title') f.addEventListener('input', () => { title.textContent = label(it, i); });
        body.append(f);
      }
      d.append(body); box.append(d);
    });
    if (!fixed) box.append(el('div', { class: 'ad-add' }, el('button', { class: 'ad-btn small', type: 'button', text: '+ Добавить ' + itemName, onclick: () => { const n = newItem(); arr.push(n); openState.set(n, true); changed(); build(); } })));
    return box;
  }
  const group = (title, ...kids) => el('div', { class: 'ad-group' }, el('h3', { text: title }), ...kids);

  // ---------- вкладки ----------
  function buildMain(root) {
    state.brand ||= {}; state.hero ||= {}; state.contacts ||= {}; state.meta ||= {}; state.footer ||= {};
    state.hero.facts ||= [];
    root.append(
      group('Название', field(F('name', 'Название компании'), state.brand), field(F('number', 'Цифра в логотипе', 'text', 'Можно оставить пустой'), state.brand), field(F('tagline', 'Короткое описание'), state.brand)),
      group('Обложка', field(F('kicker', 'Надзаголовок'), state.hero),
        field(F('h1Extra', 'Скрытая часть заголовка для поисковиков', 'text', 'Не видна на экране, но её читают Яндекс, Google и программы для незрячих. Например: — строительство домов из кирпича в [город]'), state.hero), field(F('lead', 'Описание', 'area'), state.hero),
        field(F('filmButton', 'Кнопка ролика'), state.hero), field(F('secondButton', 'Вторая кнопка (ведёт к контактам)', 'text', 'Пусто — кнопка скрыта'), state.hero),
        el('div', { class: 'ad-field' }, el('span', { text: 'Факты под кнопками' }),
          listEditor(state.hero.facts, [F('title', 'Крупно'), F('text', 'Подпись')], { itemName: 'факт', newItem: () => ({ title: 'Новый факт', text: '' }), label: (it) => it.title || 'Без названия' }))),
      group('Контакты', field(F('phone', 'Телефон'), state.contacts), field(F('email', 'Почта'), state.contacts), field(F('address', 'Адрес офиса'), state.contacts),
        field(F('hours', 'Часы работы', 'text', 'Пусто — строка не показывается'), state.contacts),
        field(F('vk', 'Группа ВКонтакте (ссылка)', 'text', 'Например: https://vk.ru/club226690189. Пусто — кнопки ВК скрыты.'), state.contacts),
        field(F('vkLabel', 'Текст кнопки ВК', 'text', 'Например: Наша группа в ВК'), state.contacts),
        field(F('endpoint', 'Куда отправлять заявки (URL обработчика)', 'text', 'Адрес вашего сервера или сервиса форм, принимающего POST с JSON {name, phone, msg}. Пусто — форма подскажет позвонить.'), state.contacts)),
      group('Поисковики и подвал', field(F('title', 'Заголовок вкладки браузера'), state.meta), field(F('description', 'Описание для поисковиков', 'area'), state.meta), field(F('text', 'Текст в подвале'), state.footer)),
    );
  }

  function buildSections(root) {
    state.sections ||= [];
    const secs = state.sections;
    root.append(el('p', { class: 'ad-field', text: 'Разделы идут на сайте в этом порядке. Глазок скрывает раздел, не удаляя его.' }));
    secs.forEach((s, i) => {
      const T = TYPES[s.type]; if (!T) return;
      const d = el('details', { class: 'ad-sec' + (s.show === false ? ' hidden-sec' : '') });
      if (openState.get(s)) d.open = true;
      d.addEventListener('toggle', () => { openState.set(s, d.open); if (d.open) scrollPreview(s.id); });
      const title = el('span', { class: 't', text: s.title || s.nav || T.name });
      d.append(el('summary', {}, title, el('span', { class: 'ad-badge', text: T.name }), el('span', { class: 'ad-ctrl' },
        ctrlBtn(s.show === false ? '◌' : '◉', s.show === false ? 'Показать раздел' : 'Скрыть раздел', () => { s.show = s.show === false; changed(); build(); }),
        ctrlBtn('↑', 'Выше', () => { move(secs, i, -1); changed(); build(); }, i === 0),
        ctrlBtn('↓', 'Ниже', () => { move(secs, i, 1); changed(); build(); }, i === secs.length - 1),
        s.type === 'contacts' || s.type === 'variants' ? null : ctrlBtn('✕', 'Удалить раздел', () => { if (confirm(`Удалить раздел «${title.textContent}» целиком?`)) { secs.splice(i, 1); changed(); build(); } }, false, 'del'))));
      const body = el('div', { class: 'body' });
      if (T.note) body.append(el('p', { class: 'ad-field', text: T.note }));
      for (const def of T.fields) {
        const f = field(def, s);
        if (def.key === 'title') f.addEventListener('input', () => { title.textContent = s.title || s.nav || T.name; });
        body.append(f);
      }
      if (T.item) {
        s.items ||= [];
        body.append(el('div', { class: 'ad-field' }, el('span', { text: 'Элементы' }),
          listEditor(s.items, T.item, { itemName: T.itemName, newItem: T.newItem, fixed: T.fixed, label: (it, i) => (T.fixed ? `${i + 1}. ` : '') + (it.title || 'Без названия') })));
      }
      d.append(body); root.append(d);
    });
    const sel = el('select', { 'aria-label': 'Тип нового раздела' });
    for (const t of ADDABLE) sel.append(el('option', { value: t, text: TYPES[t].name }));
    root.append(el('div', { class: 'ad-add' }, sel, el('button', { class: 'ad-btn small primary', type: 'button', text: '+ Добавить раздел', onclick: () => {
      const type = sel.value, s = { id: 'block-' + Date.now().toString(36), type, show: true, nav: '', kicker: '', title: 'Новый раздел', lead: '' };
      if (type === 'text') { s.text = 'Текст раздела.'; s.image = ''; } else s.items = [TYPES[type].newItem()];
      const ci = secs.findIndex((x) => x.type === 'contacts');
      secs.splice(ci < 0 ? secs.length : ci, 0, s); openState.set(s, true); changed(); build();
      setTimeout(() => scrollPreview(s.id), 400);
    } })));
  }

  function buildFilm(root) {
    state.film ||= {};
    root.append(el('p', { class: 'ad-field', text: 'Ролик «Как мы строим дома» — видеофайл video/komfort18.mp4 (для телефонов — video/komfort18-720.mp4). Подписи этапов, бегущая строка домов и логотип вшиты в видео, поэтому здесь они не меняются. Чтобы заменить ролик, положите новые файлы в папку video под теми же именами.' }));
    root.append(group('Финал', field(F('endButton', 'Кнопка в конце ролика'), state.film)));
  }

  function buildHelp(root) {
    const h = el('div', { class: 'ad-help' });
    const p = (t) => el('p', { text: t });
    const li = (...t) => el('li', {}, ...t);
    const code = (t) => el('code', { text: t });
    h.append(
      el('h3', { text: 'Как это работает' }),
      p('Всё, что вы меняете здесь, сразу видно в предпросмотре справа и автоматически хранится как черновик в этом браузере. На сайт изменения попадают, когда вы сохраните файл content.js в папку сайта.'),
      el('h3', { text: 'Chrome или Edge — сохранение в один клик' }),
      el('ol', {}, li('Нажмите «Сохранить в папку сайта».'), li('В первый раз выберите папку сайта — ту, где лежит index.html.'), li('Разрешите браузеру изменять файлы. Готово: content.js обновлён, загруженные фото сохранены в папку images, а прошлая версия — в content.backup.js.')),
      el('h3', { text: 'Другие браузеры' }),
      el('ol', {}, li('Нажмите «Скачать content.js».'), li('Замените им файл ', code('content.js'), ' в папке сайта.'), li('Загруженные фото в этом случае хранятся прямо внутри content.js.')),
      el('h3', { text: 'Если сайт уже на хостинге' }),
      p('Отредактируйте здесь, сохраните, затем загрузите на хостинг обновлённые content.js и папку images (через панель хостинга или FTP). Сам редактор ничего не меняет на сервере, поэтому файл admin.html можно не выкладывать.'),
    );
    root.append(h);
  }

  function build() {
    const root = $('#form'), y = root.scrollTop;
    root.textContent = '';
    ({ main: buildMain, sections: buildSections, film: buildFilm, help: buildHelp })[tab](root);
    root.scrollTop = y;
  }
  document.querySelectorAll('.ad-tabs button').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab;
    document.querySelectorAll('.ad-tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $('#form').scrollTop = 0; build();
  }));

  // ---------- подсказки о заглушках ----------
  function warnings() {
    const c = state.contacts || {}, w = [];
    if (!c.phone || /000-00-00/.test(c.phone)) w.push('телефон — заглушка');
    if (!c.email || /example\.com$/i.test(c.email)) w.push('почта — заглушка');
    if (!c.address || c.address === 'адрес офиса') w.push('адрес офиса не указан');
    if (c.vk !== '' && !/^https?:\/\/(m\.)?vk\.(com|ru)\/[^/\s]+/i.test(c.vk || '')) w.push('ссылка на группу ВКонтакте не указана');
    if (!c.endpoint) w.push('форма заявки никуда не отправляет (Основное → Контакты)');
    const box = $('#warnings');
    box.hidden = !w.length; box.textContent = '';
    if (w.length) box.append(el('b', { text: 'Перед публикацией проверьте:' }), document.createTextNode(w.join(' · ')));
  }

  // ---------- файл content.js ----------
  function serialize(c) {
    return '/* Содержимое сайта «Комфорт 18».\n * Удобнее всего менять его через редактор: откройте admin.html в браузере.\n' +
      ' * Можно править и вручную — это обычный JSON после «window.KOMFORT_CONTENT =». */\nwindow.KOMFORT_CONTENT = ' + JSON.stringify(c, null, 2) + ';\n';
  }
  function parseContent(text) {
    const m = text.match(/KOMFORT_CONTENT\s*=\s*(\{[\s\S]*\})\s*;?\s*$/); // «=» в шапке-комментарии не подходит: нужна «{»
    const data = JSON.parse(m ? m[1] : text);
    if (!data || !Array.isArray(data.sections)) throw new Error('нет списка разделов');
    return data;
  }
  function download() {
    const blob = new Blob([serialize(state)], { type: 'text/javascript' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'content.js' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setStatus('content.js скачан — замените им файл в папке сайта', 'ok');
  }
  $('#download').addEventListener('click', download);

  // фото из data:URL → файлы в images/ (только при сохранении в папку)
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  async function extractImages(obj, imgDir) {
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v)) {
        const ext = v.slice(11, v.indexOf(';')).replace('jpeg', 'jpg'), name = `u-${hash(v)}.${ext}`;
        const bin = atob(v.slice(v.indexOf(',') + 1)), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const w = await (await imgDir.getFileHandle(name, { create: true })).createWritable();
        await w.write(bytes); await w.close();
        obj[k] = 'images/' + name;
      } else if (v && typeof v === 'object') await extractImages(v, imgDir);
    }
  }
  async function readText(dir, name) { try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch { return null; } }

  $('#save').addEventListener('click', async () => {
    if (!window.showDirectoryPicker) {
      setStatus('Этот браузер не умеет сохранять в папку — скачиваю content.js', 'dirty');
      download(); return;
    }
    try {
      if (!dirHandle) {
        const h = await showDirectoryPicker({ id: 'komfort18-site', mode: 'readwrite' });
        if ((await readText(h, 'index.html')) === null || (await readText(h, 'content.js')) === null) {
          setStatus('В этой папке нет index.html и content.js — выберите папку сайта', 'err'); return;
        }
        dirHandle = h;
      }
      if ((await dirHandle.requestPermission({ mode: 'readwrite' })) !== 'granted') { setStatus('Нет разрешения на запись в папку', 'err'); return; }
      const out = clone(state);
      await extractImages(out, await dirHandle.getDirectoryHandle('images', { create: true }));
      const old = await readText(dirHandle, 'content.js');
      if (old !== null) { const b = await (await dirHandle.getFileHandle('content.backup.js', { create: true })).createWritable(); await b.write(old); await b.close(); }
      const w = await (await dirHandle.getFileHandle('content.js', { create: true })).createWritable();
      await w.write(serialize(out)); await w.close();
      state = out; published = clone(out); dirty = false; dropDraft(); build(); pushPreview();
      setStatus('Сохранено в папку сайта ✓ (прошлая версия — content.backup.js)', 'ok');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      console.error(err); setStatus('Не удалось сохранить: ' + (err && err.message || err), 'err');
    }
  });

  $('#import').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { state = ensureVariants(parseContent(await f.text())); changed(); build(); setStatus('Файл загружен — проверьте и сохраните', 'dirty'); }
    catch (err) { setStatus('Это не похоже на content.js: ' + err.message, 'err'); }
  });
  $('#revert').addEventListener('click', () => {
    if (!confirm('Отменить все правки и вернуть то, что сейчас опубликовано в content.js?')) return;
    state = clone(published); dirty = false; dropDraft(); build(); pushPreview(); warnings(); setStatus('Правки сброшены');
  });
  addEventListener('beforeunload', (e) => { if (dirty) { saveDraft(); e.preventDefault(); e.returnValue = ''; } });

  // ---------- старт: предложить черновик, если он отличается от опубликованного ----------
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    const d = raw && JSON.parse(raw);
    if (d && d.content && JSON.stringify(d.content) !== JSON.stringify(published)) {
      $('#draft-text').textContent = `Найден несохранённый черновик от ${new Date(d.at).toLocaleString('ru-RU')}.`;
      $('#draft-banner').hidden = false;
      $('#draft-use').onclick = () => { state = ensureVariants(d.content); $('#draft-banner').hidden = true; changed(); build(); };
      $('#draft-drop').onclick = () => { dropDraft(); $('#draft-banner').hidden = true; };
    }
  } catch { /* черновик повреждён — игнорируем */ }
  setStatus(window.KOMFORT_CONTENT ? 'Открыт опубликованный content.js' : 'content.js не найден — начните с нуля', window.KOMFORT_CONTENT ? '' : 'err');
  build(); warnings();
})();
