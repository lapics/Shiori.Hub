// Which episodes of a long series are filler, from animefillerlist.com.
import { invoke, one, q, now } from './core.js';

/** Series shorter than this have no filler worth marking. */
export const LONG = 50;
const WEEK = 7 * 86400;

const plain = (s) => String(s ?? '').toLowerCase().replace(/&#0?39;|&amp;/g, '').replace(/[^a-z0-9]/g, '');

/** Exact name matches only: a wrong list would hide episodes that matter. */
async function slugFor(names) {
  const html = await invoke('filler_page', { slug: '' });
  const wanted = names.map(plain).filter(Boolean);
  for (const [, slug, label] of html.matchAll(/<a href="\/shows\/([^"/]+)">([^<]+)<\/a>/g)) {
    // "Attack on Titan (Shingeki no Kyojin)" carries both names.
    const variants = [label, label.replace(/\(.*\)/, ''), /\((.*)\)/.exec(label)?.[1]].map(plain);
    if (variants.some((v) => v && wanted.includes(v))) return slug;
  }
  return null;
}

async function cached(title) {
  const row = await one('SELECT value, at FROM extra WHERE key = ?', `filler:${title.id}`);
  return row && { map: JSON.parse(row.value), fresh: now() - row.at < WEEK };
}

/** { episode number: 'filler' | 'mixed' }. Empty when the site does not know the series. */
export async function fillers(title) {
  const old = await cached(title);
  if (old?.fresh) return old.map;
  try {
    const slug = await slugFor([title.original ?? title.name]);
    const map = {};
    if (slug) {
      const html = await invoke('filler_page', { slug });
      for (const [, kind, num] of html.matchAll(/<tr class="([^"]*?) (?:odd|even)" id="eps-(\d+)"/g)) {
        if (kind === 'filler') map[num] = 'filler';
        else if (kind.startsWith('mixed')) map[num] = 'mixed';
      }
    }
    await q('INSERT INTO extra(key, value, at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at',
      `filler:${title.id}`, JSON.stringify(map), now());
    return map;
  } catch (e) {
    return old?.map ?? {};
  }
}

/** Episode numbers to jump over; only what is already saved, so the player never waits. */
export async function skipped(title) {
  const saved = await cached(title);
  return new Set(Object.entries(saved?.map ?? {}).filter(([, kind]) => kind === 'filler').map(([num]) => Number(num)));
}
