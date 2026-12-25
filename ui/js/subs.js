// SRT / VTT / ASS -> [{ start, end, text }]. ASS styling and positioning are dropped.
const seconds = (s) => s.trim().replace(',', '.').split(':').reduce((acc, p) => acc * 60 + parseFloat(p), 0);

export function parseSubs(file, text) {
  const lines = text.replace(/\r/g, '');
  if (/\.ass$/i.test(file)) {
    return lines.split('\n').filter((l) => l.startsWith('Dialogue:')).map((l) => {
      const parts = l.slice(9).split(',');
      return {
        start: seconds(parts[1]),
        end: seconds(parts[2]),
        text: parts.slice(9).join(',').replace(/\{[^}]*\\p[1-9][^}]*\}.*$/, '').replace(/\{[^}]*\}/g, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ').trim(),
      };
    }).filter((c) => c.text && c.end > c.start);
  }
  return lines.split(/\n{2,}/).flatMap((block) => {
    const rows = block.split('\n');
    const i = rows.findIndex((r) => r.includes('-->'));
    if (i < 0) return [];
    const [from, to] = rows[i].split('-->');
    const cue = { start: seconds(from), end: seconds(to.trim().split(' ')[0]), text: rows.slice(i + 1).join('\n').trim() };
    return cue.text && cue.end > cue.start ? [cue] : [];
  });
}

/** Episode number from a release file name, or null. */
export function episodeNumber(path) {
  const name = path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\b(\d{3,4}p|\d{3,4}x\d{3,4}|[xh]\.?26[45]|10.?bit|8.?bit|aac\d?(\.\d)?|flac|v\d)\b/gi, ' ')
    .replace(/_/g, ' ');
  const m = name.match(/S\d{1,2}\s*E(\d{1,4})/i)
    ?? name.match(/(?:\bep(?:isode)?|\bсерія|\bE)\s*\.?\s*(\d{1,4})\b/i)
    ?? name.match(/\s-\s*(\d{1,4})(?!\d)/)
    ?? name.match(/(\d{1,4})(?!.*\d)/);
  return m ? Number(m[1]) : null;
}
