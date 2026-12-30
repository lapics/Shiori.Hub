// "Watching …" status in Discord.
import { invoke, now, MOBILE } from './core.js';
import { tr } from './i18n.js';

/** Application ID from discord.com/developers; its name is what Discord shows. Empty = feature off. */
export const CLIENT_ID = MOBILE ? '' : '1586529493428867205';

let timer = 0;

/** info = { name, num, cover, position, duration, paused } or null to clear. */
export function presence(info, enabled = true) {
  if (!CLIENT_ID) return;
  clearTimeout(timer);
  // Seeking fires a burst of events, and Discord limits how often the status may change.
  timer = setTimeout(() => {
    let activity = null;
    if (info && enabled) {
      activity = {
        type: 3,
        details: info.name.slice(0, 128),
        state: info.paused ? `${tr(`Серія ${info.num}`)} · ${tr('пауза')}` : tr(`Серія ${info.num}`),
      };
      if (/^https:/.test(info.cover ?? '')) activity.assets = { large_image: info.cover, large_text: info.name.slice(0, 128) };
      if (!info.paused && info.duration) {
        const start = now() - Math.floor(info.position);
        activity.timestamps = { start, end: start + Math.floor(info.duration) };
      }
    }
    // Discord being closed is not worth a message.
    invoke('discord_presence', { clientId: CLIENT_ID, activity }).catch(() => {});
  }, 1000);
}
