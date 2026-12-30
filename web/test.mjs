// Checks of the site that need no browser.
//   node web/test.mjs <folder of @sqlite.org/sqlite-wasm> [file for merged pairs]
// The file is then checked against the program: SYNC_PAIRS=<file> cargo test same_as_the_site -- --ignored
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { schema } from './build.mjs';
import { fromJson, merge, syncing, toJson } from './site/sync.js';

const { default: init } = await import(pathToFileURL(join(process.argv[2], 'dist/node.mjs')));
const sqlite = await init();

function device() {
  const db = new sqlite.oo1.DB();
  db.exec(schema());
  const all = (sql, bind = []) => db.exec({ sql, rowMode: 'object', returnValue: 'resultRows', ...(bind.length && { bind }) });
  return { all, value: (sql) => Object.values(all(sql)[0] ?? {})[0], ...syncing(all) };
}
const add = (d, id, list) => {
  d.all("INSERT INTO titles(id, anilist_id, name, list, added_at) VALUES(?1, ?1, 'T', 'none', 1)", [id]);
  d.all('UPDATE titles SET list = ? WHERE id = ?', [list, id]);
};
const watch = (d, anilist, num, position, at) => {
  const { id } = d.all('SELECT id FROM titles WHERE anilist_id = ?', [anilist])[0];
  d.all('INSERT OR IGNORE INTO episodes(title_id, num) VALUES(?, ?)', [id, num]);
  d.all('UPDATE episodes SET position = ?, duration = 1400, last_at = ? WHERE title_id = ? AND num = ?', [position, at, id, num]);
};
const send = (from, to) => {
  const list = from.pending(1000);
  from.sent(list.map((p) => [p.id, p.rev]));
  to.apply(list.map((p) => JSON.parse(JSON.stringify(p.record))));
  return list.length;
};
const settle = (a, b) => {
  for (let i = 0; i < 5; i++) if (!(send(a, b) + send(b, a))) return;
  assert.fail('the devices keep sending the same records to each other');
};
const FAR = 4_000_000_000;

const tests = {
  'title and progress reach the other device'() {
    const [a, b] = [device(), device()];
    add(a, 7, 'watching');
    watch(a, 7, 1, 1300, FAR);
    a.all('UPDATE episodes SET watched = 1');
    a.all(`UPDATE titles SET my_score = 9, online = '{"label":"AniDUB"}'`);
    settle(a, b);
    assert.equal(b.value('SELECT list || my_score || online FROM titles WHERE anilist_id = 7'), 'watching9{"label":"AniDUB"}');
    assert.equal(b.value("SELECT position || '/' || watched || '/' || last_at FROM episodes"), `1300.0/1/${FAR}`);
  },
  'offline changes on both devices are kept'() {
    const [a, b] = [device(), device()];
    add(a, 7, 'watching');
    settle(a, b);
    watch(a, 7, 1, 100, FAR);
    watch(a, 7, 2, 50, FAR + 1);
    watch(b, 7, 1, 900, FAR + 5);
    b.all("UPDATE titles SET notes = 'x'");
    settle(a, b);
    for (const d of [a, b]) {
      assert.equal(d.value("SELECT group_concat(num || ':' || position) FROM episodes"), '1:900.0,2:50.0');
      assert.equal(d.value('SELECT notes FROM titles'), 'x');
    }
  },
  async 'deleting and adding again'() {
    const [a, b] = [device(), device()];
    add(a, 7, 'completed');
    watch(a, 7, 1, 10, 1000);
    settle(a, b);
    b.all('DELETE FROM episodes');
    b.all('DELETE FROM titles');
    settle(a, b);
    assert.equal(a.value('SELECT COUNT(*) FROM titles'), 0);
    await new Promise((r) => { setTimeout(r, 5); });
    add(a, 7, 'planned');
    settle(a, b);
    assert.equal(b.value('SELECT list FROM titles'), 'planned');
    assert.equal(b.value('SELECT COUNT(*) FROM episodes'), 0);
  },
  'receiving is not a change and untouched cards stay home'() {
    const [a, b] = [device(), device()];
    add(a, 7, 'watching');
    b.all("INSERT INTO titles(anilist_id, name, list) VALUES(8, 'Opened', 'none')");
    settle(a, b);
    assert.equal(b.pending(10).length, 0);
    assert.equal(a.value('SELECT COUNT(*) FROM titles'), 1);
  },
  'first sync sends old lists and deletes nothing'() {
    const [a, b] = [device(), device()];
    a.all("INSERT INTO titles(anilist_id, name, list, added_at) VALUES(5, 'Old', 'planned', 100)");
    add(a, 6, 'planned');
    a.all('DELETE FROM titles WHERE anilist_id = 6');
    add(b, 6, 'watching');
    a.start();
    settle(a, b);
    for (const d of [a, b]) assert.equal(d.value("SELECT group_concat(anilist_id || list, ' ') FROM (SELECT * FROM titles ORDER BY anilist_id)"), '5planned 6watching');
  },
  'merging does not depend on the order, and the program gives the same'() {
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const record = () => toJson(fromJson({
      card: { name: 'T' },
      meta: pick([null, { list: pick(['watching', 'planned']), score: pick([null, 7, 10]), notes: pick(['', 'ї"\\\n', '😀', 'я']), favorite: pick([0, 1]), dub: pick([null, '{"label":"А"}']) }]),
      meta_at: pick([0, 1000, 2000]), deleted_at: pick([0, 0, 1000, 5000]),
      eps: [1, 2, 3].filter(() => Math.random() < 0.6).map((n) => [n, pick([0, 10.5, 1300]), pick([0, 1400.2]), pick([0, 1]), pick([1, 5, 6])]),
    }), 7);
    const pairs = Array.from({ length: 2000 }, () => {
      const [a, b] = [record(), record()];
      const [there, back] = [toJson(merge(fromJson(a), fromJson(b)), 7), toJson(merge(fromJson(b), fromJson(a)), 7)];
      assert.deepEqual(there, back);
      return [a, b, there];
    });
    if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(pairs));
  },
};

for (const [name, run] of Object.entries(tests)) {
  await run();
  console.log(`ok  ${name}`);
}
