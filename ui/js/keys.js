// Actions and their default keys. Values of the window map are KeyboardEvent.code.
export const ACTIONS = {
  toggle: 'Пауза / відтворення', back: 'Назад на крок', forward: 'Вперед на крок', louder: 'Гучніше', quieter: 'Тихіше',
  skip: 'Ручний скіп', pip: 'Плаваюче вікно', clickthrough: 'Клік-крізь', shot: 'Скріншот', full: 'Повний екран',
  next: 'Наступна серія', close: 'Назад / закрити',
};
export const DEFAULT_KEYS = {
  toggle: 'Space', back: 'ArrowLeft', forward: 'ArrowRight', louder: 'ArrowUp', quieter: 'ArrowDown', skip: 'KeyS',
  pip: 'KeyP', clickthrough: 'KeyX', shot: 'KeyC', full: 'KeyF', next: 'KeyN', close: 'Escape',
};
export const DEFAULT_HOTKEYS = {
  toggle: 'Ctrl+Alt+KeyK', back: 'Ctrl+Alt+ArrowLeft', forward: 'Ctrl+Alt+ArrowRight', louder: 'Ctrl+Alt+ArrowUp',
  quieter: 'Ctrl+Alt+ArrowDown', skip: 'Ctrl+Alt+KeyS', pip: 'Ctrl+Alt+KeyP', clickthrough: 'Ctrl+Alt+KeyX', shot: 'Ctrl+Alt+KeyC',
};

const NICE = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' };
export const keyName = (value) => (value ? value.split('+').map((p) => NICE[p] ?? p.replace(/^(Key|Digit)/, '')).join(' + ') : '—');
