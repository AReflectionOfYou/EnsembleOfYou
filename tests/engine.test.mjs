// Node tests for the parts that need no browser: songs, synthesis, file names, links, alignment.
// Run: node --test tests/

import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, arrangement, parseNotes, lyricLines, COUNT_BEATS } from '../src/songs.js';
import { guideEvents, render, encodeWav, cueSamples, resample } from '../src/synth.js';
import { clipFileName, parseClipName, guideFileName, parseGuideName, encodeLink, decodeLink, token } from '../src/names.js';
import { findDelay, alignBySound } from '../src/align.js';
import { readFileSync } from 'node:fs';

test('every song has 1-4 part versions, equal-length parts, and one syllable per melody note', () => {
  for (const s of SONGS) {
    for (let v = 1; v <= 4; v++) {
      const a = arrangement(s, v, { name: 'Maria' }); // throws if syllables and notes disagree
      assert.equal(a.parts.length, v, `${s.id} ${v}`);
      for (const p of a.parts) {
        const sung = p.notes.filter((n) => n.midi !== null);
        assert.ok(sung.length > 10, `${s.id} ${p.name} has notes`);
        for (const n of sung) assert.ok(n.midi >= 36 && n.midi <= 79, `${s.id} ${p.name} pitch ${n.midi} in a singable range`);
      }
    }
    if (!s.round) {
      const lens = Object.values(s.parts).map((str) => parseNotes(str).reduce((t, n) => t + n.units, 0));
      assert.ok(lens.every((l) => l === lens[0]), `${s.id} parts are the same length: ${lens}`);
    }
  }
});

test('a hyphenated name in Happy Birthday stays on its two notes', () => {
  const a = arrangement(SONGS[0], 4, { name: 'Anne-Marie' });
  const syl = a.parts[0].notes.filter((n) => n.syl).map((n) => n.syl.text);
  assert.ok(syl.includes('Anne\u2011Marie'), syl.join(' '));
  assert.equal(syl.length, 25);
});

test('every built-in song has a provenance entry', () => {
  const prov = readFileSync(new URL('../library/PROVENANCE.md', import.meta.url), 'utf8');
  for (const s of SONGS) assert.ok(prov.includes(`id: \`${s.id}\``), `PROVENANCE.md covers ${s.id}`);
});

test('a round staggers its parts and gives each part its own words', () => {
  const s = SONGS.find((x) => x.round);
  const a = arrangement(s, 4);
  const firstNote = a.parts.map((p) => p.notes[0].t);
  assert.deepEqual(firstNote, [0, 4, 8, 12]);
  const l2 = lyricLines(a, 1, 0);
  assert.equal(l2[0].start, 4 * a.beatSec);
  assert.equal(l2[0].syllables[0].text, 'Row,');
});

test('guide: four clicks one beat apart from time 0, music after four beats', () => {
  const s = SONGS[0];
  const g = guideEvents(s, 4, 1, { cue: 'clicks' });
  const clicks = g.events.filter((e) => e.type === 'click');
  const beat = 60 / s.bpm;
  assert.equal(clicks.length, COUNT_BEATS);
  clicks.forEach((c, i) => assert.ok(Math.abs(c.t - i * beat) < 1e-9));
  const notes = g.events.filter((e) => e.type === 'note');
  assert.ok(Math.abs(Math.min(...notes.map((n) => n.t)) - COUNT_BEATS * beat) < 1e-9);
  assert.equal(g.lead, COUNT_BEATS * beat);
  // Only the chosen part unless others are asked for.
  assert.ok(notes.every((n) => n.gain === 1));
  const soft = guideEvents(s, 4, 1, { othersLevel: 0.2 }).events.filter((e) => e.type === 'note');
  assert.ok(soft.some((n) => n.gain === 0.2));
  // The chime cue is one event at time 0 and keeps the same lead.
  const ch = guideEvents(s, 4, 1, { cue: 'chime' });
  assert.deepEqual(ch.events.filter((e) => e.type !== 'note').map((e) => [e.type, e.t]), [['chime', 0]]);
});

test('rendered guide starts with sound at sample 0 and stays within range', () => {
  const s = SONGS[0];
  const g = guideEvents(s, 2, 0);
  const pcm = render(g.events, g.duration, 22050);
  assert.ok(Math.abs(pcm[20]) > 0.01, 'first click is at the very start');
  assert.ok(pcm.every((x) => Math.abs(x) <= 1));
  const lyrics = g.lyrics;
  assert.ok(lyrics[0].syllables[0].t >= g.lead - 1e-9, 'lyrics start after the count-in');
});

test('organizer guide cue and WAV encoding', () => {
  const c = cueSamples('clicks', 120, 22050);
  assert.equal(c.lead, 2);
  const wav = new DataView(encodeWav(c.samples, 22050));
  assert.equal(String.fromCharCode(wav.getUint8(0), wav.getUint8(1), wav.getUint8(2), wav.getUint8(3)), 'RIFF');
  assert.equal(wav.getUint32(24, true), 22050);
  assert.equal(resample(new Float32Array(48000), 48000, 22050).length, 22050);
});

test('clip names: only letters, digits, dashes and underscores, and they round-trip', () => {
  const n = clipFileName({ project: 'Happy Birthday', part: 'Alto', performer: 'María José', offsetMs: 142, ext: 'mp4' });
  assert.equal(n, 'HappyBirthday_Alto_MariaJose_o0142.mp4');
  assert.match(n.replace(/\.mp4$/, ''), /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(parseClipName(n), { project: 'HappyBirthday', part: 'Alto', performer: 'MariaJose', offsetMs: 142 });
  assert.equal(parseClipName('IMG_4411.MOV').offsetMs, null);
  assert.equal(parseClipName('IMG_4411.MOV').performer, 'IMG 4411');
  assert.equal(token("Grandma's 90th!"), 'Grandmas90th');
  assert.deepEqual(parseGuideName(guideFileName({ project: 'Our Song', part: 'Part 2' })), { project: 'OurSong', part: 'Part2' });
});

test('share links round-trip, including non-English names', () => {
  const info = { songId: 'silent-night', voices: 3, partIndex: 2, project: 'Noël à la maison', performer: 'Zoë', cue: 'chime', quality: 'high', honoree: '' };
  const h = encodeLink(info);
  assert.match(h, /^#g=[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeLink(h), info);
  assert.equal(decodeLink('#g=garbage!!'), null);
  assert.equal(decodeLink(''), null);
});

function noise(n, seed) {
  let s = seed;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; out[i] = (s / 2 ** 32 - 0.5) * 0.2; }
  return out;
}

test('findDelay recovers a known shift, to the sample', () => {
  const sr = 48000;
  const src = noise(sr * 6, 7);
  const ref = src.subarray(sr, sr * 4); // tap: starts 1 s into the source
  const D = 33333; // the file starts D samples before the tap does
  const sig = src.subarray(sr - D, sr * 5);
  const m = findDelay(ref, sig, sr, 2);
  assert.equal(m.delay, D);
  assert.ok(m.strength > 0.95);
  const unrelated = findDelay(ref, noise(sr * 4, 99), sr, 2);
  assert.ok(unrelated.strength < 0.3, `unrelated signals score low (${unrelated.strength})`);
});

test('line up by sound finds the shift between two different-sounding performances', () => {
  const sr = 16000;
  const onsets = [0.5, 1.1, 1.4, 2.3, 2.6, 3.5, 4.0, 4.9, 5.2, 6.1];
  const perform = (shift, freq, seed) => {
    const x = noise(sr * 8, seed).map((v) => v * 0.05);
    onsets.forEach((t, k) => {
      const st = Math.round((t + shift) * sr);
      for (let i = 0; i < sr * 0.25; i++) x[st + i] += 0.5 * Math.exp(-i / (sr * 0.1)) * Math.sin((2 * Math.PI * freq * (1 + k * 0.05) * i) / sr);
    });
    return x;
  };
  const a = perform(0, 330, 1);
  const b = perform(0.37, 220, 2);
  const r = alignBySound(a, b, sr, 3);
  assert.ok(Math.abs(r.lagSec - 0.37) <= 0.011, `lag ${r.lagSec}`);
});

// Safari can't decode the sound in iPhone .MOV files, so the app pulls the AAC track out itself.
test('the AAC track comes out of a QuickTime .mov as well-formed ADTS frames', async () => {
  const { extractAdts, primingToTrim } = await import('../src/mp4audio.js');
  const b = readFileSync(new URL('./fixtures/tone.mov', import.meta.url));
  const info = extractAdts(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.ok(info, 'found the sound track');
  assert.equal(info.sampleRate, 48000);
  assert.equal(info.channels, 2);
  assert.ok(info.frames >= 47 && info.frames <= 50, `about one second of frames: ${info.frames}`);
  assert.ok(info.skipSec > 0.02 && info.skipSec < 0.05, `encoder delay ${info.skipSec}`);
  let i = 0, n = 0;
  while (i < info.adts.length) {
    assert.equal(info.adts[i], 0xff);
    assert.equal(info.adts[i + 1] & 0xf6, 0xf0, 'ADTS sync word');
    const len = ((info.adts[i + 3] & 3) << 11) | (info.adts[i + 4] << 3) | (info.adts[i + 5] >> 5);
    assert.ok(len > 7);
    i += len;
    n++;
  }
  assert.equal(i, info.adts.length, 'frames tile the stream exactly');
  assert.equal(n, info.frames);
  // Trim the priming only when the decoder kept every sample.
  const all = info.frames * 1024;
  assert.equal(primingToTrim(all, 48000, info), Math.round(info.skipSec * 48000));
  assert.equal(primingToTrim(all - 2112, 48000, info), 0);
  assert.equal(primingToTrim(all * 44100 / 48000, 44100, info), Math.round(info.skipSec * 44100));
  assert.equal(extractAdts(new ArrayBuffer(64)), null, 'not a video: null');
});

test('volume boost lifts quiet mixes, leaves loud ones alone, and respects the cap', async () => {
  const { boostGain, MAX_BOOST } = await import('../src/stitch.js');
  const sr = 48000;
  const tone = (amp, sec = 2) => {
    const d = new Float32Array(sr * sec);
    for (let i = 0; i < d.length; i++) d[i] = amp * Math.sin((2 * Math.PI * 440 * i) / sr);
    return { sampleRate: sr, numberOfChannels: 1, length: d.length, getChannelData: () => d };
  };
  // A quiet tone: RMS -30 dBFS (amp 0.0447). Boost toward -18 dBFS RMS: about +12 dB.
  const g = boostGain([{ audio: tone(0.0447), offsetSec: 0, gain: 1 }], 0, 2);
  assert.ok(Math.abs(20 * Math.log10(g) - 12) < 0.5, `quiet: ${20 * Math.log10(g)} dB`);
  // Already loud: no boost, never a cut.
  assert.equal(boostGain([{ audio: tone(0.9), offsetSec: 0, gain: 1 }], 0, 2), 1);
  // Nearly silent: capped.
  assert.equal(boostGain([{ audio: tone(0.001), offsetSec: 0, gain: 1 }], 0, 2), MAX_BOOST);
  // Total silence or no sound at all: nothing to boost.
  assert.equal(boostGain([{ audio: tone(0), offsetSec: 0, gain: 1 }], 0, 2), 1);
  assert.equal(boostGain([{ audio: null, offsetSec: 0, gain: 1 }], 0, 2), 1);
  // A single loud spike limits the boost so peaks stay within the limiter's reach.
  const spiky = tone(0.0447);
  spiky.getChannelData(0)[1000] = 0.8;
  assert.ok(boostGain([{ audio: spiky, offsetSec: 0, gain: 1 }], 0, 2) <= (0.89 * 2) / 0.8 + 1e-9);
  // Two clips add up: the boost is computed on the mix, with each clip's own volume.
  const two = boostGain([{ audio: tone(0.0447), offsetSec: 0, gain: 1 }, { audio: tone(0.0447), offsetSec: 0, gain: 1 }], 0, 2);
  assert.ok(two < g, 'two clips in phase need less boost than one');
});
