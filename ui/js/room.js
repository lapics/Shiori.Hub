// An encrypted chat channel between people who share a room code, over a free public MQTT broker.
// The broker sees only a random-looking topic and ciphertext.

/** The first letter of a code says which broker the room lives on, so both sides meet. */
const BROKERS = { H: 'wss://broker.hivemq.com:8884/mqtt', E: 'wss://broker.emqx.io:8084/mqtt' };
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const text = new TextEncoder();
const random = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => ALPHABET[b % ALPHABET.length]).join('');

export const clean = (code) => String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
export const pretty = (code) => `${code.slice(0, 5)}-${code.slice(5)}`;
export const valid = (code) => code.length === 10 && code[0] in BROKERS;

async function derive(code) {
  const base = await crypto.subtle.importKey('raw', text.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('shiori-together'), iterations: 200000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, topic: `shiori/${Array.from(bits.slice(32), (b) => b.toString(16).padStart(2, '0')).join('')}` };
}

// ---------- the few MQTT 3.1.1 packets needed ----------

const field = (bytes) => [bytes.length >> 8, bytes.length & 255, ...bytes];

function packet(type, body) {
  const length = [];
  let left = body.length;
  do {
    length.push((left % 128) | (left > 127 ? 128 : 0));
    left = Math.floor(left / 128);
  } while (left);
  return new Uint8Array([type, ...length, ...body]);
}

/** Splits the byte stream into packets; returns what is still incomplete. */
function parse(data, onPacket) {
  let start = 0;
  for (;;) {
    let at = start + 1, length = 0, shift = 1, byte;
    do {
      if (at >= data.length) return data.slice(start);
      byte = data[at++];
      length += (byte & 127) * shift;
      shift *= 128;
    } while (byte & 128);
    if (at + length > data.length) return data.slice(start);
    onPacket(data[start], data.slice(at, at + length));
    start = at + length;
  }
}

/** New room on the first broker that answers; returns { code, send, leave }. */
export async function create(handlers) {
  let failure;
  for (const letter of Object.keys(BROKERS)) {
    try { return await join(letter + random(9), handlers); } catch (e) { failure = e; }
  }
  throw failure;
}

/** handlers: onMessage(object), onLost() — the connection dropped and could not be restored. */
export async function join(code, { onMessage, onLost }) {
  const { key, topic } = await derive(code);
  let socket, ping, left = false;

  const connect = () => new Promise((resolve, reject) => {
    socket = new WebSocket(BROKERS[code[0]], 'mqtt');
    socket.binaryType = 'arraybuffer';
    let rest = new Uint8Array();
    const timer = setTimeout(() => { socket.close(); reject(new Error('Немає з’єднання')); }, 12000);
    socket.onopen = () => socket.send(packet(0x10, [...field(text.encode('MQTT')), 4, 2, 0, 60, ...field(text.encode(`shiori-${random(12)}`))]));
    socket.onmessage = ({ data }) => {
      rest = parse(new Uint8Array([...rest, ...new Uint8Array(data)]), async (type, body) => {
        if (type === 0x20) socket.send(packet(0x82, [0, 1, ...field(text.encode(topic)), 0]));
        else if (type === 0x90) { clearTimeout(timer); resolve(); }
        else if (type >> 4 === 3) {
          const payload = body.slice(2 + (body[0] << 8) + body[1]);
          try {
            const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.slice(0, 12) }, key, payload.slice(12));
            onMessage(JSON.parse(new TextDecoder().decode(plain)));
          } catch (e) { /* not from someone with the code */ }
        }
      });
    };
    socket.onerror = () => { clearTimeout(timer); reject(new Error('Немає з’єднання')); };
    socket.onclose = async () => {
      clearTimeout(timer);
      clearInterval(ping);
      reject(new Error('Немає з’єднання'));
      if (left || !socket.ready) return;
      for (let attempt = 1; attempt <= 5 && !left; attempt++) {
        await new Promise((r) => setTimeout(r, attempt * 2000));
        try { await connect(); if (left) socket.close(); return; } catch (e) { /* try again */ }
      }
      if (!left) onLost();
    };
  }).then(() => {
    socket.ready = true;
    ping = setInterval(() => socket.send(packet(0xc0, [])), 30000);
  });

  await connect();

  const send = async (message) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, text.encode(JSON.stringify(message)));
    socket.send(packet(0x30, [...field(text.encode(topic)), ...iv, ...new Uint8Array(sealed)]));
  };
  const leave = () => {
    left = true;
    clearInterval(ping);
    socket.close();
  };
  return { code, send, leave };
}
