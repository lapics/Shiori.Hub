// Library of animated backgrounds, all drawn in code, plus the user's own picture / video.
import { fileUrl, invoke, one, appWindow } from './core.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const many = (n, make) => Array.from({ length: Math.max(1, Math.round(n)) }, make);
const wrap = (v, max) => ((v % max) + max) % max;

function gradient(c, w, h, stops) {
  const g = c.createLinearGradient(0, 0, 0, h);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}
function glow(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
const dot = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };

// Every scene: setup(w, h, density) -> items, draw(ctx, w, h, time, items).
export const SCENES = {
  sakura: {
    name: 'Пелюстки сакури',
    setup: (w, h, d) => many(70 * d, () => ({ x: rnd(0, 1), y: rnd(0, 1), s: rnd(4, 11), v: rnd(.02, .06), p: rnd(0, TAU) })),
    draw(c, w, h, t, items) {
      gradient(c, w, h, [[0, '#1a1020'], [1, '#3a1f2e']]);
      glow(c, w * .8, h * .15, h * .7, 'rgba(255,170,190,.22)');
      for (const p of items) {
        const y = wrap(p.y + t * p.v, 1.1) * h - h * .05;
        const x = wrap(p.x + t * p.v * .4 + Math.sin(t + p.p) * .02, 1) * w;
        c.save(); c.translate(x, y); c.rotate(t * p.v * 30 + p.p); c.scale(1, .55 + .35 * Math.sin(t * 2 + p.p));
        c.fillStyle = p.s > 8 ? 'rgba(255,190,208,.85)' : 'rgba(244,157,184,.6)';
        c.beginPath(); c.moveTo(0, -p.s); c.quadraticCurveTo(p.s, -p.s * .2, 0, p.s); c.quadraticCurveTo(-p.s, -p.s * .2, 0, -p.s); c.fill(); c.restore();
      }
    },
  },
  blue: {
    name: 'Синє сяйво',
    setup: (w, h, d) => many(55 * d, () => ({ x: rnd(0, 1), y: rnd(0, 1), r: rnd(.6, 2.4), v: rnd(.01, .045), p: rnd(0, TAU) })),
    draw(c, w, h, t, items) {
      c.fillStyle = '#010207'; c.fillRect(0, 0, w, h);
      glow(c, w * (.72 + Math.sin(t * .13) * .03), h * .45, h * .95, 'rgba(20,90,220,.42)');
      glow(c, w * (.66 + Math.cos(t * .17) * .04), h * .75, h * .6, 'rgba(60,170,255,.2)');
      for (const p of items) {
        const y = (1 - wrap(p.y + t * p.v, 1)) * h;
        dot(c, p.x * w + Math.sin(t * .6 + p.p) * 14, y, p.r, `rgba(150,205,255,${.25 + .5 * Math.abs(Math.sin(t + p.p))})`);
      }
    },
  },
  stars: {
    name: 'Зоряна ніч',
    setup: (w, h, d) => many(190 * d, () => ({ x: rnd(0, 1), y: rnd(0, .85), r: rnd(.3, 1.6), p: rnd(0, TAU) })),
    draw(c, w, h, t, items) {
      gradient(c, w, h, [[0, '#04061a'], [.65, '#141a45'], [1, '#3b2a55']]);
      glow(c, w * .3, h * .3, h * .8, 'rgba(110,90,220,.18)');
      for (const s of items) dot(c, s.x * w, s.y * h, s.r, `rgba(235,240,255,${.35 + .65 * Math.abs(Math.sin(t * .8 + s.p))})`);
      const k = wrap(t, 7) / 1.2;           // a shooting star every few seconds
      if (k < 1) {
        const n = Math.floor(t / 7), x = w * (.2 + wrap(n * .37, .7)) + k * w * .2, y = h * (.08 + wrap(n * .19, .3)) + k * h * .18;
        const g = c.createLinearGradient(x - w * .07, y - h * .063, x, y);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${1 - k})`);
        c.strokeStyle = g; c.lineWidth = 2; c.beginPath(); c.moveTo(x - w * .07, y - h * .063); c.lineTo(x, y); c.stroke();
      }
      c.fillStyle = '#05060f'; c.beginPath(); c.moveTo(0, h);
      for (let i = 0; i <= 20; i++) c.lineTo((i / 20) * w, h * (.88 + .05 * Math.sin(i * 1.7) * Math.cos(i * .6)));
      c.lineTo(w, h); c.fill();
    },
  },
  moon: {
    name: 'Місяць над морем',
    setup: (w, h, d) => many(60 * d, () => ({ x: rnd(0, 1), y: rnd(0, .5), p: rnd(0, TAU) })),
    draw(c, w, h, t, items) {
      gradient(c, w, h, [[0, '#06101f'], [.6, '#1c3a5c'], [.601, '#0a1a2c'], [1, '#02060c']]);
      for (const s of items) dot(c, s.x * w, s.y * h, .9, `rgba(255,255,255,${.3 + .4 * Math.abs(Math.sin(t + s.p))})`);
      glow(c, w * .68, h * .27, h * .4, 'rgba(210,230,255,.25)');
      dot(c, w * .68, h * .27, h * .085, '#eef3ff');
      c.lineWidth = 2;
      for (let i = 0; i < 34; i++) {
        const k = i / 34, y = h * (.61 + k * k * .39), spread = h * (.04 + k * .16);
        const x = w * .68 + Math.sin(t * (1 + k) + i * 2.3) * spread * .5;
        c.strokeStyle = `rgba(220,235,255,${.5 - k * .35})`;
        c.beginPath(); c.moveTo(x - spread * (.3 + .3 * Math.sin(i + t)), y); c.lineTo(x + spread * .5, y); c.stroke();
      }
    },
  },
  rain: {
    name: 'Дощ за вікном',
    setup: (w, h, d) => many(220 * d, () => ({ x: rnd(0, 1), y: rnd(0, 1), l: rnd(9, 24), v: rnd(.6, 1.2) })),
    draw(c, w, h, t, items) {
      gradient(c, w, h, [[0, '#0b0f16'], [1, '#1c2531']]);
      [[.15, .8, 'rgba(255,170,90,.16)'], [.45, .9, 'rgba(120,170,255,.14)'], [.85, .75, 'rgba(255,200,140,.12)']]
        .forEach(([x, y, color]) => glow(c, w * x, h * y, h * .28, color));
      c.strokeStyle = 'rgba(180,205,235,.28)'; c.lineWidth = 1; c.beginPath();
      for (const p of items) {
        const y = wrap(p.y + t * p.v, 1) * h, x = wrap(p.x - t * p.v * .06, 1) * w;
        c.moveTo(x, y); c.lineTo(x - p.l * .18, y + p.l);
      }
      c.stroke();
    },
  },
  snow: {
    name: 'Перший сніг',
    setup: (w, h, d) => many(160 * d, () => ({ x: rnd(0, 1), y: rnd(0, 1), r: rnd(.8, 3.2), p: rnd(0, TAU) })),
    draw(c, w, h, t, items) {
      gradient(c, w, h, [[0, '#101828'], [1, '#394a66']]);
      for (const p of items) {
        dot(c, wrap(p.x + Math.sin(t * .5 + p.p) * .025, 1) * w, wrap(p.y + t * p.r * .014, 1) * h, p.r, `rgba(255,255,255,${.3 + p.r * .2})`);
      }
    },
  },
  fireflies: {
    name: 'Світлячки',
    setup: (w, h, d) => many(45 * d, () => ({ x: rnd(0, 1), y: rnd(.25, 1), p: rnd(0, TAU), q: rnd(.15, .5) })),
    draw(c, w, h, t, items) {
      gradient(c, w, h, [[0, '#07130f'], [1, '#0f241a']]);
      glow(c, w * .2, h * .1, h * .7, 'rgba(120,200,170,.1)');
      for (const f of items) {
        const x = (f.x + Math.sin(t * f.q + f.p) * .05) * w, y = (f.y + Math.cos(t * f.q * 1.3 + f.p) * .06) * h;
        const a = Math.max(0, Math.sin(t * (f.q + .5) + f.p * 3));
        glow(c, x, y, 20, `rgba(220,255,140,${a * .5})`);
        dot(c, x, y, 1.6, `rgba(245,255,190,${.25 + a * .75})`);
      }
    },
  },
  torii: {
    name: 'Торії на заході сонця',
    setup: (w, h, d) => many(40 * d, () => ({ x: rnd(0, 1), y: rnd(0, 1), p: rnd(0, TAU), v: rnd(.015, .04) })),
    draw(c, w, h, t, items) {
      gradient(c, w, h, [[0, '#24143a'], [.45, '#8a3b55'], [.72, '#e08255'], [.721, '#3a1e36'], [1, '#120a18']]);
      glow(c, w * .7, h * .6, h * .5, 'rgba(255,190,120,.35)');
      dot(c, w * .7, h * .6 + Math.sin(t * .2) * 4, h * .12, '#ffd9a0');
      const s = h * .34, x = w * .7, y = h * .72;
      c.fillStyle = '#1b0b14';
      c.fillRect(x - s * .46, y - s * .82, s * .08, s * .95); c.fillRect(x + s * .38, y - s * .82, s * .08, s * .95);
      c.fillRect(x - s * .56, y - s * .66, s * 1.12, s * .065);
      c.beginPath(); c.moveTo(x - s * .72, y - s * .94); c.quadraticCurveTo(x, y - s * .82, x + s * .72, y - s * .94);
      c.lineTo(x + s * .66, y - s * .82); c.quadraticCurveTo(x, y - s * .72, x - s * .66, y - s * .82); c.fill();
      for (const p of items) dot(c, wrap(p.x + t * p.v, 1) * w, (p.y + Math.sin(t + p.p) * .01) * h, 1.8, 'rgba(255,210,170,.55)');
    },
  },
};

const layer = () => document.getElementById('bg');
let scene = null, items = [], settings = null, time = 0, last = 0, frame = 0, awake = true;

function resize(canvas) {
  canvas.width = Math.round(innerWidth * .75);   // soft scenery does not need full resolution
  canvas.height = Math.round(innerHeight * .75);
}

function tick(now) {
  frame = requestAnimationFrame(tick);
  if (now - last < 33) return;                   // 30 fps is plenty and keeps the GPU idle
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  if (!awake || !scene) return;
  time += dt * (settings.bgSpeed / 100);
  const canvas = layer().querySelector('canvas');
  scene.draw(canvas.getContext('2d'), canvas.width, canvas.height, time, items);
}

function restart() {
  const canvas = layer().querySelector('canvas');
  resize(canvas);
  items = scene.setup(canvas.width, canvas.height, settings.bgDensity / 100);
  time ||= 12;
  scene.draw(canvas.getContext('2d'), canvas.width, canvas.height, time, items);
}

export async function applyBackground(s) {
  settings = s;
  const root = layer();
  cancelAnimationFrame(frame);
  scene = SCENES[s.bg] ?? null;
  root.replaceChildren();
  root.style.setProperty('--dim', s.bg === 'none' ? 0 : s.bgDim / 100);
  root.style.setProperty('--blur', `${s.bgBlur}px`);
  if (scene) {
    root.append(document.createElement('canvas'));
    restart();
    frame = requestAnimationFrame(tick);
  } else if (s.bg === 'file' && s.bgFile) {
    await invoke('allow_media', { path: s.bgFile });
    const video = /\.(mp4|webm|mkv|mov|m4v|ogv)$/i.test(s.bgFile);
    const el = document.createElement(video ? 'video' : 'img');
    if (video) Object.assign(el, { muted: true, loop: true, autoplay: true, playbackRate: s.bgSpeed / 100 });
    el.src = fileUrl(s.bgFile);
    root.append(el);
  } else if (s.bg === 'banner') {
    const t = await one(`SELECT t.banner, t.cover FROM titles t JOIN episodes e ON e.title_id = t.id
      WHERE e.last_at IS NOT NULL ORDER BY e.last_at DESC LIMIT 1`);
    const src = t?.banner || t?.cover;
    if (src) root.append(Object.assign(document.createElement('img'), { src }));
  }
}

window.addEventListener('resize', () => { if (scene) restart(); });

// Nothing animates while the window is hidden, minimised, floating or playing video.
setInterval(async () => {
  if (!settings) return;
  const app = document.getElementById('app');
  const [visible, minimized, focused] = await Promise.all([appWindow.isVisible(), appWindow.isMinimized(), appWindow.isFocused()]);
  awake = visible && !minimized && !app.classList.contains('playing') && (!settings.bgPause || focused);
  const video = layer().querySelector('video');
  if (video) awake ? video.paused && video.play().catch(() => {}) : video.pause();
}, 700);
