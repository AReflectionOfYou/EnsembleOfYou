// The stitcher: lines clips up on the guide's clock, draws them in a grid on a canvas, mixes their
// sound, and records the result as one video. It runs in real time (a 1-minute song takes about a
// minute to export) and needs no server.
//
// Timeline: tau is guide time (0 = first count-in click). A clip whose alignment offset is p
// seconds shows guide time tau at its own position tau + p.

import { audioCtx } from './audio.js';

export const TITLE_SEC = 3;

const OUT_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];

export function exportType() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of OUT_TYPES) if (MediaRecorder.isTypeSupported?.(t)) return t;
  return null;
}

export function outputSize(n, firstAspect = 0.75) {
  if (n <= 1) return firstAspect < 1 ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
  if (n === 2) return { w: 1280, h: 720 };
  if (n === 3) return { w: 1440, h: 640 };
  return { w: 1080, h: 1080 };
}

// Cells for 1 to 4 clips: one, side by side, three across, or 2x2.
export function layoutRects(n, w, h, gap = 6) {
  if (n <= 1) return [{ x: 0, y: 0, w, h }];
  if (n <= 3) {
    const cw = (w - gap * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => ({ x: i * (cw + gap), y: 0, w: cw, h }));
  }
  const cw = (w - gap) / 2, ch = (h - gap) / 2;
  return [0, 1, 2, 3].map((i) => ({ x: (i % 2) * (cw + gap), y: Math.floor(i / 2) * (ch + gap), w: cw, h: ch }));
}

// Default start and end on the guide clock: start just before the music, end when the shortest
// clip runs out.
export function defaultRange(clips, leadSec) {
  const start = Math.max(0, (leadSec || 0) - 0.5);
  let end = Infinity;
  for (const c of clips) {
    const d = c.duration ?? c.audio?.duration ?? Infinity;
    end = Math.min(end, d - c.offsetSec);
  }
  if (!isFinite(end)) end = start + 10;
  return { start, end: Math.max(start + 1, end) };
}

export async function loadVideo(blob) {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.preload = 'auto';
  v.src = URL.createObjectURL(blob);
  await new Promise((resolve, reject) => {
    v.onloadedmetadata = resolve;
    v.onerror = () => reject(new Error('This video could not be opened in this browser.'));
  });
  // Some browsers report Infinity for recorded WebM until it is scanned once.
  if (!isFinite(v.duration)) {
    await new Promise((r) => { v.ontimeupdate = () => { v.ontimeupdate = null; r(); }; v.currentTime = 1e7; });
    v.currentTime = 0;
  }
  return v;
}

const seek = (v, t) => new Promise((r) => {
  if (Math.abs(v.currentTime - t) < 0.01) return r();
  v.onseeked = () => { v.onseeked = null; r(); };
  v.currentTime = t;
});

// Draw one frame. clips: [{video, label}] in grid order.
export function drawFrame(g, clips, w, h, { showLabels = true } = {}) {
  g.fillStyle = '#10222b';
  g.fillRect(0, 0, w, h);
  const rects = layoutRects(clips.length, w, h);
  clips.forEach((c, i) => {
    const r = rects[i];
    const v = c.video;
    if (v && v.videoWidth) {
      const s = Math.max(r.w / v.videoWidth, r.h / v.videoHeight);
      const sw = r.w / s, sh = r.h / s;
      // Keep faces: crop sides evenly, and crop more from the bottom than the top.
      const sx = (v.videoWidth - sw) / 2;
      const sy = Math.max(0, (v.videoHeight - sh) * 0.35);
      g.drawImage(v, sx, sy, sw, sh, r.x, r.y, r.w, r.h);
    }
    if (showLabels && c.label) {
      const fs = Math.max(16, Math.round(Math.min(r.w, r.h) * 0.045));
      g.font = `600 ${fs}px -apple-system, "Segoe UI", Helvetica, Arial, sans-serif`;
      const tw = g.measureText(c.label).width;
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(r.x + fs * 0.5, r.y + r.h - fs * 2, tw + fs, fs * 1.5);
      g.fillStyle = '#fff';
      g.fillText(c.label, r.x + fs, r.y + r.h - fs * 0.85);
    }
  });
}

export function drawTitle(g, w, h, title, alpha = 1) {
  g.save();
  g.globalAlpha = alpha;
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#12333f');
  grad.addColorStop(1, '#2c5b5f');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // Five faint staff lines.
  g.strokeStyle = 'rgba(244, 210, 140, 0.25)';
  g.lineWidth = Math.max(2, h * 0.004);
  for (let i = 0; i < 5; i++) {
    const y = h * 0.66 + i * h * 0.025;
    g.beginPath(); g.moveTo(w * 0.15, y); g.lineTo(w * 0.85, y); g.stroke();
  }
  g.fillStyle = '#fbf3e4';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let fs = Math.round(Math.min(w, h) * 0.09);
  g.font = `${fs}px Georgia, "Times New Roman", serif`;
  while (g.measureText(title).width > w * 0.86 && fs > 18) {
    fs -= 2;
    g.font = `${fs}px Georgia, "Times New Roman", serif`;
  }
  g.fillText(title, w / 2, h * 0.45);
  g.restore();
}

// Volume boost: phone recordings are often quiet. Measure the mix over [start, end) and return
// the gain that brings it to a comfortable level: aim for -18 dBFS average (RMS), never boost by
// more than MAX_BOOST, never cut, and keep peaks at most 6 dB over -1 dBFS (the limiter in run()
// takes care of those few). clips: [{audio (AudioBuffer-like), offsetSec, gain}]
export const MAX_BOOST = 8; // +18 dB
export function boostGain(clips, start, end) {
  const withAudio = clips.filter((c) => c.audio && (c.gain ?? 1) > 0);
  if (!withAudio.length || end <= start) return 1;
  const sr = withAudio[0].audio.sampleRate;
  const n = Math.floor((end - start) * sr);
  if (n <= 0) return 1;
  const mix = new Float32Array(n);
  for (const c of withAudio) {
    const a = c.audio;
    const g = (c.gain ?? 1) / a.numberOfChannels;
    const step = a.sampleRate / sr;
    const from = (start + c.offsetSec) * a.sampleRate;
    for (let ch = 0; ch < a.numberOfChannels; ch++) {
      const d = a.getChannelData(ch);
      for (let i = 0; i < n; i++) {
        const j = Math.floor(from + i * step);
        if (j >= 0 && j < d.length) mix[i] += d[j] * g;
      }
    }
  }
  let peak = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.abs(mix[i]);
    if (x > peak) peak = x;
    sum += x * x;
  }
  if (peak < 1e-4) return 1; // silence: nothing to boost
  const rms = Math.sqrt(sum / n);
  const byRms = Math.pow(10, -18 / 20) / rms;
  const byPeak = (0.89 * 2) / peak;
  return Math.max(1, Math.min(MAX_BOOST, byRms, byPeak));
}

// Play (and optionally record) the stitched video.
// clips: [{video, audio (AudioBuffer|null), offsetSec, gain, label}]
// opts: {canvas, start, end, title, showLabels, record, audible, boost, onProgress, signal}
// boost: master gain from boostGain() (1 = as recorded); above 1 a limiter guards the peaks.
export async function run(clips, opts) {
  const c = audioCtx();
  if (c.state !== 'running') await c.resume();
  const { canvas, start, end, title, showLabels = true, record = false, audible = true, boost = 1, onProgress, signal } = opts;
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const titleSec = title ? TITLE_SEC : 0;
  const total = titleSec + (end - start);

  // Seek every video to its first frame.
  await Promise.all(clips.map((cl) => cl.video && seek(cl.video, Math.max(0, start + cl.offsetSec))));

  const master = c.createGain();
  master.gain.value = boost;
  let out = master, limiter = null;
  if (boost > 1) {
    limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.2;
    master.connect(limiter);
    out = limiter;
  }
  let dest = null;
  if (audible) out.connect(c.destination);
  if (record) { dest = c.createMediaStreamDestination(); out.connect(dest); }

  let recorder = null, chunks = [], recType = null;
  if (record) {
    recType = exportType();
    if (recType === null) throw new Error('This browser cannot record video. Try Chrome, Edge or Safari on a laptop.');
    const stream = canvas.captureStream(30);
    for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
    recorder = new MediaRecorder(stream, { mimeType: recType, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 192_000 });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  }

  const T = c.currentTime + 0.3;
  const musicAt = T + titleSec;
  const sources = [];
  for (const cl of clips) {
    if (!cl.audio) continue;
    const src = c.createBufferSource();
    src.buffer = cl.audio;
    const gn = c.createGain();
    gn.gain.value = cl.gain ?? 1;
    src.connect(gn).connect(master);
    const pos = start + cl.offsetSec;
    if (pos >= 0) src.start(musicAt, pos, end - start);
    else src.start(musicAt - pos, 0, end - start + pos);
    sources.push(src);
    cl._gain = gn;
  }

  if (recorder) {
    drawTitleOrFrame(0);
    recorder.start(1000);
  }

  function drawTitleOrFrame(t) {
    if (t < titleSec) {
      drawFrame(g, clips, W, H, { showLabels });
      const fade = t > titleSec - 0.6 ? (titleSec - t) / 0.6 : 1;
      drawTitle(g, W, H, title, Math.max(0, fade));
    } else {
      drawFrame(g, clips, W, H, { showLabels });
    }
  }

  let stopped = false;
  const finish = new Promise((resolve) => {
    const tick = () => {
      if (stopped) return;
      const now = c.currentTime;
      const t = now - T;
      for (const cl of clips) {
        const v = cl.video;
        if (!v) continue;
        const expected = now - musicAt + start + cl.offsetSec;
        if (expected < 0 || now < musicAt) continue;
        if (v.paused && !v.ended) v.play().catch(() => {});
        const drift = v.currentTime - expected;
        if (Math.abs(drift) > 0.3) v.currentTime = expected;
        else v.playbackRate = 1 - Math.max(-0.08, Math.min(0.08, drift * 2));
      }
      drawTitleOrFrame(Math.max(0, t));
      onProgress?.(Math.min(1, Math.max(0, t / total)));
      if (t >= total || signal?.aborted) return resolve();
      // requestAnimationFrame pauses in background tabs; a timer keeps exports going.
      setTimeout(tick, 1000 / 30);
    };
    tick();
  });
  await finish;
  stopped = true;
  for (const s of sources) { try { s.stop(); } catch { /* done */ } }
  for (const cl of clips) { cl.video?.pause(); if (cl.video) cl.video.playbackRate = 1; }
  master.disconnect();
  limiter?.disconnect();
  if (!recorder) return null;
  const done = new Promise((r) => { recorder.onstop = r; });
  recorder.stop();
  await done;
  return new Blob(chunks, { type: recType.split(';')[0] });
}
