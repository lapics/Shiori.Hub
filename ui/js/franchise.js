// All parts of a series in watching order, from AniList relations.
import { one, q, now } from './core.js';
import { franchiseNodes } from './api.js';

const DAY = 86400;
const FOLLOW = ['PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY'];
const LIMIT = 60;

async function collect(start) {
  const seen = new Map();
  let frontier = [start];
  for (let round = 0; round < 12 && frontier.length && seen.size < LIMIT; round++) {
    const found = await franchiseNodes(frontier);
    for (const m of found) seen.set(m.id, m);
    frontier = [...new Set(found.flatMap((m) => m.relations.edges
      .filter((e) => FOLLOW.includes(e.relationType) && e.node.type === 'ANIME' && !seen.has(e.node.id))
      .map((e) => e.node.id)))].slice(0, 50);
  }
  return seen;
}

/** The main line is the prequel/sequel chain with the most TV seasons; everything else is extra. */
function mainLine(seen) {
  const chains = [];
  const done = new Set();
  for (const id of seen.keys()) {
    if (done.has(id)) continue;
    const chain = [];
    const queue = [id];
    done.add(id);
    while (queue.length) {
      const m = seen.get(queue.pop());
      chain.push(m.id);
      for (const e of m.relations.edges) {
        if ((e.relationType === 'PREQUEL' || e.relationType === 'SEQUEL') && seen.has(e.node.id) && !done.has(e.node.id)) {
          done.add(e.node.id);
          queue.push(e.node.id);
        }
      }
    }
    chains.push(chain);
  }
  const weight = (chain) => chain.filter((id) => seen.get(id).format === 'TV').length * 100 + chain.length;
  return new Set(chains.sort((a, b) => weight(b) - weight(a))[0]);
}

const when = (d) => (d.year ?? 9999) * 10000 + (d.month ?? 12) * 100 + (d.day ?? 31);

const running = new Map();

/** Parts sorted by release; fewer than two means there is no franchise to show.
 *  Several blocks of a page ask at once: they share one search. */
export function franchise(anilistId) {
  if (!running.has(anilistId)) running.set(anilistId, load(anilistId).finally(() => running.delete(anilistId)));
  return running.get(anilistId);
}

async function load(anilistId) {
  const key = `franchise:${anilistId}`;
  const row = await one('SELECT value, at FROM extra WHERE key = ?', key);
  if (row && now() - row.at < 3 * DAY) return JSON.parse(row.value);
  try {
    const seen = await collect(anilistId);
    const main = mainLine(seen);
    const parts = [...seen.values()]
      .filter((m) => !m.isAdult && m.status !== 'CANCELLED' && m.format !== 'MUSIC')
      .sort((a, b) => when(a.startDate) - when(b.startDate))
      .map((m) => ({
        ...m.card, format: m.format, year: m.startDate.year, extra: !main.has(m.id),
        announced: m.status === 'NOT_YET_RELEASED',
      }));
    await q('INSERT INTO extra(key, value, at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at',
      key, JSON.stringify(parts), now());
    return parts;
  } catch (e) {
    if (row) return JSON.parse(row.value);
    throw e;
  }
}

/** The next released part of the main line, if any. */
export function sequel(parts, anilistId) {
  const at = parts.findIndex((p) => p.anilist_id === anilistId);
  return at < 0 || parts[at].extra ? null : parts.slice(at + 1).find((p) => !p.extra && !p.announced) ?? null;
}
