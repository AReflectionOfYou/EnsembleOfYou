// Pulls the AAC sound out of an MP4 or QuickTime (.mov) file as a plain ADTS stream.
//
// Why: Safari's decodeAudioData refuses iPhone camera videos (.MOV with HEVC video and Apple
// metadata tracks), though it decodes the very same AAC sound once it is out of the container.
// Without this, those clips silently lost their sound in the stitched video.
//
// extractAdts(arrayBuffer) -> { adts: Uint8Array, sampleRate, channels, frames, skipSec } or null
// when the file has no AAC-LC track this reader understands. skipSec is the encoder delay (priming)
// that the track's edit list says to drop from the start, so the sound stays in line with the
// picture. Some decoders drop it themselves (Safari does, Chrome doesn't); see primingToTrim.

// Drop the priming only if the decoder kept every sample (1024 per AAC frame).
export function primingToTrim(decodedLength, decodedRate, info) {
  const all = info.frames * 1024 * (decodedRate / info.sampleRate);
  return decodedLength >= all - 64 ? Math.round(info.skipSec * decodedRate) : 0;
}

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts']);
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

function fourcc(u, i) {
  return String.fromCharCode(u[i], u[i + 1], u[i + 2], u[i + 3]);
}

// Boxes directly inside [start, end): [{type, start (payload), end}]
function boxes(u, dv, start, end) {
  const out = [];
  let i = start;
  while (i + 8 <= end) {
    let size = dv.getUint32(i);
    const type = fourcc(u, i + 4);
    let head = 8;
    if (size === 1) {
      if (i + 16 > end) break;
      size = Number(dv.getBigUint64(i + 8));
      head = 16;
    } else if (size === 0) {
      size = end - i;
    }
    if (size < head || i + size > end) break;
    out.push({ type, start: i + head, end: i + size });
    i += size;
  }
  return out;
}

function child(u, dv, box, type) {
  return boxes(u, dv, box.start, box.end).find((b) => b.type === type) || null;
}

function path(u, dv, box, ...types) {
  let b = box;
  for (const t of types) {
    b = b && child(u, dv, b, t);
  }
  return b;
}

// MPEG-4 descriptor length: up to four bytes, 7 bits each.
function descLen(u, i) {
  let len = 0, n = 0;
  while (n < 4) {
    const b = u[i + n];
    len = (len << 7) | (b & 0x7f);
    n++;
    if (!(b & 0x80)) break;
  }
  return { len, n };
}

// The AudioSpecificConfig bytes inside an esds box.
function audioConfig(u, start, end) {
  let i = start + 4; // version and flags
  while (i < end) {
    const tag = u[i];
    const { len, n } = descLen(u, i + 1);
    const body = i + 1 + n;
    if (tag === 0x03) { // ES descriptor: ES_ID(2), flags(1), optional parts, then children
      const flags = u[body + 2];
      let j = body + 3;
      if (flags & 0x80) j += 2;
      if (flags & 0x40) j += 1 + u[j];
      if (flags & 0x20) j += 2;
      i = j;
      continue;
    }
    if (tag === 0x04) { // decoder config: 13 fixed bytes, then children
      i = body + 13;
      continue;
    }
    if (tag === 0x05) return u.subarray(body, body + len);
    i = body + len;
  }
  return null;
}

function findBytes(u, start, end, s) {
  const c = [...s].map((ch) => ch.charCodeAt(0));
  for (let i = start; i + 4 <= end; i++) {
    if (u[i] === c[0] && u[i + 1] === c[1] && u[i + 2] === c[2] && u[i + 3] === c[3]) return i;
  }
  return -1;
}

function soundTrack(u, dv, moov) {
  for (const trak of boxes(u, dv, moov.start, moov.end).filter((b) => b.type === 'trak')) {
    const hdlr = path(u, dv, trak, 'mdia', 'hdlr');
    if (hdlr && fourcc(u, hdlr.start + 8) === 'soun') return trak;
  }
  return null;
}

export function extractAdts(arrayBuffer) {
  const u = new Uint8Array(arrayBuffer);
  const dv = new DataView(arrayBuffer);
  const moov = boxes(u, dv, 0, u.length).find((b) => b.type === 'moov');
  if (!moov) return null;
  const trak = soundTrack(u, dv, moov);
  if (!trak) return null;
  const stbl = path(u, dv, trak, 'mdia', 'minf', 'stbl');
  const stsd = stbl && child(u, dv, stbl, 'stsd');
  if (!stsd) return null;

  // The sample entry must be AAC ('mp4a'); its esds may sit inside a QuickTime 'wave' box, so search.
  if (findBytes(u, stsd.start, stsd.end, 'mp4a') < 0) return null;
  const e = findBytes(u, stsd.start, stsd.end, 'esds');
  if (e < 4) return null;
  const esdsEnd = e - 4 + dv.getUint32(e - 4);
  const asc = audioConfig(u, e + 4, Math.min(esdsEnd, stsd.end));
  if (!asc || asc.length < 2) return null;
  const aot = asc[0] >> 3;
  const sfi = ((asc[0] & 7) << 1) | (asc[1] >> 7);
  const chan = (asc[1] >> 3) & 15;
  if (aot < 1 || aot > 4 || sfi > 12 || chan < 1 || chan > 7) return null; // AAC-LC and friends only

  // Sample sizes.
  const stsz = child(u, dv, stbl, 'stsz');
  if (!stsz) return null;
  const fixed = dv.getUint32(stsz.start + 4);
  const count = dv.getUint32(stsz.start + 8);
  const size = (k) => (fixed || dv.getUint32(stsz.start + 12 + 4 * k));

  // Chunk offsets.
  const stco = child(u, dv, stbl, 'stco');
  const co64 = child(u, dv, stbl, 'co64');
  const chunks = [];
  if (stco) {
    const n = dv.getUint32(stco.start + 4);
    for (let k = 0; k < n; k++) chunks.push(dv.getUint32(stco.start + 8 + 4 * k));
  } else if (co64) {
    const n = dv.getUint32(co64.start + 4);
    for (let k = 0; k < n; k++) chunks.push(Number(dv.getBigUint64(co64.start + 8 + 8 * k)));
  } else {
    return null;
  }

  // Samples per chunk.
  const stsc = child(u, dv, stbl, 'stsc');
  if (!stsc) return null;
  const runs = [];
  const nr = dv.getUint32(stsc.start + 4);
  for (let k = 0; k < nr; k++) {
    const p = stsc.start + 8 + 12 * k;
    runs.push({ first: dv.getUint32(p) - 1, per: dv.getUint32(p + 4) });
  }

  // Lay the samples out, each behind a 7-byte ADTS header.
  let total = 0;
  for (let k = 0; k < count; k++) total += 7 + size(k);
  const out = new Uint8Array(total);
  let w = 0, s = 0;
  for (let r = 0; r < runs.length && s < count; r++) {
    const last = r + 1 < runs.length ? runs[r + 1].first : chunks.length;
    for (let ch = runs[r].first; ch < last && s < count; ch++) {
      let off = chunks[ch];
      for (let k = 0; k < runs[r].per && s < count; k++, s++) {
        const len = size(s);
        if (off + len > u.length) return null;
        const fl = len + 7;
        out[w] = 0xff;
        out[w + 1] = 0xf1;
        out[w + 2] = ((aot - 1) << 6) | (sfi << 2) | (chan >> 2);
        out[w + 3] = ((chan & 3) << 6) | (fl >> 11);
        out[w + 4] = (fl >> 3) & 0xff;
        out[w + 5] = ((fl & 7) << 5) | 0x1f;
        out[w + 6] = 0xfc;
        out.set(u.subarray(off, off + len), w + 7);
        w += fl;
        off += len;
      }
    }
  }
  if (s < count) return null;

  // Encoder delay from the edit list (media time of the first edit), in the track's own timescale.
  let skipSec = 0;
  const mdhd = path(u, dv, trak, 'mdia', 'mdhd');
  const elst = path(u, dv, trak, 'edts', 'elst');
  if (mdhd && elst) {
    const v1 = u[mdhd.start] === 1;
    const scale = dv.getUint32(mdhd.start + (v1 ? 20 : 12));
    const ev1 = u[elst.start] === 1;
    const n = dv.getUint32(elst.start + 4);
    for (let k = 0; k < n; k++) {
      const p = elst.start + 8 + k * (ev1 ? 20 : 12);
      const mediaTime = ev1 ? Number(dv.getBigInt64(p + 8)) : dv.getInt32(p + 4);
      if (mediaTime >= 0) { // skip empty edits (-1)
        if (scale) skipSec = mediaTime / scale;
        break;
      }
    }
  }
  return { adts: out, sampleRate: RATES[sfi], channels: chan, frames: count, skipSec };
}
