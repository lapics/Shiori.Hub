// Hub: views and navigation.
import { $, $$, q, one, esc, now, invoke, listen, emit, appWindow, fileUrl, clock, hours, daysAgo, dayKey,
  totals, streak, continueTarget, getSettings, setSetting, MOBILE, WEB } from './core.js';
import * as api from './api.js';
import * as player from './player.js';
import { find, isLink } from './find.js';
import * as online from './online.js';
import { episodeNumber } from './subs.js';
import { applyTheme, THEMES } from './theme.js';
import { applyBackground } from './backgrounds.js';
import { settingsView, switchDesign } from './settings.js';
import { setLanguage, tr, locale } from './i18n.js';
import { localize, describe } from './names.js';
import { applyMascot, greeting } from './profile.js';
import { DEFAULT_HOTKEYS } from './keys.js';
import { franchise } from './franchise.js';
import * as fillers from './fillers.js';
import * as together from './together.js';
import * as account from './account.js';

const view = $('#view');
const toast = player.toast;
const LISTS = { none: 'Не в списку', watching: 'Дивлюсь', planned: 'В планах', completed: 'Завершено', dropped: 'Кинуто' };
const SORT_LABELS = { TRENDING: 'Зараз популярне', SEASONAL: 'Цей сезон', POPULAR: 'Найпопулярніші', TOP: 'Топ 100', NEWEST: 'Новинки' };
const browse = { sort: 'TRENDING', genre: '', year: '', page: 1, q: '' };
let current = ['home'];
let renderId = 0;
let pasteImage = null;   // set by the catalog page

const trail = [];   // pages to return to with the phone's "back"

export async function show(name, arg, back = false) {
  if (!back && (name !== current[0] || (name === 'title' && arg !== current[1]))) trail.push(current);
  if (trail.length > 30) trail.shift();
  current = [name, arg];
  const id = ++renderId;
  $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
  const page = document.createElement('div');
  await VIEWS[name](page, arg, id);
  if (id !== renderId) return;
  view.replaceChildren(page);
  view.scrollTop = 0;
}
const refresh = () => show(...current);

/** Called by the phone's "back" button and gesture. False: nothing left to close, leave the app. */
window.goBack = () => {
  if (!$('#together').hidden) $('#together-close').click();
  else if (player.isOpen()) player.back();
  else if (trail.length) show(...trail.pop(), true);
  else if (current[0] !== 'home') show('home', undefined, true);
  else return false;
  return true;
};

/** AniList only says whether another page exists, so numbers run up to the next one. */
function drawPager(box, hasNext, text) {
  const p = browse.page;
  if (p === 1 && !hasNext) return;
  const nums = [...new Set([1, p - 2, p - 1, p, hasNext ? p + 1 : p])].filter((n) => n >= 1).sort((a, b) => a - b);
  box.innerHTML = `<button data-page="${p - 1}" ${p === 1 ? 'disabled' : ''}>← Назад</button>
    ${nums.map((n) => `<button data-page="${n}" class="${n === p ? 'on' : ''}">${n}</button>`).join('')}
    <button data-page="${p + 1}" ${hasNext ? '' : 'disabled'}>Вперед →</button>`;
  $$('button', box).forEach((b) => { b.onclick = () => { browse.page = Number(b.dataset.page); show('catalog', text); }; });
}

const poster = (src) => (src ? `<img class="poster" src="${esc(src)}" alt="" loading="lazy">` : '<div class="poster"></div>');
const tile = (t, sub = '', progress) => `<div class="tile" data-id="${t.id ?? ''}" data-anilist="${t.anilist_id ?? ''}">
  ${poster(t.cover)}${progress != null ? `<div class="bar"><i style="width:${progress}%"></i></div><em class="mark">${Math.round(progress)}%</em>` : ''}
  <p data-raw>${esc(t.name)}</p><small>${esc(sub)}</small></div>`;
const stat = (value, label) => `<div class="card stat"><b>${value}</b><span>${label}</span></div>`;

function openTiles(root) {
  $$('.tile[data-id]', root).forEach((el) => { if (el.dataset.id) el.onclick = () => show('title', Number(el.dataset.id)); });
}

async function play(titleId, num) {
  await player.open(titleId, num, refresh);
}

async function playContinue() {
  const c = await continueTarget();
  if (c) await play(c.title.id, c.ep.num);
  else toast('Ще нічого продовжувати. Додайте аніме в каталозі.');
}

async function addTitle(m) {
  const old = m.anilist_id && await one('SELECT id FROM titles WHERE anilist_id = ?', m.anilist_id);
  if (old) return old.id;
  const row = await one(`INSERT INTO titles(anilist_id, mal_id, name, cover, banner, description, genres, rating, total, minutes, year, added_at, list)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'none') RETURNING id`,
    m.anilist_id ?? null, m.mal_id ?? null, m.original ?? m.name, m.cover ?? null, m.banner ?? null, m.description ?? '',
    m.genres ?? '[]', m.rating ?? null, m.total ?? null, m.minutes ?? null, m.year ?? null, now());
  emit('data-changed');
  return row.id;
}

async function addFolder(titleId) {
  const dir = await window.__TAURI__.dialog.open({ directory: true, title: tr('Тека з серіями') });
  if (!dir) return;
  const { videos, subs } = await invoke('scan_folder', { path: dir });
  if (!videos.length) return toast('У теці немає відеофайлів (mp4, mkv, webm)');
  videos.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  let numbers = videos.map(episodeNumber);
  // Ambiguous names: fall back to the file order.
  if (numbers.some((n) => n == null) || new Set(numbers).size !== numbers.length) numbers = videos.map((_, i) => i + 1);
  const stem = (p) => p.split(/[\\/]/).pop().replace(/\.[^.]+$/, '').toLowerCase();
  for (const [i, src] of videos.entries()) {
    const mine = subs.filter((s) => stem(s).startsWith(stem(src)) || (videos.length > 1 && episodeNumber(s) === numbers[i]));
    await q(`INSERT INTO episodes(title_id, num, src, subs) VALUES(?,?,?,?)
      ON CONFLICT(title_id, num) DO UPDATE SET src = excluded.src, subs = excluded.subs`,
      titleId, numbers[i], src, JSON.stringify(mine));
  }
  toast(`Додано серій: ${videos.length}`);
  refresh();
}

const VIEWS = {
  async home(page) {
    const s = await getSettings();
    const c = await continueTarget();
    const week = await totals(daysAgo(6));
    const days = await streak();
    const recent = await q(`SELECT t.*, MAX(e.last_at) AS at, SUM(e.watched) AS seen FROM titles t
      JOIN episodes e ON e.title_id = t.id WHERE e.last_at IS NOT NULL GROUP BY t.id ORDER BY at DESC LIMIT 12`);
    await localize([c?.title, ...recent]);
    const pct = c?.ep.duration ? (c.ep.position / c.ep.duration) * 100 : 0;
    const where = c ? `Серія ${c.ep.num}${c.title.total ? ` з ${c.title.total}` : ''} · ${clock(c.ep.position)}${c.ep.duration ? ` / ${clock(c.ep.duration)}` : ''}` : '';
    const actions = c ? `<div class="bar"><i style="width:${pct}%"></i></div>
      <div class="row"><button class="primary" id="go">▶︎ Продовжити</button><button id="more">Про тайтл</button></div>` : '';
    const empty = `<div class="card"><h1>${esc(greeting(s.nick))}</h1><p class="muted" style="margin:10px 0 16px">${MOBILE ? 'Знайдіть аніме в каталозі, виберіть озвучку та дивіться.' : 'Знайдіть аніме в каталозі й прикріпіть теку з серіями або посилання на відео.'}</p>
      <button class="primary" id="catalog">Відкрити каталог</button></div>`;
    const shelf = recent.map((t) => tile(t, `Переглянуто ${t.seen}${t.total ? ` з ${t.total}` : ''}`, t.total ? (t.seen / t.total) * 100 : null)).join('');

    if (s.design === 'shiori') {
      page.innerHTML = `
        ${c ? `<section class="spread">${c.title.banner ? `<img class="art" src="${esc(c.title.banner)}" alt="">` : ''}
            <div class="spine">栞</div>
            <div class="info"><span class="muted">${esc(greeting(s.nick))}. Ваша закладка тут</span><h1 data-raw>${esc(c.title.name)}</h1><div>${where}</div>${actions}</div>
            ${poster(c.title.cover)}</section>` : empty}
        <p class="sentence">За тиждень: <b>${hours(week.seconds)}</b> год, <b>${week.episodes}</b> серій, <b>${days}</b> дн. поспіль</p>
        ${recent.length ? `<h2>Полиця</h2><div class="shelf">${shelf}</div>` : ''}`;
    } else {
      page.innerHTML = `
        ${c ? `<h1 class="hello">${esc(greeting(s.nick))}</h1><div class="card hero">${poster(c.title.cover)}<div class="info">
            <span class="muted">Продовжити перегляд</span><h1 data-raw>${esc(c.title.name)}</h1><div>${where}</div>${actions}</div></div>` : empty}
        <h2>За 7 днів</h2><div class="stats">${stat(hours(week.seconds), 'годин')}${stat(week.episodes, 'серій')}${stat(days, 'днів поспіль')}</div>
        ${recent.length ? `<h2>Нещодавно</h2><div class="grid">${shelf}</div>` : ''}`;
    }
    if (c) {
      $('#go', page).onclick = playContinue;
      $('#more', page).onclick = () => show('title', c.title.id);
    } else $('#catalog', page).onclick = () => show('catalog');
    openTiles(page);
  },

  async catalog(page, text = '') {
    const years = Array.from({ length: new Date().getFullYear() - 1979 }, (_, i) => new Date().getFullYear() - i);
    if (browse.q !== text) { browse.q = text; browse.page = 1; }
    const filters = text ? '' : `<div class="filters">${Object.entries(SORT_LABELS).map(([k, v]) => `<button data-sort="${k}" class="${k === browse.sort ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="filters">
      <select id="cat-genre"><option value="">Будь-який жанр</option>${api.genres().map((g) => `<option value="${g}" ${g === browse.genre ? 'selected' : ''}>${g}</option>`).join('')}</select>
      <select id="cat-year" ${browse.sort === 'SEASONAL' ? 'disabled' : ''}><option value="">Будь-який рік</option>${years.map((y) => `<option value="${y}" ${y === browse.year ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <button id="cat-random">🎲 Випадкове</button></div>`;
    page.innerHTML = `<div class="row"><input type="search" id="s" class="grow" placeholder="Назва аніме або посилання з TikTok / Shorts / Reels…" value="${esc(text)}">
      <button id="byframe" ${MOBILE ? '' : 'title="Або вставте скріншот: Ctrl+V"'}>Знайти за кадром</button><input type="file" id="frame" accept="image/*" hidden></div>${filters}<h2>${text ? 'Результати' : SORT_LABELS[browse.sort]}</h2><div class="grid" id="res"><span class="muted">Завантаження…</span></div><div class="pager" id="pager"></div>`;
    const res = $('#res', page);
    const openTitle = async (m) => show('title', await addTitle(m));
    if (!text) {
      $$('[data-sort]', page).forEach((b) => { b.onclick = () => { browse.sort = b.dataset.sort; browse.page = 1; show('catalog'); }; });
      $('#cat-genre', page).onchange = (e) => { browse.genre = e.target.value; browse.page = 1; show('catalog'); };
      $('#cat-year', page).onchange = (e) => { browse.year = Number(e.target.value) || ''; browse.page = 1; show('catalog'); };
    }
    const input = $('#s', page);
    input.onkeydown = (e) => { if (e.key === 'Enter') show('catalog', input.value.trim()); };
    const openFound = async (anilistId, note) => {
      const m = await api.byId(anilistId);
      if (!m) return toast('AniList не має картки цього тайтлу');
      await localize([m]);
      await show('title', await addTitle(m));
      if (note) toast(note);
    };
    let lookedUp = false;
    const lookup = (source) => { lookedUp = true; return find(res, source, openFound, (name) => show('catalog', name)); };
    $('#byframe', page).onclick = () => $('#frame', page).click();
    $('#frame', page).onchange = (e) => e.target.files[0] && lookup({ image: e.target.files[0] });
    pasteImage = (image) => lookup({ image });
    input.addEventListener('paste', (e) => {
      const pasted = e.clipboardData.getData('text');
      if (isLink(pasted)) show('catalog', pasted.trim());
    });
    if (isLink(text)) return void lookup({ link: text });
    // Not awaited: the page appears at once, results arrive later.
    findTitles(text).then(async (found) => {
      const list = await localize(found);
      list.hasNext = found.hasNext;
      return list;
    }).then((list) => {
      if (lookedUp) return;   // a frame search has taken over the results area
      const ranked = !text && browse.sort === 'TOP';
      res.innerHTML = list.map((m, i) => tile(m, [ranked && `#${(browse.page - 1) * 50 + i + 1}`, m.year, m.total && `${m.total} сер.`, m.rating && `★ ${(m.rating / 10).toFixed(1)}`].filter(Boolean).join(' · '))).join('')
        || '<span class="muted">Нічого не знайдено</span>';
      // A click saves the card but puts it on no list until the user picks one.
      $$('.tile', res).forEach((el, i) => { el.onclick = () => openTitle(list[i]); });
      const random = $('#cat-random', page);
      if (random && list.length) random.onclick = () => openTitle(list[Math.floor(Math.random() * list.length)]);
      drawPager($('#pager', page), list.hasNext, text);
    }).catch((e) => { if (!lookedUp) res.innerHTML = `<span class="muted">${esc(e.message || 'Немає з’єднання')}</span>`; });
  },

  async lists(page, tab = 'watching') {
    const rows = await q(`SELECT t.*, (SELECT COUNT(*) FROM episodes e WHERE e.title_id = t.id AND e.watched = 1) AS seen
      FROM titles t WHERE ${tab === 'favorite' ? 'favorite = 1' : 'list = ?'} ORDER BY added_at DESC`, ...(tab === 'favorite' ? [] : [tab]));
    await localize(rows);
    const genres = [...new Set(rows.flatMap((t) => JSON.parse(t.genres || '[]')))].sort();
    page.innerHTML = `<div class="row">${Object.entries({ ...LISTS, favorite: 'Улюблені' }).filter(([k]) => k !== 'none').map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="card row" style="margin-top:16px"><b>Що подивитись?</b>
        <select id="genre"><option value="">Будь-який настрій</option>${genres.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select>
        <select id="len"><option value="">Будь-яка тривалість</option><option value="120">До 2 годин</option><option value="300">До 5 годин</option><option value="600">До 10 годин</option></select>
        <button class="primary" id="dice">Випадковий з «В планах»</button></div>
      <h2>Тайтлів: ${rows.length}</h2><div class="grid">${rows.map((t) => tile(t, `${t.seen}${t.total ? ` / ${t.total}` : ''} серій${t.my_score ? ` · моя ${t.my_score}` : ''}`,
        t.total ? (t.seen / t.total) * 100 : null)).join('')}</div>`;
    $$('[data-tab]', page).forEach((b) => { b.onclick = () => show('lists', b.dataset.tab); });
    $('#dice', page).onclick = async () => {
      const genre = $('#genre', page).value, max = Number($('#len', page).value);
      const pool = (await q("SELECT * FROM titles WHERE list = 'planned'")).filter((t) =>
        (!genre || JSON.parse(t.genres || '[]').includes(genre)) && (!max || (t.total && t.minutes && t.total * t.minutes <= max)));
      if (!pool.length) return toast('У «В планах» немає підходящих тайтлів');
      show('title', pool[Math.floor(Math.random() * pool.length)].id);
    };
    openTiles(page);
  },

  async title(page, id) {
    const t = await one('SELECT * FROM titles WHERE id = ?', id);
    if (!t) return VIEWS.home(page);
    const eps = await q('SELECT * FROM episodes WHERE title_id = ? ORDER BY num', id);
    await localize([t]);
    const shots = MOBILE ? [] : await invoke('list_shots', { title: t.original });
    const byNum = new Map(eps.map((e) => [e.num, e]));
    const found = t.mal_id ? online.cached(t) : { dubs: [] };
    const dubs = found?.dubs ?? [];
    const dub = online.current(t, dubs);
    const offered = new Set(dubs.flatMap((d) => d.episodes));
    const count = Math.min(2000, Math.max(t.total || 0, ...eps.map((e) => e.num), ...dubs.map((d) => d.episodes.at(-1))));
    const canPlay = (num) => !!byNum.get(num)?.src || offered.has(num);
    const all = Array.from({ length: count }, (_, i) => i + 1).filter(canPlay);
    const s = await getSettings();
    const marks = count >= fillers.LONG ? await fillers.skipped(t) : new Set();
    const unwanted = (n) => s.skipFiller && marks.has(n);
    const next = all.find((n) => !byNum.get(n)?.watched && !unwanted(n)) ?? all[0];
    page.innerHTML = `
      <div class="hero">${poster(t.cover)}<div class="info"><h1 data-raw>${esc(t.name)}</h1>
        <div class="muted">${[t.year, t.total && `${t.total} серій`, t.minutes && `${t.minutes} хв`, t.rating && `AniList ★ ${(t.rating / 10).toFixed(1)}`, ...JSON.parse(t.genres || '[]')].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="desc" data-raw>${esc(await describe(t, true) ?? t.description)}</div>

        <div class="online-panel">
          ${!found ? '<span class="muted">Завантаження озвучок…</span>'
            : `${next ? `<button class="primary" id="watch">▶︎ Серія ${next}</button>` : ''}
               ${dub ? `<select id="voice" title="Озвучка">${dubs.map((d) => `<option value="${esc(d.label)}" ${d === dub ? 'selected' : ''}>${esc(d.label)} · ${d.episodes.length > 1 ? `${d.episodes[0]}–${d.episodes.at(-1)}` : d.episodes[0]}</option>`).join('')}</select>`
                 : `<span class="muted">Онлайн-озвучок не знайдено</span><button id="retry">Шукати ще раз</button>`}`}
          <select id="list">${Object.entries(LISTS).map(([k, v]) => `<option value="${k}" ${k === t.list ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <select id="score"><option value="">Моя оцінка</option>${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => `<option ${n === t.my_score ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <button id="fav" class="${t.favorite ? 'on' : ''}">${t.favorite ? '♥︎ Улюблене' : '♡ В улюблені'}</button>
        </div>

        <details class="more-local"><summary>${MOBILE ? 'Своє посилання, видалити тайтл' : 'Локальні файли, посилання, видалити тайтл'}</summary>
          <div class="row"><button id="folder" ${MOBILE ? 'hidden' : ''}>Додати теку</button><button id="link">Додати посилання</button><button id="remove">Видалити</button></div>
          <div id="link-box" class="row" hidden><input type="number" id="lnum" min="1" value="${(eps.at(-1)?.num ?? 0) + 1}" style="width:80px">
            <input type="text" id="lurl" class="grow" placeholder="https://…/episode.mp4 або .m3u8"><button id="ladd" class="primary">Додати</button></div>
        </details>
      </div></div>
      <div id="franchise"></div>
      <h2>Серії</h2><div id="filler-bar" class="row" hidden></div><div class="eps">${count ? Array.from({ length: count }, (_, i) => {
        const e = byNum.get(i + 1);
        const playable = canPlay(i + 1);
        // Missing in the chosen dub: say which one will play.
        const other = playable && !e?.src && !dub?.episodes.includes(i + 1) ? online.having(t, dubs, i + 1)[0] : null;
        return `<button data-num="${i + 1}" class="${e?.watched ? 'seen' : ''} ${playable ? '' : 'nofile'} ${other ? 'other' : ''}" ${other ? `title="Озвучка: ${esc(other.label)}"` : ''}>${i + 1}${e?.duration ? `<i style="width:${(e.position / e.duration) * 100}%"></i>` : ''}</button>`;
      }).join('') : `<span class="muted">${MOBILE ? 'Онлайн-серій не знайдено' : 'Знайдіть тайтл онлайн або додайте теку з відео'}</span>`}</div>
      <h2>Нотатки</h2><textarea id="notes" placeholder="Враження, на чому зупинився…">${esc(t.notes)}</textarea>
      ${MOBILE ? '' : `<h2>Кадри</h2>${shots.length ? `<div class="row" style="margin-bottom:10px"><button id="openshots">Відкрити теку</button></div>
        <div class="shots">${shots.slice(0, 24).map((s) => `<img src="${esc(fileUrl(s))}" loading="lazy" alt="">`).join('')}</div>` : '<span class="muted">Натисніть C під час перегляду</span>'}`}
      <div id="similar"></div>`;

    const set = async (column, value) => {
      await q(`UPDATE titles SET ${column} = ? WHERE id = ?`, value, id);
      emit('data-changed');
    };
    // Both come from the network, so they are filled in when they arrive.
    showFranchise(page, t);
    showSimilar(page, t);
    describe(t).then((text) => { if (text) $('.desc', page).textContent = text; });
    if (dubs.length > 1) showPopularity(page, t, dubs);
    if (count >= fillers.LONG) showFillers(page, t, s);
    // player.open picks the local file if there is one, else the online stream.
    $$('.eps button', page).forEach((el) => { el.onclick = () => play(id, Number(el.dataset.num)); });
    if ($('#watch', page)) $('#watch', page).onclick = () => play(id, next);
    if ($('#voice', page)) $('#voice', page).onchange = async (e) => { await online.setDub(id, e.target.value); refresh(); };
    if ($('#retry', page)) $('#retry', page).onclick = () => { online.forget(t); refresh(); };
    // The page shows at once; dubs and episodes fill in when they arrive.
    if (!found) online.load(t).then(() => { if (current[0] === 'title' && current[1] === id && !player.isOpen()) refresh(); });
    $('#list', page).onchange = (e) => set('list', e.target.value);
    $('#score', page).onchange = (e) => set('my_score', e.target.value ? Number(e.target.value) : null);
    $('#fav', page).onclick = async () => { await set('favorite', t.favorite ? 0 : 1); refresh(); };
    $('#notes', page).onchange = (e) => set('notes', e.target.value);
    $('#folder', page).onclick = () => addFolder(id);
    $('#link', page).onclick = () => { $('#link-box', page).hidden = false; };
    $('#ladd', page).onclick = async () => {
      const url = $('#lurl', page).value.trim(), num = Number($('#lnum', page).value);
      if (!/^https?:\/\//i.test(url) || !(num >= 1)) return toast('Вкажіть номер серії та посилання http(s)');
      await q('INSERT INTO episodes(title_id, num, src) VALUES(?,?,?) ON CONFLICT(title_id, num) DO UPDATE SET src = excluded.src', id, num, url);
      refresh();
    };
    if (shots.length) $('#openshots', page).onclick = () => invoke('open_shots', { title: t.original });
    $('#remove', page).onclick = async () => {
      const ok = await window.__TAURI__.dialog.ask(tr(`Видалити «${t.name}» зі списків? Відеофайли та статистика годин залишаться.`), { title: tr('Видалення'), kind: 'warning' });
      if (!ok) return;
      await q('DELETE FROM episodes WHERE title_id = ?', id);
      await q('DELETE FROM titles WHERE id = ?', id);
      emit('data-changed');
      show('lists');
    };
  },

  async stats(page) {
    const [all, month, week] = [await totals(), await totals(daysAgo(29)), await totals(daysAgo(6))];
    const perDay = new Map((await q('SELECT day, SUM(seconds) AS s FROM sessions WHERE day >= ? GROUP BY day', daysAgo(370))).map((r) => [r.day, r.s]));
    const rows = await q('SELECT t.genres, SUM(s.seconds) AS s FROM sessions s JOIN titles t ON t.id = s.title_id GROUP BY t.id');
    const genres = new Map();
    for (const r of rows) for (const g of JSON.parse(r.genres || '[]')) genres.set(g, (genres.get(g) || 0) + r.s);
    const top = [...genres].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const avg = await one('SELECT AVG(my_score) AS a FROM titles WHERE my_score IS NOT NULL');
    const favs = await q('SELECT * FROM titles WHERE favorite = 1');
    const history = await q(`SELECT s.*, t.name, t.mal_id FROM sessions s LEFT JOIN titles t ON t.id = s.title_id ORDER BY s.started_at DESC LIMIT 30`);
    await localize([...favs, ...history]);
    // Columns are weeks, rows Monday to Sunday.
    const offset = (new Date().getDay() + 6) % 7;
    const cells = Array.from({ length: 52 * 7 + offset + 1 }, (_, i) => {
      const day = daysAgo(52 * 7 + offset - i), s = perDay.get(day) || 0;
      const level = s < 60 ? 0 : s < 1500 ? 1 : s < 3600 ? 2 : s < 7200 ? 3 : 4;
      return `<i data-l="${level}" title="${day}: ${Math.round(s / 60)} хв"></i>`;
    }).join('');
    const period = (label, x) => `<h2>${label}</h2><div class="stats">${stat(hours(x.seconds), 'годин')}${stat(x.episodes, 'серій')}${stat(x.days, 'днів з переглядом')}</div>`;
    page.innerHTML = `<h1>Статистика</h1>
      ${period('За весь час', all)}${period('За 30 днів', month)}${period('За 7 днів', week)}
      <h2>Активність</h2><div class="card"><div class="heat">${cells}</div></div>
      <div class="stats" style="margin-top:12px">${stat(await streak(), 'стрік, днів')}${stat(avg.a ? avg.a.toFixed(1) : '—', 'моя середня оцінка')}</div>
      <h2>Жанри</h2>${top.length ? top.map(([g, s]) => `<div class="genre"><span>${esc(g)}</span><div class="bar"><i style="width:${(s / top[0][1]) * 100}%"></i></div><span class="muted">${hours(s)} год</span></div>`).join('') : '<span class="muted">З’явиться після перегляду</span>'}
      <h2>Улюблені</h2>${favs.length ? `<div class="grid">${favs.map((t) => tile(t)).join('')}</div>` : '<span class="muted">Позначте тайтл серцем</span>'}
      <h2>Історія</h2>${history.length ? `<table>${history.map((h) => `<tr><td class="muted">${new Date(h.started_at * 1000).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</td>
        ${h.name ? `<td data-raw>${esc(h.name)}</td>` : '<td>Видалений тайтл</td>'}<td>Серія ${h.num}</td><td class="muted">${clock(h.seconds)}</td></tr>`).join('')}</table>` : '<span class="muted">Поки порожньо</span>'}`;
    openTiles(page);
  },

  async calendar(page) {
    const mine = await q(`SELECT * FROM titles WHERE anilist_id IS NOT NULL AND (list IN ('watching', 'planned') OR favorite = 1)`);
    await localize(mine);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const from = Math.floor(today / 1000);
    let list;
    try { list = await api.airing(mine.map((t) => t.anilist_id), from - 1, from + 7 * 86400); } catch (e) {
      page.innerHTML = `<h1>Календар</h1><p class="muted">${esc(navigator.onLine ? e.message : 'Немає з’єднання')}</p>`;
      return;
    }
    const byId = new Map(mine.map((t) => [t.anilist_id, t]));
    const days = new Map();
    for (const item of list) {
      const key = dayKey(new Date(item.airingAt * 1000));
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(item);
    }
    const heading = (at) => {
      const date = new Date(at * 1000);
      const ahead = Math.round((new Date(date).setHours(0, 0, 0, 0) - today) / 86400000);
      if (ahead < 2) return `<h2>${ahead ? 'Завтра' : 'Сьогодні'}</h2>`;
      const name = date.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
      return `<h2 data-raw>${esc(name[0].toUpperCase() + name.slice(1))}</h2>`;
    };
    const time = (at) => new Date(at * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
    page.innerHTML = `<h1>Календар</h1><p class="muted">Виходи на тиждень для тайтлів із «Дивлюсь», «В планах» та улюблених. Час — показ у Японії за вашим годинником, озвучка з’являється пізніше.</p>
      ${list.length ? [...days.values()].map((items) => `${heading(items[0].airingAt)}<div class="grid">${items.map((i) =>
        tile(byId.get(i.mediaId), `Серія ${i.episode} · ${time(i.airingAt)}`)).join('')}</div>`).join('')
        : '<span class="muted">Цього тижня з ваших списків нічого не виходить. Додайте онгоїнг із каталогу.</span>'}`;
    openTiles(page);
  },

  async settings(page, tab = 'look') {
    await settingsView(page, tab, { open: (next) => show('settings', next), changed: applySettings, toast, checkUpdate: () => checkUpdate(true) });
  },
};

/** Re-applies whatever a saved setting touches. keys = null means everything (startup). */
async function applySettings(keys) {
  const s = await getSettings();
  setLanguage(s.lang);
  $$('#design-switch button').forEach((b) => b.classList.toggle('on', b.dataset.pickDesign === s.design));
  const touched = (...names) => !keys || keys.some((k) => names.some((n) => k.startsWith(n)));
  applyTheme(s);
  player.configure(s);
  if (MOBILE) window.Phone?.bars(!!THEMES[s.theme]?.light, (THEMES[s.theme] ?? THEMES.graphite).bg);
  if (touched('lang') && !MOBILE) await invoke('set_tray_labels', { labels: ['Відкрити хаб', 'Показати / сховати віджет', 'Вимкнути «клік-крізь»', 'Вийти'].map(tr) });
  if (touched('bg')) await applyBackground(s);
  if (touched('mascot')) await applyMascot(s);
  if (touched('hotkeys') && !MOBILE) {
    const map = Object.entries(s.hotkeys ?? DEFAULT_HOTKEYS).filter(([, combo]) => combo);
    const failed = await invoke('set_hotkeys', { keys: map.map(([action, combo]) => [combo, action]) });
    if (failed.length && keys) toast(`Зайнято іншою програмою: ${failed.join(', ')}`);
  }
  if (keys?.includes('widget') && !MOBILE) await invoke('set_widget', { visible: s.widget });
  if (touched('widgetCorner')) await setSetting('widgetPos', null);
  emit('settings-changed');
}

/** Cyrillic queries are matched by their Ukrainian or Russian titles, everything else by AniList. */
async function findTitles(text) {
  if (!text) return api.discover(browse);
  if (!/[\u0400-\u04ff]/.test(text)) return api.search(text, browse.page);
  const { lang } = await getSettings();
  const ids = await invoke('search_names', { text, lang });
  return ids.length ? api.byMalIds(ids) : api.search(text, browse.page);
}

/** Creates the local card of a franchise part and shows it. */
async function openPart(part) {
  const old = await one('SELECT id FROM titles WHERE anilist_id = ?', part.anilist_id);
  if (old) return show('title', old.id);
  const from = renderId;
  try {
    // Lists saved by older versions have no description, so the card is still to be fetched.
    const full = part.description !== undefined ? part : await api.byId(part.anilist_id);
    if (!full) return toast('AniList не має картки цього тайтлу');
    if (from !== renderId) return;   // gone to another page while AniList was silent
    show('title', await addTitle(full));
  } catch (e) {
    toast(navigator.onLine ? e.message : 'Немає з’єднання');
  }
}
player.onPart(openPart);
document.addEventListener('anilist-wait', (e) => toast(`AniList просить зачекати, повторю за ${e.detail} с`));

// Someone in the room is watching this: open the same episode here.
together.init(async ({ anilist, num }) => {
  let row = await one('SELECT id FROM titles WHERE anilist_id = ?', anilist);
  if (!row) {
    const full = await api.byId(anilist);
    if (!full) return;
    row = { id: await addTitle(full) };
  }
  await play(row.id, num);
});

/** A row of titles people recommend after this one, without the parts of its own franchise. */
async function showSimilar(page, t) {
  if (!t.anilist_id) return;
  const key = `similar2:${t.anilist_id}`;
  const row = await one('SELECT value, at FROM extra WHERE key = ?', key);
  let list = row && JSON.parse(row.value);
  if (!row || now() - row.at > 14 * 86400) {
    try {
      list = await api.recommendations(t.anilist_id);
      await q('INSERT INTO extra(key, value, at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at', key, JSON.stringify(list), now());
    } catch (e) { /* the saved list, if any */ }
  }
  const own = new Set((await franchise(t.anilist_id).catch(() => [])).map((p) => p.anilist_id));
  list = (list ?? []).filter((m) => !own.has(m.anilist_id)).slice(0, 14);
  if (!list.length) return;
  await localize(list);
  const box = $('#similar', page);
  box.innerHTML = `<h2>Схоже на це</h2><div class="shelf">${list.map((m) => tile(m, [m.year, m.rating && `★ ${(m.rating / 10).toFixed(1)}`].filter(Boolean).join(' · '))).join('')}</div>`;
  $$('.tile', box).forEach((el, i) => { el.onclick = () => openPart(list[i]); });
}

/** Share of views next to each dub, the most watched first. */
async function showPopularity(page, t, dubs) {
  const share = await online.popularity(t);
  const select = $('#voice', page);
  if (!select || !Object.keys(share).length) return;
  const id = new Map(dubs.map((d) => [d.label, d.id]));
  const of = (option) => share[id.get(option.value)] ?? -1;
  const chosen = select.value;
  for (const option of [...select.options].sort((a, b) => of(b) - of(a))) {
    if (of(option) >= 0) {
      // Drawn by CSS: not part of the text, so the closed list shows the name alone.
      option.style.setProperty('--share', of(option) / 100);
      option.dataset.share = of(option) < 1 ? '<1%' : `${Math.round(of(option))}%`;
    }
    select.append(option);
  }
  select.value = chosen;
  select.title = 'Озвучка. Відсоток — частка переглядів в Anixart';
}

const FORMATS = { TV: 'Сезон', TV_SHORT: 'Короткі серії', MOVIE: 'Фільм', OVA: 'OVA', ONA: 'ONA', SPECIAL: 'Спешл' };

async function showFranchise(page, t) {
  if (!t.anilist_id) return;
  let parts;
  try { parts = await franchise(t.anilist_id); } catch (e) { return; }
  if (parts.length < 2) return;
  await localize(parts);
  const mine = new Map((await q(`SELECT t.anilist_id, t.list, SUM(e.watched) AS seen FROM titles t LEFT JOIN episodes e ON e.title_id = t.id
    GROUP BY t.id`)).map((r) => [r.anilist_id, r]));
  const state = (p) => {
    if (p.announced) return 'Анонс';
    const row = mine.get(p.anilist_id);
    if (row?.list === 'completed' || (p.total && row?.seen >= p.total)) return '✓ Переглянуто';
    return row?.seen ? `Переглянуто ${row.seen}` : '';
  };
  const box = $('#franchise', page);
  const { franchiseOpen } = await getSettings();
  box.innerHTML = `<details ${franchiseOpen ? 'open' : ''}><summary><h2>Франшиза · ${parts.length}</h2></summary><div class="parts">${parts.map((p, i) => `
    <button data-part="${i}" class="${p.anilist_id === t.anilist_id ? 'on' : ''} ${p.extra ? 'extra' : ''}">
      <b>${i + 1}</b><span data-raw>${esc(p.name)}</span>
      <small>${FORMATS[p.format] ?? ''}</small><small>${p.year ?? ''}</small>
      <small>${p.extra ? 'Додатково' : ''}</small><em>${state(p)}</em></button>`).join('')}</div></details>`;
  // Collapsed stays collapsed on every title.
  $('details', box).ontoggle = (e) => setSetting('franchiseOpen', e.target.open);
  $$('[data-part]', box).forEach((b) => {
    const part = parts[Number(b.dataset.part)];
    if (part.anilist_id !== t.anilist_id) b.onclick = () => openPart(part);
  });
}

/** Marks filler and mixed episodes and offers to skip the former. */
async function showFillers(page, t, s) {
  const map = await fillers.fillers(t);
  if (!Object.keys(map).length) return;
  const buttons = $$('.eps button', page);
  for (const b of buttons) {
    const kind = map[b.dataset.num];
    if (!kind) continue;
    b.classList.add(kind);
    b.title = [kind === 'filler' ? 'Філер' : 'Частково філер', b.title].filter(Boolean).join(' · ');
  }
  const bar = $('#filler-bar', page);
  bar.innerHTML = `<span class="key-filler">Філер</span><span class="key-mixed">Частково філер</span>
    <label class="row"><input type="checkbox" class="switch" ${s.skipFiller ? 'checked' : ''}><span>Пропускати філери</span></label>`;
  bar.hidden = false;
  const apply = (on) => $('.eps', page).classList.toggle('canon', on);
  apply(s.skipFiller);
  $('input', bar).onchange = async (e) => {
    await setSetting('skipFiller', e.target.checked);
    player.configure(await getSettings());
    refresh();
  };
}

/** Looks for a newer release; `manual` also reports when there is none. */
async function checkUpdate(manual) {
  let info;
  try { info = await invoke('check_update'); } catch (e) {
    if (manual) toast(`Не вдалося перевірити оновлення: ${e}`);
    return;
  }
  if (!info.newer) {
    if (manual) toast('У вас остання версія');
    return;
  }
  const card = $('#update');
  const [install, later] = $$('button', card);
  $('span', card).textContent = `Доступна версія ${info.version}`;
  install.textContent = info.installed ? 'Оновити' : 'Завантажити';
  install.onclick = async () => {
    install.disabled = true;
    install.textContent = 'Завантаження…';
    try {
      await player.close();
      await invoke('install_update');
    } catch (e) {
      toast(`Не вдалося оновити: ${e}`);
    }
    install.disabled = false;
    install.textContent = info.installed ? 'Оновити' : 'Завантажити';
  };
  later.onclick = () => { card.hidden = true; };
  card.hidden = false;
}

$$('#design-switch button').forEach((b) => {
  b.onclick = async () => {
    await switchDesign(b.dataset.pickDesign, applySettings);
    if (!player.isOpen()) refresh();
  };
});
// Ctrl+V with a screenshot, from any page, looks the anime up by the picture.
document.addEventListener('paste', (e) => {
  const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
  if (!file || player.isOpen()) return;
  e.preventDefault();
  if (current[0] === 'catalog') pasteImage(file);
  else show('catalog').then(() => pasteImage(file));
});
$$('#nav button').forEach((b) => { b.onclick = () => show(b.dataset.view); });
$('#win-min').onclick = () => appWindow.minimize();
$('#win-max').onclick = () => appWindow.toggleMaximize();
$('#win-close').onclick = async () => {
  if (player.isOpen()) await player.close();
  await appWindow.hide();
};

listen('hotkey', (e) => player.action(e.payload));
listen('click-through', (e) => player.lockChanged(e.payload));
listen('hidden', (e) => { if (e.payload === 'main' && player.isOpen()) player.close(); });
listen('action', (e) => {
  if (e.payload === 'continue') playContinue();
  else if (e.payload === 'stats') show('stats');
});

await applySettings(null);
await show('home');
account.init({
  playing: player.isOpen,
  lists: () => { if (!player.isOpen() && ['home', 'lists', 'stats', 'calendar'].includes(current[0])) refresh(); },
});
if (WEB?.google) {
  await account.resumeGoogle().catch((e) => toast(e.message));
  await show('settings', 'account');
}
checkUpdate(false);
// The app lives in the tray for days.
setInterval(() => checkUpdate(false), 6 * 3600 * 1000);
