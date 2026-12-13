// Camera + microphone recording of one take while the guide plays in the performer's earbuds.
// Only the microphone is recorded; the guide goes to the earbuds through Web Audio.

import { audioCtx, startTap, playTogether, outputLatency, decodeBlob, setPlayAndRecord } from './audio.js';
import { findDelay } from './align.js';

export const QUALITY = {
  standard: { label: 'Standard', video: 270_000, audio: 128_000 },
  high: { label: 'High quality', video: 270_000, audio: 256_000 },
};

// Megabytes for a clip of this many seconds.
export function estimateMB(seconds, quality = 'standard') {
  const q = QUALITY[quality] || QUALITY.standard;
  return (seconds * (q.video + q.audio)) / 8 / 1e6;
}

const CLIP_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];

export function pickType(types = CLIP_TYPES) {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of types) if (MediaRecorder.isTypeSupported?.(t)) return t;
  return '';
}

export const extFor = (mime) => (/mp4/.test(mime) ? 'mp4' : 'webm');

export async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser cannot use the camera. Try Safari on iPhone or Chrome on Android.');
  }
  setPlayAndRecord(true);
  // Mic processing (echo cancellation, noise suppression, auto gain) damages sung and played tone.
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
  const video = { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video });
  } catch (e) {
    if (e.name === 'OverconstrainedError') return navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    throw e;
  }
}

export function closeStream(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

// Record one take. items: guide and (solo mode) earlier parts, as playTogether items.
// Returns {blob, mime, offsetMs, method, audio} where offsetMs is where guide time 0 falls in the
// recording, as the performer heard it.
export async function recordTake({ stream, items, quality = 'standard', tailSec = 0.8, onPlaying, signal }) {
  const c = audioCtx();
  const q = QUALITY[quality] || QUALITY.standard;
  const mime = pickType();
  const tap = await startTap(stream);
  const opts = { videoBitsPerSecond: q.video, audioBitsPerSecond: q.audio };
  if (mime) opts.mimeType = mime;
  const rec = new MediaRecorder(stream, opts);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const started = new Promise((r) => { rec.onstart = () => r(c.currentTime); });
  const stopped = new Promise((r) => { rec.onstop = r; });
  rec.start(1000);
  const recStart = await started;
  for (let i = 0; i < 50 && tap.startTime() === null; i++) await new Promise((r) => setTimeout(r, 10));
  const outLat = await outputLatency();
  const player = playTogether(items, { startIn: 0.4 });
  const heardZero = player.t0 + outLat;
  onPlaying?.(player);

  await new Promise((resolve) => {
    const wait = Math.max(0, (player.end - c.currentTime + tailSec) * 1000);
    const timer = setTimeout(resolve, wait);
    signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  player.stop();
  rec.stop();
  await stopped;
  const tapped = tap.stop();
  const blob = new Blob(chunks, { type: rec.mimeType || mime || 'video/webm' });

  let offsetSec = heardZero - recStart;
  let method = 'estimated';
  let audio = null;
  try {
    audio = await decodeBlob(blob);
    if (tapped.startTime !== null && audio.sampleRate === tapped.sampleRate) {
      const sr = tapped.sampleRate;
      const ref = tapped.samples.subarray(0, Math.min(tapped.samples.length, 8 * sr));
      const sig = audio.getChannelData(0).subarray(0, Math.min(audio.length, 10 * sr));
      const m = findDelay(ref, sig, sr, 2);
      if (m.strength >= 0.5) {
        offsetSec = heardZero - tapped.startTime + m.delaySec;
        method = 'matched';
      }
    }
  } catch { /* keep the estimate */ }
  return { blob, mime: blob.type, offsetMs: Math.round(offsetSec * 1000), method, audio };
}
