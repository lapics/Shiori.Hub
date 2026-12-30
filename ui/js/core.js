// Shared helpers and the database layer (used by the hub and the widget).
import { DEFAULTS } from './theme.js';
const T = window.__TAURI__;
/** A phone or a tablet: another layout, and no tray, widget, files or window of its own. */
export const MOBILE = !!window.WEB || /Android|iPhone|iPad/.test(navigator.userAgent);
/** Opened as a site: web/site/web.js stands in for the native side. */
export const WEB = window.WEB;
if (MOBILE) document.documentElement.dataset.mobile = '';
export const invoke = T.core.invoke;
export const fileUrl = T.core.convertFileSrc;
export const listen = T.event.listen;
export const emit = T.event.emit;
export const appWindow = T.window.getCurrentWindow();

export const q = (sql, ...params) => invoke('db', { sql, params });
export const one = async (sql, ...params) => (await q(sql, ...params))[0];

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const now = () => Math.floor(Date.now() / 1000);

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayKey(d);
};

export const clock = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return (h ? `${h}:${String(m).padStart(2, '0')}` : m) + `:${String(s % 60).padStart(2, '0')}`;
};
export const hours = (s) => (s >= 36000 ? Math.round(s / 3600) : Math.round((s || 0) / 360) / 10);

export async function getSettings() {
  const rows = await q('SELECT key, value FROM settings');
  const saved = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
  return { ...DEFAULTS, ...saved };
}
export const setSetting = (key, value) =>
  q('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));

export async function streak() {
  const days = new Set((await q('SELECT day FROM sessions GROUP BY day HAVING SUM(seconds) >= 60')).map((r) => r.day));
  // Today not watched yet does not break the streak.
  let i = days.has(daysAgo(0)) ? 0 : 1, n = 0;
  while (days.has(daysAgo(i++))) n++;
  return n;
}

export async function totals(since = '0000') {
  const t = await one('SELECT COALESCE(SUM(seconds), 0) AS seconds, COUNT(DISTINCT day) AS days FROM sessions WHERE day >= ?', since);
  const c = await one('SELECT COUNT(*) AS episodes FROM completions WHERE day >= ?', since);
  return { ...t, ...c };
}

/** The episode "Continue" should open: an unfinished one, or the one after the last finished. */
export async function continueTarget() {
  const rows = await q(`SELECT t.*, e.num, e.watched FROM episodes e JOIN titles t ON t.id = e.title_id
    WHERE e.last_at IS NOT NULL AND t.list != 'dropped' ORDER BY e.last_at DESC LIMIT 30`);
  for (const r of rows) {
    const ep = r.watched
      ? await one('SELECT * FROM episodes WHERE title_id = ? AND num > ? AND src IS NOT NULL AND watched = 0 ORDER BY num LIMIT 1', r.id, r.num)
      : await one('SELECT * FROM episodes WHERE title_id = ? AND num = ?', r.id, r.num);
    if (ep) return { title: r, ep };
    // Online title: the next episode has no row yet.
    if (r.online && r.watched && (!r.total || r.num < r.total)) return { title: r, ep: { num: r.num + 1, position: 0, duration: 0, watched: 0 } };
  }
  return null;
}
