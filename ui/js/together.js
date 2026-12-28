// Watching together: people in one room share the episode, play / pause and the position.
// Everyone streams the video themselves, so each can have their own dub and quality.
import { $ } from './core.js';
import * as room from './room.js';
import * as player from './player.js';
import { tr } from './i18n.js';

const me = crypto.randomUUID();
const video = $('#video');
const card = $('#together');
const peers = new Map();     // id -> last time heard
let session = null;
let openEpisode = null;      // provided by the hub: shows an episode of a title
let expected = null;         // the state last received, to tell our own changes from echoes
let leader = false;          // whoever acted last sends the position now and then
let following = false;       // busy catching up: nothing of ours is sent meanwhile
let pending = null;          // newest state that arrived while catching up
let beat = 0;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const count = () => peers.size + 1;

export function init(open) {
  openEpisode = open;
  $('#win-together').onclick = toggle;
  $('#p-together').onclick = toggle;
}

function toggle() {
  card.hidden = !card.hidden;
  draw();
}

function draw() {
  const inside = !!session;
  $('.out', card).hidden = inside;
  $('.in', card).hidden = !inside;
  $('#together-count').textContent = inside ? `У кімнаті: ${count()}` : '';
  $('#together-code').textContent = inside ? room.pretty(session.code) : '';
  for (const b of [$('#win-together'), $('#p-together')]) b.classList.toggle('on', inside);
}

const send = (message) => session?.send({ ...message, from: me });
const share = () => {
  const state = player.current();
  if (state) send({ kind: 'state', ...state });
};

async function enter(connect) {
  const buttons = card.querySelectorAll('button');
  buttons.forEach((b) => { b.disabled = true; });
  try {
    session = await connect({ onMessage, onLost: () => { leave(); player.toast('Зв’язок із кімнатою втрачено'); } });
    leader = false;
    send({ kind: 'hello' });
    beat = setInterval(() => {
      for (const [id, seen] of peers) if (Date.now() - seen > 25000) peers.delete(id);
      send({ kind: 'here' });
      if (leader && !following) share();
      draw();
    }, 5000);
  } catch (e) {
    player.toast(`Не вдалося увійти: ${e.message || e}`);
  }
  buttons.forEach((b) => { b.disabled = false; });
  draw();
}

function leave() {
  const old = session;
  // The goodbye has to go out before the connection closes.
  send({ kind: 'bye' })?.finally(() => old.leave());
  clearInterval(beat);
  session = null;
  expected = pending = null;
  peers.clear();
  draw();
}

function onMessage(m) {
  if (!session || m.from === me) return;
  if (m.kind === 'bye') {
    if (peers.delete(m.from)) player.toast('Глядач вийшов із кімнати');
    return draw();
  }
  if (!peers.has(m.from)) {
    player.toast('Глядач у кімнаті');
    send({ kind: 'here' });
  }
  peers.set(m.from, Date.now());
  if (m.kind === 'hello') { leader = true; share(); }
  if (m.kind === 'state') { leader = false; follow(m); }
  draw();
}

/** Brings our player to the state someone else is in. */
async function follow(state) {
  if (following) { pending = state; return; }
  following = true;
  try {
    expected = state;
    const here = player.current();
    const other = !here || here.anilist !== state.anilist || here.num !== state.num;
    if (other) {
      await openEpisode(state);
      for (let i = 0; i < 100 && video.readyState < 3; i++) await wait(300);
    }
    // Small differences are left alone: every jump makes the video load again.
    if (Math.abs(video.currentTime - state.position) > (other || state.paused ? 1 : 3)) video.currentTime = state.position;
    if (state.paused && !video.paused) video.pause();
    if (!state.paused && video.paused) await video.play().catch(() => {});
    await wait(800);
  } finally {
    following = false;
    const next = pending;
    pending = null;
    if (next) follow(next);
  }
}

/** Play, pause and seek done here go to the others; those caused by following them do not. */
function changed() {
  if (!session || following) return;
  const state = player.current();
  if (!state || video.readyState < 2) return;
  const echo = expected && state.num === expected.num && state.anilist === expected.anilist
    && state.paused === expected.paused && Math.abs(state.position - expected.position) < 4;
  expected = null;
  if (echo) return;
  leader = true;
  send({ kind: 'state', ...state });
}
for (const event of ['playing', 'pause', 'seeked']) video.addEventListener(event, changed);

$('#together-create').onclick = () => enter(room.create);
$('#together-join').onclick = () => {
  const code = room.clean($('#together-input').value);
  if (!room.valid(code)) return player.toast('Перевірте код кімнати');
  enter((handlers) => room.join(code, handlers));
};
$('#together-copy').onclick = async () => {
  await navigator.clipboard.writeText(room.pretty(session.code));
  player.toast(tr('Код скопійовано'));
};
$('#together-leave').onclick = leave;
$('#together-close').onclick = () => { card.hidden = true; };
