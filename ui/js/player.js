// Player: playback, progress, watch-time tracking, skips, subtitles, window modes.
import { $, q, one, invoke, fileUrl, emit, appWindow, clock, dayKey, now, getSettings, setSetting, MOBILE } from './core.js';
import { presence } from './discord.js';
import * as fillers from './fillers.js';
import { franchise, sequel } from './franchise.js';
import { skipTimes } from './api.js';
import { parseSubs } from './subs.js';
import { localize } from './names.js';
import { DEFAULT_KEYS } from './keys.js';
import * as online from './online.js';

const v = $('#video');
const box = $('#player');
const app = $('#app');

let cur = null;          // { title, ep, eps, session, skips, marked, nextShown }
let settings = {};
let onClose = () => {};
let lastTick = performance.now();
let pending = 0;         // watched seconds not yet written
let sleepAt = 0;
let countdown = null;
let idleTimer = null;
let mode = 'window';     // window | theater | pip
let locked = false;
let hls = null;          // hls.js instance while it plays a stream
let dash = null;         // dash.js instance while it plays a DASH stream
let dub = null;          // { name, lang } last chosen, kept for the next episode
let stream = null;       // if set, play this URL + kind instead of ep.src (online)
let request = 0;         // number of the newest open(); older ones give up
let wanted = null;       // "title:episode" still loading

/** A sticky message stays until the next one or until loading ends. */
export function toast(text, sticky = false) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  t.sticky = sticky;
  clearTimeout(t.timer);
  if (!sticky) t.timer = setTimeout(() => t.classList.remove('show'), 2600);
}

function loaded() {
  wanted = null;
  const t = $('#toast');
  if (t.sticky) t.classList.remove('show');
  t.sticky = false;
}

export const isOpen = () => !box.hidden;

/** What is on screen, in terms another computer understands. */
export const current = () => (cur && !box.hidden && cur.title.anilist_id
  ? { anilist: cur.title.anilist_id, num: cur.ep.num, position: v.currentTime, paused: v.paused } : null);

let openPart = null;   // shows the page of another part of the franchise
export const onPart = (fn) => { openPart = fn; };

function share() {
  if (!cur?.name) return;
  presence({ name: cur.name, num: cur.ep.num, cover: cur.title.cover, position: v.currentTime, duration: v.duration || 0, paused: v.paused }, settings.discord);
}

export function configure(s) {
  settings = s;
  $('#p-85').textContent = `+${s.skipSeconds} с`;
}

/** Only the latest choice wins: a slow earlier episode must not replace it. */
export async function open(titleId, num, closed, override) {
  const key = `${titleId}:${num}`;
  if (wanted === key) return;   // already on its way
  const id = ++request;
  wanted = key;
  try {
    await load(() => id !== request, titleId, num, closed, override);
  } finally {
    if (id === request) loaded();
  }
}

async function load(stale, titleId, num, closed, override) {
  await flush();
  if (stale()) return;
  stopCountdown();
  configure(await getSettings());
  if (box.hidden) $('#p-speed').value = settings.speed;
  if (closed) onClose = closed;
  const title = await one('SELECT * FROM titles WHERE id = ?', titleId);
  // No local file: play it online.
  if (!override && title.mal_id && !(await one('SELECT src FROM episodes WHERE title_id = ? AND num = ?', titleId, num))?.src) {
    toast('Шукаю…', true);
    try { override = await online.stream(title, num); } catch (e) { return stale() || toast(`Не вдалося отримати потік: ${e.message || e}`); }
  }
  if (stale()) return;
  // Online source: there may be no row yet; keep the stats going by inserting a stub.
  if (override) await q('INSERT OR IGNORE INTO episodes(title_id, num) VALUES (?, ?)', titleId, num);
  const eps = await q(
    override
      ? 'SELECT * FROM episodes WHERE title_id = ? ORDER BY num'
      : 'SELECT * FROM episodes WHERE title_id = ? AND src IS NOT NULL ORDER BY num',
    titleId);
  const ep = eps.find((e) => e.num === num);
  if (!ep) return toast('Для цієї серії немає файлу. Додайте теку або посилання.');
  if (!override && !ep.src) return toast('Для цієї серії немає файлу. Додайте теку або посилання.');

  const shown = (await localize([{ ...title }]))[0];
  const url = override?.url ?? ep.src;
  const local = !override && !/^https?:/i.test(url);
  if (local) await invoke('allow_media', { path: url });
  // The previous episode kept playing meanwhile: save where it got to.
  await flush();
  if (stale()) return;

  stopCountdown();
  $('#p-sequel').hidden = true;
  stream = override || null;
  cur = { title, ep, eps, session: null, skips: [], marked: !!ep.watched, nextShown: false };
  box.hidden = false;
  app.classList.add('playing');
  window.Phone?.player(true);   // landscape, no system bars, the screen stays on
  cur.name = shown.name;
  extras(cur);
  $('#p-title').textContent = `${shown.name} — серія ${num}`;
  $('#p-skip').hidden = true;

  stopHls();
  stopDash();
  // Frames can only be saved from a CORS source; the error handler retries without it.
  if (stream?.kind === 'native') v.removeAttribute('crossorigin');
  else v.crossOrigin = 'anonymous';
  v.replaceChildren();
  for (const track of v.textTracks) track.mode = 'disabled';
  const kind = stream?.kind ?? (/\.m3u8([?#]|$)/i.test(url) ? 'hls' : /\.mpd([?#]|$)/i.test(url) ? 'dash' : 'file');
  if (!local && kind === 'hls') startHls(url);
  else if (!local && kind === 'dash') startDash(url);
  else v.src = local ? fileUrl(url) : url;
  v.volume = settings.volume / 100;
  $('#p-volume').value = settings.volume;
  loadSubsMenu(JSON.parse(ep.subs || '[]'));
  wake();

  await q('UPDATE episodes SET last_at = ? WHERE title_id = ? AND num = ?', now(), titleId, num);
  await q("UPDATE titles SET list = 'watching' WHERE id = ? AND list IN ('none', 'planned', 'dropped')", titleId);
  if (stream?.instead) toast(`У вашій озвучці цієї серії немає. Увімкнено: ${stream.instead}`);
  v.play().catch(() => {});
}

/** hls.js switches dubs at once; the engine built into WebView2 first plays out its old buffer. */
function startHls(src) {
  const { Hls } = window;
  // Minutes of video are fetched ahead, so a short drop of the connection goes unnoticed.
  hls = new Hls({ enableWorker: false, audioPreference: dub ?? undefined, maxBufferLength: 300, maxMaxBufferLength: 600, maxBufferSize: 120e6, backBufferLength: 60 });
  hls.on(Hls.Events.ERROR, (_, e) => {
    if (!e.fatal) return;
    // Most often the server sends no CORS headers: the built-in engine can still play it.
    stopHls();
    v.src = src;
    v.play().catch(() => {});
  });
  hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, loadAudioMenu);
  hls.on(Hls.Events.MANIFEST_PARSED, () => { keepQuality(); loadQualityMenu(); });
  hls.on(Hls.Events.LEVEL_SWITCHED, loadQualityMenu);
  hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_, { subtitleTracks }) => {
    const sel = $('#p-subs');
    for (const old of sel.querySelectorAll('[value^=stream]')) old.remove();
    subtitleTracks.forEach((t, i) => sel.add(new Option(t.name || t.lang, `stream${i}`)));
  });
  hls.loadSource(src);
  hls.attachMedia(v);
}

function stopHls() {
  hls?.destroy();
  hls = null;
}

/** dash.js for AniBoom-style MPD streams. */
function startDash(src) {
  const { dashjs } = window;
  if (!dashjs) { v.src = src; return; }
  dash = dashjs.MediaPlayer().create();
  dash.updateSettings({ streaming: {
    abr: { autoSwitchBitrate: { video: true, audio: true } },
    buffer: { stableBufferTime: 300, bufferTimeAtTopQuality: 300, bufferTimeAtTopQualityLongForm: 300, bufferToKeep: 60 },
  } });
  dash.on(dashjs.MediaPlayer.events.ERROR, () => {
    // dash.js may trip on CORS or MSE quirks: fall back to the engine built into WebView2.
    stopDash();
    v.removeAttribute('crossorigin');
    v.src = src;
    v.play().catch(() => {});
  });
  dash.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => { keepQuality(); loadQualityMenu(); });
  dash.on(dashjs.MediaPlayer.events.QUALITY_CHANGE_RENDERED, loadQualityMenu);
  dash.initialize(v, src, true);
}

function stopDash() {
  try { dash?.destroy(); } catch {}
  dash = null;
}

v.addEventListener('loadedmetadata', async () => {
  const c = cur;
  if (!c) return;
  v.playbackRate = Number($('#p-speed').value);
  if (c.ep.position > 5 && c.ep.position < v.duration - 10) {
    v.currentTime = c.ep.position;
    toast(`Продовжуємо з ${clock(c.ep.position)}`);
  }
  loadAudioMenu();
  const skips = await skipTimes(c.title.mal_id, c.ep.num, v.duration).catch(() => []);
  if (cur === c) c.skips = skips;
});

v.addEventListener('error', () => {
  const url = stream?.url ?? cur?.ep.src;
  stopHls();
  stopDash();
  if (cur && stream?.spare) {
    // The site gets a second source in case the first does not play here.
    stream = { ...stream, ...stream.spare, spare: null };
    v.crossOrigin = 'anonymous';
    startHls(stream.url);
    v.play().catch(() => {});
    return;
  }
  if (cur && v.hasAttribute('crossorigin') && url && /^https?:/i.test(url)) {
    // The server may simply not send CORS headers: play anyway, only without screenshots.
    v.removeAttribute('crossorigin');
    v.src = url;
    v.play().catch(() => {});
    return;
  }
  if (cur && v.getAttribute('src')) toast('Не вдалося відтворити. Найімовірніше, кодек не підтримується (HEVC, Hi10P або AC3).');
});

// ---------- progress and watch time ----------

async function flush() {
  const c = cur;
  if (!c || !v.duration) return;
  const seconds = pending;
  pending = 0;
  await q('UPDATE episodes SET position = ?, duration = ?, last_at = ? WHERE title_id = ? AND num = ?',
    v.currentTime, v.duration, now(), c.title.id, c.ep.num);
  c.ep.position = v.currentTime;
  if (seconds > 0) {
    // One row per viewing and per day, so time after midnight goes to the new day.
    const day = dayKey();
    if (c.session?.day === day) {
      await q('UPDATE sessions SET seconds = seconds + ? WHERE id = ?', seconds, c.session.id);
    } else {
      const row = await one('INSERT INTO sessions(title_id, num, day, started_at, seconds) VALUES(?,?,?,?,?) RETURNING id',
        c.title.id, c.ep.num, day, now(), seconds);
      c.session = { id: row.id, day };
    }
  }
  emit('data-changed');
}

async function markWatched() {
  const c = cur;
  if (!c || c.marked) return;
  c.marked = true;
  await q('UPDATE episodes SET watched = 1 WHERE title_id = ? AND num = ?', c.title.id, c.ep.num);
  await q('INSERT INTO completions(title_id, num, day, at) VALUES(?,?,?,?)', c.title.id, c.ep.num, dayKey(), now());
  const { seen } = await one('SELECT COUNT(*) AS seen FROM episodes WHERE title_id = ? AND watched = 1', c.title.id);
  if (c.title.total && seen >= c.title.total) await q("UPDATE titles SET list = 'completed' WHERE id = ?", c.title.id);
}

// Counts wall-clock time only while frames are really playing.
setInterval(() => {
  const t = performance.now();
  const delta = Math.min((t - lastTick) / 1000, 2);
  lastTick = t;
  if (sleepAt && Date.now() >= sleepAt) {
    sleepAt = 0;
    $('#p-sleep').value = '';
    v.pause();
    toast('Таймер сну: пауза');
  }
  if (!cur || v.paused || v.seeking || v.readyState < 3) return;
  pending += delta;
  if (pending >= 5) flush();
}, 500);

v.addEventListener('pause', () => flush());
for (const event of ['playing', 'pause', 'seeked']) v.addEventListener(event, () => share());
v.addEventListener('seeked', () => flush());
window.addEventListener('beforeunload', () => { flush(); });

v.addEventListener('timeupdate', () => {
  const c = cur;
  if (!c || !v.duration) return;
  const t = v.currentTime;
  $('#p-time').textContent = `${clock(t)} / ${clock(v.duration)}`;
  if (!$('#p-seek').matches(':active')) $('#p-seek').value = (t / v.duration) * 1000;

  const skip = c.skips.find((s) => t >= s.start && t < s.end - 2);
  const btn = $('#p-skip');
  btn.hidden = !skip;
  if (skip) {
    btn.textContent = skip.type === 'op' ? 'Пропустити опенінг' : 'Пропустити ендінг';
    btn.onclick = () => { v.currentTime = skip.end; };
    if (skip.type === 'op' ? settings.autoSkip : settings.autoSkipEd) v.currentTime = skip.end;
  }

  const ed = c.skips.find((s) => s.type === 'ed');
  const inEnding = ed && t >= ed.start;
  if (t / v.duration >= 0.9 || inEnding) markWatched();
  if ((v.duration - t <= 10 || inEnding) && !v.paused && !c.nextShown) offerNext();
});

/** How far the video is loaded beyond the current moment. */
function showBuffer() {
  const t = v.currentTime;
  let end = t;
  for (let i = 0; i < v.buffered.length; i++) {
    if (v.buffered.start(i) <= t + 0.5 && v.buffered.end(i) > end) end = v.buffered.end(i);
  }
  $('#p-buffer i').style.width = v.duration ? `${(end / v.duration) * 100}%` : '0';
}
for (const event of ['progress', 'timeupdate', 'seeked', 'emptied']) v.addEventListener(event, showBuffer);

v.addEventListener('ended', async () => {
  await markWatched();
  await flush();
  if (cur && !cur.nextShown) offerNext();
});

// ---------- next episode ----------

/** The nearest episode in a direction, jumping over fillers when asked to. */
function neighbour(step) {
  if (!cur) return undefined;
  const nums = stream ? stream.episodes : cur.eps.map((e) => e.num);
  let i = nums.indexOf(cur.ep.num) + step;
  while (settings.skipFiller && cur.fillers?.has(nums[i])) i += step;
  return nums[i] ? { num: nums[i] } : undefined;
}


export async function go(step) {
  const target = neighbour(step);
  if (!target) return toast(step > 0 ? 'Це остання доступна серія' : 'Це перша серія');
  await open(cur.title.id, target.num);
}

function offerNext() {
  cur.nextShown = true;
  if ($('#p-sleep').value === 'episode') {
    $('#p-sleep').value = '';
    v.pause();
    return toast('Таймер сну: серію закінчено');
  }
  if (!neighbour(1)) return offerSequel();
  if (!settings.autoNext) return;
  let left = settings.countdown;
  $('#p-count').textContent = left;
  $('#p-next').hidden = false;
  countdown = setInterval(async () => {
    if (v.paused && !v.ended) return;
    $('#p-count').textContent = --left;
    if (left <= 0) {
      stopCountdown();
      await markWatched();
      go(1);
    }
  }, 1000);
}

/** Fillers and the next season; both may come from the network, so playback does not wait. */
async function extras(current) {
  const known = stream?.episodes.length ?? current.eps.length;
  if (Math.max(current.title.total || 0, known) >= fillers.LONG) {
    await fillers.fillers(current.title);
    current.fillers = await fillers.skipped(current.title);
  }
  if (!current.title.anilist_id) return;
  try {
    const next = sequel(await franchise(current.title.anilist_id), current.title.anilist_id);
    if (next) current.sequel = (await localize([{ ...next }]))[0];
  } catch (e) { /* offline: no suggestion */ }
}

function offerSequel() {
  const { sequel: next, title, ep } = cur;
  if (!next || (title.total && ep.num < title.total)) return;
  const card = $('#p-sequel');
  const [go, later] = card.querySelectorAll('button');
  card.querySelector('b').textContent = next.name;
  go.onclick = async () => { card.hidden = true; await close(); openPart?.(next); };
  later.onclick = () => { card.hidden = true; };
  card.hidden = false;
}

function stopCountdown() {
  clearInterval(countdown);
  $('#p-next').hidden = true;
}

// ---------- subtitles and audio ----------

let subFiles = [];
function loadSubsMenu(files) {
  subFiles = files;
  const sel = $('#p-subs');
  sel.replaceChildren(new Option('Без субтитрів', ''));
  files.forEach((f, i) => sel.add(new Option(f.split(/[\\/]/).pop().slice(-40), String(i))));
  sel.value = files.length ? '0' : '';
  applySubs();
}

async function applySubs() {
  for (const track of v.textTracks) track.mode = 'disabled';
  const stream = $('#p-subs').value.match(/^stream(\d+)$/);
  if (hls) {
    hls.subtitleTrack = -1;
    if (stream) hls.subtitleTrack = Number(stream[1]);
  }
  const file = subFiles[$('#p-subs').value];
  if ($('#p-subs').value === '' || !file) return;
  const c = cur;
  const text = await invoke('read_subtitle', { path: file });
  if (cur !== c) return;
  // Text tracks cannot be removed from a video element, so one is reused.
  const track = v.cueTrack ?? (v.cueTrack = v.addTextTrack('subtitles'));
  track.mode = 'hidden';
  for (const cue of [...(track.cues ?? [])]) track.removeCue(cue);
  for (const s of parseSubs(file, text)) track.addCue(new VTTCue(s.start, s.end, s.text));
  track.mode = 'showing';
}

function loadAudioMenu() {
  const sel = $('#p-audio');
  if (hls) {
    const list = hls.audioTracks;
    sel.hidden = list.length < 2;
    sel.replaceChildren(...list.map((t, i) => new Option(t.name || t.lang || `Доріжка ${i + 1}`, i, false, i === hls.audioTrack)));
    sel.onchange = () => {
      const { name, lang } = list[sel.value];
      dub = { name, lang };
      hls.audioTrack = Number(sel.value);
    };
    loadQualityMenu();
    return;
  }
  const tracks = v.audioTracks ? Array.from(v.audioTracks) : [];
  sel.hidden = tracks.length < 2;
  sel.replaceChildren(...tracks.map((t, i) => new Option(t.label || t.language || `Доріжка ${i + 1}`, i, false, t.enabled)));
  sel.onchange = () => tracks.forEach((t, i) => { t.enabled = i === Number(sel.value); });
  loadQualityMenu();
}

// The picked height (0 = auto) outlives the episode and the app.
function rememberQuality(height) {
  settings.quality = height;
  setSetting('quality', height);
}

/** Applies the remembered quality to a stream that has just loaded: the closest height it has. */
function keepQuality() {
  const want = settings.quality;
  if (!want) return;
  const list = hls ? hls.levels : dash?.getBitrateInfoListFor('video') ?? [];
  if (list.length < 2) return;
  const gap = (l) => Math.abs((l.height || 0) - want);
  const i = list.reduce((best, l, n) => (gap(l) < gap(list[best]) ? n : best), 0);
  if (hls) { hls.currentLevel = i; return; }
  dash.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: false } } } });
  dash.setQualityFor('video', i);
}

/** Quality selector for HLS and DASH; hidden for plain files or when only one rung exists. */
function loadQualityMenu() {
  const sel = $('#p-quality');
  if (hls) {
    const levels = hls.levels || [];
    if (levels.length < 2) { sel.hidden = true; return; }
    sel.hidden = false;
    sel.replaceChildren(
      new Option('Авто', '-1', hls.autoLevelEnabled, hls.autoLevelEnabled),
      ...levels.map((l, i) => new Option(`${l.height || Math.round(l.bitrate / 1000) + 'k'}p`, String(i))),
    );
    sel.value = hls.autoLevelEnabled ? '-1' : String(hls.currentLevel);
    sel.onchange = () => {
      const i = Number(sel.value);
      hls.currentLevel = i;
      rememberQuality(i < 0 ? 0 : levels[i].height || 0);
    };
    return;
  }
  if (dash) {
    const list = (dash.getBitrateInfoListFor && dash.getBitrateInfoListFor('video')) || [];
    if (list.length < 2) { sel.hidden = true; return; }
    sel.hidden = false;
    const auto = dash.getSettings().streaming.abr.autoSwitchBitrate.video !== false;
    sel.replaceChildren(
      new Option('Авто', '-1', auto, auto),
      ...list.map((b, i) => new Option(`${b.height || Math.round(b.bitrate / 1000) + 'k'}p`, String(i))),
    );
    const current = dash.getQualityFor('video');
    sel.value = auto ? '-1' : String(current);
    sel.onchange = () => {
      const i = Number(sel.value);
      rememberQuality(i < 0 ? 0 : list[i].height || 0);
      if (i < 0) {
        dash.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: true } } } });
      } else {
        dash.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: false } } } });
        dash.setQualityFor('video', i);
      }
    };
    return;
  }
  sel.hidden = true;
}

// ---------- window modes ----------

export async function setMode(next) {
  if (mode === next || MOBILE) return;
  if (mode === 'theater') await appWindow.setFullscreen(false);
  if (mode === 'pip') {
    await setLocked(false);
    await appWindow.setAlwaysOnTop(false);
    box.style.opacity = '';
    await appWindow.setSize(new window.__TAURI__.dpi.LogicalSize(1180, 760));
  }
  mode = next;
  app.classList.toggle('pip', mode === 'pip');
  app.classList.toggle('theater', mode === 'theater');
  if (mode === 'theater') await appWindow.setFullscreen(true);
  if (mode === 'pip') {
    await appWindow.unmaximize();
    await appWindow.setSize(new window.__TAURI__.dpi.LogicalSize(520, 293));
    await appWindow.setAlwaysOnTop(true);
    $('#p-opacity').value = settings.opacity;
    box.style.opacity = settings.opacity / 100;
  }
  wake();
}

export const setLocked = (on) => invoke('set_click_through', { on });

export function lockChanged(on) {
  locked = on;
  app.classList.toggle('locked', on);
  if (on) toast('Клік-крізь увімкнено. Вимкнути: Ctrl+Alt+X');
}

export async function close() {
  $('#p-sequel').hidden = true;
  request++;
  loaded();
  presence(null);
  await flush();
  stopCountdown();
  await setMode('window');
  v.pause();
  cur = null;
  stream = null;
  stopHls();
  stopDash();
  v.removeAttribute('src');
  v.load();
  box.hidden = true;
  app.classList.remove('playing');
  box.classList.remove('options');
  window.Phone?.player(false);
  onClose();
}

// ---------- actions (buttons, keys, global hotkeys) ----------

async function screenshot() {
  if (!cur || !v.videoWidth) return;
  const canvas = document.createElement('canvas');
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  canvas.getContext('2d').drawImage(v, 0, 0);
  try {
    const data = canvas.toDataURL('image/png').split(',')[1];
    const name = `E${String(cur.ep.num).padStart(2, '0')} ${clock(v.currentTime).replaceAll(':', '-')} ${now()}`;
    await invoke('save_shot', { title: cur.title.name, name, data });
    toast('Кадр збережено в Зображення\\Shiori.Hub');
  } catch {
    toast('Для цього онлайн-джерела сервер забороняє знімати кадри.');
  }
}

function volume(value) {
  settings.volume = Math.round(Math.min(100, Math.max(0, value)));
  v.volume = settings.volume / 100;
  $('#p-volume').value = settings.volume;
  setSetting('volume', settings.volume);
}

export async function action(name) {
  if (!cur) return;
  const seek = (d) => { v.currentTime = Math.min(v.duration || 0, Math.max(0, v.currentTime + d)); };
  const run = {
    toggle: () => (v.paused ? v.play() : v.pause()),
    back: () => seek(-settings.seekStep),
    forward: () => seek(settings.seekStep),
    skip: () => seek(settings.skipSeconds),
    louder: () => { volume(settings.volume + 5); toast(`Гучність ${settings.volume}%`); },
    quieter: () => { volume(settings.volume - 5); toast(`Гучність ${settings.volume}%`); },
    pip: () => setMode(mode === 'pip' ? 'window' : 'pip'),
    full: () => setMode(mode === 'theater' ? 'window' : 'theater'),
    clickthrough: async () => {
      if (mode !== 'pip') await setMode('pip');
      await setLocked(!locked);
    },
    shot: screenshot,
    next: () => go(1),
    close: () => (mode === 'window' ? close() : setMode('window')),
  }[name];
  await run?.();
  wake();
}

/** "Back" on a phone: first the open list, then the player. */
export function back() {
  if (box.classList.contains('options')) box.classList.remove('options');
  else close();
}

function wake() {
  box.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (v.paused || box.classList.contains('options')) return;
    // After a tap a phone keeps the button "hovered".
    if (MOBILE ? !$('#p-seek:active') : !$('#player .ui:hover')) box.classList.add('idle');
  }, 2500);
}

if (!MOBILE) box.addEventListener('mousemove', wake);
if (!MOBILE) box.addEventListener('mouseleave', () => { if (!v.paused) box.classList.add('idle'); });
v.addEventListener('play', () => { $('#p-play path').setAttribute('d', 'M6.5 4.5h3.8v15H6.5zM13.7 4.5h3.8v15h-3.8z'); wake(); });
v.addEventListener('pause', () => { $('#p-play path').setAttribute('d', 'M7 4.5v15l12.5-7.5z'); wake(); });

$('#p-play').onclick = () => action('toggle');
$('#p-back').onclick = () => close();
$('#p-prev').onclick = () => go(-1);
$('#p-nextep').onclick = () => go(1);
$('#p-85').onclick = () => action('skip');
$('#p-pip').onclick = () => action('pip');
$('#p-full').onclick = () => action('full');
$('#p-shot').onclick = () => action('shot');
$('#p-lock').onclick = () => setLocked(true);
$('#p-next-now').onclick = async () => { stopCountdown(); await markWatched(); go(1); };
$('#p-next-cancel').onclick = stopCountdown;
$('#p-seek').oninput = (e) => { if (v.duration) v.currentTime = (e.target.value / 1000) * v.duration; };
$('#p-volume').oninput = (e) => volume(Number(e.target.value));
$('#p-subs').onchange = applySubs;
$('#p-speed').onchange = (e) => { v.playbackRate = Number(e.target.value); };
$('#p-sleep').onchange = (e) => {
  const min = Number(e.target.value);
  sleepAt = min ? Date.now() + min * 60000 : 0;
};
$('#p-opacity').oninput = (e) => {
  settings.opacity = Number(e.target.value);
  box.style.opacity = settings.opacity / 100;
  setSetting('opacity', settings.opacity);
};

// The drag layer covers the video: click pauses, double click toggles full screen.
let press = null;
const drag = $('#player .drag');
drag.removeAttribute('data-tauri-drag-region');
if (MOBILE) touch(drag);
else mouse(drag);

function mouse(drag) {
  drag.addEventListener('mousedown', (e) => { if (e.button === 0) press = [e.screenX, e.screenY]; });
  drag.addEventListener('mousemove', (e) => {
    if (press && mode !== 'theater' && Math.hypot(e.screenX - press[0], e.screenY - press[1]) > 4) {
      press = null;
      appWindow.startDragging();
    }
  });
  drag.addEventListener('mouseup', () => {
    if (press) action('toggle');
    press = null;
  });
  drag.addEventListener('dblclick', () => action(mode === 'pip' ? 'pip' : 'full'));
}

/** One tap shows or hides the buttons, two quick ones at a side wind, two in the middle pause. */
function touch(drag) {
  let last = 0;
  let wound = 0;      // seconds of the current run of taps
  let timer = null;
  drag.addEventListener('click', (e) => {
    const side = e.clientX < innerWidth * 0.35 ? -1 : e.clientX > innerWidth * 0.65 ? 1 : 0;
    const quick = e.timeStamp - last < 300;
    last = e.timeStamp;
    clearTimeout(timer);
    if (box.classList.contains('options')) { box.classList.remove('options'); wake(); return; }
    if (quick || wound) {
      if (!side) { wound = 0; last = 0; action('toggle'); return; }
      wound = Math.sign(wound) === side ? wound + side * settings.seekStep : side * settings.seekStep;
      v.currentTime = Math.min(v.duration || 0, Math.max(0, v.currentTime + side * settings.seekStep));
      const jump = $('#p-jump');
      jump.textContent = `${wound > 0 ? '+' : '−'}${Math.abs(wound)}`;
      jump.className = side > 0 ? 'show right' : 'show';
      timer = setTimeout(() => { wound = 0; jump.classList.remove('show'); }, 600);
      return;
    }
    // Waits a moment: it may turn out to be the first of two.
    timer = setTimeout(() => {
      if (box.classList.contains('idle')) wake();
      else if (!v.paused) box.classList.add('idle');
    }, 300);
  });
  $('#p-more').onclick = () => { box.classList.toggle('options'); wake(); };
  $('#p-seek').addEventListener('touchend', wake);
  // Another app is on the screen: a video nobody sees must not go on.
  document.addEventListener('visibilitychange', () => { if (document.hidden && cur) v.pause(); });
}

document.addEventListener('keydown', (e) => {
  if (!cur || e.ctrlKey || e.altKey || e.metaKey) return;
  const found = Object.entries(settings.keys ?? DEFAULT_KEYS).find(([, code]) => code === e.code);
  if (!found) return;
  e.preventDefault();
  document.activeElement?.blur();
  action(found[0]);
});
