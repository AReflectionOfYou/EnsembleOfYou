// Web Audio plumbing: one shared AudioContext, scheduled playback, a sample-exact microphone tap,
// and the output-latency value used to line clips up.

import { getSetting, setSetting } from './store.js';
import { extractAdts, primingToTrim } from './mp4audio.js';

let ctx = null;

export function audioCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
  }
  return ctx;
}

// Must be called from a tap or click (browsers only start audio after a user gesture).
export async function unlockAudio() {
  const c = audioCtx();
  if (c.state !== 'running') await c.resume();
  return c;
}

// iPhone: let playback and recording run together without ducking.
export function setPlayAndRecord(on) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = on ? 'play-and-record' : 'playback';
  } catch { /* older Safari */ }
}

export function toBuffer(samples, sampleRate) {
  const c = audioCtx();
  const b = c.createBuffer(1, samples.length, sampleRate);
  b.copyToChannel(samples, 0);
  return b;
}

function decodeData(data) {
  const c = audioCtx();
  return new Promise((resolve, reject) => {
    const p = c.decodeAudioData(data, resolve, reject);
    if (p && p.then) p.then(resolve, reject);
  });
}

// Decode a recording's sound. If the browser refuses the file (Safari and iPhone camera .MOV files),
// pull the AAC track out ourselves and decode that.
export async function decodeBlob(blob) {
  const data = await blob.arrayBuffer();
  try {
    return await decodeData(data.slice(0)); // decodeAudioData detaches the buffer it is given
  } catch (err) {
    const info = extractAdts(data);
    if (!info) throw err;
    const buf = await decodeData(info.adts.buffer);
    const skip = primingToTrim(buf.length, buf.sampleRate, info);
    if (!skip) return buf;
    const c = audioCtx();
    const out = c.createBuffer(buf.numberOfChannels, buf.length - skip, buf.sampleRate);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) out.copyToChannel(buf.getChannelData(ch).subarray(skip), ch);
    return out;
  }
}

// Play several buffers together. Each item: {buffer, gain, at} where `at` is when (in seconds
// after start) the buffer's own time 0 should sound; negative means start partway in.
export function playTogether(items, { startIn = 0.15, destination } = {}) {
  const c = audioCtx();
  const t0 = c.currentTime + startIn;
  const nodes = [];
  for (const it of items) {
    if (!it.buffer) continue;
    const src = c.createBufferSource();
    src.buffer = it.buffer;
    const g = c.createGain();
    g.gain.value = it.gain ?? 1;
    src.connect(g).connect(destination || c.destination);
    const at = it.at || 0;
    if (at >= 0) src.start(t0 + at);
    else if (-at < it.buffer.duration) src.start(t0, -at);
    else continue;
    nodes.push({ src, g });
  }
  const longest = Math.max(0, ...items.filter((i) => i.buffer).map((i) => (i.at || 0) + i.buffer.duration));
  return {
    t0,
    end: t0 + longest,
    gains: nodes.map((n) => n.g),
    stop() { for (const n of nodes) { try { n.src.stop(); } catch { /* already stopped */ } } },
  };
}

// Output latency in seconds: the measured value if this device was calibrated, else what the
// browser reports.
export async function outputLatency() {
  const cal = await getSetting('latencyMs');
  if (typeof cal === 'number') return cal / 1000;
  return autoLatency();
}

export function autoLatency() {
  const c = audioCtx();
  return (c.outputLatency || 0) + (c.baseLatency || 0);
}

export const saveCalibration = (ms) => setSetting('latencyMs', ms);
export const clearCalibration = () => setSetting('latencyMs', null);

// A tap on the microphone that records raw samples with the AudioContext frame number of the
// first one, so we know exactly when (on the context clock) each sample arrived.
const TAP_SRC = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.on = true; this.port.onmessage = (e) => { if (e.data === 'stop') this.on = false; }; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && this.on) this.port.postMessage({ frame: currentFrame, data: ch.slice(0) });
    return this.on;
  }
}
registerProcessor('eoy-tap', Tap);`;

let tapLoaded = null;

export async function startTap(stream, { maxSec = 600 } = {}) {
  const c = audioCtx();
  if (!tapLoaded) {
    const url = URL.createObjectURL(new Blob([TAP_SRC], { type: 'application/javascript' }));
    tapLoaded = c.audioWorklet.addModule(url);
  }
  await tapLoaded;
  const src = c.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(c, 'eoy-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
  const mute = c.createGain();
  mute.gain.value = 0;
  src.connect(node).connect(mute).connect(c.destination); // keeps the node running
  const chunks = [];
  let firstFrame = null;
  let total = 0;
  const limit = maxSec * c.sampleRate;
  node.port.onmessage = (e) => {
    if (firstFrame === null) firstFrame = e.data.frame;
    if (total < limit) { chunks.push(e.data.data); total += e.data.data.length; }
  };
  return {
    sampleRate: c.sampleRate,
    // Context time of the first captured sample (null until audio arrives).
    startTime: () => (firstFrame === null ? null : firstFrame / c.sampleRate),
    stop() {
      node.port.postMessage('stop');
      try { src.disconnect(); node.disconnect(); mute.disconnect(); } catch { /* fine */ }
      const out = new Float32Array(total);
      let o = 0;
      for (const ch of chunks) { out.set(ch, o); o += ch.length; }
      return { samples: out, startTime: firstFrame === null ? null : firstFrame / c.sampleRate, sampleRate: c.sampleRate };
    },
  };
}
