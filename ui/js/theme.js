// Appearance: defaults, presets and turning saved settings into CSS. Shared by the hub and the widget.
export const DEFAULTS = {
  // playback
  autoSkip: false, autoSkipEd: false, autoNext: true, discord: true, skipFiller: false, franchiseOpen: false, countdown: 8, skipSeconds: 85, seekStep: 10, speed: 1,
  volume: 80, opacity: 100, subSize: 100, subBack: 55,
  // look
  lang: 'uk', looks: null,
  design: 'classic', theme: 'graphite', accent: '', font: 'modern', scale: 100, radius: 12, panel: 100, glass: 12, tile: 150,
  // background
  bg: 'none', bgFile: '', bgDim: 40, bgBlur: 0, bgSpeed: 100, bgDensity: 100, bgPause: false,
  // profile
  nick: '', avatar: '', mascot: true, mascotFile: '', mascotSize: 220, mascotOpacity: 18, mascotSide: 'right',
  // widget
  widget: true, widgetStyle: 'card', widgetCorner: 'br', widgetSize: 100, widgetOpacity: 75, widgetStats: true, widgetPos: null,
  // keys
  keys: null, hotkeys: null,
};

// bg: window colour, solid: menus, text / muted, accent; light themes set light: true.
export const THEMES = {
  graphite: { name: 'Графіт', bg: '17,18,20', solid: '#1b1c1f', text: '#ececee', muted: '#8d9096', accent: '#e9e4da' },
  ink: { name: 'Чорнильна ніч', bg: '10,14,26', solid: '#141a2b', text: '#e8ecf6', muted: '#8a93ab', accent: '#7fb2ff' },
  sakura: { name: 'Сакура', bg: '28,19,24', solid: '#2a1d24', text: '#f7ecef', muted: '#ad919b', accent: '#f4a9bd' },
  matcha: { name: 'Матча', bg: '17,22,19', solid: '#1c251f', text: '#eaf0e9', muted: '#8d9d90', accent: '#a9cf9a' },
  black: { name: 'Чистий чорний', bg: '0,0,0', solid: '#0d0d0e', text: '#f2f2f3', muted: '#85858a', accent: '#ffffff' },
  washi: { name: 'Папір васі', bg: '243,239,230', solid: '#fbf8f1', text: '#24211d', muted: '#776f64', accent: '#b4432f', light: true },
};

export const FONTS = {
  modern: { name: 'Сучасний', body: '"Segoe UI Variable Text", "Segoe UI", sans-serif', head: '"Segoe UI Variable Display", "Segoe UI", sans-serif' },
  book: { name: 'Книжковий', body: '"Segoe UI Variable Text", "Segoe UI", sans-serif', head: 'Georgia, "Yu Mincho", serif' },
  japan: { name: 'Японський', body: '"Yu Gothic UI", "Segoe UI", sans-serif', head: '"Yu Mincho", Georgia, serif' },
  strict: { name: 'Строгий', body: 'Bahnschrift, "Segoe UI", sans-serif', head: 'Bahnschrift, "Segoe UI", sans-serif' },
  mono: { name: 'Термінал', body: '"Cascadia Mono", Consolas, monospace', head: '"Cascadia Mono", Consolas, monospace' },
};

// A design is a layout plus a matching starting look; everything can be changed afterwards.
export const DESIGNS = {
  classic: { name: 'Shiori.Hub Legacy', hint: 'Бокове меню, графіт, спокійно', set: { theme: 'graphite', accent: '', font: 'modern', radius: 12 } },
  shiori: { name: 'Shiori.Hub New', hint: 'Як книжка, в якій ви лишили закладку', set: { theme: 'ink', accent: '#e8705f', font: 'japan', radius: 4 } },
};

const readableOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#16161a' : '#ffffff';
};

export function applyTheme(s) {
  const theme = THEMES[s.theme] ?? THEMES.graphite;
  const font = FONTS[s.font] ?? FONTS.modern;
  const accent = /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : theme.accent;
  const root = document.documentElement;
  const ink = theme.light ? '0,0,0' : '255,255,255';
  const vars = {
    '--bg-rgb': theme.bg, '--solid': theme.solid, '--text': theme.text, '--muted': theme.muted,
    '--accent': accent, '--on-accent': readableOn(accent),
    '--panel': theme.light ? `rgba(255,255,255,${0.55 * s.panel / 100})` : `rgba(255,255,255,${0.05 * s.panel / 100})`,
    '--hover': `rgba(${ink},.09)`, '--line': `rgba(${ink},.1)`,
    '--font': font.body, '--font-head': font.head, '--radius': `${s.radius}px`, '--glass': `${s.glass}px`,
    '--zoom': s.scale / 100, '--tile': `${s.tile}px`,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.colorScheme = theme.light ? 'light' : 'dark';
  root.dataset.design = s.design;

  let cue = document.getElementById('cue-style');
  if (!cue) cue = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'cue-style' }));
  cue.textContent = `video::cue { font-family: "Segoe UI", sans-serif; font-size: ${s.subSize}%; background: rgba(0,0,0,${s.subBack / 100}); }`;
}
