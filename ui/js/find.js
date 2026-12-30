// "What anime is this?": from a short-video link or a pasted screenshot to the title page.
import { $$, esc, clock, invoke, MOBILE } from './core.js';
import * as api from './api.js';
import { localize } from './names.js';

export const isLink = (text) => /https?:\/\/\S*(tiktok\.com|youtube\.com|youtu\.be|instagram\.com)\S*/i.test(text);
const SURE = 0.9;
const GENERIC = new Set(('anime animes animeedit animeedits animeedite animefyp animetiktok animescene animerecommendations edit edits editor amv manga mangaedit ' +
  'fyp fypage foryou foryoupage viral capcut tiktok shorts xyzbca otaku weeb trending аниме анимеэдит эдит рек реки рекомендации').split(' '));
const plain = (text) => (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const toBlob = (b64) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });

const percent = (x) => `${Math.floor(x * 100)}%`;
const where = (m) => `${m.episode ? `серія ${m.episode}, ` : ''}${clock(m.at)}`;

/** Black or one-colour frames "match" random episodes with full confidence, so they are not sent. */
async function isBlank(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0, 32, 32);
  const { data } = context.getImageData(0, 0, 32, 32);
  const light = Array.from({ length: 1024 }, (_, i) => data[i * 4] * 0.3 + data[i * 4 + 1] * 0.6 + data[i * 4 + 2] * 0.1);
  const mean = light.reduce((a, b) => a + b) / 1024;
  return Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / 1024) < 12;
}

/** In a vertical video the scene usually sits in the middle, between captions, memes or blurred
 *  copies of itself, which mislead the matcher, even into a confident wrong answer. So the middle goes first. */
async function views(blob) {
  const bitmap = await createImageBitmap(blob);
  const { width: w, height: h } = bitmap;
  if (h < w * 1.1) return [blob];
  const band = (height) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: Math.round(height) });
    canvas.getContext('2d').drawImage(bitmap, 0, Math.round((h - height) / 2), w, height, 0, 0, w, height);
    return new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  };
  return [await band(w * 9 / 16), await band(w), blob];
}

/** A cover is often a meme or a face, so several frames are taken from the video itself. */
async function clipFrames(url) {
  const clip = await invoke('online_clip', { url });
  const bytes = Uint8Array.from(atob(clip.video), (c) => c.charCodeAt(0));
  const src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
  const video = Object.assign(document.createElement('video'), { muted: true, preload: 'auto' });
  video.style.cssText = 'position:fixed;left:-9999px;width:1px';
  document.body.append(video);
  const next = (event) => new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(event)), 10000);
    video.addEventListener(event, () => { clearTimeout(timer); done(); }, { once: true });
  });
  try {
    const loaded = next('loadeddata');
    video.src = src;
    await loaded;
    const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
    const frames = [];
    for (const at of [0.5, 0.25, 0.75, 0.1, 0.9]) {
      const seeked = next('seeked');
      video.currentTime = video.duration * at;
      await seeked;
      canvas.getContext('2d').drawImage(video, 0, 0);
      frames.push(await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92)));
    }
    return { frames, caption: clip.caption };
  } finally {
    video.remove();
    URL.revokeObjectURL(src);
  }
}

const named = (title, tag) => title.titles.some((t) => plain(t).includes(tag));

/** The anime the caption's hashtags point to, as { title, tags }, or null. Edits are too filtered
 *  for frames alone: the matcher can be confidently wrong where the hashtag is plainly right. */
async function byHashtags(tags) {
  const words = [...new Set(tags.map((t) => plain(t)))].filter((t) => t.length >= 5 && !GENERIC.has(t));
  const lists = await Promise.all(words.slice(0, 4).map((w) => api.search(w).catch(() => [])));
  const scored = lists.flatMap((list) => {
    // The first result actually named after the tag; search alone also returns loose lookalikes.
    const title = list.slice(0, 5).find((m) => words.some((w) => named(m, w)));
    return title ? [{ title, tags: words.filter((w) => named(title, w)) }] : [];
  });
  return scored.sort((a, b) => b.tags.length - a.tags.length)[0] ?? null;
}

/** When trace.moe is out of quota: name the anime by who is in the picture. */
async function byCharacter(images) {
  let sent = 0;
  for (const image of images) {
    if (await isBlank(image)) continue;
    // The service refuses bursts, so a few pictures only, and none after a refusal.
    const people = await api.searchCharacter(image).catch(() => null);
    if (!people) return null;
    for (const { work, character } of people) {
      const title = (await api.search(work).catch(() => []))[0];
      if (title) return { title, character };
    }
    if (++sent === 3) break;
  }
  return null;
}

/** input: { link } or { image: Blob }. open(anilistId, note) shows the title page. */
export async function find(box, input, open, searchByName) {
  box.innerHTML = '<span class="muted">Шукаю…</span>';
  try {
    let caption = '';
    let images = [input.image];
    if (input.link) {
      const url = input.link.match(/https?:\/\/\S+/)[0];
      const preview = await invoke('link_preview', { url }).catch(() => ({ caption: '', images: [] }));
      caption = preview.caption;
      // If the video cannot be fetched, the cover still has a chance.
      const clip = await clipFrames(url).catch((e) => (console.warn('clip:', e), { frames: [], caption: '' }));
      caption = clip.caption || caption;
      images = [...clip.frames, ...preview.images.map(toBlob)];
    }

    const tags = [...new Set(caption.match(/#[\p{L}\p{N}_]+/gu) ?? [])].slice(0, 12);
    const hint = await byHashtags(tags.map((t) => t.slice(1)));
    const agrees = (m) => !hint || hint.tags.some((tag) => named(m, tag));
    const found = new Map();
    // The best view of every picture first, then the others: trace.moe counts every request against a daily limit.
    const tries = await Promise.all(images.map(views));
    const queue = [0, 1, 2].flatMap((i) => tries.map((v) => v[i]).filter(Boolean)).slice(0, hint ? 2 : 4);   // a hashtag leaves less to guess
    let failed = null;
    for (const image of queue) {
      if (await isBlank(image)) continue;
      // Out of quota or offline: what is known so far, and the hashtag, still count.
      const results = await api.searchFrame(image).catch((e) => { failed = e; return null; });
      if (!results) break;
      for (const m of results) {
        if (!found.has(m.id) || found.get(m.id).similarity < m.similarity) found.set(m.id, m);
      }
      if ([...found.values()].some((m) => m.similarity >= SURE && agrees(m))) break;
    }
    const all = [...found.values()].sort((a, b) => b.similarity - a.similarity);
    // A frame of the hashtag's own anime also tells the season and episode, so it wins.
    const best = hint ? all.find((m) => agrees(m) && m.similarity >= 0.85) : all.find((m) => m.similarity >= SURE);
    const matches = all.slice(0, 5);
    if (!box.isConnected) return;

    await localize(matches);
    if (best) {
      await localize([best]);
      return await open(best.id, `Знайдено: ${best.name} (${where(best)}), схожість ${percent(best.similarity)}`);
    }
    if (hint) {
      await localize([hint.title]);
      return await open(hint.title.anilist_id, `Знайдено за хештегом: ${hint.title.name}`);
    }
    if (failed) {
      const hit = await byCharacter(images);
      if (hit) {
        await localize([hit.title]);
        return await open(hit.title.anilist_id, `Знайдено за персонажем: ${hit.title.name}`);
      }
      // Say that the backup was tried too, or the message reads as if nothing else happened.
      if (!matches.length) throw new Error(`AnimeTrace не впізнав персонажа. ${failed.message}`);
    }
    box.innerHTML = `
      <p class="muted" style="grid-column:1/-1">${matches.length
        ? MOBILE ? 'Точного збігу немає. Варіанти нижче можуть бути хибними. Найкраще працює чіткий скріншот без тексту й фільтрів.'
          : 'Точного збігу немає. Варіанти нижче можуть бути хибними. Найкраще працює чіткий скріншот без тексту й фільтрів: натисніть Ctrl+V.'
        : MOBILE ? 'Нічого не знайшлося. Зробіть скріншот сцени й натисніть «Знайти за кадром».'
          : 'За кадрами з відео нічого не знайшлося. Зробіть скріншот сцени (Win+Shift+S) і натисніть тут Ctrl+V.'}</p>
      ${caption ? `<p style="grid-column:1/-1"><span>Підпис відео:</span> <span data-raw>${esc(caption)}</span></p>` : ''}
      ${tags.length ? `<div class="row" style="grid-column:1/-1">${tags.map((t) => `<button data-tag="${esc(t.slice(1))}">${esc(t)}</button>`).join('')}</div>` : ''}
      ${matches.map((m) => `<div class="tile" data-match="${m.id}"><img class="poster" style="aspect-ratio:16/9" src="${esc(m.image)}" alt="">
        <p data-raw>${esc(m.name)}</p><small>${percent(m.similarity)} · ${where(m)}</small></div>`).join('')}`;
    $$('[data-tag]', box).forEach((b) => { b.onclick = () => searchByName(b.dataset.tag.replaceAll('_', ' ')); });
    $$('[data-match]', box).forEach((el) => { el.onclick = () => open(Number(el.dataset.match)); });
  } catch (e) {
    box.innerHTML = `<p class="muted" style="grid-column:1/-1"><span>${esc(e.message || e)}</span>. <span>${MOBILE ? 'Спробуйте скріншот із відео: кнопка «Знайти за кадром».' : 'Можна вставити скріншот із відео: Ctrl+V.'}</span></p>`;
  }
}
