// Ranks and the character who lives in the corner of the hub.
import { fileUrl, invoke, totals, streak } from './core.js';

const RANKS = [[0, 'Новачок'], [5, 'Глядач'], [24, 'Поціновувач'], [100, 'Отаку'], [300, 'Сенсей'], [1000, 'Легенда']];

export function rankFor(seconds) {
  const h = seconds / 3600;
  let i = RANKS.length - 1;
  while (h < RANKS[i][0]) i--;
  const next = RANKS[i + 1];
  return {
    name: RANKS[i][1],
    next: next && { name: next[1] },
    left: next ? Math.ceil(next[0] - h) : 0,
    progress: next ? ((h - RANKS[i][0]) / (next[0] - RANKS[i][0])) * 100 : 100,
  };
}

export function greeting(nick) {
  const h = new Date().getHours();
  const word = h < 5 ? 'Доброї ночі' : h < 12 ? 'Доброго ранку' : h < 18 ? 'Доброго дня' : 'Доброго вечора';
  return nick ? `${word}, ${nick}` : word;
}

const LINES = [
  'Ще одну серію? Я нікому не скажу.',
  'Чай готовий? Тоді вмикаємо.',
  'Закладку поставила там, де ви зупинились.',
  'Опенінг можна пропустити. Але хороший краще послухати.',
  'Не забудьте моргати між серіями.',
  'У «В планах» хтось чекає вже дуже давно.',
  'Третя ночі — теж вечір, якщо дуже хочеться.',
  'Філерна арка сама себе не подивиться.',
];

let lastLine = -1;
async function say() {
  const total = await totals();
  const days = await streak();
  const own = [`Разом уже ${total.episodes} серій.`, days > 1 ? `${days} днів поспіль. Тримаємо!` : 'Почнемо новий стрік?'];
  const lines = [...LINES, ...own];
  let i;
  do i = Math.floor(Math.random() * lines.length); while (i === lastLine);
  lastLine = i;
  const bubble = document.getElementById('bubble');
  bubble.textContent = lines[i];
  bubble.classList.add('show');
  clearTimeout(bubble.timer);
  bubble.timer = setTimeout(() => bubble.classList.remove('show'), 3500);
}

export async function applyMascot(s) {
  const el = document.getElementById('mascot');
  el.hidden = !s.mascot;
  el.className = s.mascotSide === 'left' ? 'left' : '';
  el.style.height = `${s.mascotSize}px`;
  el.style.opacity = s.mascotOpacity / 100;
  el.replaceChildren();
  if (s.mascotFile) {
    await invoke('allow_media', { path: s.mascotFile });
    el.append(Object.assign(document.createElement('img'), { src: fileUrl(s.mascotFile), alt: '', draggable: false }));
  } else el.append(Object.assign(document.createElement('span'), { className: 'figure' }));
  el.onclick = say;
  document.getElementById('bubble').className = el.className;
}
