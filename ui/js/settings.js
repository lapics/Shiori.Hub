// Settings page: design, background, profile, widget, playback, keys, system.
import { $, $$, esc, q, invoke, fileUrl, getSettings, setSetting, totals, hours, MOBILE, WEB } from './core.js';
import { DEFAULTS, THEMES, FONTS, DESIGNS } from './theme.js';
import { SCENES } from './backgrounds.js';
import { rankFor } from './profile.js';
import { tr } from './i18n.js';
import { CLIENT_ID } from './discord.js';
import * as account from './account.js';
import { ACTIONS, DEFAULT_KEYS, DEFAULT_HOTKEYS, keyName } from './keys.js';

const TABS = { account: 'Акаунт', look: 'Вигляд', background: 'Фон', profile: 'Профіль', widget: 'Віджет', playback: 'Перегляд', keys: 'Клавіші', system: 'Система' };
if (MOBILE) for (const tab of ['widget', 'keys']) delete TABS[tab];

const row = (label, control, hint = '') => `<div class="set"><div><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</div><div class="row">${control}</div></div>`;
const toggle = (key, s) => `<input type="checkbox" class="switch" data-key="${key}" ${s[key] ? 'checked' : ''}>`;
const range = (key, s, min, max, step = 1, unit = '') =>
  `<input type="range" data-key="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${s[key]}"><output>${s[key]}${unit}</output>`;
const select = (key, s, options) =>
  `<select data-key="${key}">${options.map(([v, label]) => `<option value="${v}" ${String(s[key]) === String(v) ? 'selected' : ''}>${label}</option>`).join('')}</select>`;
const card = (attr, value, active, inner) => `<button class="choice ${active ? 'on' : ''}" ${attr}="${value}">${inner}</button>`;

const pickFile = (title, extensions) => window.__TAURI__.dialog.open({ title: tr(title), filters: [{ name: tr(title), extensions }] });

/** Switches between Legacy and New; each keeps its own palette, accent, font and corners. */
export async function switchDesign(next, changed) {
  const s = await getSettings();
  if (s.design === next) return;
  const looks = { ...s.looks, [s.design]: { theme: s.theme, accent: s.accent, font: s.font, radius: s.radius } };
  const values = { design: next, looks, ...DESIGNS[next].set, ...looks[next] };
  for (const [k, v] of Object.entries(values)) await setSetting(k, v);
  await changed(Object.keys(values));
}

const GOOGLE_LOGO = `<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

/** What the account page says about syncing right now. */
function syncText() {
  const s = account.state();
  if (s.busy) return 'Синхронізація…';
  if (s.error) return s.error;
  return s.at ? `Синхронізовано о ${new Date(s.at * 1000).toTimeString().slice(0, 5)}` : 'Ще не синхронізовано';
}

const PAGES = {
  account: () => (account.user() ? `
    ${row('Ви увійшли', '<button id="acc-out">Вийти з акаунта</button>', `<span data-raw>${esc(account.user().email)}</span>`)}
    <div id="acc-verify" hidden>${row('Підтвердьте пошту', '<button id="acc-resend">Надіслати ще раз</button>', 'Відкрийте посилання з листа, гляньте й у спамі. Без цього не вийде відновити забутий пароль.')}</div>
    ${row('Синхронізація', '<button id="acc-sync">Синхронізувати зараз</button>', `<span id="acc-state">${esc(syncText())}</span>`)}
    <p class="muted">Синхронізуються списки, оцінки, улюблене, нотатки, вибрана озвучка та місце, де ви зупинилися. Файли, кадри, статистика годин і налаштування лишаються на цьому пристрої.</p>
    <details class="danger"><summary>Видалити акаунт</summary>
      <p class="muted">Акаунт і все, що збережено в хмарі, буде видалено назавжди. Списки на цьому пристрої залишаться.</p>
      <form id="acc-delete" class="row">${account.user().google ? '<span class="muted">Google попросить увійти ще раз.</span>' : '<input type="password" name="password" placeholder="Пароль" autocomplete="current-password" required>'}<button>Видалити назавжди</button></form></details>` : `
    <form id="acc-form">
      <p class="muted">Акаунт не обов’язковий. З ним списки та прогрес однакові на всіх ваших пристроях, без нього все зберігається лише тут.</p>
      <input type="email" name="email" placeholder="Пошта" autocomplete="username" required>
      <input type="password" name="password" placeholder="Пароль, від 6 символів" autocomplete="current-password" minlength="6" required>
      <div class="row"><button class="primary" value="signIn">Увійти в акаунт</button><button value="signUp">Створити акаунт</button><span class="grow"></span><button type="button" id="acc-reset" class="plain">Забули пароль?</button></div>
      <p id="acc-error" role="alert"></p>
    </form>
    ${account.googleAvailable() ? `<div id="acc-google"><button type="button">${GOOGLE_LOGO}<span>Увійти через Google</span></button></div>` : ''}`),

  look: (s) => `
    ${row('Мова', select('lang', s, [['uk', 'Українська'], ['en', 'English'], ['ru', 'Русский']]), 'Інтерфейс і назви аніме')}
    <h2>Дизайн</h2><div class="choices wide">${Object.entries(DESIGNS).map(([k, d]) => card('data-design-pick', k, s.design === k,
      `<span class="mini ${k}"><i></i><i></i><i></i></span><b data-raw>${d.name}</b>${MOBILE ? '' : `<small>${d.hint}</small>`}`)).join('')}</div>
    <h2>Палітра</h2><div class="choices">${Object.entries(THEMES).map(([k, t]) => card('data-theme-pick', k, s.theme === k,
      `<span class="swatch" style="background:rgb(${t.bg});color:${t.accent}">●</span><b>${t.name}</b>`)).join('')}</div>
    <h2>Деталі</h2>
    ${row('Колір акценту', `<input type="color" data-key="accent" value="${s.accent || THEMES[s.theme].accent}"><button data-clear="accent">З палітри</button>`)}
    ${row('Шрифт', select('font', s, Object.entries(FONTS).map(([k, f]) => [k, f.name])))}
    ${row('Масштаб інтерфейсу', range('scale', s, 80, 140, 5, '%'))}
    ${row('Заокруглення кутів', range('radius', s, 0, 22, 1, 'px'))}
    ${row('Щільність панелей', range('panel', s, 0, 300, 10, '%'))}
    ${row('Розмиття скла', range('glass', s, 0, 30, 1, 'px'), 'Видно, коли увімкнено фон')}
    ${MOBILE ? '' : row('Розмір постерів', range('tile', s, 110, 240, 5, 'px'))}`,

  background: (s) => `
    <h2>Бібліотека фонів</h2><div class="choices scenes">
      ${card('data-bg', 'none', s.bg === 'none', '<span class="preview"></span><b>Без фону</b>')}
      ${Object.entries(SCENES).map(([k, x]) => card('data-bg', k, s.bg === k, `<canvas class="preview" width="240" height="136" data-scene="${k}"></canvas><b>${x.name}</b>`)).join('')}
      ${card('data-bg', 'banner', s.bg === 'banner', '<span class="preview glyph">▤</span><b>Банер поточного аніме</b>')}
      ${MOBILE ? '' : card('data-bg', 'file', s.bg === 'file', '<span class="preview glyph">＋</span><b>Свої шпалери</b>')}
    </div>
    ${MOBILE ? '' : row('Свої шпалери', '<button data-pick="bgFile">Вибрати файл</button>',
      s.bgFile ? esc(s.bgFile.split(/[\\/]/).pop()) : 'Картинка, GIF або відео. Відеошпалери з Wallpaper Engine (mp4) теж підходять.')}
    ${row('Затемнення', range('bgDim', s, 0, 90, 5, '%'))}
    ${row('Розмиття фону', range('bgBlur', s, 0, 30, 1, 'px'))}
    ${row('Швидкість анімації', range('bgSpeed', s, 20, 250, 10, '%'))}
    ${row('Кількість частинок', range('bgDensity', s, 20, 250, 10, '%'))}
    ${MOBILE ? '' : row('Пауза, коли вікно неактивне', toggle('bgPause', s), 'Під час відео та в згорнутому вікні фон і так зупиняється')}`,

  profile: async (s) => {
    const all = await totals();
    const rank = rankFor(all.seconds);
    return `
    <div class="card profile">${s.avatar ? `<img src="${esc(fileUrl(s.avatar))}" alt="">` : '<span class="face"></span>'}
      <div>${s.nick ? `<h1 data-raw>${esc(s.nick)}</h1>` : '<h1>Без імені</h1>'}<div class="muted">${rank.name} · ${hours(all.seconds)} год перегляду</div>
      ${rank.next ? `<div class="bar"><i style="width:${rank.progress}%"></i></div><small class="muted">До звання «${rank.next.name}» — ${rank.left} год</small>` : ''}</div></div>
    <h2>Ви</h2>
    ${row('Нікнейм', `<input type="text" data-key="nick" maxlength="30" value="${esc(s.nick)}">`)}
    ${MOBILE ? '' : row('Аватар', '<button data-pick="avatar">Вибрати</button><button data-clear="avatar">Прибрати</button>')}
    <h2>Персонаж на екрані</h2>
    ${row('Показувати', toggle('mascot', s), MOBILE ? '' : 'Натисніть на персонажа, і він щось скаже')}
    ${MOBILE ? '' : row('Своя картинка', '<button data-pick="mascotFile">Вибрати</button><button data-clear="mascotFile">Стандартний</button>', 'Найкраще PNG з прозорим фоном')}
    ${row('Сторона', select('mascotSide', s, [['right', 'Праворуч'], ['left', 'Ліворуч']]))}
    ${row('Розмір', range('mascotSize', s, 100, 520, 10, 'px'))}
    ${row('Видимість', range('mascotOpacity', s, 5, 100, 5, '%'))}`;
  },

  widget: (s) => `
    ${row('Віджет на робочому столі', toggle('widget', s))}
    <h2>Варіант</h2><div class="choices">${[['card', 'Картка', 'Постер, серія, кнопка'], ['slim', 'Смужка', 'Найменший'],
      ['poster', 'Постер', 'Велика обкладинка'], ['stats', 'Статистика', 'Цифри та активність']]
      .map(([k, n, h]) => card('data-widget', k, s.widgetStyle === k, `<span class="shape ${k}"></span><b>${n}</b><small>${h}</small>`)).join('')}</div>
    <h2>Розташування й вигляд</h2>
    ${row('Кут екрана', select('widgetCorner', s, [['br', 'Праворуч унизу'], ['bl', 'Ліворуч унизу'], ['tr', 'Праворуч угорі'], ['tl', 'Ліворуч угорі'], ['free', 'Де перетягну']]))}
    ${row('Розмір', range('widgetSize', s, 80, 150, 5, '%'))}
    ${row('Щільність фону', range('widgetOpacity', s, 10, 100, 5, '%'))}
    ${row('Коротка статистика внизу', toggle('widgetStats', s), 'Для варіантів «Картка» та «Постер»')}`,

  playback: (s) => `
    <h2>Опенінги та ендінги</h2>
    ${row('Авто-скіп опенінгу', toggle('autoSkip', s), 'Коли таймінги є в базі AniSkip')}
    ${row('Авто-скіп ендінгу', toggle('autoSkipEd', s))}
    ${row('Ручний скіп', range('skipSeconds', s, 30, 150, 5, ' с'))}
    <h2>Серії</h2>
    ${row('Вмикати наступну серію', toggle('autoNext', s))}
    ${row('Таймер перед наступною', range('countdown', s, 3, 20, 1, ' с'))}
    ${row('Крок перемотки', select('seekStep', s, [[5, '5 с'], [10, '10 с'], [15, '15 с'], [30, '30 с']]))}
    ${row('Швидкість за замовчуванням', select('speed', s, [[0.75, '0.75×'], [1, '1×'], [1.25, '1.25×'], [1.5, '1.5×'], [2, '2×']]))}
    ${CLIENT_ID ? `<h2>Discord</h2>${row('Показувати, що я дивлюся', toggle('discord', s), 'Назва та номер серії у вашому статусі')}` : ''}
    <h2>Субтитри</h2>
    ${row('Розмір', range('subSize', s, 60, 200, 10, '%'))}
    ${row('Темна підкладка', range('subBack', s, 0, 100, 5, '%'))}`,

  keys: (s) => `
    <p class="muted">Натисніть на клавішу в таблиці, а потім нову. Esc скасовує, Delete прибирає. Для «звідусіль» потрібен Ctrl або Alt.</p>
    <table><tr class="muted"><td>Дія</td><td>У вікні</td><td>Звідусіль</td></tr>${Object.entries(ACTIONS).map(([a, label]) => `<tr><td>${label}</td>
      <td><button class="key" data-bind="keys" data-action="${a}">${keyName((s.keys ?? DEFAULT_KEYS)[a])}</button></td>
      <td><button class="key" data-bind="hotkeys" data-action="${a}">${keyName((s.hotkeys ?? DEFAULT_HOTKEYS)[a])}</button></td></tr>`).join('')}</table>
    <div class="row" style="margin-top:14px"><button data-clear="keys,hotkeys">Повернути стандартні</button></div>`,

  system: async () => `
    ${WEB ? '' : row('Оновлення', '<button id="check-update">Перевірити</button>')}
    ${MOBILE ? '' : row('Запускати разом із Windows', `<input type="checkbox" class="switch" id="autostart" ${await window.__TAURI__.autostart.isEnabled() ? 'checked' : ''}>`)}
    ${MOBILE ? '' : row('Резервна копія профілю', '<button id="backup">Зберегти копію</button>', 'Списки, статистика й налаштування одним файлом')}
    ${row('Скинути вигляд', '<button id="reset">Скинути</button>', 'Тайтли та статистика залишаться')}`,
};

/** ctx: { changed(key) — re-apply appearance, redraw() — rebuild this page, toast(text) } */
export async function settingsView(page, tab, ctx) {
  const s = await getSettings();
  page.innerHTML = `<h1>Налаштування</h1><div class="tabs">${Object.entries(TABS).filter(([k]) => k !== 'account' || account.available()).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="panel">${await PAGES[tab](s)}</div>`;
  $$('[data-tab]', page).forEach((b) => { b.onclick = () => ctx.open(b.dataset.tab); });
  requestAnimationFrame(() => $('.tabs .on', page)?.scrollIntoView({ block: 'nearest', inline: 'center' }));

  const save = async (values, redraw = true) => {
    for (const [k, v] of Object.entries(values)) await setSetting(k, v);
    await ctx.changed(Object.keys(values));
    if (redraw) ctx.open(tab);
  };

  $$('[data-key]', page).forEach((el) => {
    const key = el.dataset.key;
    if (el.type === 'range') el.oninput = () => { el.nextElementSibling.textContent = el.value + el.dataset.unit; };
    el.onchange = () => {
      const numeric = el.type === 'range' || typeof DEFAULTS[key] === 'number';
      save({ [key]: el.type === 'checkbox' ? el.checked : numeric ? Number(el.value) : el.value }, key === 'nick');
    };
  });
  $$('[data-clear]', page).forEach((b) => { b.onclick = () => save(Object.fromEntries(b.dataset.clear.split(',').map((k) => [k, DEFAULTS[k]]))); });
  $$('[data-design-pick]', page).forEach((b) => { b.onclick = () => switchDesign(b.dataset.designPick, ctx.changed).then(() => ctx.open(tab)); });
  $$('[data-theme-pick]', page).forEach((b) => { b.onclick = () => save({ theme: b.dataset.themePick, accent: '' }); });
  $$('[data-widget]', page).forEach((b) => { b.onclick = () => save({ widgetStyle: b.dataset.widget }); });

  const chooseBackground = async () => {
    const file = await pickFile('Шпалери', ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mkv', 'mov']);
    if (file) await save({ bg: 'file', bgFile: file });
  };
  $$('[data-bg]', page).forEach((b) => { b.onclick = () => (b.dataset.bg === 'file' && !s.bgFile ? chooseBackground() : save({ bg: b.dataset.bg })); });
  $$('[data-pick]', page).forEach((b) => {
    b.onclick = async () => {
      if (b.dataset.pick === 'bgFile') return chooseBackground();
      const file = await pickFile('Картинка', ['png', 'jpg', 'jpeg', 'webp', 'gif']);
      if (file) await save({ [b.dataset.pick]: file });
    };
  });
  for (const canvas of $$('canvas[data-scene]', page)) {
    const scene = SCENES[canvas.dataset.scene];
    scene.draw(canvas.getContext('2d'), canvas.width, canvas.height, 13.6, scene.setup(canvas.width, canvas.height, 0.5));
  }
  if (tab === 'profile' && s.avatar) await invoke('allow_media', { path: s.avatar });

  $$('[data-bind]', page).forEach((b) => {
    b.onclick = () => {
      const { bind, action } = b.dataset;
      b.textContent = 'натисніть…';
      b.classList.add('on');
      const capture = (e) => {
        // The page was left while waiting for a key.
        if (!b.isConnected) return window.removeEventListener('keydown', capture, true);
        e.preventDefault();
        e.stopImmediatePropagation();
        if (/^(Control|Alt|Shift|Meta)/.test(e.code)) return;
        const global = bind === 'hotkeys';
        const map = { ...(s[bind] ?? (global ? DEFAULT_HOTKEYS : DEFAULT_KEYS)) };
        let value = e.code;
        if (e.code === 'Delete') value = '';
        else if (global) {
          if (e.code !== 'Escape' && !e.ctrlKey && !e.altKey) return ctx.toast('Додайте Ctrl або Alt');
          value = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.code].filter(Boolean).join('+');
        }
        window.removeEventListener('keydown', capture, true);
        if (e.code === 'Escape' && !(e.ctrlKey || e.altKey)) return ctx.open(tab);
        // One key does one thing.
        if (value) for (const other in map) if (map[other] === value) map[other] = '';
        map[action] = value;
        save({ [bind]: map });
      };
      window.addEventListener('keydown', capture, true);
    };
  });

  if (tab === 'account') accountPage(page, ctx);
  if (tab === 'system') {
    if (!WEB) $('#check-update', page).onclick = () => ctx.checkUpdate();
    if (!MOBILE) $('#autostart', page).onchange = (e) => (e.target.checked ? window.__TAURI__.autostart.enable() : window.__TAURI__.autostart.disable());
    if (!MOBILE) $('#backup', page).onclick = async () => {
      const path = await window.__TAURI__.dialog.save({ defaultPath: 'shiori-backup.db', filters: [{ name: tr('База'), extensions: ['db'] }] });
      if (!path) return;
      try { await q('VACUUM INTO ?', path); ctx.toast('Копію збережено'); }
      catch { ctx.toast('Не вдалося зберегти: виберіть нову назву файлу'); }
    };
    $('#reset', page).onclick = async () => {
      const look = ['design', 'theme', 'accent', 'font', 'scale', 'radius', 'panel', 'glass', 'tile', 'bg', 'bgDim', 'bgBlur', 'bgSpeed', 'bgDensity', 'mascot', 'mascotFile', 'mascotSize', 'mascotOpacity', 'mascotSide'];
      await save(Object.fromEntries(look.map((k) => [k, DEFAULTS[k]])));
      ctx.toast('Вигляд скинуто');
    };
  }
}

/** Errors of the Rust side are plain strings that start with a small letter. */
const sentence = (s) => { const text = tr(String(s)); return text[0].toUpperCase() + text.slice(1); };

function accountPage(page, ctx) {
  const redraw = () => { if (page.isConnected) ctx.open('account'); };
  account.watch(() => {
    const line = $('#acc-state', page);
    if (line && account.user()) line.textContent = syncText();
    else if (line) redraw();   // signed out from elsewhere
  });
  /** Runs an action with the form locked and shows its error in place. */
  const run = async (form, action) => {
    const controls = $$('input, button', form);
    controls.forEach((el) => { el.disabled = true; });
    try { return await action(); } catch (e) { return e; } finally { controls.forEach((el) => { el.disabled = false; }); }
  };

  const form = $('#acc-form', page);
  if (form) {
    const error = $('#acc-error', page);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const action = e.submitter?.value === 'signUp' ? account.signUp : account.signIn;
      const [email, password] = [form.email.value, form.password.value];
      error.textContent = '';
      const failed = await run(form, () => action(email, password));
      if (failed) error.textContent = failed.message;
      else redraw();
    };
    const google = $('#acc-google button', page);
    if (google) {
      const label = $('span', google);
      let waiting = false;
      google.onclick = async () => {
        if (waiting) return account.cancelGoogle();
        waiting = true;
        error.textContent = '';
        label.textContent = 'Чекаю на браузер… Скасувати';
        try { await account.signInGoogle(); redraw(); } catch (e) { error.textContent = e.message ?? sentence(e); }
        waiting = false;
        label.textContent = 'Увійти через Google';
      };
    }
    $('#acc-reset', page).onclick = async () => {
      const email = form.email.value;
      error.textContent = '';
      if (!form.email.reportValidity()) return;
      const answer = await run(form, () => account.resetPassword(email));
      // Whether such an account exists is not told: anyone could check a stranger's address.
      if (answer instanceof Error && answer.code !== 'EMAIL_NOT_FOUND') error.textContent = answer.message;
      else ctx.toast('Якщо такий акаунт є, лист для зміни пароля вже в дорозі');
    };
    return;
  }
  const reminder = $('#acc-verify', page);
  // Unknown (no connection) shows nothing: a reminder must not be wrong.
  const verify = async () => { reminder.hidden = await account.checkEmail() !== false; };
  const back = () => { if (page.isConnected) verify(); else window.removeEventListener('focus', back); };
  verify().then(() => { if (!reminder.hidden) window.addEventListener('focus', back); });
  $('#acc-resend', page).onclick = async (e) => {
    e.target.disabled = true;
    try { await account.confirmEmail(); ctx.toast('Лист надіслано'); } catch (error) { ctx.toast(error.message); }
    e.target.disabled = false;
  };
  $('#acc-out', page).onclick = () => { account.signOut(); redraw(); };
  $('#acc-sync', page).onclick = () => account.sync();
  $('#acc-delete', page).onsubmit = async (e) => {
    e.preventDefault();
    const password = e.target.password?.value;
    const failed = await run(e.target, () => account.remove(password));
    if (failed) return ctx.toast(failed.message ?? sentence(failed));
    ctx.toast('Акаунт видалено');
    redraw();
  };
}
