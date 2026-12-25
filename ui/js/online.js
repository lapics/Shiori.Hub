// Client side of the online source: dubs and episodes by MyAnimeList id, then a playable stream.
import { invoke, q } from './core.js';

const cache = new Map();   // mal_id -> { dubs } or { error }
const loading = new Map();

/** What is already known, without waiting. */
export const cached = (title) => cache.get(title.mal_id);

export function load(title) {
  const id = title.mal_id;
  if (cache.has(id)) return Promise.resolve(cache.get(id));
  if (!loading.has(id)) {
    loading.set(id, invoke('online_sources', { malId: id })
      .then((dubs) => ({ dubs }), (e) => ({ dubs: [], error: String(e.message || e) }))
      .then((found) => { cache.set(id, found); loading.delete(id); return found; }));
  }
  return loading.get(id);
}

export const forget = (title) => cache.delete(title.mal_id);

/** { label } saved on the title, or null. */
export function saved(title) {
  try { return title?.online ? JSON.parse(title.online) : null; } catch { return null; }
}

/** The dub in use: the saved one, else the most complete. */
export const current = (title, dubs) => dubs.find((d) => d.label === saved(title)?.label) ?? dubs[0];

export async function setDub(titleId, label) {
  await q('UPDATE titles SET online = ? WHERE id = ?', JSON.stringify({ label }), titleId);
}

/** A stream for player.open, or a thrown message. */
export async function stream(title, episode) {
  const { dubs, error } = await load(title);
  const dub = current(title, dubs);
  if (!dub) throw new Error(error || 'Онлайн-озвучок не знайдено');
  const data = await invoke('online_resolve', { malId: title.mal_id, translationId: dub.id, episode });
  return { ...data, episodes: dub.episodes };
}
