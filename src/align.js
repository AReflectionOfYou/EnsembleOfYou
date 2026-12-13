// Signal alignment helpers (plain JavaScript, tested in Node).

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

// r[k] = sum_m x[m] * y[m + k], for |k| <= maxLag. Returns a function k -> r[k].
export function crossCorrelate(x, y, maxLag) {
  let n = 1;
  while (n < x.length + y.length) n <<= 1;
  const xr = new Float64Array(n), xi = new Float64Array(n);
  const yr = new Float64Array(n), yi = new Float64Array(n);
  xr.set(x); yr.set(y);
  fft(xr, xi, false); fft(yr, yi, false);
  for (let i = 0; i < n; i++) {
    const a = xr[i], b = -xi[i]; // conj(X)
    const c = yr[i], d = yi[i];
    xr[i] = a * c - b * d;
    xi[i] = a * d + b * c;
  }
  fft(xr, xi, true);
  return (k) => (Math.abs(k) > maxLag ? 0 : xr[(k + n) % n]);
}

function decimate(x, q) {
  const out = new Float32Array(Math.floor(x.length / q));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let j = 0; j < q; j++) s += x[i * q + j];
    out[i] = s / q;
  }
  return out;
}

// Find D (in samples) so that sig[n] ≈ ref[n - D], searching |D| <= maxLag samples.
// strength is a normalized correlation (1 = identical shape); below ~0.3 the answer is a guess.
export function findDelay(ref, sig, sampleRate, maxLagSec = 2) {
  const maxLag = Math.round(maxLagSec * sampleRate);
  const q = Math.max(1, Math.round(sampleRate / 8000));
  const rd = decimate(ref, q), sd = decimate(sig, q);
  const corr = crossCorrelate(rd, sd, Math.ceil(maxLag / q));
  let best = 0, bestV = -Infinity;
  for (let k = -Math.ceil(maxLag / q); k <= Math.ceil(maxLag / q); k++) {
    const v = corr(k);
    if (v > bestV) { bestV = v; best = k; }
  }
  // Refine at full rate.
  const centre = best * q;
  let D = centre, top = -Infinity;
  for (let k = centre - 2 * q; k <= centre + 2 * q; k++) {
    const v = dot(ref, sig, k);
    if (v > top) { top = v; D = k; }
  }
  return { delay: D, delaySec: D / sampleRate, strength: normalized(ref, sig, D) };
}

function dot(ref, sig, k) {
  let s = 0;
  const lo = Math.max(0, -k), hi = Math.min(ref.length, sig.length - k);
  for (let m = lo; m < hi; m++) s += ref[m] * sig[m + k];
  return s;
}

function normalized(ref, sig, k) {
  let s = 0, a = 0, b = 0;
  const lo = Math.max(0, -k), hi = Math.min(ref.length, sig.length - k);
  for (let m = lo; m < hi; m++) {
    s += ref[m] * sig[m + k];
    a += ref[m] * ref[m];
    b += sig[m + k] * sig[m + k];
  }
  return a > 0 && b > 0 ? s / Math.sqrt(a * b) : 0;
}

// Onset envelope at 100 frames per second: rises in loudness, which line up between singers
// even when their voices sound different.
export function onsetEnvelope(x, sampleRate) {
  const hop = Math.round(sampleRate / 100);
  const frames = Math.floor(x.length / hop);
  const e = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) s += x[i] * x[i];
    e[f] = Math.log10(1e-8 + s / hop);
  }
  const o = new Float32Array(frames);
  for (let f = 1; f < frames; f++) o[f] = Math.max(0, e[f] - e[f - 1]);
  let mean = 0;
  for (const v of o) mean += v;
  mean /= frames || 1;
  for (let f = 0; f < frames; f++) o[f] -= mean;
  return o;
}

// "Line up by sound": how much later (seconds) the performance in clip b starts than in clip a.
export function alignBySound(a, b, sampleRate, maxLagSec = 3) {
  const ea = onsetEnvelope(a, sampleRate);
  const eb = onsetEnvelope(b, sampleRate);
  const maxLag = Math.round(maxLagSec * 100);
  const corr = crossCorrelate(ea, eb, maxLag);
  let best = 0, bestV = -Infinity;
  for (let k = -maxLag; k <= maxLag; k++) {
    const v = corr(k);
    if (v > bestV) { bestV = v; best = k; }
  }
  return { lagSec: best / 100, strength: normalized(ea, eb, best) };
}
