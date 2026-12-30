//! What changed in the lists since the last sync, and merging of the records of other devices.
//! The network part is in ui/js/account.js.
//!
//! A record is one title: its card, the user's marks (list, score, notes, favourite, dub) with the time
//! they were last changed, and the episodes with their positions. Merging two records gives the same
//! result in any order, so devices end up equal whichever of them writes last.
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use tauri::State;

use crate::{err, Db};

/// `rev` counts the changes not yet sent; the triggers see every write, wherever it comes from.
pub const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS sync(
  anilist_id INTEGER PRIMARY KEY, meta_at INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0);
DROP TRIGGER IF EXISTS sync_title;
CREATE TRIGGER sync_title AFTER UPDATE OF list, my_score, notes, favorite, online ON titles
WHEN new.anilist_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM extra WHERE key = 'sync-applying')
  AND (old.list IS NOT new.list OR old.my_score IS NOT new.my_score OR old.notes IS NOT new.notes
    OR old.favorite IS NOT new.favorite OR old.online IS NOT new.online)
BEGIN
  INSERT INTO sync(anilist_id, meta_at, rev) VALUES(new.anilist_id, CAST(unixepoch('subsec') * 1000 AS INTEGER), 1)
  ON CONFLICT(anilist_id) DO UPDATE SET meta_at = excluded.meta_at, rev = rev + 1;
END;
DROP TRIGGER IF EXISTS sync_episode;
CREATE TRIGGER sync_episode AFTER UPDATE OF position, watched, last_at ON episodes
WHEN new.last_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM extra WHERE key = 'sync-applying')
BEGIN
  INSERT INTO sync(anilist_id, rev) SELECT anilist_id, 1 FROM titles WHERE id = new.title_id AND anilist_id IS NOT NULL
  ON CONFLICT(anilist_id) DO UPDATE SET rev = rev + 1;
END;
DROP TRIGGER IF EXISTS sync_delete;
CREATE TRIGGER sync_delete AFTER DELETE ON titles
WHEN old.anilist_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM extra WHERE key = 'sync-applying')
BEGIN
  INSERT INTO sync(anilist_id, deleted_at, rev) VALUES(old.anilist_id, CAST(unixepoch('subsec') * 1000 AS INTEGER), 1)
  ON CONFLICT(anilist_id) DO UPDATE SET deleted_at = excluded.deleted_at, rev = rev + 1;
END;
";

#[derive(Clone, Copy, PartialEq, Debug)]
struct Episode {
    last_at: i64,
    position: f64,
    duration: f64,
    watched: bool,
}

impl Episode {
    /// The latest viewing wins; an episode once watched stays watched.
    fn merge(self, other: Episode) -> Episode {
        let key = |e: &Episode| (e.last_at, e.position, e.duration);
        let newer = if key(&other) > key(&self) { other } else { self };
        Episode { watched: self.watched || other.watched, ..newer }
    }
}

#[derive(Clone, Debug, Default)]
struct Record {
    card: Value,
    meta: Value,
    meta_at: i64,
    deleted_at: i64,
    episodes: BTreeMap<i64, Episode>,
}

impl Record {
    fn from_json(v: &Value) -> Record {
        let episodes = v["eps"].as_array().into_iter().flatten().filter_map(|e| {
            let e = Episode {
                last_at: e[4].as_i64()?, position: e[1].as_f64()?, duration: e[2].as_f64()?, watched: e[3].as_i64()? != 0,
            }.at(e[0].as_i64()?);
            Some(e)
        });
        Record {
            card: v["card"].clone(),
            meta: v["meta"].clone(),
            meta_at: v["meta_at"].as_i64().unwrap_or(0),
            deleted_at: v["deleted_at"].as_i64().unwrap_or(0),
            episodes: episodes.collect(),
        }
    }

    fn to_json(&self, anilist_id: i64) -> Value {
        let eps: Vec<Value> = self.episodes.iter()
            .map(|(num, e)| json!([num, e.position, e.duration, e.watched as i64, e.last_at])).collect();
        json!({ "id": anilist_id, "card": self.card, "meta": self.meta, "meta_at": self.meta_at, "deleted_at": self.deleted_at, "eps": eps })
    }

    fn deleted(&self) -> bool {
        self.deleted_at > 0 && self.meta_at <= self.deleted_at && self.episodes.is_empty()
    }

    fn same(&self, other: &Record) -> bool {
        self.meta == other.meta && self.meta_at == other.meta_at && self.deleted_at == other.deleted_at && self.episodes == other.episodes
    }

    fn merge(&self, other: &Record) -> Record {
        let key = |r: &Record| (r.meta_at, r.meta.to_string());
        let newer = if key(other) > key(self) { other } else { self };
        let deleted_at = self.deleted_at.max(other.deleted_at);
        let mut episodes = self.episodes.clone();
        for (num, theirs) in &other.episodes {
            episodes.entry(*num).and_modify(|e| *e = e.merge(*theirs)).or_insert(*theirs);
        }
        // Viewings before the title was deleted went away with it.
        episodes.retain(|_, e| e.last_at * 1000 > deleted_at);
        Record {
            card: if self.card.is_object() { self.card.clone() } else { other.card.clone() },
            meta: newer.meta.clone(),
            meta_at: newer.meta_at,
            deleted_at,
            episodes,
        }
    }
}

impl Episode {
    fn at(self, num: i64) -> (i64, Episode) {
        (num, self)
    }
}

const CARD: [&str; 10] = ["mal_id", "name", "cover", "banner", "description", "genres", "rating", "total", "minutes", "year"];

/// The record of a title on this device; empty if there is none.
fn load(conn: &Connection, anilist_id: i64) -> rusqlite::Result<Record> {
    let mut record = Record::default();
    if let Some((meta_at, deleted_at)) = conn
        .query_row("SELECT meta_at, deleted_at FROM sync WHERE anilist_id = ?", [anilist_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
    {
        (record.meta_at, record.deleted_at) = (meta_at, deleted_at);
    }
    let sql = format!("SELECT id, list, my_score, notes, favorite, online, {} FROM titles WHERE anilist_id = ?", CARD.join(", "));
    let value = |row: &rusqlite::Row, i: usize| -> rusqlite::Result<Value> {
        Ok(match row.get::<_, rusqlite::types::Value>(i)? {
            rusqlite::types::Value::Integer(n) => json!(n),
            rusqlite::types::Value::Real(n) => json!(n),
            rusqlite::types::Value::Text(s) => json!(s),
            _ => Value::Null,
        })
    };
    let title_id: Option<i64> = conn.query_row(&sql, [anilist_id], |row| {
        record.meta = json!({ "list": value(row, 1)?, "score": value(row, 2)?, "notes": value(row, 3)?, "favorite": value(row, 4)?, "dub": value(row, 5)? });
        let mut card = Map::new();
        for (i, key) in CARD.iter().enumerate() {
            card.insert(key.to_string(), value(row, 6 + i)?);
        }
        record.card = Value::Object(card);
        row.get(0)
    }).optional()?;
    if let Some(id) = title_id {
        let round = |n: f64| (n * 10.0).round() / 10.0;
        let mut stmt = conn.prepare_cached("SELECT num, position, duration, watched, last_at FROM episodes WHERE title_id = ? AND last_at IS NOT NULL")?;
        let rows = stmt.query_map([id], |r| Ok((r.get(0)?, Episode {
            position: round(r.get::<_, Option<f64>>(1)?.unwrap_or(0.0)), duration: round(r.get::<_, Option<f64>>(2)?.unwrap_or(0.0)),
            watched: r.get::<_, i64>(3)? != 0, last_at: r.get(4)?,
        })))?;
        record.episodes = rows.collect::<rusqlite::Result<_>>()?;
    }
    Ok(record)
}

/// Merges one record from the cloud into the lists. True if something changed here.
fn apply(conn: &Connection, remote: &Value) -> rusqlite::Result<bool> {
    let Some(anilist_id) = remote["id"].as_i64() else { return Ok(false) };
    let remote = Record::from_json(remote);
    let local = load(conn, anilist_id)?;
    let merged = local.merge(&remote);
    let changed = !merged.same(&local);
    let title_id: Option<i64> = conn.query_row("SELECT id FROM titles WHERE anilist_id = ?", [anilist_id], |r| r.get(0)).optional()?;
    if merged.deleted() {
        // A card that was only opened here, without any marks, may be on the screen right now.
        if let Some(id) = title_id.filter(|_| local.meta["list"] != "none") {
            conn.execute("DELETE FROM episodes WHERE title_id = ?", [id])?;
            conn.execute("DELETE FROM titles WHERE id = ?", [id])?;
        }
    } else if changed {
        let id = match title_id {
            Some(id) => id,
            None => {
                let text = |key: &str| merged.card[key].as_str();
                let number = |key: &str| merged.card[key].as_i64();
                conn.query_row(
                    "INSERT INTO titles(anilist_id, mal_id, name, cover, banner, description, genres, rating, total, minutes, year, added_at)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?, unixepoch()) RETURNING id",
                    params![anilist_id, number("mal_id"), text("name").unwrap_or("?"), text("cover"), text("banner"), text("description").unwrap_or(""),
                        text("genres").unwrap_or("[]"), number("rating"), number("total"), number("minutes"), number("year")],
                    |r| r.get(0),
                )?
            }
        };
        let m = &merged.meta;
        let list = m["list"].as_str().filter(|l| ["none", "watching", "planned", "completed", "dropped"].contains(l)).unwrap_or("none");
        conn.execute("UPDATE titles SET list = ?, my_score = ?, notes = ?, favorite = ?, online = ? WHERE id = ?",
            params![list, m["score"].as_i64(), m["notes"].as_str().unwrap_or(""), m["favorite"].as_i64().unwrap_or(0), m["dub"].as_str(), id])?;
        for (num, e) in merged.episodes.iter().filter(|(num, e)| local.episodes.get(num) != Some(e)) {
            conn.execute(
                "INSERT INTO episodes(title_id, num, position, duration, watched, last_at) VALUES(?,?,?,?,?,?)
                 ON CONFLICT(title_id, num) DO UPDATE SET position = excluded.position, duration = excluded.duration,
                   watched = excluded.watched, last_at = excluded.last_at",
                params![id, num, e.position, e.duration, e.watched, e.last_at])?;
        }
        for num in local.episodes.keys().filter(|num| !merged.episodes.contains_key(num)) {
            conn.execute("UPDATE episodes SET position = 0, watched = 0, last_at = NULL WHERE title_id = ? AND num = ?", params![id, num])?;
        }
    }
    // If the cloud lacks something of ours, the merged record goes back there.
    let ours = !merged.same(&remote) as i64;
    conn.execute(
        "INSERT INTO sync(anilist_id, meta_at, deleted_at, rev) VALUES(?1, ?2, ?3, ?4)
         ON CONFLICT(anilist_id) DO UPDATE SET meta_at = ?2, deleted_at = ?3, rev = CASE WHEN ?4 THEN rev + 1 ELSE 0 END",
        params![anilist_id, merged.meta_at, merged.deleted_at, ours])?;
    Ok(changed)
}

fn apply_all(conn: &mut Connection, records: &[Value]) -> rusqlite::Result<usize> {
    let tx = conn.transaction()?;
    // Inside the transaction nobody else writes, so silencing the triggers loses no change.
    tx.execute("INSERT OR REPLACE INTO extra(key, value, at) VALUES('sync-applying', '1', 0)", [])?;
    let mut changed = 0;
    for record in records {
        changed += apply(&tx, record)? as usize;
    }
    tx.execute("DELETE FROM extra WHERE key = 'sync-applying'", [])?;
    tx.commit()?;
    Ok(changed)
}

/// Prepares everything on this device to be sent to an account it has not been used with.
fn start(conn: &Connection) -> rusqlite::Result<()> {
    // What was deleted here before must not delete anything in the other account.
    conn.execute_batch("
        DELETE FROM sync WHERE anilist_id NOT IN (SELECT anilist_id FROM titles WHERE anilist_id IS NOT NULL);
        UPDATE sync SET deleted_at = 0;
        INSERT INTO sync(anilist_id, meta_at)
          SELECT t.anilist_id, 1000 * MAX(COALESCE(t.added_at, 0), COALESCE((SELECT MAX(last_at) FROM episodes WHERE title_id = t.id), 0))
          FROM titles t WHERE t.anilist_id IS NOT NULL AND (t.list != 'none' OR t.my_score IS NOT NULL OR t.favorite OR t.notes != ''
            OR t.online IS NOT NULL OR EXISTS (SELECT 1 FROM episodes WHERE title_id = t.id AND last_at IS NOT NULL))
          ON CONFLICT(anilist_id) DO UPDATE SET meta_at = MAX(meta_at, excluded.meta_at);
        UPDATE sync SET rev = rev + 1;")
}

/// Records with unsent changes, at most `limit`: [{ id, rev, record }].
fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Value>> {
    let mut stmt = conn.prepare("SELECT anilist_id, rev FROM sync WHERE rev > 0 LIMIT ?")?;
    let rows: Vec<(i64, i64)> = stmt.query_map([limit], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    rows.into_iter().map(|(id, rev)| Ok(json!({ "id": id, "rev": rev, "record": load(conn, id)?.to_json(id) }))).collect()
}

#[tauri::command]
pub fn sync_start(state: State<Db>) -> Result<(), String> {
    start(&*state.0.lock().map_err(err)?).map_err(err)
}

#[tauri::command]
pub fn sync_apply(state: State<Db>, records: Vec<Value>) -> Result<usize, String> {
    apply_all(&mut *state.0.lock().map_err(err)?, &records).map_err(err)
}

#[tauri::command]
pub fn sync_pending(state: State<Db>, limit: i64) -> Result<Vec<Value>, String> {
    pending(&*state.0.lock().map_err(err)?, limit).map_err(err)
}

/// Marks as sent, unless the title changed again meanwhile.
#[tauri::command]
pub fn sync_sent(state: State<Db>, sent: Vec<(i64, i64)>) -> Result<(), String> {
    let conn = state.0.lock().map_err(err)?;
    for (id, rev) in sent {
        conn.execute("UPDATE sync SET rev = 0 WHERE anilist_id = ? AND rev = ?", [id, rev]).map_err(err)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn device() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(crate::SCHEMA).unwrap();
        conn.execute_batch(SCHEMA).unwrap();
        conn
    }
    fn add(conn: &Connection, id: i64, list: &str) {
        conn.execute("INSERT INTO titles(id, anilist_id, name, list, added_at) VALUES(?1, ?1, 'T', 'none', 1)", [id]).unwrap();
        conn.execute("UPDATE titles SET list = ? WHERE id = ?", params![list, id]).unwrap();
    }
    fn watch(conn: &Connection, title: i64, num: i64, position: f64, at: i64) {
        // Row ids differ between devices.
        let title: i64 = conn.query_row("SELECT id FROM titles WHERE anilist_id = ?", [title], |r| r.get(0)).unwrap();
        conn.execute("INSERT OR IGNORE INTO episodes(title_id, num) VALUES(?, ?)", [title, num]).unwrap();
        conn.execute("UPDATE episodes SET position = ?, duration = 1400, last_at = ? WHERE title_id = ? AND num = ?", params![position, at, title, num]).unwrap();
    }
    fn text(conn: &Connection, sql: &str) -> String {
        conn.query_row(sql, [], |r| r.get::<_, rusqlite::types::Value>(0)).map(|v| format!("{v:?}")).unwrap_or_default()
    }
    /// Sends the changes of one device to another and says how many records went.
    fn send(from: &Connection, to: &mut Connection) -> usize {
        let all = pending(from, 1000).unwrap();
        for p in &all {
            from.execute("UPDATE sync SET rev = 0 WHERE anilist_id = ?", [p["id"].as_i64().unwrap()]).unwrap();
        }
        let records: Vec<Value> = all.iter().map(|p| serde_json::from_str(&p["record"].to_string()).unwrap()).collect();
        apply_all(to, &records).unwrap();
        records.len()
    }
    fn settle(a: &mut Connection, b: &mut Connection) {
        for _ in 0..5 {
            if send(a, b) + send(b, a) == 0 {
                return;
            }
        }
        panic!("the devices keep sending the same records to each other");
    }
    const FAR: i64 = 4_000_000_000;

    #[test]
    fn title_and_progress_reach_the_other_device() {
        let (mut a, mut b) = (device(), device());
        add(&a, 7, "watching");
        watch(&a, 7, 1, 1300.0, FAR);
        a.execute("UPDATE episodes SET watched = 1", []).unwrap();
        a.execute("UPDATE titles SET my_score = 9, online = '{\"label\":\"AniDUB\"}'", []).unwrap();
        settle(&mut a, &mut b);
        assert_eq!(text(&b, "SELECT list || my_score || online FROM titles WHERE anilist_id = 7"), text(&a, "SELECT list || my_score || online FROM titles"));
        assert_eq!(text(&b, "SELECT position || '/' || watched || '/' || last_at FROM episodes"), format!("Text(\"1300.0/1/{FAR}\")"));
    }

    #[test]
    fn offline_changes_on_both_devices_are_kept() {
        let (mut a, mut b) = (device(), device());
        add(&a, 7, "watching");
        settle(&mut a, &mut b);
        watch(&a, 7, 1, 100.0, FAR);
        watch(&a, 7, 2, 50.0, FAR + 1);
        watch(&b, 7, 1, 900.0, FAR + 5);
        b.execute("UPDATE titles SET notes = 'x'", []).unwrap();
        settle(&mut a, &mut b);
        for d in [&a, &b] {
            assert_eq!(text(d, "SELECT group_concat(num || ':' || position) FROM episodes"), "Text(\"1:900.0,2:50.0\")");
            assert_eq!(text(d, "SELECT notes FROM titles"), "Text(\"x\")");
        }
    }

    #[test]
    fn deleting_and_adding_again() {
        let (mut a, mut b) = (device(), device());
        add(&a, 7, "completed");
        watch(&a, 7, 1, 10.0, 1000);
        settle(&mut a, &mut b);
        b.execute_batch("DELETE FROM episodes; DELETE FROM titles;").unwrap();
        settle(&mut a, &mut b);
        assert_eq!(text(&a, "SELECT COUNT(*) FROM titles"), "Integer(0)");
        std::thread::sleep(std::time::Duration::from_millis(5));
        add(&a, 7, "planned");
        settle(&mut a, &mut b);
        assert_eq!(text(&b, "SELECT list FROM titles"), "Text(\"planned\")");
        assert_eq!(text(&b, "SELECT COUNT(*) FROM episodes"), "Integer(0)");
    }

    #[test]
    fn receiving_is_not_a_change_and_untouched_cards_stay_home() {
        let (mut a, mut b) = (device(), device());
        add(&a, 7, "watching");
        b.execute("INSERT INTO titles(anilist_id, name, list) VALUES(8, 'Opened', 'none')", []).unwrap();
        settle(&mut a, &mut b);
        assert!(pending(&b, 10).unwrap().is_empty());
        assert_eq!(text(&a, "SELECT COUNT(*) FROM titles"), "Integer(1)");
    }

    /// The site merges with its own copy of this code; see web/test.mjs, which writes the file.
    #[test]
    #[ignore]
    fn same_as_the_site() {
        let pairs: Vec<[Value; 3]> = serde_json::from_str(&std::fs::read_to_string(std::env::var("SYNC_PAIRS").unwrap()).unwrap()).unwrap();
        assert!(!pairs.is_empty());
        for [a, b, site] in &pairs {
            let ours = Record::from_json(a).merge(&Record::from_json(b));
            assert!(ours.same(&Record::from_json(site)), "{a}\n{b}\nsite {site}\nours {}", ours.to_json(7));
        }
    }

    #[test]
    fn first_sync_sends_old_lists_and_deletes_nothing() {
        let (mut a, mut b) = (device(), device());
        // Lists made before this version: no trigger saw them.
        a.execute("INSERT INTO titles(anilist_id, name, list, added_at) VALUES(5, 'Old', 'planned', 100)", []).unwrap();
        add(&a, 6, "planned");
        a.execute("DELETE FROM titles WHERE anilist_id = 6", []).unwrap();
        add(&b, 6, "watching");
        start(&a).unwrap();
        settle(&mut a, &mut b);
        for d in [&a, &b] {
            assert_eq!(text(d, "SELECT group_concat(anilist_id || list, ' ') FROM (SELECT * FROM titles ORDER BY anilist_id)"), "Text(\"5planned 6watching\")");
        }
    }
}
