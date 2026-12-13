// Guide-track synthesis in plain JavaScript (no Web Audio needed, so it also runs in tests).
// A guide is: a starting cue (four clicks at the song's tempo, or one soft chime), then the
// music. Guide time 0 is the first click or the chime. That is the moment every clip's
// alignment offset points to.

import { COUNT_BEATS, arrangement, midiToFreq, lyricLines } from './songs.js';

export const TAIL_SEC = 1.5;
export const CHIME_LEAD_SEC = 2; // free-tempo guides: music starts this long after the chime

// The events of a built-in guide for one part. othersLevel (0..1) mixes the other parts in softly.
export function guideEvents(song, voices, partIndex, { cue = 'clicks', othersLevel = 0, name } = {}) {
  const arr = arrangement(song, voices, { name });
  const lead = COUNT_BEATS * arr.beatSec; // a chime cue keeps the same four-beat lead
  const events = cueEvents(cue, arr.beatSec);
  arr.parts.forEach((p, i) => {
    const gain = i === partIndex ? 1 : othersLevel;
    if (gain <= 0) return;
    for (const n of p.notes) {
      if (n.midi === null) continue;
      events.push({ type: 'note', t: lead + n.t * arr.beatSec, dur: n.dur * arr.beatSec, freq: midiToFreq(n.midi), gain });
    }
  });
  const duration = lead + arr.lengthBeats * arr.beatSec + TAIL_SEC;
  return { events, duration, lead, arr, lyrics: lyricLines(arr, partIndex, lead) };
}

export function cueEvents(cue, beatSec) {
  if (cue === 'chime') return [{ type: 'chime', t: 0 }];
  const ev = [];
  for (let i = 0; i < COUNT_BEATS; i++) ev.push({ type: 'click', t: i * beatSec, accent: i === 0 });
  return ev;
}

// Render events to a mono Float32Array.
export function render(events, duration, sampleRate) {
  const out = new Float32Array(Math.ceil(duration * sampleRate));
  for (const e of events) {
    if (e.type === 'note') addNote(out, sampleRate, e);
    else if (e.type === 'click') addClick(out, sampleRate, e);
    else if (e.type === 'chime') addChime(out, sampleRate, e);
  }
  // Gentle limiter so four loud parts never clip.
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0.95) {
    const k = 0.95 / peak;
    for (let i = 0; i < out.length; i++) out[i] *= k;
  }
  return out;
}

// A clear, plain tone: a sine with two soft overtones, a quick attack and a short release,
// with a small gap before the next note so repeated notes are heard as separate.
function addNote(out, sr, { t, dur, freq, gain }) {
  const start = Math.round(t * sr);
  const gap = Math.min(0.06, dur * 0.12);
  const len = Math.max(1, Math.round((dur - gap) * sr));
  const rel = Math.round(0.05 * sr);
  const att = Math.round(0.02 * sr);
  const amp = 0.28 * gain;
  const w = (2 * Math.PI * freq) / sr;
  for (let i = 0; i < len + rel && start + i < out.length; i++) {
    let env;
    if (i < att) env = i / att;
    else if (i < len) env = 1 - 0.15 * Math.min(1, (i - att) / (0.3 * sr));
    else env = 0.85 * (1 - (i - len) / rel);
    const x = w * i;
    out[start + i] += amp * env * (Math.sin(x) + 0.3 * Math.sin(2 * x) + 0.12 * Math.sin(3 * x));
  }
}

function addClick(out, sr, { t, accent }) {
  const start = Math.round(t * sr);
  const f = accent ? 1600 : 1100;
  const len = Math.round(0.05 * sr);
  for (let i = 0; i < len && start + i < out.length; i++) {
    out[start + i] += 0.6 * Math.exp(-i / (0.008 * sr)) * Math.sin((2 * Math.PI * f * i) / sr);
  }
}

function addChime(out, sr, { t }) {
  const start = Math.round(t * sr);
  const partials = [[880, 0.35], [1760, 0.12], [2640, 0.06], [1320, 0.08]];
  const len = Math.round(1.6 * sr);
  for (let i = 0; i < len && start + i < out.length; i++) {
    const env = Math.min(1, i / (0.005 * sr)) * Math.exp(-i / (0.45 * sr));
    let s = 0;
    for (const [f, a] of partials) s += a * Math.sin((2 * Math.PI * f * i) / sr);
    out[start + i] += env * s;
  }
}

// Just the starting cue as samples (used to put a count-in on organizer-recorded guides).
export function cueSamples(cue, bpm, sampleRate) {
  const beatSec = 60 / bpm;
  const lead = cue === 'chime' ? CHIME_LEAD_SEC : COUNT_BEATS * beatSec;
  return { samples: render(cueEvents(cue, beatSec), lead, sampleRate), lead };
}

// 16-bit mono WAV.
export function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

// Linear resampling, good enough for a voice guide.
export function resample(samples, from, to) {
  if (from === to) return samples;
  const out = new Float32Array(Math.floor((samples.length * to) / from));
  const r = from / to;
  for (let i = 0; i < out.length; i++) {
    const x = i * r;
    const j = Math.floor(x);
    const f = x - j;
    out[i] = (samples[j] || 0) * (1 - f) + (samples[j + 1] || 0) * f;
  }
  return out;
}
