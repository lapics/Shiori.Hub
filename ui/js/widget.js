// Desktop widget in four variants. Follows the hub's theme.
import { $, q, esc, clock, hours, daysAgo, invoke, listen, appWindow, totals, streak, continueTarget, getSettings, setSetting } from './core.js';
import { applyTheme } from './theme.js';
import { setLanguage } from './i18n.js';
import { localize } from './names.js';

const SIZES = { card: [340, 212], slim: [340, 84], poster: [220, 340], stats: [340, 196] };
let layoutKey = '';

async function activity() {
  const perDay = new Map((await q('SELECT day, SUM(seconds) AS s FROM sessions WHERE day >= ? GROUP BY day', daysAgo(125))).map((r) => [r.day, r.s]));
  const offset = (new Date().getDay() + 6) % 7;
  return Array.from({ length: 17 * 7 + offset + 1 }, (_, i) => {
    const s = perDay.get(daysAgo(17 * 7 + offset - i)) || 0;
    return `<i data-l="${s < 60 ? 0 : s < 1500 ? 1 : s < 3600 ? 2 : s < 7200 ? 3 : 4}"></i>`;
  }).join('');
}

async function render() {
  const s = await getSettings();
  applyTheme(s);
  setLanguage(s.lang);
  const root = $('#w');
  const k = s.widgetSize / 100;
  const [w, h] = SIZES[s.widgetStyle] ?? SIZES.card;
  const height = !s.widgetStats && s.widgetStyle === 'card' ? h - 34 : h;
  root.className = s.widgetStyle;
  root.style.cssText = `zoom:${k}; width:${w}px; height:${height}px; background: rgba(var(--bg-rgb), ${s.widgetOpacity / 100})`;

  // Move the window only when the layout really changed, not on every progress update.
  const key = JSON.stringify([w, height, k, s.widgetCorner]);
  if (key !== layoutKey) {
    layoutKey = key;
    await invoke('widget_layout', { width: w * k, height: height * k, corner: s.widgetCorner, at: s.widgetPos });
  }

  const c = await continueTarget();
  await localize([c?.title]);
  const all = await totals();
  const days = await streak();
  const pct = c?.ep.duration ? (c.ep.position / c.ep.duration) * 100 : 0;
  const cover = c?.title.cover
    ? `<img class="poster" src="${esc(c.title.cover)}" alt="" draggable="false">`
    : '<span class="poster empty"><span class="figure"></span></span>';
  const name = c ? `<span data-raw>${esc(c.title.name)}</span>` : 'Shiori.Hub';
  const where = c ? `Серія ${c.ep.num} · ${clock(c.ep.position)}` : 'Ще нічого не дивились';
  const bar = c ? `<div class="bar"><i style="width:${pct}%"></i></div>` : '';
  const go = (label) => `<button class="primary" id="go">${label}</button>`;
  const label = c ? '▶︎ Продовжити' : 'Відкрити хаб';
  const foot = s.widgetStats
    ? `<div class="foot" data-stats><span><strong>${hours(all.seconds)}</strong> год</span><span><strong>${all.episodes}</strong> серій</span><span><strong>${days}</strong> дн. поспіль</span></div>` : '';

  const variants = {
    card: () => `<div class="now" data-tauri-drag-region>${cover}<div class="info" data-tauri-drag-region><b>${name}</b><span class="muted">${where}</span>${bar}${go(label)}</div></div>${foot}`,
    slim: () => `<div class="now" data-tauri-drag-region>${cover}<div class="info" data-tauri-drag-region><b>${name}</b><span class="muted">${where}</span>${bar}</div>${go('▶︎')}</div>`,
    poster: () => `${cover}<div class="info" data-tauri-drag-region><b>${name}</b><span class="muted">${where}</span>${bar}${go(label)}</div>${foot}`,
    stats: async () => `<div class="numbers" data-stats><span><strong>${hours(all.seconds)}</strong>годин</span><span><strong>${all.episodes}</strong>серій</span><span><strong>${days}</strong>поспіль</span></div>
      <div class="heat">${await activity()}</div>${go(c ? `▶︎ ${name}` : label)}`,
  };
  root.innerHTML = await (variants[s.widgetStyle] ?? variants.card)();
  $('#go').onclick = () => invoke('show_main', { action: c ? 'continue' : 'open' });
  for (const el of document.querySelectorAll('[data-stats]')) el.onclick = () => invoke('show_main', { action: 'stats' });
}

// Remember where the user dragged it.
let moveTimer = null;
appWindow.onMoved(({ payload }) => {
  clearTimeout(moveTimer);
  moveTimer = setTimeout(async () => {
    if ((await getSettings()).widgetCorner === 'free') await setSetting('widgetPos', [payload.x, payload.y]);
  }, 400);
});

listen('data-changed', render);
listen('settings-changed', render);
setInterval(render, 60000);
render();
