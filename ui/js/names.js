// Anime titles in the chosen language, remembered in the database.
import { q, invoke, now, getSettings } from './core.js';

const RETRY_EMPTY = 7 * 24 * 3600;

/**
 * Replaces .name of each item (which needs .mal_id) with the localized title.
 * The original stays in .original: it is what gets stored and what names screenshot folders.
 */
export async function localize(items) {
  const list = items.filter(Boolean);
  for (const item of list) item.original ??= item.name;
  const { lang } = await getSettings();
  if (lang !== 'uk' && lang !== 'ru') {
    for (const item of list) item.name = item.original;
    return items;
  }
  const ids = [...new Set(list.map((i) => i.mal_id).filter(Boolean))];
  if (!ids.length) return items;
  const marks = ids.map(() => '?').join(',');
  const cached = new Map((await q(`SELECT * FROM names WHERE lang = ? AND mal_id IN (${marks})`, lang, ...ids))
    .filter((r) => r.name || now() - r.at < RETRY_EMPTY).map((r) => [r.mal_id, r.name]));
  const missing = ids.filter((id) => !cached.has(id));
  if (missing.length) {
    try {
      const found = await invoke('anime_names', { ids: missing, lang });
      for (const id of missing) {
        const name = found[id] ?? '';
        cached.set(id, name);
        await q('INSERT OR REPLACE INTO names(mal_id, lang, name, at) VALUES(?,?,?,?)', id, lang, name, now());
      }
    } catch { /* offline: keep the original titles and try again next time */ }
  }
  for (const item of list) item.name = cached.get(item.mal_id) || item.original;
  return items;
}
