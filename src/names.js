// File names carry a clip's identity: Project_Part_Performer_o0142.mp4
// Only letters, digits, dashes and underscores; underscores separate the fields.

export function token(s, fallback = 'X') {
  const t = String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // accents
    .replace(/['\u2019]/g, '') // apostrophes join words: Grandma's -> Grandmas
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('')
    .slice(0, 32);
  return t || fallback;
}

export function clipFileName({ project, part, performer, offsetMs, ext }) {
  const o = offsetMs == null ? '' : `_o${String(Math.max(0, Math.round(offsetMs))).padStart(4, '0')}`;
  return `${token(project, 'Project')}_${token(part, 'Part')}_${token(performer, 'Performer')}${o}.${ext}`;
}

// Anything we can't read still imports; it just has no offset and gets its name as the label.
export function parseClipName(fileName) {
  const base = fileName.replace(/^.*[\\/]/, '');
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const parts = stem.split('_');
  let offsetMs = null;
  if (parts.length >= 2 && /^o\d{1,6}$/.test(parts[parts.length - 1])) {
    offsetMs = Number(parts.pop().slice(1));
  }
  if (parts.length >= 3) {
    return { project: parts[0], part: parts[1], performer: parts.slice(2).join(' '), offsetMs };
  }
  return { project: '', part: '', performer: stem.replace(/[_-]+/g, ' '), offsetMs };
}

export function guideFileName({ project, part }) {
  return `Guide_${token(project, 'Project')}_${token(part, 'Part')}.wav`;
}

export function parseGuideName(fileName) {
  const base = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  const p = base.split('_');
  if (p[0] === 'Guide' && p.length >= 3) return { project: p[1], part: p.slice(2).join(' ') };
  return { project: '', part: base.replace(/[_-]+/g, ' ') };
}

// Share links for built-in guides. Everything sits after the #, which browsers never send to
// the web server.
export function encodeLink(info) {
  const json = JSON.stringify({
    v: 1, s: info.songId, n: info.voices, p: info.partIndex,
    j: info.project || '', w: info.performer || '', c: info.cue || 'clicks',
    q: info.quality || 'standard', h: info.honoree || '',
  });
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `#g=${b64}`;
}

export function decodeLink(hash) {
  const m = /[#&]g=([A-Za-z0-9_-]+)/.exec(hash || '');
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const o = JSON.parse(decodeURIComponent(escape(atob(b64))));
    if (o.v !== 1 || typeof o.s !== 'string') return null;
    return {
      songId: o.s, voices: Number(o.n) || 1, partIndex: Number(o.p) || 0,
      project: String(o.j || ''), performer: String(o.w || ''), cue: o.c === 'chime' ? 'chime' : 'clicks',
      quality: o.q === 'high' ? 'high' : 'standard', honoree: String(o.h || ''),
    };
  } catch {
    return null;
  }
}
