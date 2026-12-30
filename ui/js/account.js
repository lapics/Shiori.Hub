// Account (Firebase Authentication) and syncing of the lists (Firestore), over their REST interfaces.
// Without an account everything stays on this computer. Merging is done in src-tauri/src/sync.rs.
import { tr } from './i18n.js';
import { q, one, invoke, listen, emit, now, getSettings, WEB } from './core.js';

/** From the Firebase console: Project settings → General → Web app. These are not secrets:
 *  access is guarded by the rules in docs/firestore.rules. Empty = accounts are off.
 *  googleClientId: Authentication → Google → Web client ID; empty hides that button. */
export const FIREBASE = { apiKey: 'AIzaSyBS_qHE6fNhCOrgHEG7CeaZOAC16ErYW3c', projectId: 'shiori-hub-c9b7a', googleClientId: '945911416519-nsqtqu1le2a3hrqv4cskqnv5pb2t9555.apps.googleusercontent.com' };
export const available = () => !!(FIREBASE.apiKey && FIREBASE.projectId);

const KEY = 'account';       // { uid, email, refresh, verified, google } — kept out of the database, so backups do not carry the login
const PUSH_EVERY = 180;      // seconds between uploads while an episode is playing
const PULL_EVERY = 600;
const PAGE = 100;

let account = JSON.parse(localStorage.getItem(KEY) ?? 'null');
let token = null;            // { value, until }
const status = { busy: false, error: '', at: 0 };
let onStatus = () => {};
let onLists = () => {};
let isPlaying = () => false;

export const user = () => account;
export const state = () => ({ ...status });
/** Called whenever the state of syncing changes; one listener, the settings page. */
export const watch = (fn) => { onStatus = fn; };

function save(value) {
  account = value;
  if (value) localStorage.setItem(KEY, JSON.stringify(value));
  else localStorage.removeItem(KEY);
}

// ---------- requests ----------

const MESSAGES = {
  EMAIL_EXISTS: 'Ця пошта вже зареєстрована. Увійдіть.',
  INVALID_LOGIN_CREDENTIALS: 'Невірна пошта або пароль',
  INVALID_PASSWORD: 'Невірна пошта або пароль',
  EMAIL_NOT_FOUND: 'Невірна пошта або пароль',
  INVALID_EMAIL: 'Перевірте адресу пошти',
  MISSING_EMAIL: 'Перевірте адресу пошти',
  MISSING_PASSWORD: 'Введіть пароль',
  WEAK_PASSWORD: 'Пароль має бути не коротший за 6 символів',
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'Пароль занадто простий',
  USER_DISABLED: 'Цей акаунт вимкнено',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Забагато спроб, спробуйте пізніше',
  RESOURCE_EXHAUSTED: 'Денний ліміт сервера вичерпано, синхронізація продовжиться завтра',
};
const EXPIRED = ['TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN', 'USER_NOT_FOUND', 'USER_DISABLED', 'INVALID_ID_TOKEN'];

class ServerError extends Error {
  constructor(code) {
    super(MESSAGES[code] ?? `Сервер акаунтів: ${code}`);
    this.code = code;
  }
}

async function request(url, body, headers = {}) {
  let res;
  const form = body instanceof URLSearchParams;
  try {
    res = await fetch(url, form ? { method: 'POST', body }
      : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch (e) {
    throw new Error('Немає зв’язку із сервером акаунтів');
  }
  const data = await res.json().catch(() => null);
  if (res.ok) return data;
  const error = (Array.isArray(data) ? data[0] : data)?.error;
  // "WEAK_PASSWORD : Password should be…"; Firestore puts its code into `status`.
  const auth = /^[A-Z_]+(?= :|$)/.exec(error?.message ?? '')?.[0];
  throw new ServerError(auth ?? error?.status ?? res.status);
}

const auth = (method, body, headers) => request(`https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${FIREBASE.apiKey}`, body, headers);
/** Letters come in the language of the interface. */
const letter = async (body) => auth('sendOobCode', body, { 'X-Firebase-Locale': (await getSettings()).lang });

async function idToken() {
  if (token && token.until > Date.now()) return token.value;
  try {
    const r = await request(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE.apiKey}`,
      new URLSearchParams({ grant_type: 'refresh_token', refresh_token: account.refresh }));
    remember(r.id_token, r.expires_in);
    save({ ...account, refresh: r.refresh_token });
  } catch (e) {
    if (EXPIRED.includes(e.code)) {
      signOut();
      throw new Error('Увійдіть в акаунт знову');
    }
    throw e;
  }
  return token.value;
}
const remember = (value, seconds) => { token = { value, until: Date.now() + (Number(seconds) - 120) * 1000 }; };

const root = () => `projects/${FIREBASE.projectId}/databases/(default)/documents`;
const titles = () => `${root()}/users/${account.uid}/titles`;
async function firestore(path, method, body) {
  return request(`https://firestore.googleapis.com/v1/${path}:${method}`, body, { Authorization: `Bearer ${await idToken()}` });
}

// ---------- account ----------

const enter = async (method, email, password) => adopt(await auth(method, { email: email.trim(), password, returnSecureToken: true }));

function adopt(r, google = false) {
  save({ uid: r.localId, email: r.email, refresh: r.refreshToken, google });
  remember(r.idToken, r.expiresIn);
  status.error = '';
  // A sync of the previous account may still be running.
  Promise.resolve(running).then(sync);
}
export const signIn = (email, password) => enter('signInWithPassword', email, password);
export async function signUp(email, password) {
  await enter('signUp', email, password);
  // The account works without it; the letter can be sent again from the account page.
  await confirmEmail().catch(() => {});
}

/** Google's page opens in the browser; the answer comes back through a local address (google.rs). */
async function askGoogle(purpose = 'login') {
  const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const [state, nonce] = [random(), random()];
  const idToken = await invoke('google_login', { clientId: FIREBASE.googleClientId, state, nonce, purpose,
    texts: [tr('Готово. Можна повертатися до Shiori.Hub.'), tr('Увійти не вдалося. Поверніться до Shiori.Hub і спробуйте ще раз.')] });
  return trust(idToken, nonce);
}

async function trust(idToken, nonce) {
  // The token must be made for this very attempt.
  const claims = JSON.parse(atob(idToken.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
  if (claims.nonce !== nonce) throw new Error('Увійти не вдалося, спробуйте ще раз');
  const r = await auth('signInWithIdp', { postBody: new URLSearchParams({ id_token: idToken, providerId: 'google.com' }).toString(),
    requestUri: 'http://localhost', returnSecureToken: true });
  // The address belongs to a password account that Google may not take over.
  if (!r.idToken) throw new Error('Ця пошта вже зареєстрована. Увійдіть паролем.');
  return r;
}
export const googleAvailable = () => !!FIREBASE.googleClientId;
export const signInGoogle = async () => adopt(await askGoogle(), true);
/** The site leaves for Google's page and starts anew: finishes what was begun before that. */
export async function resumeGoogle() {
  const { idToken, nonce, purpose } = WEB.google;
  WEB.google = null;
  if (!idToken) throw new Error('Увійти не вдалося, спробуйте ще раз');
  const r = await trust(idToken, nonce);
  if (purpose !== 'delete') return adopt(r, true);
  removing = true;
  try { await eraseAs(r); } finally { removing = false; }
}
export const cancelGoogle = () => invoke('google_cancel');

export const resetPassword = (email) => letter({ requestType: 'PASSWORD_RESET', email: email.trim() });

/** Sends the letter that proves the address is real: a mistyped one could never get a new password. */
export const confirmEmail = async () => letter({ requestType: 'VERIFY_EMAIL', idToken: await idToken() });

/** Asks whether the link from the letter was opened. True, false, or undefined if the server is silent. */
export async function checkEmail() {
  if (!account || account.verified) return account?.verified;
  const { uid } = account;
  try {
    const verified = !!(await auth('lookup', { idToken: await idToken() })).users?.[0]?.emailVerified;
    if (account?.uid === uid) save({ ...account, verified });
    return verified;
  } catch (e) {
    return undefined;
  }
}

export function signOut() {
  save(null);
  token = null;
  Object.assign(status, { error: '', at: 0 });
  onStatus();
}

/** Removes the account with everything it keeps in the cloud. The lists on this computer stay. */
export async function remove(password) {
  removing = true;
  try { await erase(password); } finally { removing = false; }
}

async function erase(password) {
  // Firebase deletes only right after a login; it must be the same person.
  await eraseAs(account.google ? await askGoogle('delete')
    : await auth('signInWithPassword', { email: account.email, password, returnSecureToken: true }));
}

async function eraseAs(r) {
  await running;
  if (r.localId !== account?.uid) throw new Error('Це інший акаунт Google');
  remember(r.idToken, r.expiresIn);
  for (;;) {
    const found = await page(null);
    if (!found.length) break;
    await firestore(root(), 'commit', { writes: found.map((d) => ({ delete: d.name })) });
  }
  await auth('delete', { idToken: r.idToken });
  await q("DELETE FROM extra WHERE key = 'sync'");
  signOut();
}

// ---------- syncing ----------

/** One page of records changed after the cursor, oldest first. */
async function page(cursor) {
  const rows = await firestore(`${root()}/users/${account.uid}`, 'runQuery', { structuredQuery: {
    from: [{ collectionId: 'titles' }],
    orderBy: [{ field: { fieldPath: 'at' } }, { field: { fieldPath: '__name__' } }],
    ...(cursor && { startAt: { values: [{ timestampValue: cursor.at }, { referenceValue: cursor.name }], before: false } }),
    limit: PAGE,
  } });
  return rows.map((r) => r.document).filter(Boolean);
}

async function pull(uid) {
  const row = await one("SELECT value FROM extra WHERE key = 'sync'");
  let { uid: known, cursor } = row ? JSON.parse(row.value) : {};
  if (known !== uid) {
    cursor = null;
    await invoke('sync_start');
  }
  let changed = 0;
  for (;;) {
    const found = await page(cursor);
    if (account?.uid !== uid) return changed;
    if (found.length) {
      changed += await invoke('sync_apply', { records: found.map((d) => JSON.parse(d.fields.data.stringValue)) });
      const last = found.at(-1);
      cursor = { at: last.fields.at.timestampValue, name: last.name };
    }
    await q("INSERT INTO extra(key, value, at) VALUES('sync', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at",
      JSON.stringify({ uid, cursor }), now());
    if (found.length < PAGE) return changed;
  }
}

async function push(uid) {
  for (;;) {
    const list = await invoke('sync_pending', { limit: PAGE });
    if (!list.length || account?.uid !== uid) return;
    await firestore(root(), 'commit', { writes: list.map((p) => ({
      update: { name: `${titles()}/${p.id}`, fields: { data: { stringValue: JSON.stringify(p.record) } } },
      updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
    })) });
    await invoke('sync_sent', { sent: list.map((p) => [p.id, p.rev]) });
    if (list.length < PAGE) return;
  }
}

let running = null;
let removing = false;
let pulledAt = 0;
let pushedAt = 0;

/** Takes the changes of the other devices, then sends our own. */
export function sync() {
  if (!available() || !account || removing) return Promise.resolve();
  running ??= (async () => {
    const { uid } = account;
    Object.assign(status, { busy: true, error: '' });
    onStatus();
    try {
      const changed = await pull(uid);
      pulledAt = now();
      await push(uid);
      pushedAt = status.at = now();
      if (changed) { emit('data-changed'); onLists(); }
    } catch (e) {
      status.error = e.message || String(e);
      pulledAt = pushedAt = now();   // do not hammer a server that refuses
    }
    status.busy = false;
    running = null;
    onStatus();
  })();
  return running;
}

async function tick() {
  if (!available() || !account || running) return;
  if (now() - pulledAt > PULL_EVERY) return sync();
  if (now() - pushedAt < (isPlaying() ? PUSH_EVERY : 20)) return;
  if (await one('SELECT 1 FROM sync WHERE rev > 0 LIMIT 1')) sync();
}

/** playing(): is an episode open; lists(): another device changed something. */
export function init({ playing, lists }) {
  isPlaying = playing;
  onLists = lists;
  sync();
  setInterval(tick, 20000);
  window.addEventListener('focus', () => { if (now() - pulledAt > 60) sync(); });
  window.addEventListener('online', () => sync());
  listen('hidden', () => tick());
}
