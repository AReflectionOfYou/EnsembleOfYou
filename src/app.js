// Ensemble of You: organizer setup, performer recording, and the stitcher, in one page.

import { SONGS, songById, partNames, COUNT_BEATS } from './songs.js';
import { guideEvents, render, cueSamples, encodeWav, resample, TAIL_SEC } from './synth.js';
import { clipFileName, parseClipName, guideFileName, parseGuideName, encodeLink, decodeLink, token } from './names.js';
import * as store from './store.js';
import { audioCtx, unlockAudio, toBuffer, decodeBlob, playTogether, outputLatency, autoLatency, saveCalibration, clearCalibration, startTap, setPlayAndRecord } from './audio.js';
import { openCamera, closeStream, recordTake, estimateMB, extFor, QUALITY } from './recorder.js';
import { alignBySound } from './align.js';
import * as stitch from './stitch.js';

// ---- Constants -------------------------------------------------------------------------------
export const APP_ID = 'EnsembleOfYou';
export const FEEDBACK_URL = `https://areflectionofyou.github.io/ULab/feedback/?app=${APP_ID}`;
const CONSENT_VERSION = 1;
const GENTLE_SEC = 90;
const FIRM_SEC = 120;

const CONSENT_HTML = `
  <p>Your recording stays on this device. Ensemble of You has no server and keeps no copies anywhere.</p>
  <p>You decide whether to send your take to the organizer. Once you send it, the organizer has a copy and controls the finished video, including who sees it.</p>
  <p>Because the service never holds your recordings, there is nothing for it to transfer or remove when the service ends. Your clips stay wherever you and the organizer saved them.</p>
  <p>Only record yourself, or people who have agreed to be recorded.</p>`;
const PRIVACY_TEXT = 'The app runs entirely in your browser. It uses the camera and microphone only while you record. ' +
  "Takes stay in this browser's storage until you delete them or tap Clean up. No recordings, names or usage data are sent to any server. " +
  'Song links carry the song, part, project and names after the # sign, which browsers never send to a server.';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
};
const fmtSec = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const fmtMB = (mb) => (mb < 1 ? `${Math.round(mb * 1000)} KB` : `${mb.toFixed(1)} MB`);

function toast(msg, ms = 3500) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

function showError(e) {
  console.error(e);
  const name = e?.name;
  let msg = e?.message || String(e);
  if (name === 'NotAllowedError') msg = 'The camera or microphone was blocked. Allow them in your browser settings, then try again.';
  if (name === 'NotFoundError') msg = 'No camera or microphone was found on this device.';
  toast(msg, 7000);
}

// ---- Navigation -------------------------------------------------------------------------------
const SCREENS = ['home', 'setup', 'guideRec', 'perform', 'calibrate', 'stitch', 'help'];
let backStack = [];
let current = 'home';

function show(id, { push = true } = {}) {
  if (push && current !== id) backStack.push(current);
  for (const s of SCREENS) $(s).hidden = s !== id;
  current = id;
  window.scrollTo(0, 0);
}
function back(fallback = 'home') {
  stopAllPlayback();
  show(backStack.pop() || fallback, { push: false });
}

// ---- Shared playback ---------------------------------------------------------------------------
let activePlayer = null;
let lyricTimer = null;
function stopAllPlayback() {
  activePlayer?.stop();
  activePlayer = null;
  cancelAnimationFrame(lyricTimer);
  for (const b of document.querySelectorAll('[data-playing]')) { b.removeAttribute('data-playing'); b.textContent = b.dataset.label || b.textContent; }
}

// ---- Built-in guides ---------------------------------------------------------------------------
function builtinGuide({ songId, voices, partIndex, cue, othersLevel = 0, honoree }) {
  const song = songById(songId);
  if (!song) throw new Error('That song is not in this version of the app.');
  const sr = audioCtx().sampleRate;
  const g = guideEvents(song, voices, partIndex, { cue, othersLevel, name: honoree });
  return { buffer: toBuffer(render(g.events, g.duration, sr), sr), lyrics: g.lyrics, lead: g.lead, duration: g.duration, song };
}

function builtinDuration(songId, voices, cue) {
  const song = songById(songId);
  const g = guideEvents(song, voices, 0, { cue });
  return g.duration;
}

// ---- Projects ----------------------------------------------------------------------------------
let project = null;
let saveTimer = null;

function newProject() {
  return {
    id: store.newId(), name: '', title: '', mode: 'send', source: 'builtin', songId: SONGS[0].id, voices: 4,
    honoree: '', customVoices: 2, bpm: 90, cue: 'clicks', quality: 'standard', performers: [], customNames: [], created: Date.now(),
  };
}

function projectParts(p) {
  if (p.source === 'builtin') return partNames(songById(p.songId), p.voices);
  const n = p.customVoices;
  return Array.from({ length: n }, (_, i) => p.customNames[i] || `Part ${i + 1}`);
}

function projectLabel(p) {
  if (p.name) return p.name;
  return p.source === 'builtin' ? songById(p.songId)?.title || 'Project' : 'My project';
}

function projectToken(p) {
  return token(p.name || (p.source === 'builtin' ? songById(p.songId)?.short : 'Project'));
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.put('projects', project).catch(showError), 300);
}

async function openProject(p) {
  project = p;
  await store.put('projects', project);
  store.persist();
  fillSetup();
  show('setup');
}

function fillSetup() {
  const p = project;
  $('pName').value = p.name;
  $('pTitle').value = p.title;
  document.querySelector(`input[name=pMode][value=${p.mode}]`).checked = true;
  document.querySelector(`input[name=pSource][value=${p.source}]`).checked = true;
  document.querySelector(`input[name=pCue][value=${p.cue}]`).checked = true;
  document.querySelector(`input[name=pQuality][value=${p.quality}]`).checked = true;
  $('pSong').value = p.songId;
  $('pVoices').value = String(p.voices);
  $('pVoicesCustom').value = String(p.customVoices);
  $('pBpm').value = p.bpm;
  $('pHonoree').value = p.honoree;
  renderSetup();
}

async function renderSetup() {
  const p = project;
  $('builtinBox').hidden = p.source !== 'builtin';
  $('customBox').hidden = p.source !== 'custom';
  $('honoreeField').hidden = !(p.source === 'builtin' && songById(p.songId)?.hasName);
  const names = projectParts(p);
  const clips = await store.byProject('clips', p.id);
  const guides = await store.byProject('guides', p.id);
  const rows = $('partRows');
  rows.replaceChildren();
  names.forEach((name, i) => {
    const guide = guides.find((g) => g.partIndex === i);
    const take = clips.filter((c) => c.partIndex === i).sort((a, b) => b.created - a.created)[0];
    const nameCell = p.source === 'custom'
      ? el('input', { type: 'text', class: 'part-name', value: name, maxlength: 20, 'aria-label': `Name of part ${i + 1}`,
        oninput: (e) => { p.customNames[i] = e.target.value; scheduleSave(); } })
      : el('strong', { class: 'part-name', text: name });
    const performer = el('input', {
      type: 'text', maxlength: 30, placeholder: p.mode === 'solo' ? 'You' : 'Performer name', value: p.performers[i] || '',
      'aria-label': `Performer for ${name}`, oninput: (e) => { p.performers[i] = e.target.value; scheduleSave(); },
    });
    const actions = el('div', { class: 'part-actions' });
    if (p.source === 'custom') {
      actions.append(el('button', { type: 'button', text: guide ? 'Re-record guide' : 'Record guide', class: guide ? '' : 'primary', onclick: () => openGuideRecorder(i) }));
      if (guide) actions.append(el('button', { type: 'button', text: '▶', title: 'Listen to this guide', 'aria-label': `Listen to the ${name} guide`, onclick: (e) => togglePlayBlob(e.target, guide.blob) }));
    } else {
      actions.append(el('button', { type: 'button', text: '▶', title: 'Listen to this part', 'aria-label': `Listen to the ${name} part`, onclick: (e) => togglePlayBuiltin(e.target, i) }));
    }
    if (p.mode === 'send') {
      const canShare = p.source === 'builtin' || guide;
      actions.append(el('button', { type: 'button', text: p.source === 'builtin' ? 'Send link' : 'Send guide file', disabled: !canShare, onclick: () => sendPart(i) }));
    } else {
      const canRec = p.source === 'builtin' || guide;
      actions.append(el('button', { type: 'button', text: take ? 'Record again' : 'Record this part', class: take ? '' : 'primary', disabled: !canRec, onclick: () => performProjectPart(i) }));
    }
    const status = take ? el('span', { class: 'ok', text: `✓ take from ${take.performer || 'someone'}` }) : null;
    rows.append(el('div', { class: 'part-row' }, el('div', { class: 'part-id' }, nameCell, status), performer, actions));
  });
  $('partsHint').textContent = p.mode === 'send'
    ? 'Send each performer their part. Their take comes back to you as a video file; add it in the stitcher.'
    : p.mode === 'group'
      ? 'Hand the device to each performer in turn. Their takes go straight into this project.'
      : 'Record each part in turn. You can hear the parts you have already recorded.';

  // Size estimate and length warnings.
  let dur = 0;
  if (p.source === 'builtin') dur = builtinDuration(p.songId, p.voices, p.cue);
  else dur = Math.max(0, ...guides.map((g) => g.durationSec || 0));
  const note = $('sizeNote');
  note.className = 'size-note';
  if (!dur) {
    note.textContent = 'Record a guide to see the clip size.';
  } else {
    const mb = estimateMB(dur + 1, p.quality);
    let text = `Clips will be about ${fmtSec(dur)} long and about ${fmtMB(mb)} each.`;
    if (dur > FIRM_SEC) {
      note.classList.add('firm');
      text += ' This is over 2 minutes: clips will be too big for most texts. A shorter piece is easier, or send clips by AirDrop, email or a shared folder.';
    } else if (dur >= GENTLE_SEC) {
      note.classList.add('gentle');
      text += ' That is a fairly long clip. iMessage, AirDrop or email will handle it; plain SMS may not.';
    } else {
      text += ' iMessage, AirDrop, email or a messaging app all work. Plain SMS may refuse big files.';
    }
    if (p.quality === 'high') text += ' High-quality clips may be too big to text; AirDrop, email or a shared folder work better.';
    note.textContent = text;
  }
}

function readSetup() {
  const p = project;
  p.name = $('pName').value.trim();
  p.title = $('pTitle').value.trim();
  p.mode = document.querySelector('input[name=pMode]:checked').value;
  p.source = document.querySelector('input[name=pSource]:checked').value;
  p.cue = document.querySelector('input[name=pCue]:checked').value;
  p.quality = document.querySelector('input[name=pQuality]:checked').value;
  p.songId = $('pSong').value;
  p.voices = Number($('pVoices').value);
  p.customVoices = Number($('pVoicesCustom').value);
  p.bpm = Math.min(200, Math.max(40, Number($('pBpm').value) || 90));
  p.honoree = $('pHonoree').value.trim();
}

async function togglePlayBuiltin(btn, partIndex) {
  if (btn.hasAttribute('data-playing')) return stopAllPlayback();
  stopAllPlayback();
  await unlockAudio();
  const g = builtinGuide({ songId: project.songId, voices: project.voices, partIndex, cue: project.cue, honoree: project.honoree });
  playButton(btn, [{ buffer: g.buffer }]);
}

async function togglePlayBlob(btn, blob) {
  if (btn.hasAttribute('data-playing')) return stopAllPlayback();
  stopAllPlayback();
  await unlockAudio();
  playButton(btn, [{ buffer: await decodeBlob(blob) }]);
}

function playButton(btn, items) {
  btn.dataset.label = btn.textContent;
  btn.setAttribute('data-playing', '');
  btn.textContent = '■';
  activePlayer = playTogether(items);
  const myPlayer = activePlayer;
  setTimeout(() => { if (activePlayer === myPlayer) stopAllPlayback(); }, (activePlayer.end - audioCtx().currentTime) * 1000 + 100);
}

async function sendPart(i) {
  const p = project;
  const part = projectParts(p)[i];
  const performer = p.performers[i] || '';
  const greeting = performer ? `Hi ${performer}! ` : '';
  if (p.source === 'builtin') {
    const url = location.origin + location.pathname + encodeLink({
      songId: p.songId, voices: p.voices, partIndex: i, project: projectLabel(p), performer, cue: p.cue, quality: p.quality, honoree: p.honoree,
    });
    const text = `${greeting}Here is your part (${part}) for "${projectLabel(p)}" in Ensemble of You. Open the link, put your earbuds in, and record your part:`;
    await shareOrCopy({ title: `${part}: ${projectLabel(p)}`, text, url });
  } else {
    const guides = await store.byProject('guides', p.id);
    const g = guides.find((x) => x.partIndex === i);
    if (!g) return toast('Record this guide first.');
    const file = new File([g.blob], guideFileName({ project: projectLabel(p), part }), { type: 'audio/wav' });
    const app = location.origin + location.pathname;
    const text = `${greeting}Here is your guide (${part}) for "${projectLabel(p)}". Save it to Files, then open ${app} , tap "Record my part" and choose this file.`;
    await shareFile(file, { title: `${part} guide`, text });
  }
}

async function shareOrCopy({ title, text, url }) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Link copied. Paste it into a message.');
  } catch {
    prompt('Copy this link and send it:', url);
  }
  return true;
}

async function shareFile(file, { title, text } = {}) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title, text }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = el('a', { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  toast(`Saved ${file.name} to your downloads.`);
  return true;
}

// ---- Organizer guide recording -----------------------------------------------------------------
let gr = null; // {partIndex, samples, sampleRate, blob, durationSec}

function openGuideRecorder(partIndex) {
  gr = { partIndex };
  $('grPart').textContent = projectParts(project)[partIndex];
  $('grEarlierWrap').hidden = partIndex === 0;
  $('grResult').hidden = true;
  $('grStatus').textContent = '';
  $('grRecord').hidden = false;
  $('grStop').hidden = true;
  show('guideRec');
}

let grStopper = null;
async function startGuideRecording() {
  if (!(await ensureConsent())) return;
  let stream = null;
  try {
    await unlockAudio();
    const c = audioCtx();
    setPlayAndRecord(true);
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    const cue = cueSamples(project.cue, project.bpm, c.sampleRate);
    const items = [{ buffer: toBuffer(cue.samples, c.sampleRate) }];
    if ($('grEarlier').checked && gr.partIndex > 0) {
      const guides = await store.byProject('guides', project.id);
      for (const g of guides) if (g.partIndex < gr.partIndex) items.push({ buffer: await decodeBlob(g.blob), gain: 0.6 });
    }
    const tap = await startTap(stream);
    for (let i = 0; i < 50 && tap.startTime() === null; i++) await new Promise((r) => setTimeout(r, 10));
    const outLat = await outputLatency();
    const player = playTogether(items, { startIn: 0.4 });
    $('grRecord').hidden = true;
    $('grStop').hidden = false;
    $('grStatus').textContent = 'Recording…';
    await new Promise((resolve) => { grStopper = resolve; });
    player.stop();
    const got = tap.stop();
    // Mic sample k arrived at context time startTime + k/sr; guide time is that minus when the
    // count-in was heard.
    const heardZero = player.t0 + outLat;
    const skip = Math.round((heardZero - got.startTime) * got.sampleRate);
    const voice = got.samples.subarray(Math.max(0, skip));
    const sr = got.sampleRate;
    const mixed = new Float32Array(Math.max(voice.length, cue.samples.length) + Math.max(0, -skip));
    mixed.set(cue.samples);
    const at = Math.max(0, -skip);
    for (let k = 0; k < voice.length; k++) mixed[at + k] += voice[k];
    const out = resample(mixed, sr, 22050);
    gr.blob = new Blob([encodeWav(out, 22050)], { type: 'audio/wav' });
    gr.durationSec = out.length / 22050;
    gr.lead = cue.lead;
    $('grStatus').textContent = `Recorded ${fmtSec(gr.durationSec)}.`;
    $('grResult').hidden = false;
  } catch (e) {
    showError(e);
  } finally {
    closeStream(stream);
    $('grRecord').hidden = false;
    $('grStop').hidden = true;
  }
}

async function saveGuide() {
  const existing = (await store.byProject('guides', project.id)).filter((g) => g.partIndex === gr.partIndex);
  for (const g of existing) await store.del('guides', g.id);
  await store.put('guides', { id: store.newId(), projectId: project.id, partIndex: gr.partIndex, blob: gr.blob, durationSec: gr.durationSec, lead: gr.lead, created: Date.now() });
  toast('Guide saved on this device.');
  back('setup');
  renderSetup();
}

// ---- Performing --------------------------------------------------------------------------------
// session: {kind, projectId (for storing takes), partIndex, partName, projectName, guideBuffer,
//           lyrics, lead, songId, voices, cue, honoree, quality, mode, project}
let session = null;
let camStream = null;
let recAbort = null;

async function startSession(s) {
  session = s;
  $('pfProject').textContent = s.projectName;
  $('pfPart').textContent = s.partName;
  $('pfName').value = s.performer || localStorage.getItem('eoy.name') || '';
  $('pfQuality').value = s.quality || 'standard';
  $('pfOthersWrap').hidden = !(s.kind !== 'file' && s.songId && s.voices > 1);
  $('pfOthers').checked = false;
  const onDevice = s.mode === 'group' || s.mode === 'solo';
  $('pfMixBox').hidden = !onDevice || s.partIndex === 0;
  $('pfEarlier').checked = s.mode === 'solo';
  $('pfAfter').hidden = true;
  $('pfLyrics').replaceChildren();
  closeCamera();
  await updateLatencyNote();
  await renderTakes();
  show('perform');
}

async function updateLatencyNote() {
  const ms = await store.getSetting('latencyMs');
  $('pfLatency').textContent = typeof ms === 'number'
    ? `Timing: calibrated on this device (${Math.round(ms)} ms delay). Changed earbuds since? Calibrate again, or go back to automatic timing.`
    : `Timing: automatic (${Math.round(autoLatency() * 1000)} ms). Calibrate if you use Bluetooth earbuds.`;
}

async function sessionGuide() {
  const s = session;
  if (s.kind === 'file' || s.kind === 'customProject') return { buffer: s.guideBuffer, lyrics: [], lead: s.lead || 0 };
  const g = builtinGuide({ songId: s.songId, voices: s.voices, partIndex: s.partIndex, cue: s.cue, othersLevel: $('pfOthers').checked ? 0.22 : 0, honoree: s.honoree });
  return g;
}

// Earlier parts recorded in this project on this device (solo and group modes).
async function earlierItems() {
  const s = session;
  if (!s.projectId || $('pfMixBox').hidden || !$('pfEarlier').checked) return [];
  const clips = await store.byProject('clips', s.projectId);
  const latest = new Map();
  for (const c of clips) {
    if (c.partIndex === s.partIndex || c.partIndex == null) continue;
    if (!latest.has(c.partIndex) || latest.get(c.partIndex).created < c.created) latest.set(c.partIndex, c);
  }
  const vol = Number($('pfEarlierVol').value);
  const items = [];
  for (const c of latest.values()) {
    try { items.push({ buffer: await decodeBlob(c.blob), at: -c.offsetMs / 1000, gain: vol }); } catch { /* skip unreadable */ }
  }
  return items;
}

async function playItems() {
  const g = await sessionGuide();
  const gv = $('pfMixBox').hidden ? 1 : Number($('pfGuideVol').value);
  return { g, items: [{ buffer: g.buffer, gain: gv }, ...(await earlierItems())] };
}

async function listen() {
  const btn = $('pfListen');
  if (btn.hasAttribute('data-playing')) return stopAllPlayback();
  stopAllPlayback();
  try {
    await unlockAudio();
    const { g, items } = await playItems();
    btn.dataset.label = '▶ Listen';
    btn.setAttribute('data-playing', '');
    btn.textContent = '■ Stop';
    const lat = await outputLatency();
    activePlayer = playTogether(items);
    const me = activePlayer;
    runLyrics($('pfLyrics'), g.lyrics, me.t0 + lat, g.lead, null);
    setTimeout(() => { if (activePlayer === me) stopAllPlayback(); }, (me.end - audioCtx().currentTime) * 1000 + 100);
  } catch (e) { showError(e); }
}

function runLyrics(box, lines, t0, lead, countEl) {
  const c = audioCtx();
  box.replaceChildren();
  const cur = el('div', { class: 'line current' });
  const next = el('div', { class: 'line next' });
  box.append(cur, next);
  let shown = -1;
  const step = () => {
    const t = c.currentTime - t0;
    if (countEl) {
      if (t >= 0 && t < lead) {
        const beat = Math.floor(t / (lead / COUNT_BEATS)) + 1;
        countEl.textContent = session?.cue === 'chime' || !lines.length && session?.kind !== 'builtin' ? 'Get ready…' : String(beat);
      } else countEl.textContent = t < 0 ? '' : '';
    }
    if (lines.length) {
      let idx = lines.findIndex((l) => t < l.end + 0.15);
      if (idx === -1) idx = lines.length;
      if (idx !== shown) {
        shown = idx;
        const L = lines[idx];
        cur.replaceChildren(...(L ? L.syllables.map((s) => el('span', { text: s.text + (s.text.endsWith('-') ? '' : ' ') })) : []));
        next.textContent = lines[idx + 1] ? lines[idx + 1].syllables.map((s) => s.text).join(' ').replace(/- /g, '') : '';
      }
      const L = lines[idx];
      if (L) [...cur.children].forEach((sp, i) => sp.classList.toggle('sung', t >= L.syllables[i].t));
    } else if (!box.dataset.static) {
      cur.textContent = t >= lead ? 'Follow the guide' : '';
    }
    lyricTimer = requestAnimationFrame(step);
  };
  cancelAnimationFrame(lyricTimer);
  step();
}

// Shown before the first take on a device. In one-device group mode it is shown to every
// performer, each time the camera is opened, since a new person may be holding the device.
async function ensureConsent(everyTime = false) {
  if (!everyTime && Number(localStorage.getItem('eoy.consent')) === CONSENT_VERSION) return true;
  const d = $('consentDialog');
  return await new Promise((resolve) => {
    const done = (ok) => {
      d.close();
      $('consentOk').onclick = $('consentCancel').onclick = null;
      if (ok) localStorage.setItem('eoy.consent', String(CONSENT_VERSION));
      resolve(ok);
    };
    $('consentOk').onclick = () => done(true);
    $('consentCancel').onclick = () => done(false);
    d.showModal();
  });
}

async function openCam() {
  if (!(await ensureConsent(session.mode === 'group'))) return;
  try {
    await unlockAudio();
    camStream = await openCamera();
    const v = $('pfPreview');
    v.srcObject = camStream;
    await v.play().catch(() => {});
    $('pfStage').hidden = false;
    $('pfCamera').hidden = true;
    $('pfRecord').hidden = false;
    $('pfCloseCam').hidden = false;
    $('pfBadge').textContent = session.partName;
    $('pfStageLyrics').replaceChildren();
    $('pfCount').textContent = '';
  } catch (e) { showError(e); }
}

function closeCamera() {
  recAbort?.abort();
  closeStream(camStream);
  camStream = null;
  $('pfPreview').srcObject = null;
  $('pfStage').hidden = true;
  $('pfCamera').hidden = false;
  $('pfRecord').hidden = true;
  $('pfStop').hidden = true;
  $('pfCloseCam').hidden = true;
}

async function recordOne() {
  if (!camStream) return;
  stopAllPlayback();
  const performer = $('pfName').value.trim();
  if (!performer) { $('pfName').focus(); return toast('Type your name first, so the organizer knows whose take it is.'); }
  localStorage.setItem('eoy.name', performer);
  try {
    await unlockAudio();
    const { g, items } = await playItems();
    recAbort = new AbortController();
    $('pfRecord').hidden = true;
    $('pfCloseCam').hidden = true;
    $('pfStop').hidden = false;
    $('pfStage').classList.add('recording');
    const quality = $('pfQuality').value;
    const lat = await outputLatency();
    const res = await recordTake({
      stream: camStream, items, quality, signal: recAbort.signal,
      onPlaying: (player) => runLyrics($('pfStageLyrics'), g.lyrics, player.t0 + lat, g.lead, $('pfCount')),
    });
    cancelAnimationFrame(lyricTimer);
    $('pfCount').textContent = '';
    const take = {
      id: store.newId(), projectId: session.projectId, partIndex: session.partIndex, part: session.partName, performer,
      project: session.projectName, offsetMs: res.offsetMs, method: res.method, blob: res.blob, mime: res.mime,
      durationSec: res.audio?.duration || null, quality, created: Date.now(), source: 'take',
    };
    take.fileName = clipFileName({ project: session.projectToken, part: session.partName, performer, offsetMs: res.offsetMs, ext: extFor(res.mime) });
    await store.put('clips', take);
    store.persist();
    await renderTakes();
    toast('Take saved on this device.');
  } catch (e) {
    showError(e);
  } finally {
    recAbort = null;
    $('pfStage').classList.remove('recording');
    $('pfStop').hidden = true;
    if (camStream) { $('pfRecord').hidden = false; $('pfCloseCam').hidden = false; }
  }
}

async function sessionTakes() {
  const all = await store.byProject('clips', session.projectId);
  return all.filter((c) => c.partIndex === session.partIndex && c.source === 'take').sort((a, b) => a.created - b.created);
}

async function renderTakes() {
  const takes = await sessionTakes();
  $('pfTakesBox').hidden = !takes.length;
  const ul = $('pfTakes');
  ul.replaceChildren();
  const onDevice = session.mode === 'group' || session.mode === 'solo';
  takes.forEach((t, i) => {
    const size = fmtMB(t.blob.size / 1e6);
    const len = t.durationSec ? fmtSec(t.durationSec) : '';
    const li = el('li', { class: t.chosen ? 'chosen' : '' },
      el('div', { class: 'take-info' },
        el('strong', { text: `Take ${i + 1}` }),
        el('span', { text: ` ${t.performer} · ${len} · ${size}${t.chosen ? ' · chosen' : ''}` })),
      el('div', { class: 'row' },
        el('button', { type: 'button', text: '▶ Play with guide', onclick: (e) => playTake(e.target, t) }),
        onDevice
          ? el('button', { type: 'button', class: t.chosen ? '' : 'primary', text: t.chosen ? '✓ In the project' : 'Use this take', onclick: () => chooseTake(t) })
          : el('button', { type: 'button', class: 'primary', text: 'Send this take', onclick: () => sendTake(t) }),
        el('button', { type: 'button', class: 'ghost', text: 'Delete', 'aria-label': `Delete take ${i + 1}`, onclick: () => deleteTake(t) })));
    ul.append(li);
  });
}

async function playTake(btn, take) {
  const video = $('pfPlayback');
  if (btn.hasAttribute('data-playing')) { stopAllPlayback(); video.pause(); video.hidden = true; return; }
  stopAllPlayback();
  try {
    await unlockAudio();
    const g = await sessionGuide();
    const audio = await decodeBlob(take.blob);
    const off = take.offsetMs / 1000;
    video.src = URL.createObjectURL(take.blob);
    video.muted = true;
    video.hidden = false;
    await new Promise((r) => { video.onloadedmetadata = r; video.onerror = r; });
    video.currentTime = 0;
    btn.dataset.label = btn.textContent;
    btn.setAttribute('data-playing', '');
    btn.textContent = '■ Stop';
    activePlayer = playTogether([{ buffer: audio, at: 0 }, { buffer: g.buffer, at: off, gain: 0.6 }]);
    const me = activePlayer;
    const startDelay = Math.max(0, (me.t0 - audioCtx().currentTime) * 1000);
    setTimeout(() => video.play().catch(() => {}), startDelay);
    const sync = () => {
      if (activePlayer !== me) { video.pause(); return; }
      const expected = audioCtx().currentTime - me.t0;
      if (expected > 0 && Math.abs(video.currentTime - expected) > 0.25) video.currentTime = expected;
      requestAnimationFrame(sync);
    };
    requestAnimationFrame(sync);
    setTimeout(() => { if (activePlayer === me) { stopAllPlayback(); video.pause(); } }, (me.end - audioCtx().currentTime) * 1000 + 100);
  } catch (e) { showError(e); }
}

async function chooseTake(t) {
  const takes = await sessionTakes();
  for (const x of takes) { x.chosen = x.id === t.id; await store.put('clips', x); }
  await renderTakes();
  if (session.kind === 'project' || session.kind === 'customProject') {
    toast('This take is in the project.');
    $('pfAfter').hidden = false;
    $('pfAfterText').textContent = 'Your take is in the project on this device. Pass the device to the next performer, or open the stitcher when everyone is done.';
  }
}

async function sendTake(t) {
  t.chosen = true;
  await store.put('clips', t);
  const file = new File([t.blob], t.fileName, { type: t.mime });
  const ok = await shareFile(file, { title: t.fileName, text: `My ${t.part} take for "${t.project}"` });
  await renderTakes();
  if (ok) {
    $('pfAfter').hidden = false;
    $('pfAfterText').textContent = 'Thanks! When the organizer has your take, you can delete your takes from this device.';
  }
}

async function deleteTake(t) {
  if (!confirm('Delete this take from this device?')) return;
  await store.del('clips', t.id);
  renderTakes();
}

async function deleteMyTakes() {
  if (!confirm('Delete all your takes of this part from this device?')) return;
  for (const t of await sessionTakes()) await store.del('clips', t.id);
  renderTakes();
  toast('Your takes were deleted from this device.');
}

async function performProjectPart(i) {
  readSetup();
  await store.put('projects', project);
  const p = project;
  const names = projectParts(p);
  const base = {
    projectId: p.id, partIndex: i, partName: names[i], projectName: projectLabel(p), projectToken: projectToken(p),
    performer: p.mode === 'solo' ? (p.performers[i] || p.performers.find(Boolean) || '') : (p.performers[i] || ''),
    quality: p.quality, mode: p.mode, cue: p.cue,
  };
  if (p.source === 'builtin') {
    await startSession({ ...base, kind: 'project', songId: p.songId, voices: p.voices, honoree: p.honoree });
  } else {
    const g = (await store.byProject('guides', p.id)).find((x) => x.partIndex === i);
    if (!g) return toast('Record the guide for this part first.');
    await startSession({ ...base, kind: 'customProject', guideBuffer: await decodeBlob(g.blob), lead: g.lead });
  }
}

async function openGuideFile(file) {
  try {
    await unlockAudio();
    const buffer = await decodeBlob(file);
    const info = parseGuideName(file.name);
    await startSession({
      kind: 'file', guideBuffer: buffer, lead: 0, partIndex: 0, partName: info.part || 'My part',
      projectName: info.project || 'Guide from a file', projectToken: token(info.project || 'Project'),
      projectId: `file-${token(info.project)}-${token(info.part)}`, quality: 'standard', mode: 'send',
    });
  } catch (e) {
    showError(new Error('That file could not be opened as a guide. Choose the guide sound file you were sent.'));
  }
}

async function openLink(info) {
  const song = songById(info.songId);
  if (!song) return toast('This link is for a song this version of the app does not have.');
  const voices = Math.min(4, Math.max(1, info.voices));
  const names = partNames(song, voices);
  const partIndex = Math.min(names.length - 1, Math.max(0, info.partIndex));
  const projectName = info.project || song.title;
  await startSession({
    kind: 'builtin', songId: song.id, voices, partIndex, partName: names[partIndex], projectName,
    projectToken: token(projectName), performer: info.performer, cue: info.cue, quality: info.quality, honoree: info.honoree,
    projectId: `link-${token(projectName)}-${song.id}-${voices}`, mode: 'send',
  });
}

// ---- Calibration -------------------------------------------------------------------------------
let cal = null;
async function startCalibration() {
  await unlockAudio();
  const c = audioCtx();
  const bpm = 100, n = 16, beat = 60 / bpm;
  const sr = c.sampleRate;
  const events = Array.from({ length: n }, (_, i) => ({ type: 'click', t: i * beat, accent: i % 4 === 0 }));
  const player = playTogether([{ buffer: toBuffer(render(events, n * beat + 0.5, sr), sr) }], { startIn: 0.3 });
  cal = { t0: player.t0, beat, n, taps: [], player };
  $('calPad').disabled = false;
  $('calPad').focus();
  $('calResult').textContent = 'Tap along with each click…';
  $('calSave').hidden = true;
  setTimeout(finishCalibration, (n * beat + 0.8) * 1000);
}

function calTap(e) {
  if (!cal) return;
  const c = audioCtx();
  const t = c.currentTime - Math.max(0, (performance.now() - e.timeStamp) / 1000);
  cal.taps.push(t);
}

function finishCalibration() {
  if (!cal) return;
  $('calPad').disabled = true;
  const diffs = [];
  for (const t of cal.taps) {
    const k = Math.round((t - cal.t0) / cal.beat);
    if (k < 4 || k >= cal.n) continue; // the first bar is for getting into the beat
    const d = t - (cal.t0 + k * cal.beat);
    if (d > -0.25 && d < 0.6) diffs.push(d);
  }
  cal.player.stop();
  if (diffs.length < 6) {
    $('calResult').textContent = 'Not enough taps were caught. Try again, tapping with every click.';
    cal = null;
    return;
  }
  diffs.sort((a, b) => a - b);
  const med = diffs[Math.floor(diffs.length / 2)];
  const spread = diffs[Math.floor(diffs.length * 0.8)] - diffs[Math.floor(diffs.length * 0.2)];
  const ms = Math.round(Math.min(0.6, Math.max(0, med)) * 1000);
  cal.result = ms;
  $('calResult').textContent = spread > 0.08
    ? `Your taps were uneven (about ${ms} ms delay). Try once more for a steadier result, or save this one.`
    : `Measured delay: about ${ms} ms.`;
  $('calSave').hidden = false;
}

// ---- Stitcher ----------------------------------------------------------------------------------
let st = { projectId: '', clips: [], lead: 0 }; // clip: {id, label, part, performer, blob, hasOffset, baseOffset, nudge, gain, video, audio, duration, fromStore}
let stAbort = null;
let stResultBlob = null;

async function openStitcher(projectId = '') {
  const sel = $('stProject');
  const projects = (await store.all('projects')).sort((a, b) => b.created - a.created);
  sel.replaceChildren(el('option', { value: '', text: 'No project: just stitch some clips' }),
    ...projects.map((p) => el('option', { value: p.id, text: projectLabel(p) })));
  sel.value = projectId;
  $('stResult').hidden = true;
  show('stitch');
  await loadStitchProject(projectId);
}

async function loadStitchProject(projectId) {
  stopStitchPlayback();
  for (const c of st.clips) if (c.fromStore) URL.revokeObjectURL(c.video?.src);
  st = { projectId, clips: st.clips.filter((c) => !c.fromStore), lead: 0 };
  if (projectId) {
    const p = await store.get('projects', projectId);
    if (p) {
      $('stTitle').value = p.title || '';
      if (p.source === 'builtin') st.lead = COUNT_BEATS * (60 / songById(p.songId).bpm);
      else {
        const gs = await store.byProject('guides', p.id);
        st.lead = gs[0]?.lead || 0;
      }
      const clips = await store.byProject('clips', p.id);
      // Use the chosen (or latest) take per part.
      const per = new Map();
      for (const c of clips) {
        const cur = per.get(c.partIndex);
        if (!cur || (c.chosen && !cur.chosen) || (c.chosen === cur.chosen && c.created > cur.created)) per.set(c.partIndex, c);
      }
      for (const c of [...per.values()].sort((a, b) => a.partIndex - b.partIndex)) {
        await addStitchClip({ blob: c.blob, name: c.fileName, part: c.part, performer: c.performer, offsetMs: c.offsetMs, fromStore: true, partIndex: c.partIndex });
      }
    }
  }
  resetRange();
  renderStitch();
}

async function addStitchClip({ blob, name, part, performer, offsetMs, fromStore = false, partIndex = null }) {
  const info = parseClipName(name || '');
  const clip = {
    id: store.newId(), name, blob, fromStore, partIndex,
    part: part ?? info.part, performer: performer ?? info.performer,
    hasOffset: (offsetMs ?? info.offsetMs) != null, baseOffset: ((offsetMs ?? info.offsetMs) || 0) / 1000,
    nudge: 0, gain: 1, video: null, audio: null, duration: null,
  };
  try {
    clip.video = await stitch.loadVideo(blob);
    clip.duration = clip.video.duration;
    $('stVideos').append(clip.video);
  } catch (e) {
    toast(`${name}: ${e.message}`);
    return;
  }
  try { clip.audio = await decodeBlob(blob); } catch { clip.audio = null; toast(`${name || 'A clip'}: no sound could be read from this file. It will be silent in the video.`); }
  if (!clip.duration && clip.audio) clip.duration = clip.audio.duration;
  st.clips.push(clip);
}

const offsetOf = (c) => c.baseOffset + c.nudge;
const labelOf = (c) => [c.performer, c.part].filter(Boolean).join(' · ') || c.name;

function resetRange() {
  const r = stitch.defaultRange(st.clips.map((c) => ({ duration: c.duration, offsetSec: offsetOf(c) })), st.lead);
  $('stStart').value = r.start.toFixed(1);
  $('stEnd').value = r.end.toFixed(1);
}

async function renderStitch() {
  // Roster: expected parts versus clips present.
  const roster = $('stRoster');
  roster.replaceChildren();
  if (st.projectId) {
    const p = await store.get('projects', st.projectId);
    if (p) {
      const names = projectParts(p);
      const have = new Set(st.clips.map((c) => (c.partIndex != null ? names[c.partIndex] : c.part)).map((x) => token(x || '')));
      roster.append(el('strong', { text: 'Parts: ' }), ...names.map((n, i) => {
        const ok = have.has(token(n));
        return el('span', { class: ok ? 'chip ok' : 'chip missing', text: `${ok ? '✓' : '…'} ${n}${p.performers[i] ? ` (${p.performers[i]})` : ''}${ok ? '' : ' missing'}` });
      }));
    }
  }
  const ul = $('stClips');
  ul.replaceChildren();
  if (!st.clips.length) ul.append(el('li', { class: 'empty', text: 'No clips yet. Add the video files people sent you.' }));
  st.clips.forEach((c, i) => {
    const timing = c.hasOffset
      ? (c.nudge ? `Lined up (moved ${Math.round(c.nudge * 1000)} ms by hand)` : 'Lined up automatically')
      : (c.nudge ? `Moved ${Math.round(c.nudge * 1000)} ms by hand` : 'No timing in the file name: line up by sound, or nudge by ear');
    const nudge = (d) => () => { c.nudge = Math.round((c.nudge + d) * 1000) / 1000; renderStitch(); };
    ul.append(el('li', { class: 'clip' + (i >= 4 ? ' over' : '') },
      el('div', { class: 'clip-head' },
        el('strong', { text: labelOf(c) }),
        el('span', { class: 'note', text: timing }),
        i >= 4 ? el('span', { class: 'warn', text: 'Only four clips fit; this one is left out.' }) : null,
        c.audio ? null : el('span', { class: 'warn', text: 'No sound could be read from this file, so it will be silent in the video.' })),
      el('div', { class: 'row' },
        el('label', { class: 'vol' }, 'Volume ', el('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: c.gain,
          'aria-label': `Volume for ${labelOf(c)}`, oninput: (e) => { c.gain = Number(e.target.value); if (c._gain) c._gain.gain.value = c.gain; }, onchange: updateBoostNote })),
        el('span', { class: 'nudge', role: 'group', 'aria-label': `Nudge ${labelOf(c)}` },
          el('button', { type: 'button', text: '−0.1 s', title: 'Earlier by a tenth of a second', onclick: nudge(-0.1) }),
          el('button', { type: 'button', text: '−10 ms', onclick: nudge(-0.01) }),
          el('button', { type: 'button', text: '+10 ms', onclick: nudge(0.01) }),
          el('button', { type: 'button', text: '+0.1 s', title: 'Later by a tenth of a second', onclick: nudge(0.1) })),
        el('button', { type: 'button', class: 'ghost', text: '↑', 'aria-label': 'Move up', disabled: i === 0, onclick: () => { st.clips.splice(i - 1, 0, st.clips.splice(i, 1)[0]); renderStitch(); } }),
        el('button', { type: 'button', class: 'ghost', text: 'Remove', onclick: () => { st.clips.splice(i, 1); c.video?.remove(); renderStitch(); } }))));
  });
  $('stAlign').disabled = st.clips.length < 2;
  updateBoostNote();
  const n = Math.min(4, st.clips.length);
  const first = st.clips[0]?.video;
  const size = stitch.outputSize(n, first ? first.videoWidth / first.videoHeight : 0.75);
  const cv = $('stCanvas');
  if (cv.width !== size.w || cv.height !== size.h) { cv.width = size.w; cv.height = size.h; }
  drawStill();
}

function drawStill() {
  const cv = $('stCanvas');
  const g = cv.getContext('2d');
  const clips = st.clips.slice(0, 4).map((c) => ({ video: c.video, label: labelOf(c) }));
  if (!clips.length) {
    g.fillStyle = '#10222b'; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#9fb7bd'; g.textAlign = 'center'; g.font = '28px sans-serif';
    g.fillText('Your video will appear here', cv.width / 2, cv.height / 2);
    g.textAlign = 'start';
    return;
  }
  stitch.drawFrame(g, clips, cv.width, cv.height, { showLabels: $('stLabels').checked });
}

function stitchClips() {
  return st.clips.slice(0, 4).map((c) => ({ video: c.video, audio: c.audio, offsetSec: offsetOf(c), gain: c.gain, label: labelOf(c), src: c }));
}

function stopStitchPlayback() {
  stAbort?.abort();
  stAbort = null;
}

async function previewStitch() {
  const btn = $('stPreview');
  if (stAbort) { stopStitchPlayback(); return; }
  if (!st.clips.length) return toast('Add some clips first.');
  stAbort = new AbortController();
  btn.textContent = '■ Stop';
  try {
    const clips = stitchClips();
    await stitch.run(clips, rangeOpts({ record: false, audible: true, signal: stAbort.signal }));
    clips.forEach((c) => { c.src._gain = null; });
  } catch (e) { showError(e); }
  stAbort = null;
  btn.textContent = '▶ Preview';
}

// Show how much the boost adds, e.g. "(+9 dB)", or why it adds nothing.
function updateBoostNote() {
  const note = $('stBoostNote');
  if (!note) return;
  if (!$('stBoost').checked || !st.clips.some((c) => c.audio)) { note.textContent = ''; return; }
  const start = Math.max(0, Number($('stStart').value) || 0);
  const end = Math.max(start + 0.5, Number($('stEnd').value) || start + 10);
  const db = Math.round(20 * Math.log10(stitch.boostGain(stitchClips(), start, end)));
  note.textContent = db >= 1 ? `(+${db} dB)` : '(already loud enough)';
}

function rangeOpts(extra) {
  const start = Math.max(0, Number($('stStart').value) || 0);
  const end = Math.max(start + 0.5, Number($('stEnd').value) || start + 10);
  const boost = $('stBoost').checked ? stitch.boostGain(stitchClips(), start, end) : 1;
  return { canvas: $('stCanvas'), start, end, title: $('stTitle').value.trim(), showLabels: $('stLabels').checked, boost, ...extra };
}

async function exportStitch() {
  if (!st.clips.length) return toast('Add some clips first.');
  if (stAbort) stopStitchPlayback();
  if (!stitch.exportType()) return toast('This browser cannot make videos. Use Chrome, Edge or Safari on a laptop.');
  const silent = st.clips.slice(0, 4).filter((x) => !x.audio);
  if (silent.length === Math.min(4, st.clips.length)) return toast('None of these clips has sound this browser can read, so the video would be silent. Try Chrome on a laptop.');
  stAbort = new AbortController();
  const bar = $('stProgress');
  bar.hidden = false;
  $('stExport').disabled = true;
  $('stStatus').textContent = 'Making your video. Keep this tab open and in front until it finishes.';
  try {
    const blob = await stitch.run(stitchClips(), rangeOpts({
      record: true, audible: $('stAudible').checked, signal: stAbort.signal,
      onProgress: (f) => { bar.firstElementChild.style.width = `${Math.round(f * 100)}%`; },
    }));
    if (stAbort?.signal.aborted) throw new Error('Stopped.');
    stResultBlob = blob;
    const v = $('stVideo');
    v.src = URL.createObjectURL(blob);
    $('stResult').hidden = false;
    const isMp4 = /mp4/.test(blob.type);
    $('stStatus').textContent = `Done: ${fmtMB(blob.size / 1e6)} ${isMp4 ? 'MP4' : 'WebM'} video.` +
      (isMp4 ? '' : ' This browser made a WebM file, which plays in most browsers but not on every iPhone. For an MP4, use Chrome, Edge or Safari.');
    $('stResult').scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    showError(e);
    $('stStatus').textContent = '';
  } finally {
    stAbort = null;
    bar.hidden = true;
    $('stExport').disabled = false;
  }
}

async function shareResult() {
  if (!stResultBlob) return;
  const p = st.projectId ? await store.get('projects', st.projectId) : null;
  const base = token($('stTitle').value || (p ? projectLabel(p) : 'Ensemble'));
  const ext = /mp4/.test(stResultBlob.type) ? 'mp4' : 'webm';
  await shareFile(new File([stResultBlob], `${base}.${ext}`, { type: stResultBlob.type }), { title: base });
}

async function alignStitch() {
  const withAudio = st.clips.slice(0, 4).filter((c) => c.audio);
  if (withAudio.length < 2) return toast('Line up by sound needs at least two clips with sound.');
  const ref = withAudio.find((c) => c.hasOffset) || withAudio[0];
  const targets = withAudio.filter((c) => c !== ref && !c.hasOffset);
  if (!targets.length) {
    $('stAlignNote').textContent = 'All clips already carry their timing. Use the nudge buttons if one sounds off.';
    return;
  }
  $('stAlignNote').textContent = 'Listening…';
  await new Promise((r) => setTimeout(r, 30));
  const sr = ref.audio.sampleRate;
  const cut = (b) => b.getChannelData(0).subarray(0, Math.min(b.length, 60 * sr));
  const weak = [];
  for (const c of targets) {
    const r = alignBySound(cut(ref.audio), cut(c.audio), sr, 4);
    c.baseOffset = offsetOf(ref) + r.lagSec;
    c.nudge = 0;
    if (r.strength < 0.2) weak.push(labelOf(c));
  }
  $('stAlignNote').textContent = weak.length
    ? `Done, but not sure about ${weak.join(', ')}. Preview and nudge if needed.`
    : 'Done. Preview to check, and nudge if anything sounds off.';
  resetRange();
  renderStitch();
}

async function cleanup() {
  const p = st.projectId ? await store.get('projects', st.projectId) : null;
  const msg = p
    ? `Delete all clips and guides of "${projectLabel(p)}" from this device? The finished video is not deleted if you saved or shared it.`
    : 'Remove these clips from the stitcher?';
  if (!confirm(msg)) return;
  if (p) await store.deleteProjectMedia(p.id);
  for (const c of st.clips) { c.video?.remove(); }
  st.clips = [];
  $('stResult').hidden = true;
  renderStitch();
  toast(p ? 'Clips and guides deleted from this device.' : 'Clips removed.');
}

// ---- Home ----------------------------------------------------------------------------------------
async function renderHome() {
  const projects = (await store.all('projects')).sort((a, b) => b.created - a.created);
  $('projectsBox').hidden = !projects.length;
  const ul = $('projectList');
  ul.replaceChildren(...projects.map((p) => el('li', {},
    el('button', { type: 'button', class: 'linklike', text: projectLabel(p), onclick: () => openProject(p) }),
    el('span', { class: 'note', text: ` ${p.mode === 'solo' ? 'solo' : p.mode === 'group' ? 'one device' : 'performers send clips'}` }))));
}

// ---- Wiring ----------------------------------------------------------------------------------------
function wire() {
  $('homeBtn').onclick = () => { stopAllPlayback(); closeCamera(); backStack = []; renderHome(); show('home', { push: false }); history.replaceState(null, '', location.pathname); };
  $('helpBtn').onclick = () => show('help');
  $('helpBack').onclick = () => back();
  $('goSetup').onclick = () => openProject(newProject());
  $('goPerform').onclick = () => $('guideFile').click();
  $('guideFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) openGuideFile(f); };
  $('goStitch').onclick = () => openStitcher('');
  $('goCalibrate').onclick = (e) => { e.preventDefault(); show('calibrate'); };
  $('goHelpFiles').onclick = (e) => { e.preventDefault(); show('help'); };
  $('footPrivacy').onclick = (e) => { e.preventDefault(); show('help'); $('privacy').scrollIntoView(); };
  for (const a of document.querySelectorAll('.showConsent')) a.onclick = (e) => { e.preventDefault(); show('help'); $('privacy').scrollIntoView(); };

  // Setup
  $('pSong').replaceChildren(...SONGS.map((s) => el('option', { value: s.id, text: s.title })));
  const onSetup = () => { readSetup(); scheduleSave(); renderSetup(); };
  for (const id of ['pName', 'pTitle', 'pHonoree', 'pBpm']) $(id).addEventListener('input', () => { readSetup(); scheduleSave(); });
  for (const id of ['pSong', 'pVoices', 'pVoicesCustom', 'pBpm']) $(id).addEventListener('change', onSetup);
  for (const r of document.querySelectorAll('input[name=pMode], input[name=pSource], input[name=pCue], input[name=pQuality]')) r.addEventListener('change', onSetup);
  $('toStitch').onclick = async () => { readSetup(); await store.put('projects', project); openStitcher(project.id); };
  $('deleteProject').onclick = async () => {
    if (!confirm(`Delete "${projectLabel(project)}" and all its clips and guides from this device?`)) return;
    await store.deleteProjectMedia(project.id);
    await store.del('projects', project.id);
    project = null;
    $('homeBtn').click();
  };

  // Guide recorder
  $('grRecord').onclick = startGuideRecording;
  $('grStop').onclick = () => grStopper?.();
  $('grPlay').onclick = (e) => togglePlayBlob(e.target, gr.blob);
  $('grSave').onclick = saveGuide;
  $('grRedo').onclick = () => { $('grResult').hidden = true; $('grStatus').textContent = ''; };
  $('grBack').onclick = () => { stopAllPlayback(); back('setup'); renderSetup(); };

  // Perform
  $('pfTest').onclick = async (e) => {
    await unlockAudio();
    const sr = audioCtx().sampleRate;
    const ev = [60, 64, 67, 72].map((m, i) => ({ type: 'note', t: i * 0.25, dur: 0.3, freq: 440 * Math.pow(2, (m - 69) / 12), gain: 1 }));
    stopAllPlayback();
    playButton(e.target, [{ buffer: toBuffer(render(ev, 1.6, sr), sr) }]);
    toast('Hear it only in your earbuds? Good. If it came from the phone speaker, connect your earbuds first.', 6000);
  };
  $('pfCal').onclick = () => show('calibrate');
  $('pfListen').onclick = listen;
  $('pfCamera').onclick = openCam;
  $('pfRecord').onclick = recordOne;
  $('pfStop').onclick = () => recAbort?.abort();
  $('pfCloseCam').onclick = closeCamera;
  $('pfDeleteTakes').onclick = deleteMyTakes;
  $('pfBack').onclick = () => { stopAllPlayback(); closeCamera(); back(); };
  $('pfFeedback').href = FEEDBACK_URL;
  $('pfName').addEventListener('change', () => localStorage.setItem('eoy.name', $('pfName').value.trim()));

  // Calibrate
  $('calStart').onclick = startCalibration;
  $('calPad').addEventListener('pointerdown', calTap);
  $('calSave').onclick = async () => { await saveCalibration(cal.result); cal = null; $('calSave').hidden = true; toast('Timing saved on this device.'); updateLatencyNote(); };
  $('calReset').onclick = async () => { await clearCalibration(); toast('Back to automatic timing.'); updateLatencyNote(); };
  $('calBack').onclick = () => { cal?.player.stop(); cal = null; back(); };

  // Stitch
  $('stProject').onchange = (e) => loadStitchProject(e.target.value);
  $('stAdd').onclick = () => $('stFiles').click();
  $('stFiles').onchange = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    $('stStatus').textContent = 'Opening clips…';
    for (const f of files) await addStitchClip({ blob: f, name: f.name });
    $('stStatus').textContent = '';
    if (st.clips.length > 4) toast('Only the first four clips are used. Remove one to swap in another.');
    resetRange();
    renderStitch();
  };
  $('stAlign').onclick = alignStitch;
  $('stLabels').onchange = drawStill;
  $('stBoost').onchange = updateBoostNote;
  $('stStart').addEventListener('change', updateBoostNote);
  $('stEnd').addEventListener('change', updateBoostNote);
  $('stPreview').onclick = previewStitch;
  $('stExport').onclick = exportStitch;
  $('stShare').onclick = shareResult;
  $('stFeedback').href = FEEDBACK_URL;
  $('stCleanup').onclick = cleanup;
  $('stBack').onclick = () => { stopStitchPlayback(); back(); };

  // Text that appears in two places.
  $('consentText').innerHTML = CONSENT_HTML;
  $('consentCopy').innerHTML = CONSENT_HTML;
  $('consentPrivacy').textContent = PRIVACY_TEXT;
  $('privacyText').textContent = PRIVACY_TEXT;

  window.addEventListener('hashchange', route);
}

function route() {
  const info = decodeLink(location.hash);
  if (info) openLink(info);
}

const videosBox = el('div', { id: 'stVideos', class: 'offscreen', 'aria-hidden': 'true' });
document.body.append(videosBox);
wire();
renderHome();
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// For automated tests.
window.ensembleOfYou = { store, session: () => session, project: () => project, st: () => st, openLink, openStitcher, addStitchClip, renderStitch, resetRange };
