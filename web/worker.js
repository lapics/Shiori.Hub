// The part of the site that runs on Cloudflare: asks the sources a web page may not ask itself.
// Only text passes through here; the video goes from its server straight to the viewer.
// The same requests in the program: src-tauri/src/source.rs, names.rs, links.rs, filler.rs.
const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0';
const TOKENS = 'https://raw.githubusercontent.com/YaNesyTortiK/AnimeParsers/refs/heads/main/kdk_tokns/tokens.json';
const KODIK = 'https://kodikplayer.com';
const ANIMEGO = 'https://animego.org';
const POPULAR = ['anilibria', 'dreamcast', 'anidub', 'studioband', 'shiza', 'jam', 'anistar', 'animevost'];

/** A message for the viewer, translated by the page. */
class Told extends Error {}

async function ask(url, { anyStatus, ...init } = {}) {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': BROWSER, ...init.headers }, signal: AbortSignal.timeout(20000) });
  if (!res.ok && !anyStatus) throw new Error(`${new URL(url).host}: ${res.status}`);
  return res;
}
const text = async (url, init) => (await ask(url, init)).text();
const json = async (url, init) => (await ask(url, init)).json();
// Kodik says why it refused in the body, so any status will do.
const form = (fields) => ({ method: 'POST', body: new URLSearchParams(fields), anyStatus: true });
const post = (body, headers) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });

function between(t, start, end) {
  const from = t.indexOf(start);
  const to = from < 0 ? -1 : t.indexOf(end, from + start.length);
  if (to < 0) throw new Error(`the page changed: ${start}`);
  return t.slice(from + start.length, to);
}
const NAMED = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&', nbsp: ' ' };
const unescape = (t) => t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
  (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : NAMED[name] ?? all));
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], unescape(m[2])]));
const absolute = (url) => (url.startsWith('//') ? `https:${url}` : url);
/** Names are compared without case, punctuation and spaces. */
const plain = (t) => t.toLowerCase().replaceAll('.tv', '').replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]/gu, '');

// ---------- Kodik ----------

let known = null;   // the token that worked last, while this instance lives

async function tokens() {
  const list = await json(TOKENS);
  const part = (s) => atob([...s].reverse().join(''));
  return ['stable', 'unstable', 'legacy'].flatMap((kind) => list[kind] ?? []).flatMap(({ tokn }) => {
    const half = tokn.length >> 1;
    try { return [part(tokn.slice(half)) + part(tokn.slice(0, half))]; } catch { return []; }
  });
}

async function search(malId) {
  let last = '';
  // The public token rotates: when ours is refused, take a fresh list.
  for (const fresh of [false, true]) {
    for (const token of fresh ? (await tokens()).slice(0, 10) : [known].filter(Boolean)) {
      const answer = await json('https://kodik-api.com/search', form({ token, shikimori_id: malId, with_episodes: 'true', limit: '100' }));
      if (answer.error) { last = answer.error; continue; }
      known = token;
      if (!answer.results?.length) throw new Told('цього тайтлу немає в Kodik');
      return answer.results;
    }
  }
  throw new Error(`Kodik: ${last}`);
}

/** Dubs with a link for every episode, and what the title is called: the page sends it back when it wants a stream. */
async function sources({ malId }) {
  const results = await search(Number(malId));
  const dubs = new Map();
  for (const r of results) {
    const tr = r.translation ?? {};
    const id = String(tr.id ?? '');
    if (!dubs.has(id)) dubs.set(id, { id, label: tr.title ?? '', type: tr.type ?? '', links: {} });
    const { links } = dubs.get(id);
    const seasons = Object.entries(r.seasons ?? {});
    for (const [season, data] of seasons) {
      if (season === '0' && seasons.length > 1) continue;   // specials
      for (const [num, link] of Object.entries(data.episodes ?? {})) {
        if (/^\d+$/.test(num) && Number(num) > 0 && typeof link === 'string') links[Number(num)] = link;
      }
    }
    if (!seasons.length && r.link) links[1] = r.link;   // a film
  }
  const rank = (d) => { const i = POPULAR.findIndex((p) => plain(d.label).includes(p)); return i < 0 ? POPULAR.length : i; };
  const count = (d) => Object.keys(d.links).length;
  const last = results.at(-1);
  return {
    orig: last.title_orig ?? '',
    year: last.year ?? null,
    names: [...new Set([last.title ?? '', ...(last.other_title ?? '').split(' / ')].map((n) => plain(n.replace(/\[[^\]]*\]/g, ''))).filter(Boolean))],
    dubs: [...dubs.values()].filter(count).sort((a, b) => (a.type !== 'voice') - (b.type !== 'voice') || count(b) - count(a) || rank(a) - rank(b)
      || (a.label.toLowerCase() < b.label.toLowerCase() ? -1 : 1)),
  };
}

/** Letters of the link are shifted by a number that changes from time to time, then it is base64. */
function unshift(src) {
  for (let by = 0; by < 26; by++) {
    const shifted = src.replace(/[a-z]/gi, (c) => { const base = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - base + by) % 26 + base); });
    try { const url = atob(shifted); if (url.includes('mp4:hls:manifest')) return url; } catch { /* not this one */ }
  }
  throw new Error('Kodik changed its links');
}

/** The folder with the playlists of one episode and the best quality in it. */
async function kodik({ link }) {
  const page = new URL(absolute(String(link)));
  if (page.protocol !== 'https:' || !/^([\w-]+\.)*kodik[\w-]*\.[a-z]+$/.test(page.host)) throw new Told('невірна адреса');
  const html = await text(page.href);
  const p = JSON.parse(between(html, "urlParams = '", "';"));
  const field = (name) => between(html, `.${name} = '`, "'");
  const src = attrs([...html.matchAll(/<script\b[^>]*>/g)][1]?.[0] ?? '').src;
  if (!src) throw new Error('Kodik changed its page');
  const script = await text(KODIK + new URL(src, KODIK).pathname);
  // The address to ask is base64 inside the player's own request.
  const address = atob(script.slice(script.indexOf('$.ajax') + 30, script.indexOf('cache:!1') - 3));
  const answer = await json(KODIK + address, form({
    hash: field('hash'), id: field('id'), type: field('type'), d: p.d, d_sign: p.d_sign, pd: p.pd, pd_sign: p.pd_sign,
    ref: '', ref_sign: p.ref_sign, bad_user: 'true', cdn_is_working: 'true' }));
  const first = answer.links?.['360']?.[0]?.src;
  if (!first) throw new Error('Kodik gave no links');
  const url = absolute(first.includes('mp4:hls:manifest') ? first : unshift(first));
  return { base: url.slice(0, url.lastIndexOf('/')), top: Math.max(...Object.keys(answer.links).map(Number).filter(Boolean)) };
}

const RUNGS = { 360: [640, 800000], 480: [854, 1400000], 720: [1280, 2800000] };

/** /api/master/360,480/<folder in base64>.m3u8: one playlist that lets the player switch the quality. */
function master(path) {
  const [, list, folder] = /^\/api\/master\/([\d,]+)\/([\w-]+)\.m3u8$/.exec(path) ?? [];
  let base = '';
  try { base = atob((folder ?? '').replaceAll('-', '+').replaceAll('_', '/')); } catch { /* not ours */ }
  const rungs = (list ?? '').split(',').filter((q) => RUNGS[q]);
  if (!rungs.length || !/^https:\/\/[^\s"]+$/.test(base)) return new Response('', { status: 404 });
  const lines = rungs.map((q) => `#EXT-X-STREAM-INF:BANDWIDTH=${RUNGS[q][1]},RESOLUTION=${RUNGS[q][0]}x${q}\n${base}/${q}.mp4:hls:manifest.m3u8`);
  return new Response(`#EXTM3U\n${lines.join('\n')}\n`, { headers: { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'private, max-age=3600' } });
}

// ---------- AniBoom, through AnimeGO ----------

const FROM_ANIMEGO = { Referer: `${ANIMEGO}/`, 'Accept-Language': 'ru-RU,ru;q=0.9' };
const animegoPlayer = async (path) =>
  (await json(`${ANIMEGO}/player/${path}`, { headers: { ...FROM_ANIMEGO, 'X-Requested-With': 'XMLHttpRequest' } })).data.content;

/** Goes up to 1080p where Kodik stops at 720p. Used only on an exact title and year match. */
async function aniboom({ orig, year, names, label, episode }) {
  if (episode > 100 || !orig) throw new Told('AnimeGO не показує стільки серій');
  const page = await text(`${ANIMEGO}/search/anime?q=${encodeURIComponent(orig)}`);
  let id;
  for (const item of page.split(/class="[^"]*\bani-grid__item(?=[\s"])/).slice(1)) {
    const [, href, name] = /ani-grid__item-title[\s\S]*?<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(item) ?? [];
    const years = [...item.matchAll(/ani-grid__item-genres__link[^>]*>([^<]*)/g)].map((m) => m[1].trim()).filter((t) => /^\d+$/.test(t));
    if (name && year && Number(years.at(-1)) === year && names.includes(plain(unescape(name.replace(/<[^>]*>/g, ''))))) {
      id = /-(\d+)\/?$/.exec(href)?.[1];
      if (id) break;
    }
  }
  if (!id) throw new Told('немає на AnimeGO');
  let player = await animegoPlayer(id);
  if (episode !== 1) {
    const of = [...player.matchAll(/<[^>]*\bdata-episode-number="[^>]*>/g)].map((m) => attrs(m[0]))
      .find((a) => a['data-episode'] && Number(a['data-episode-number']) === episode);
    if (!/^\d+$/.test(of?.['data-episode'])) throw new Told('немає серії на AnimeGO');
    player = await animegoPlayer(`videos/${of['data-episode']}`);
  }
  const button = [...player.matchAll(/<button\b[^>]*>/g)].map((m) => attrs(m[0])).find((b) =>
    b['data-provider-title'] === 'AniBoom' && plain((b['data-translation-title'] ?? '').replace(' (ошибка)', '')) === plain(label));
  if (!button) throw new Told('немає озвучки на AniBoom');
  const embed = absolute(button['data-player']);
  const video = /<video\b[^>]*\bdata-parameters="[^>]*>/.exec(await text(embed, { headers: FROM_ANIMEGO }))?.[0];
  if (!video) throw new Error('AniBoom changed its page');
  let params = JSON.parse(attrs(video)['data-parameters']);
  if (params.sourceEndpoint) params = await json(params.sourceEndpoint, { method: 'POST', headers: { Referer: embed, Accept: 'application/json' } });
  const hls = typeof params.hls === 'string' ? JSON.parse(params.hls) : params.hls;
  if (!hls?.src) throw new Told('AniBoom без відео');
  return { url: hls.src };
}

// ---------- popularity ----------

/** { dub id: views in Anixart } for the dubs on offer; empty unless the title matches by name and year. */
async function popularity({ orig, year, names, dubs }) {
  const out = {};
  if (!orig) return out;
  const own = { 'User-Agent': 'Shiori.Hub', Accept: 'application/json' };
  const found = await json('https://api.anixart.tv/search/releases/0', post({ query: orig, searchBy: 0 }, own));
  const same = (name) => { const n = plain(name ?? ''); return n && (names.includes(n) || n === plain(orig)); };
  const hit = (found.content ?? []).find((c) => year && Number(c.year) === year && ['title_ru', 'title_original', 'title_alt'].some((k) => same(c[k])));
  if (!hit) return out;
  const types = ((await json(`https://api.anixart.tv/episode/${Number(hit.id)}`, { headers: own })).types ?? [])
    .map((t) => ({ name: plain(t.name ?? ''), sub: !!t.is_sub, views: t.view_count ?? 0 }));
  // Exact names first, so that "AniDUB" does not take the views of "AniDUB Online".
  for (const exact of [true, false]) {
    for (const dub of dubs) {
      if (dub.id in out) continue;
      const label = plain(dub.label);
      const at = types.findIndex((t) => t.sub === (dub.type !== 'voice') && (exact ? t.name === label
        : Math.min([...t.name].length, [...label].length) >= 6 && (t.name.includes(label) || label.includes(t.name))));
      if (at >= 0) out[dub.id] = types.splice(at, 1)[0].views;
    }
  }
  return out;
}

// ---------- names and descriptions ----------

const APP = { 'User-Agent': 'ShioriHub/0.1' };
const shikimori = (path) => json(`https://shikimori.io/api/animes${path}`, { headers: APP });
const hikka = (path, body) => json(`https://api.hikka.io/${path}`, post(body, APP));

async function names({ ids, lang }) {
  const out = {};
  const wanted = ids.map(Number).filter(Number.isInteger).slice(0, 1000);
  for (let i = 0; i < wanted.length; i += 50) {
    const part = wanted.slice(i, i + 50);
    const list = lang === 'ru' ? await shikimori(`?limit=50&ids=${part.join()}`) : await hikka('integrations/mal/anime', { mal_ids: part });
    for (const item of list) {
      const [id, name] = lang === 'ru' ? [item.id, item.russian] : [item.mal_id, item.title_ua];
      if (id && name) out[id] = name;
    }
  }
  return out;
}

async function searchNames({ text: query, lang }) {
  const quiet = (p) => p.catch(() => []);
  const ukrainian = () => quiet(hikka('anime?size=20', { query }).then((v) => v.list.map((a) => a.mal_id).filter(Boolean)));
  const russian = () => quiet(shikimori(`?limit=20&search=${encodeURIComponent(query)}`).then((v) => v.map((a) => a.id)));
  // The source of the chosen language first, the other one if it finds nothing.
  const [first, second] = lang === 'ru' ? [russian, ukrainian] : [ukrainian, russian];
  const found = await first();
  return found.length ? found : second();
}

async function description({ malId, lang }) {
  const id = Number(malId);
  return (lang === 'ru' ? (await shikimori(`/${id}`)).description : (await hikka('integrations/mal/anime', { mal_ids: [id] }))[0]?.synopsis_ua) ?? '';
}

async function filler({ slug }) {
  if (!/^[a-z\d%-]*$/i.test(slug)) throw new Told('невірна адреса');
  return text(`https://www.animefillerlist.com/shows${slug ? `/${slug}` : ''}`, { headers: { 'User-Agent': 'Shiori.Hub' } });
}

// ---------- links to short videos ----------

async function preview({ url }) {
  const link = new URL(String(url).trim());
  const is = (...sites) => link.protocol === 'https:' && sites.some((s) => link.host === s || link.host.endsWith(`.${s}`));
  const get = (u) => ask(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AnimeHub/0.1)' } });
  const card = async (u) => { try { return await (await get(u)).json(); } catch { return {}; } };
  let caption = '';
  let images = [];
  if (is('tiktok.com')) {
    const data = await card(`https://www.tiktok.com/oembed?url=${encodeURIComponent(link.href)}`);
    caption = data.title ?? '';
    images = [data.thumbnail_url];
    if (!images[0]) {
      // oEmbed often omits the cover, but the video page preloads it.
      const tags = (await (await get(link.href)).text()).match(/<link\b[^>]*as="image"[^>]*>/g) ?? [];
      images = [tags.map((t) => attrs(t).href).find((u) => u?.includes('.tiktokcdn'))];
    }
  } else if (is('youtube.com', 'youtu.be')) {
    const id = /(?:\/shorts\/|youtu\.be\/|[?&]v=)([\w-]{11})/.exec(link.href)?.[1];
    if (!id) throw new Told('Не бачу ідентифікатора відео в посиланні');
    caption = (await card(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.href)}`)).title ?? '';
    // oar2 is the vertical cover of a Short; the others are frames from inside the video.
    images = ['oar2', 'hq1', 'hq2', 'hq3'].map((n) => `https://i.ytimg.com/vi/${id}/${n}.jpg`);
  } else if (is('instagram.com')) {
    const html = await (await get(link.href)).text();
    const meta = (name) => attrs(new RegExp(`<meta\\b[^>]*property="${name}"[^>]*>`).exec(html)?.[0] ?? '').content;
    caption = meta('og:title') ?? '';
    images = [meta('og:image')];
  } else throw new Told('Підтримуються посилання https із TikTok, YouTube та Instagram');
  const loaded = await Promise.all(images.filter(Boolean).map(async (u) => {
    try { return Buffer.from(await (await get(u)).arrayBuffer()).toString('base64'); } catch { return null; }
  }));
  return { caption, images: loaded.filter(Boolean) };
}

// ---------- entrance ----------

/** What the page may ask for, and for how many seconds the answer is good for everybody. */
const API = {
  sources: [sources, 600], kodik: [kodik, 0], aniboom: [aniboom, 0], popularity: [popularity, 86400],
  names: [names, 86400], search: [searchNames, 3600], description: [description, 86400], filler: [filler, 86400], preview: [preview, 0],
};

async function answer(request, path, ctx) {
  const [run, keep] = Object.hasOwn(API, path.slice(5)) ? API[path.slice(5)] : [];
  // For our own page only: other sites must not spend the daily limit.
  if (!run || request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) return new Response('', { status: 404 });
  const body = await request.text();
  if (body.length > 20000) return new Response('', { status: 413 });
  let key = null;
  if (keep && globalThis.caches?.default) {
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))).toString('hex');
    key = new Request(new URL(`${path}/${hash}`, request.url));
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  try {
    const response = Response.json(await run(JSON.parse(body)), { headers: { 'Cache-Control': keep ? `public, max-age=${keep}` : 'no-store' } });
    if (key) ctx.waitUntil(caches.default.put(key, response.clone()));
    return response;
  } catch (e) {
    console.error(path, e.message);
    return Response.json({ error: e instanceof Told ? e.message : 'джерело не відповідає' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    return pathname.startsWith('/api/master/') ? master(pathname) : answer(request, pathname, ctx);
  },
};
