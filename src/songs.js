// Built-in song library. Every song here is in the public domain; see library/PROVENANCE.md.
// The arrangements are original to this app, written note by note.
//
// Note-data format
//   notes:  space-separated tokens "PITCH/UNITS". PITCH is a letter, an optional # or b, and an
//           octave (C4 is middle C), or "r" for a rest. UNITS is a length in the song's unit
//           (unitsPerBeat units make one beat; one beat is one count-in click).
//   lyrics: one syllable token per sung note of the melody (rests take none). A token may hold
//           several syllables joined by hyphens ("hap-py" is two tokens' worth). "_" continues the
//           previous syllable onto the next note. "|" starts a new line on screen. {name} is
//           replaced with the name the organizer typed (Happy Birthday only).
//   Pitches are written at sounding pitch. transpose moves the whole song by semitones.

const SATB_VOICINGS = {
  1: [['Melody', 'S']],
  2: [['Melody', 'S'], ['Harmony', 'A']],
  3: [['Melody', 'S'], ['Harmony', 'A'], ['Low', 'B']],
  4: [['Soprano', 'S'], ['Alto', 'A'], ['Tenor', 'T'], ['Bass', 'B']],
};

export const SONGS = [
  {
    id: 'happy-birthday',
    title: 'Happy Birthday',
    short: 'HappyBirthday',
    meter: '3/4',
    bpm: 100,
    unitsPerBeat: 4,
    transpose: 0,
    hasName: true,
    voicings: SATB_VOICINGS,
    parts: {
      S: 'C4/3 C4/1 D4/4 C4/4 F4/4 E4/8 C4/3 C4/1 D4/4 C4/4 G4/4 F4/8 C4/3 C4/1 C5/4 A4/4 F4/4 E4/4 D4/4 Bb4/3 Bb4/1 A4/4 F4/4 G4/4 F4/12',
      A: 'A3/3 A3/1 Bb3/4 A3/4 C4/4 C4/8 Bb3/3 Bb3/1 Bb3/4 Bb3/4 E4/4 C4/8 C4/3 C4/1 F4/4 F4/4 Eb4/4 C4/4 Bb3/4 F4/3 F4/1 F4/4 C4/4 E4/4 C4/12',
      T: 'F3/3 F3/1 F3/4 F3/4 A3/4 Bb3/8 G3/3 G3/1 G3/4 E3/4 Bb3/4 A3/8 A3/3 A3/1 A3/4 C4/4 A3/4 G3/4 F3/4 D4/3 D4/1 C4/4 A3/4 Bb3/4 A3/12',
      B: 'F2/3 F2/1 Bb2/4 A2/4 F2/4 C3/8 C3/3 C3/1 G2/4 C3/4 C3/4 F2/8 F2/3 F2/1 F2/4 F2/4 F2/4 C3/4 Bb2/4 Bb2/3 Bb2/1 C3/4 C3/4 C3/4 F2/12',
    },
    // In two parts there is no bass, so a few harmony notes change to avoid seconds.
    overrides: { 2: { A: { 6: 'A3', 7: 'A3', 9: 'A3', 16: 'D4' } } },
    lyrics: 'Hap-py birth-day to you, | hap-py birth-day to you, | hap-py birth-day dear {name} _ | hap-py birth-day to you.',
  },
  {
    id: 'amazing-grace',
    title: 'Amazing Grace',
    short: 'AmazingGrace',
    meter: '3/4',
    bpm: 80,
    unitsPerBeat: 2,
    transpose: 0,
    voicings: SATB_VOICINGS,
    parts: {
      S: 'D4/2 G4/4 B4/1 G4/1 B4/4 A4/2 G4/4 E4/2 D4/4 D4/2 G4/4 B4/1 G4/1 B4/4 A4/2 D5/10 B4/2 D5/4 B4/1 G4/1 B4/4 A4/2 G4/4 E4/2 D4/4 D4/2 G4/4 B4/1 G4/1 B4/4 A4/2 G4/8',
      A: 'B3/2 D4/4 D4/2 D4/4 F4/2 E4/4 C4/2 B3/4 C4/2 D4/4 D4/2 E4/4 D4/2 F#4/10 G4/2 G4/4 G4/2 G4/4 F4/2 E4/4 C4/2 B3/4 C4/2 D4/4 E4/2 D4/4 C4/2 B3/8',
      T: 'G3/2 B3/4 B3/2 G3/4 B3/2 C4/4 G3/2 G3/4 F#3/2 B3/4 B3/2 G3/4 F#3/2 A3/6 C4/4 D4/2 B3/4 B3/2 D4/4 B3/2 C4/4 G3/2 G3/4 F#3/2 B3/4 B3/2 G3/4 F#3/2 G3/8',
      B: 'G2/2 G2/6 G2/6 C3/6 G2/4 D3/2 G2/6 E3/4 D3/2 D3/10 B2/2 G2/6 G2/6 C3/6 G2/4 D3/2 G2/4 E3/2 D3/6 G2/8',
    },
    overrides: { 2: { A: { 8: 'B3', 22: 'B3' } } },
    lyrics: 'A-maz-ing _ grace, how sweet the sound | that saved a _ wretch like me. | I once was _ lost, but now am found, | was blind, but _ now I see.',
  },
  {
    id: 'silent-night',
    title: 'Silent Night',
    short: 'SilentNight',
    meter: '6/8',
    bpm: 50, // dotted quarters per minute
    unitsPerBeat: 3,
    transpose: -2, // written in C, sung in B-flat
    voicings: SATB_VOICINGS,
    parts: {
      S: 'G4/3 A4/1 G4/2 E4/6 G4/3 A4/1 G4/2 E4/6 D5/4 D5/2 B4/6 C5/4 C5/2 G4/6 A4/4 A4/2 C5/3 B4/1 A4/2 G4/3 A4/1 G4/2 E4/6 A4/4 A4/2 C5/3 B4/1 A4/2 G4/3 A4/1 G4/2 E4/6 D5/4 D5/2 F5/3 D5/1 B4/2 C5/6 E5/6 C5/3 G4/1 E4/2 G4/3 F4/1 D4/2 C4/6',
      A: 'E4/3 F4/1 E4/2 C4/6 E4/3 F4/1 E4/2 C4/6 F4/6 F4/6 E4/6 E4/6 F4/6 F4/6 E4/3 F4/1 E4/2 C4/6 F4/6 F4/6 E4/3 F4/1 E4/2 C4/6 F4/6 F4/3 F4/1 G4/2 E4/6 G4/6 E4/3 E4/1 C4/2 D4/3 D4/1 B3/2 G3/6',
      T: 'C4/6 G3/6 C4/6 G3/6 B3/6 D4/6 C4/6 C4/6 C4/6 C4/6 C4/6 G3/6 C4/6 C4/6 C4/6 G3/6 B3/6 D4/6 C4/6 C4/6 G3/6 F3/6 E3/6',
      B: 'C3/6 C3/6 C3/6 C3/6 G2/6 G2/6 C3/6 C3/6 F2/6 F2/6 C3/6 C3/6 F2/6 F2/6 C3/6 C3/6 G2/6 G2/6 C3/6 C3/6 C3/6 G2/6 C3/6',
    },
    overrides: { 2: { A: { 9: 'G4', 36: 'E4' } } },
    lyrics: 'Si- _ lent night, ho- _ ly night, | all is calm, all is bright | round yon vir- _ gin moth-er and child, | ho-ly in-fant so ten-der and mild, | sleep in heav-en-ly peace, | sleep in heav-en-ly _ peace. _',
  },
  {
    id: 'auld-lang-syne',
    title: 'Auld Lang Syne',
    short: 'AuldLangSyne',
    meter: '4/4',
    bpm: 72,
    unitsPerBeat: 2,
    transpose: 0,
    voicings: SATB_VOICINGS,
    parts: {
      S: 'C4/2 F4/3 F4/1 F4/2 A4/2 G4/3 F4/1 G4/2 A4/2 F4/3 F4/1 A4/2 C5/2 D5/6 D5/2 C5/3 A4/1 A4/2 F4/2 G4/3 F4/1 G4/2 A4/2 F4/3 D4/1 D4/2 C4/2 F4/6 '
        + 'D5/2 C5/3 A4/1 A4/2 F4/2 G4/3 F4/1 G4/2 D5/2 C5/3 A4/1 A4/2 C5/2 D5/6 F5/2 C5/3 A4/1 A4/2 F4/2 G4/3 F4/1 G4/2 A4/2 F4/3 D4/1 D4/2 C4/2 F4/8',
      A: 'A3/2 C4/3 C4/1 C4/2 F4/2 E4/3 D4/1 E4/2 F4/2 C4/3 C4/1 F4/2 F4/2 F4/6 F4/2 A4/3 F4/1 F4/2 C4/2 E4/3 D4/1 E4/2 F4/2 C4/3 Bb3/1 Bb3/2 Bb3/2 C4/6 '
        + 'F4/2 A4/3 F4/1 F4/2 C4/2 E4/3 D4/1 E4/2 F4/2 A4/3 F4/1 F4/2 F4/2 F4/6 Bb4/2 A4/3 F4/1 F4/2 C4/2 E4/3 D4/1 E4/2 F4/2 C4/3 Bb3/1 Bb3/2 Bb3/2 C4/8',
      T: 'F3/2 A3/3 A3/1 A3/2 C4/2 Bb3/3 Bb3/1 Bb3/2 A3/2 A3/3 A3/1 C4/2 C4/2 Bb3/6 Bb3/2 C4/3 C4/1 C4/2 A3/2 Bb3/3 Bb3/1 Bb3/2 A3/2 A3/3 F3/1 F3/2 G3/2 A3/6 '
        + 'Bb3/2 C4/3 C4/1 C4/2 A3/2 Bb3/3 Bb3/1 Bb3/2 Bb3/2 C4/3 C4/1 C4/2 A3/2 Bb3/6 D4/2 C4/3 C4/1 C4/2 A3/2 Bb3/3 Bb3/1 Bb3/2 A3/2 A3/3 F3/1 F3/2 G3/2 A3/8',
      B: 'F2/2 F2/3 F2/1 F2/2 F2/2 C3/3 C3/1 C3/2 F2/2 F2/3 F2/1 F2/2 A2/2 Bb2/6 Bb2/2 A2/4 F2/4 C3/3 C3/1 C3/2 F2/2 F2/3 Bb2/1 Bb2/2 C3/2 F2/6 '
        + 'Bb2/2 A2/4 F2/4 C3/3 C3/1 C3/2 Bb2/2 A2/4 F2/4 Bb2/6 Bb2/2 A2/4 F2/4 C3/3 C3/1 C3/2 F2/2 F2/3 Bb2/1 Bb2/2 C3/2 F2/8',
    },
    overrides: { 2: { A: { 26: 'A3', 54: 'A3' } } },
    lyrics: 'Should old ac-quain-tance be for-got and nev-er brought to mind? | Should old ac-quain-tance be for-got and days of auld lang syne? | '
      + 'For auld lang syne, my dear, for auld lang | syne, _ _ we\'ll take a cup o\' kind-ness | yet, for auld _ lang _ _ _ syne.',
  },
  {
    id: 'row-row-row',
    title: 'Row, Row, Row Your Boat (a round)',
    short: 'RowYourBoat',
    meter: '6/8',
    bpm: 60,
    unitsPerBeat: 3,
    transpose: 0,
    round: { entryUnits: 12, times: 2 }, // each part sings the tune twice, entering two bars apart
    voicings: {
      1: [['Melody', 'S']],
      2: [['First', 'S'], ['Second', 'S']],
      3: [['First', 'S'], ['Second', 'S'], ['Third', 'S']],
      4: [['First', 'S'], ['Second', 'S'], ['Third', 'S'], ['Fourth', 'S']],
    },
    parts: {
      S: 'C4/3 C4/3 C4/2 D4/1 E4/3 E4/2 D4/1 E4/2 F4/1 G4/6 C5/1 C5/1 C5/1 G4/1 G4/1 G4/1 E4/1 E4/1 E4/1 C4/1 C4/1 C4/1 G4/2 F4/1 E4/2 D4/1 C4/6',
    },
    lyrics: 'Row, row, row your boat | gent-ly down the stream. | Mer-ri-ly, mer-ri-ly, mer-ri-ly, mer-ri-ly, | life is but a dream.',
  },
];

export const COUNT_BEATS = 4;

const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function pitchToMidi(p) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(p);
  if (!m) throw new Error(`Bad pitch "${p}"`);
  return 12 * (Number(m[3]) + 1) + LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

export function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

// "C4/3 r/2" -> [{start, units, midi|null}], start and units in the song's units.
export function parseNotes(str) {
  const out = [];
  let t = 0;
  for (const tok of str.trim().split(/\s+/)) {
    const [p, u] = tok.split('/');
    const units = Number(u);
    if (!(units > 0)) throw new Error(`Bad length in "${tok}"`);
    out.push({ start: t, units, midi: p === 'r' ? null : pitchToMidi(p) });
    t += units;
  }
  return out;
}

// Lyrics string -> lines of syllable tokens: [[{text, cont}]]
export function parseLyrics(str, name) {
  const lines = [[]];
  for (const raw of str.trim().split(/\s+/)) {
    if (raw === '|') { lines.push([]); continue; }
    if (raw === '_') { lines[lines.length - 1].push({ text: '', cont: true }); continue; }
    const tok = raw.replace('{name}', (name || '(name)').replace(/-/g, '\u2011'));
    // "hap-py" is two syllables; a trailing hyphen ("vir-") means the word goes on after a "_".
    const open = tok.endsWith('-');
    const pieces = (open ? tok.slice(0, -1) : tok).split('-');
    pieces.forEach((s, i) => {
      lines[lines.length - 1].push({ text: open || i < pieces.length - 1 ? s + '-' : s, cont: false });
    });
  }
  return lines.filter((l) => l.length);
}

export function songById(id) {
  return SONGS.find((s) => s.id === id) || null;
}

export function partNames(song, voices) {
  return (song.voicings[voices] || []).map(([name]) => name);
}

// Full arrangement for a voicing: beat-timed notes for every part, plus lyric syllables.
// Times are in beats from the first note of the music (the count-in comes before that).
export function arrangement(song, voices, opts = {}) {
  const v = song.voicings[voices];
  if (!v) throw new Error(`${song.title} has no ${voices}-part version`);
  const upb = song.unitsPerBeat;
  const melody = parseNotes(song.parts.S);
  const syl = parseLyrics(song.lyrics, opts.name);
  // Attach syllables to sung melody notes.
  const flat = [];
  syl.forEach((line, li) => line.forEach((s, si) => flat.push({ ...s, line: li, first: si === 0 })));
  const sung = melody.filter((n) => n.midi !== null);
  if (flat.length !== sung.length) {
    throw new Error(`${song.title}: ${flat.length} lyric syllables for ${sung.length} melody notes`);
  }
  sung.forEach((n, i) => { n.syl = flat[i]; });

  const parts = v.map(([name, key], idx) => {
    let notes;
    if (song.round) {
      const shift = idx * song.round.entryUnits;
      const len = melody.reduce((a, n) => a + n.units, 0);
      notes = [];
      for (let k = 0; k < song.round.times; k++) {
        for (const n of melody) notes.push({ ...n, start: n.start + shift + k * len });
      }
    } else {
      notes = (key === 'S' ? melody : parseNotes(song.parts[key])).map((n) => ({ ...n }));
      const ov = song.overrides?.[voices]?.[key];
      if (ov) {
        let i = 0;
        for (const n of notes) {
          if (n.midi === null) continue;
          if (ov[i]) n.midi = pitchToMidi(ov[i]);
          i++;
        }
      }
    }
    return {
      name,
      key,
      notes: notes.map((n) => ({
        t: n.start / upb,
        dur: n.units / upb,
        midi: n.midi === null ? null : n.midi + (song.transpose || 0),
        syl: n.syl || null,
      })),
    };
  });
  const lengthBeats = Math.max(...parts.map((p) => p.notes.reduce((a, n) => Math.max(a, n.t + n.dur), 0)));
  return { song, voices, parts, lengthBeats, beatSec: 60 / song.bpm };
}

// Lyric lines for one part, in seconds from the start of the guide (count-in included).
// Homophonic parts use the melody's words and timing; a round part has its own.
export function lyricLines(arr, partIndex, leadSec) {
  const part = arr.parts[partIndex];
  const src = part.notes.some((n) => n.syl) ? part : arr.parts[0].key === 'S' ? arr.parts[0] : part;
  const notes = src.notes.length ? src.notes : arr.parts[0].notes;
  const lines = [];
  let cur = null;
  let lastLineId = null;
  for (const n of notes) {
    if (!n.syl) continue;
    const t = leadSec + n.t * arr.beatSec;
    // A round repeats the tune, so a new line starts whenever the line number changes.
    if (!cur || n.syl.line !== lastLineId || n.syl.first) {
      cur = { start: t, end: t, syllables: [] };
      lines.push(cur);
      lastLineId = n.syl.line;
    }
    if (!n.syl.cont) cur.syllables.push({ t, text: n.syl.text });
    cur.end = t + n.dur * arr.beatSec;
  }
  return lines;
}
