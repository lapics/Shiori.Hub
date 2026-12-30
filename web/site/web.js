// Stands in for the native side of the program when the interface is opened as a site (an iPhone's home screen):
// the database is SQLite inside the browser, everything the page may not ask for itself goes through web/worker.js.
import { syncing } from './sync.js';

const bus = new EventTarget();
const emit = async (name, payload) => { bus.dispatchEvent(new CustomEvent(name, { detail: { payload } })); };
const quiet = (p) => Promise.resolve(p).catch(() => {});

// ---------- database ----------

const disk = () => new Promise((resolve, reject) => {
  const open = indexedDB.open('shiori', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('files');
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
const request = (idb, mode, act) => new Promise((resolve, reject) => {
  const tx = idb.transaction('files', mode);
  const r = act(tx.objectStore('files'));
  tx.oncomplete = () => resolve(r.result);
  tx.onerror = tx.onabort = () => reject(tx.error);
});

/** Two tabs would overwrite each other's lists, so only one works at a time. */
function alone() {
  if (!navigator.locks) return Promise.resolve();
  const note = document.createElement('p');
  note.className = 'web-note';
  note.textContent = 'Shiori.Hub уже відкрито в іншій вкладці. Закрийте її, щоб продовжити тут.';
  const timer = setTimeout(() => document.body.append(note), 1500);
  return new Promise((resolve) => {
    navigator.locks.request('shiori-lists', () => {
      clearTimeout(timer);
      note.remove();
      resolve();
      return new Promise(() => {});   // held while the page lives
    });
  });
}

const ready = (async () => {
  const [{ default: init }, { SCHEMA }] = await Promise.all([import('./vendor/sqlite/sqlite3.mjs'), import('./schema.js'), alone()]);
  const [sqlite, idb] = [await init({ print() {}, printErr() {} }), await disk()];
  const { capi, wasm } = sqlite;
  const saved = await request(idb, 'readonly', (files) => files.get('db'));
  const db = new sqlite.oo1.DB();
  if (saved) {
    db.checkRc(capi.sqlite3_deserialize(db.pointer, 'main', wasm.allocFromTypedArray(saved), saved.byteLength, saved.byteLength,
      capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE));
  }
  db.exec(SCHEMA);
  quiet(navigator.storage?.persist?.());

  const bound = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v && typeof v === 'object' ? JSON.stringify(v) : v);
  const all = (sql, params = []) => db.exec({ sql, rowMode: 'object', returnValue: 'resultRows', ...(params.length && { bind: params.map(bound) }) });

  // The whole file is written, so not after every change, but always when the page goes out of sight.
  const changes = () => capi.sqlite3_total_changes(db);
  let [written, timer] = [changes(), null];
  async function save() {
    clearTimeout(timer);
    timer = null;
    if (changes() === written) return;
    written = changes();
    try { await request(idb, 'readwrite', (files) => files.put(capi.sqlite3_js_db_export(db), 'db')); } catch (e) {
      written = -1;
      console.error('the lists were not saved', e);
    }
  }
  const touched = () => { if (changes() !== written) timer ??= setTimeout(save, 2000); };
  // The player writes its position on the same event, a moment later.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); setTimeout(save, 300); emit('hidden', 'web'); } });
  window.addEventListener('pagehide', save);
  return { all, touched, save, sync: syncing(all) };
})();
async function base(act) {
  const db = await ready;
  try { return act(db); } finally { db.touched(); }
}

// ---------- sources ----------

async function api(name, body) {
  let res;
  try { res = await fetch(`/api/${name}`, { method: 'POST', body: JSON.stringify(body) }); } catch { throw 'немає з’єднання'; }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw data?.error ?? 'сервер не відповідає';
  return data;
}

const titles = new Map();   // mal_id -> what `sources` answered
function title(malId) {
  if (!titles.has(malId)) {
    const asked = api('sources', { malId });
    titles.set(malId, asked);
    asked.catch(() => titles.delete(malId));
  }
  return titles.get(malId);
}

/** Shikimori turns away part of the requests from Cloudflare, but lets any page ask; our server is the spare way. */
async function shikimori(path) {
  const res = await fetch(`https://shikimori.io/api/animes${path}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`shikimori: ${res.status}`);
  return res.json();
}

async function russianNames({ ids }) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    for (const v of await shikimori(`?limit=50&ids=${ids.slice(i, i + 50).join()}`)) if (v.russian) out[v.id] = v.russian;
  }
  return out;
}

async function kodik(link) {
  const { base: folder, top } = await api('kodik', { link });
  // Some old uploads are listed but their files are gone: offer only what answers.
  const alive = (await Promise.all([360, 480, 720].filter((q) => q <= top).map(async (q) => {
    try { return (await (await fetch(`${folder}/${q}.mp4:hls:manifest.m3u8`)).text()).includes('#EXTINF') ? q : null; } catch { return null; }
  }))).filter(Boolean);
  if (!alive.length) throw 'у джерелі немає файлів цієї серії';
  const name = btoa(folder).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return { url: `${location.origin}/api/master/${alive.join()}/${name}.m3u8`, kind: 'hls', player: 'Kodik' };
}

/** AniBoom lets only its own site read the video from a script; the player built into Safari does not ask. */
const SAFARI = /iPhone|iPad/.test(navigator.userAgent) || /^((?!chrome|android|firefox|edg).)*safari/i.test(navigator.userAgent);

async function resolve({ malId, translationId, episode }) {
  const { dubs, orig, year, names } = await title(malId);
  const dub = dubs.find((d) => d.id === translationId);
  const link = dub?.links[episode];
  if (!link) throw 'цієї серії немає в обраній озвучці';
  const [usual, better] = await Promise.allSettled([kodik(link),
    SAFARI ? api('aniboom', { orig, year, names, label: dub.label, episode }) : Promise.reject()]);
  const spare = usual.status === 'fulfilled' ? usual.value : null;
  if (better.status === 'fulfilled') return { url: better.value.url, kind: 'native', player: 'AniBoom', spare };
  if (!spare) throw 'немає відтворюваного потоку для цієї озвучки';
  return spare;
}

// ---------- Google ----------

const ATTEMPT = 'shiori-google';   // the page is left for Google's own and loaded anew

function google({ clientId, state, nonce, purpose }) {
  localStorage.setItem(ATTEMPT, JSON.stringify({ state, nonce, purpose, at: Date.now() }));
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId, redirect_uri: `${location.origin}/`, response_type: 'id_token', scope: 'openid email', state, nonce, prompt: 'select_account' })}`);
  return new Promise(() => {});
}

/** The answer comes after "#", which is not sent to any server. */
function googleAnswer() {
  const answer = new URLSearchParams(location.hash.slice(1));
  if (!answer.has('state')) return null;
  history.replaceState(null, '', '/');
  const attempt = JSON.parse(localStorage.getItem(ATTEMPT) ?? 'null');
  localStorage.removeItem(ATTEMPT);
  if (!attempt || attempt.state !== answer.get('state') || Date.now() - attempt.at > 600000) return null;
  return { idToken: answer.get('id_token'), nonce: attempt.nonce, purpose: attempt.purpose };
}

// ---------- the native side ----------

const COMMANDS = {
  db: ({ sql, params }) => base((d) => d.all(sql, params)),
  sync_start: () => base((d) => d.sync.start()),
  sync_apply: ({ records }) => base((d) => d.sync.apply(records)),
  sync_pending: ({ limit }) => base((d) => d.sync.pending(limit)),
  sync_sent: ({ sent }) => base((d) => d.sync.sent(sent)),
  online_sources: async ({ malId }) => (await title(malId)).dubs.map(({ links, ...d }) => ({ ...d, episodes: Object.keys(links).map(Number).sort((a, b) => a - b) })),
  online_resolve: resolve,
  online_popularity: async ({ malId }) => {
    const { dubs, ...t } = await title(malId);
    return api('popularity', { ...t, dubs: dubs.map(({ id, label, type }) => ({ id, label, type })) });
  },
  anime_names: (a) => a.lang === 'ru' ? russianNames(a).catch(() => api('names', a)) : api('names', a),
  search_names: async (a) => {
    const found = a.lang === 'ru' ? await shikimori(`?limit=20&search=${encodeURIComponent(a.text)}`).catch(() => []) : [];
    return found.length ? found.map((v) => v.id) : api('search', a);
  },
  anime_description: (a) => a.lang === 'ru' ? shikimori(`/${Number(a.malId)}`).then((v) => v.description ?? '').catch(() => api('description', a)) : api('description', a),
  filler_page: (a) => api('filler', a),
  link_preview: (a) => api('preview', a),
  google_login: google,
  google_cancel: async () => {},
  check_update: async () => ({ newer: false }),
  allow_media: async () => {},
};

window.WEB = { google: googleAnswer(), save: async () => (await ready).save() };
window.__TAURI__ = {
  core: {
    invoke: async (name, args = {}) => {
      if (!COMMANDS[name]) throw `not on the site: ${name}`;
      return COMMANDS[name](args);
    },
    convertFileSrc: (path) => path,
  },
  event: {
    emit,
    listen: async (name, act) => {
      const on = (e) => act(e.detail);
      bus.addEventListener(name, on);
      return () => bus.removeEventListener(name, on);
    },
  },
  window: { getCurrentWindow: () => ({ isVisible: async () => !document.hidden, isMinimized: async () => false, isFocused: async () => document.hasFocus() }) },
  dialog: { ask: async (text) => confirm(text) },
};

let wake = null;
window.Phone = {
  /** The screen must not go dark during an episode. Turning the phone is up to the viewer: a page cannot. */
  async player(on) {
    if (on) wake = await quiet(navigator.wakeLock?.request('screen'));
    else { quiet(wake?.release()); wake = null; }
  },
  bars(light, colour) {
    document.querySelector('meta[name=theme-color]').content = `rgb(${colour})`;
    document.documentElement.style.backgroundColor = `rgb(${colour})`;
  },
};
document.documentElement.dataset.web = '';

const video = document.getElementById('video');
// An iPhone plays sound only in a player the finger has touched; the stream arrives later than the tap.
document.addEventListener('click', () => { if (!video.currentSrc && !video.src) video.load(); }, true);

// ---------- "Add to Home Screen" ----------

const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
if (installed && /iPhone/.test(navigator.userAgent)) {
  const sides = [screen.width, screen.height], root = document.documentElement.style;
  root.setProperty('--tall', `${Math.max(...sides)}px`);
  root.setProperty('--short', `${Math.min(...sides)}px`);
  // The page never scrolls as a whole, but a turn may leave it shifted.
  window.addEventListener('resize', () => window.scrollTo(0, 0));
}
if (/iPhone|iPad/.test(navigator.userAgent) && !installed && !localStorage.getItem('shiori-hint')) {
  const card = document.createElement('div');
  card.className = 'card web-hint';
  card.innerHTML = '<span>Щоб відкривати як програму: «Поділитися», потім «На початковий екран».</span><button>Зрозуміло</button>';
  card.querySelector('button').onclick = () => { localStorage.setItem('shiori-hint', '1'); card.remove(); };
  document.body.append(card);
}
