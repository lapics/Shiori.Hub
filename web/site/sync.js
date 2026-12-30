// The same as src-tauri/src/sync.rs, for the database in the browser: merging of the records of other devices.
// Both must give equal results, or the devices would keep sending each other the same title. Checked by web/test.mjs.
const LISTS = ['none', 'watching', 'planned', 'completed', 'dropped'];
const CARD = ['mal_id', 'name', 'cover', 'banner', 'description', 'genres', 'rating', 'total', 'minutes', 'year'];

const sorted = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : null);
const metaText = (r) => JSON.stringify(r.meta);
/** Order of the bytes in UTF-8, which is the order of code points. */
function order(a, b) {
  const [x, y] = [[...a], [...b]];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0);
  return x.length - y.length;
}

const sameEpisode = (a, b) => !!a && !!b && a.last_at === b.last_at && a.position === b.position && a.duration === b.duration && a.watched === b.watched;
/** The latest viewing wins; an episode once watched stays watched. */
function mergeEpisode(a, b) {
  const later = b.last_at - a.last_at || b.position - a.position || b.duration - a.duration;
  return { ...(later > 0 ? b : a), watched: a.watched || b.watched };
}

export function fromJson(v) {
  const episodes = new Map();
  for (const e of Array.isArray(v.eps) ? v.eps : []) {
    const [num, position, duration, watched, last_at] = e ?? [];
    if ([num, watched, last_at].every(Number.isInteger) && [position, duration].every(Number.isFinite)) {
      episodes.set(num, { position, duration, watched: watched !== 0, last_at });
    }
  }
  const whole = (n) => (Number.isInteger(n) ? n : 0);
  return { card: v.card ?? null, meta: sorted(v.meta), meta_at: whole(v.meta_at), deleted_at: whole(v.deleted_at), episodes };
}

export const toJson = (r, id) => ({ id, card: r.card, meta: r.meta, meta_at: r.meta_at, deleted_at: r.deleted_at,
  eps: [...r.episodes].sort((a, b) => a[0] - b[0]).map(([num, e]) => [num, e.position, e.duration, e.watched ? 1 : 0, e.last_at]) });

const deleted = (r) => r.deleted_at > 0 && r.meta_at <= r.deleted_at && !r.episodes.size;
const same = (a, b) => metaText(a) === metaText(b) && a.meta_at === b.meta_at && a.deleted_at === b.deleted_at
  && a.episodes.size === b.episodes.size && [...a.episodes].every(([num, e]) => sameEpisode(e, b.episodes.get(num)));

export function merge(a, b) {
  const newer = b.meta_at - a.meta_at || order(metaText(b), metaText(a));
  const { meta, meta_at } = newer > 0 ? b : a;
  const deleted_at = Math.max(a.deleted_at, b.deleted_at);
  const episodes = new Map(a.episodes);
  for (const [num, e] of b.episodes) episodes.set(num, episodes.has(num) ? mergeEpisode(episodes.get(num), e) : e);
  // Viewings before the title was deleted went away with it.
  for (const [num, e] of episodes) if (e.last_at * 1000 <= deleted_at) episodes.delete(num);
  return { card: a.card ?? b.card, meta, meta_at, deleted_at, episodes };
}

/** `all(sql, params)` runs one statement and returns its rows. */
export function syncing(all) {
  const one = (sql, ...params) => all(sql, params)[0];

  function load(anilistId) {
    const at = one('SELECT meta_at, deleted_at FROM sync WHERE anilist_id = ?', anilistId);
    const record = { card: null, meta: null, meta_at: at?.meta_at ?? 0, deleted_at: at?.deleted_at ?? 0, episodes: new Map() };
    const t = one('SELECT * FROM titles WHERE anilist_id = ?', anilistId);
    if (!t) return record;
    record.meta = { dub: t.online, favorite: t.favorite, list: t.list, notes: t.notes, score: t.my_score };
    record.card = Object.fromEntries(CARD.map((k) => [k, t[k]]));
    const round = (n) => Math.round((n ?? 0) * 10) / 10;
    for (const e of all('SELECT num, position, duration, watched, last_at FROM episodes WHERE title_id = ? AND last_at IS NOT NULL', [t.id])) {
      record.episodes.set(e.num, { position: round(e.position), duration: round(e.duration), watched: !!e.watched, last_at: e.last_at });
    }
    return record;
  }

  function applyOne(value) {
    const { id } = value;
    if (!Number.isInteger(id)) return false;
    const remote = fromJson(value);
    const local = load(id);
    const merged = merge(local, remote);
    const changed = !same(merged, local);
    let row = one('SELECT id FROM titles WHERE anilist_id = ?', id)?.id;
    if (deleted(merged)) {
      // A card that was only opened here, without any marks, may be on the screen right now.
      if (row !== undefined && local.meta?.list !== 'none') {
        all('DELETE FROM episodes WHERE title_id = ?', [row]);
        all('DELETE FROM titles WHERE id = ?', [row]);
      }
    } else if (changed) {
      const { card, meta } = merged;
      const str = (v) => (typeof v === 'string' ? v : null);
      const int = (v) => (Number.isInteger(v) ? v : null);
      row ??= one(`INSERT INTO titles(anilist_id, mal_id, name, cover, banner, description, genres, rating, total, minutes, year, added_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?, unixepoch()) RETURNING id`, id, int(card?.mal_id), str(card?.name) ?? '?', str(card?.cover), str(card?.banner),
        str(card?.description) ?? '', str(card?.genres) ?? '[]', int(card?.rating), int(card?.total), int(card?.minutes), int(card?.year)).id;
      all('UPDATE titles SET list = ?, my_score = ?, notes = ?, favorite = ?, online = ? WHERE id = ?',
        [LISTS.includes(meta?.list) ? meta.list : 'none', int(meta?.score), str(meta?.notes) ?? '', int(meta?.favorite) ?? 0, str(meta?.dub), row]);
      for (const [num, e] of merged.episodes) {
        if (sameEpisode(e, local.episodes.get(num))) continue;
        all(`INSERT INTO episodes(title_id, num, position, duration, watched, last_at) VALUES(?,?,?,?,?,?)
          ON CONFLICT(title_id, num) DO UPDATE SET position = excluded.position, duration = excluded.duration,
            watched = excluded.watched, last_at = excluded.last_at`, [row, num, e.position, e.duration, e.watched ? 1 : 0, e.last_at]);
      }
      for (const num of local.episodes.keys()) {
        if (!merged.episodes.has(num)) all('UPDATE episodes SET position = 0, watched = 0, last_at = NULL WHERE title_id = ? AND num = ?', [row, num]);
      }
    }
    // If the cloud lacks something of ours, the merged record goes back there.
    all(`INSERT INTO sync(anilist_id, meta_at, deleted_at, rev) VALUES(?1, ?2, ?3, ?4)
      ON CONFLICT(anilist_id) DO UPDATE SET meta_at = ?2, deleted_at = ?3, rev = CASE WHEN ?4 THEN rev + 1 ELSE 0 END`,
      [id, merged.meta_at, merged.deleted_at, same(merged, remote) ? 0 : 1]);
    return changed;
  }

  return {
    apply(records) {
      all('BEGIN');
      try {
        all("INSERT OR REPLACE INTO extra(key, value, at) VALUES('sync-applying', '1', 0)");
        const changed = records.filter(applyOne).length;
        all("DELETE FROM extra WHERE key = 'sync-applying'");
        all('COMMIT');
        return changed;
      } catch (e) {
        all('ROLLBACK');
        throw e;
      }
    },
    /** Prepares everything on this device to be sent to an account it has not been used with. */
    start() {
      // What was deleted here before must not delete anything in the other account.
      all('DELETE FROM sync WHERE anilist_id NOT IN (SELECT anilist_id FROM titles WHERE anilist_id IS NOT NULL)');
      all('UPDATE sync SET deleted_at = 0');
      all(`INSERT INTO sync(anilist_id, meta_at)
        SELECT t.anilist_id, 1000 * MAX(COALESCE(t.added_at, 0), COALESCE((SELECT MAX(last_at) FROM episodes WHERE title_id = t.id), 0))
        FROM titles t WHERE t.anilist_id IS NOT NULL AND (t.list != 'none' OR t.my_score IS NOT NULL OR t.favorite OR t.notes != ''
          OR t.online IS NOT NULL OR EXISTS (SELECT 1 FROM episodes WHERE title_id = t.id AND last_at IS NOT NULL))
        ON CONFLICT(anilist_id) DO UPDATE SET meta_at = MAX(meta_at, excluded.meta_at)`);
      all('UPDATE sync SET rev = rev + 1');
    },
    /** Records with unsent changes, at most `limit`: [{ id, rev, record }]. */
    pending: (limit) => all('SELECT anilist_id AS id, rev FROM sync WHERE rev > 0 LIMIT ?', [limit]).map(({ id, rev }) => ({ id, rev, record: toJson(load(id), id) })),
    /** Marks as sent, unless the title changed again meanwhile. */
    sent: (list) => { for (const [id, rev] of list) all('UPDATE sync SET rev = 0 WHERE anilist_id = ? AND rev = ?', [id, rev]); },
  };
}
