// Automated browser checks with a fake camera and microphone (Chromium's test devices).
// They cover everything that doesn't need a real phone, real earbuds or ears.
//
//   node tests/browser-acceptance.mjs
//
// Needs: patchright (or playwright) importable, its Chromium, and ffmpeg on the PATH (to make test
// clips). Writes scratch files to tests/out/ (git-ignored).

import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { join, extname, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tests', 'out');

function loadChromium() {
  const roots = [process.cwd() + '/'];
  try { roots.unshift(JSON.parse(readFileSync(join(homedir(), '.codegpt', 'runtime.json'), 'utf8')).modulesRoot); } catch { /* none */ }
  for (const r of roots) {
    for (const name of ['patchright', 'playwright']) {
      try { return createRequire(r)(name).chromium; } catch { /* next */ }
    }
  }
  throw new Error('Install playwright (npm i -D playwright) to run these checks.');
}

// The full Chromium build (not the headless shell), which the fake media devices need.
function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), 'Library', 'Caches', 'ms-playwright');
  if (existsSync(cache)) {
    for (const d of readdirSync(cache).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      const p = join(cache, d, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
      if (existsSync(p)) return p;
    }
  }
  const sys = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  return existsSync(sys) ? sys : undefined;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.wav': 'audio/wav' };
function serve() {
  const srv = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

// A "performer": irregular tone bursts, so recordings have something to line up on.
function writeFakeMic(path) {
  const sr = 48000, secs = 40;
  const pcm = new Int16Array(sr * secs);
  let t = 0.3, k = 0;
  while (t < secs - 1) {
    const f = 220 * Math.pow(2, (k * 5 % 12) / 12);
    const len = 0.18 + ((k * 7) % 5) * 0.06;
    for (let i = 0; i < len * sr; i++) pcm[Math.round(t * sr) + i] = 9000 * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / (sr * 0.2));
    t += 0.35 + ((k * 3) % 4) * 0.17;
    k++;
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] += Math.round((Math.random() - 0.5) * 200);
  const buf = Buffer.alloc(44 + pcm.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + pcm.length * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(pcm.length * 2, 40);
  Buffer.from(pcm.buffer).copy(buf, 44);
  return writeFile(path, buf);
}

// Clips "recorded outside the app": same performance, the second starting 0.4 s later.
function makeOutsideClips() {
  const onsets = [0.6, 1.3, 1.6, 2.5, 2.8, 3.9, 4.3, 5.0];
  const clip = (name, shift, freq) => {
    const expr = onsets.map((o) => `between(t,${o + shift},${o + shift + 0.2})`).join('+');
    const out = join(OUT, name);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=480x640:rate=24:duration=7',
      '-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*${freq}*t)*(${expr})':s=48000:d=7`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out]);
    return out;
  };
  return [clip('IMG_0001.mp4', 0, 330), clip('IMG_0002.mp4', 0.4, 247)];
}

let callN = 0;
async function main(page, body) {
  const id = `r${++callN}`;
  await page.addScriptTag({ content: `(async () => { let v; try { v = await (async () => { ${body} })(); } catch (e) { v = { __err: String(e && e.stack || e) }; } document.documentElement.setAttribute('data-${id}', JSON.stringify(v ?? null)); })();` });
  await page.waitForFunction((a) => document.documentElement.hasAttribute(a), `data-${id}`, { timeout: 120000 });
  const v = JSON.parse(await page.evaluate((a) => document.documentElement.getAttribute(a), `data-${id}`));
  if (v && v.__err) throw new Error(v.__err);
  return v;
}

const results = {};
const check = (name, ok, detail = '') => {
  results[name] = ok ? 'pass' : `FAIL ${detail}`;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
};

async function run() {
  await mkdir(OUT, { recursive: true });
  const micPath = join(OUT, 'fake-mic.wav');
  await writeFakeMic(micPath);
  const outside = makeOutsideClips();
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const chromium = loadChromium();
  const browser = await chromium.launch({
    headless: true,
    executablePath: chromePath(),
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${micPath}`,
      '--autoplay-policy=no-user-gesture-required', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1200, height: 900 } });
  await ctx.grantPermissions(['camera', 'microphone', 'clipboard-read', 'clipboard-write'], { origin: base.slice(0, -1) });
  // Capture what the app would hand to the system share panel.
  await ctx.addInitScript(() => {
    navigator.share = async (d) => {
      document.documentElement.setAttribute('data-shared', JSON.stringify({ text: d.text, url: d.url, files: (d.files || []).map((f) => ({ name: f.name, size: f.size, type: f.type })) }));
    };
    navigator.canShare = () => true;
  });
  const page = await ctx.newPage();
  const shared = async () => JSON.parse((await page.evaluate(() => document.documentElement.getAttribute('data-shared'))) || 'null');
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());

  try {
    // ---- Home: copyright notice, no errors.
    await page.goto(base);
    await page.waitForSelector('#goSetup');
    const foot = await page.locator('footer').innerText();
    const links = await page.locator('footer a').evaluateAll((as) => as.map((a) => a.href));
    check('9. copyright notice with MIT and CC BY 4.0 links on the main screen',
      /© 2026 Michael A\. Heroux\. Code under MIT, content under CC BY 4\.0\./.test(foot) &&
      links.includes('https://opensource.org/license/mit') && links.includes('https://creativecommons.org/licenses/by/4.0/'), foot);

    // ---- Organizer setup, built-in song: links per part and a size estimate.
    await page.click('#goSetup');
    await page.fill('#pName', 'Happy Birthday');
    await page.selectOption('#pVoices', '4');
    await page.fill('#pHonoree', 'Maria');
    await page.waitForFunction(() => document.querySelectorAll('#partRows .part-row').length === 4);
    const parts = await page.locator('#partRows .part-name').allInnerTexts();
    const size = await page.locator('#sizeNote').innerText();
    check('setup: four built-in parts and a clip size estimate', parts.join() === 'Soprano,Alto,Tenor,Bass' && /about 0:\d\d long and about [\d.]+ (MB|KB)/.test(size), `${parts} | ${size}`);
    await page.locator('#partRows .part-row').nth(1).locator('input[type=text]').fill('Maria');
    await page.locator('#partRows .part-row').nth(1).getByRole('button', { name: 'Send link' }).click();
    await page.waitForTimeout(300);
    const sh = await shared();
    const link = sh?.url;
    check('setup: "Send link" shares a link for the part', /#g=[\w-]+$/.test(link || '') && /Alto/.test(sh.text), JSON.stringify(sh).slice(0, 160));

    // ---- Performer opens the Alto link.
    await page.goto(link);
    await page.waitForSelector('#perform:not([hidden])');
    const pf = { part: await page.locator('#pfPart').innerText(), name: await page.inputValue('#pfName') };
    check('4. the link opens the Alto part with the performer\'s name filled in', pf.part === 'Alto' && pf.name === 'Maria', JSON.stringify(pf));
    // Listen-only, twice.
    for (let i = 0; i < 2; i++) {
      await page.click('#pfListen');
      await page.waitForTimeout(3600);
      await page.click('#pfListen');
    }
    const lyricSeen = await page.locator('#pfLyrics').innerText();
    check('4. listen-only plays twice with lyrics on screen', /Hap|py|birth/.test(lyricSeen), lyricSeen);

    // Consent before the first take.
    await page.click('#pfCamera');
    const dlgOpen = await page.locator('#consentDialog').evaluate((d) => d.open);
    const dlgText = await page.locator('#consentDialog').innerText();
    check('9. consent statement and privacy notice show before the first recording',
      dlgOpen && /no server and keeps no copies/.test(dlgText) && /nothing for it to transfer or remove/.test(dlgText) && /Privacy/.test(dlgText), dlgText.slice(0, 80));
    await page.click('#consentOk');
    await page.waitForSelector('#pfRecord:not([hidden])');
    const settings = await main(page, `const t = document.getElementById('pfPreview').srcObject.getAudioTracks()[0].getSettings(); return { ec: t.echoCancellation, ns: t.noiseSuppression, agc: t.autoGainControl };`);
    check('mic processing is off (echo cancellation, noise suppression, auto gain)', settings.ec === false && settings.ns === false && settings.agc === false, JSON.stringify(settings));

    // Record one take (the whole guide plays, about 19 seconds).
    await page.click('#pfRecord');
    await page.waitForFunction(() => /\d/.test(document.getElementById('pfCount').textContent), null, { timeout: 5000 }).catch(() => {});
    const countSeen = await page.locator('#pfCount').innerText();
    await page.waitForSelector('#pfTakes li', { timeout: 60000 });
    const take = await main(page, `
      const s = window.ensembleOfYou.session();
      const clips = await window.ensembleOfYou.store.byProject('clips', s.projectId);
      const c = clips[clips.length - 1];
      return { name: c.fileName, offsetMs: c.offsetMs, method: c.method, size: c.blob.size, mime: c.mime, dur: c.durationSec };`);
    check('4. a take records, with the count-in shown', take.size > 10000 && /^[1-4]$/.test(countSeen), `${JSON.stringify(take)} count=${countSeen}`);
    check('clip file name encodes song, part, performer and offset', /^HappyBirthday_Alto_Maria_o\d{4}\.(mp4|webm)$/.test(take.name), take.name);
    check('alignment offset measured by matching the recording to the mic tap', take.method === 'matched' && take.offsetMs > 200 && take.offsetMs < 1500, `${take.method} ${take.offsetMs} ms`);
    const mbPerMin = take.size / 1e6 / (take.dur / 60);
    check('4. standard quality is about 3 MB a minute or less', mbPerMin < 3.6, `${mbPerMin.toFixed(2)} MB/min`);
    await page.getByRole('button', { name: '▶ Play with guide' }).first().click();
    await page.waitForTimeout(1500);
    const playing = await page.evaluate(() => { const v = document.getElementById('pfPlayback'); return !v.hidden && v.currentTime > 0.2; });
    check('4. a take plays back mixed with the guide', playing);
    await page.getByRole('button', { name: /Stop/ }).first().click();
    await page.getByRole('button', { name: 'Send this take' }).first().click();
    await page.waitForTimeout(300);
    const sentTake = await shared();
    check('4. "Send this take" shares one file with the encoded name', sentTake?.files?.length === 1 && sentTake.files[0].name === take.name, JSON.stringify(sentTake));
    check('8. a "Share feedback" button appears after sharing a take', await page.locator('#pfFeedback').isVisible() && (await page.getAttribute('#pfFeedback', 'href')) === 'https://areflectionofyou.github.io/ULab/feedback/?app=EnsembleOfYou');

    // ---- Custom guide: count-in baked in, size warnings.
    await page.goto(base);
    await page.click('#goSetup');
    await page.fill('#pName', 'Our Song');
    await page.check('input[name=pSource][value=custom]');
    await page.selectOption('#pVoicesCustom', '1');
    await page.fill('#pBpm', '120');
    await page.dispatchEvent('#pBpm', 'change');
    await page.getByRole('button', { name: 'Record guide' }).click();
    await page.click('#grRecord');
    await page.waitForTimeout(3500);
    await page.click('#grStop');
    await page.waitForSelector('#grResult:not([hidden])');
    await page.click('#grSave');
    await page.waitForSelector('#setup:not([hidden])');
    const g = await main(page, `
      const p = window.ensembleOfYou.project();
      const gs = await window.ensembleOfYou.store.byProject('guides', p.id);
      const ac = new OfflineAudioContext(1, 1, 22050);
      const buf = await ac.decodeAudioData(await gs[0].blob.arrayBuffer());
      const x = buf.getChannelData(0), sr = buf.sampleRate;
      // Project the guide's opening onto the expected count-in: about 1 if the clicks are there
      // at the right times (the fake microphone's own sound is unrelated and averages out).
      const { cueSamples } = await import('./src/synth.js');
      const cue = cueSamples('clicks', 120, sr).samples;
      let dot = 0, cc = 0, shifted = 0;
      for (let i = 0; i < cue.length; i++) { dot += x[i] * cue[i]; cc += cue[i] * cue[i]; shifted += x[i + 400] * cue[i]; }
      return { dur: buf.duration, match: dot / cc, offByAFewMs: shifted / cc, lead: gs[0].lead };`);
    check('3. an organizer-recorded guide starts with four clicks', g.match > 0.9 && g.match < 1.1 && Math.abs(g.offByAFewMs) < 0.3 && g.lead === 2 && g.dur > 2.5, JSON.stringify(g));
    const sizeText = await page.locator('#sizeNote').innerText();
    check('3. the size estimate shows for a recorded guide', /about 0:0\d long/.test(sizeText), sizeText);
    const warn = async (sec) => main(page, `
      const p = window.ensembleOfYou.project();
      const gs = await window.ensembleOfYou.store.byProject('guides', p.id);
      gs[0].durationSec = ${sec};
      await window.ensembleOfYou.store.put('guides', gs[0]);
      document.querySelector('input[name=pQuality][value=standard]').dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 300));
      const n = document.getElementById('sizeNote');
      return { cls: n.className, text: n.textContent };`);
    const w150 = await warn(150), w100 = await warn(100), w60 = await warn(60);
    check('3. a 2½-minute guide gets the firm warning, 100 s the gentle one, 1 minute none',
      /firm/.test(w150.cls) && /over 2 minutes/.test(w150.text) && /gentle/.test(w100.cls) && !/firm|gentle/.test(w60.cls), `${w150.cls} / ${w100.cls} / ${w60.cls}`);

    // ---- Solo mode: part 1, then part 2 hearing part 1, straight into the project.
    await page.goto(base);
    await page.click('#goSetup');
    await page.fill('#pName', 'Solo Test');
    await page.fill('#pTitle', 'Solo Test');
    await page.check('input[name=pMode][value=solo]');
    await page.selectOption('#pSong', 'happy-birthday');
    await page.selectOption('#pVoices', '2');
    await page.check('input[name=pQuality][value=high]');
    await page.waitForFunction(() => document.querySelectorAll('#partRows .part-row').length === 2);
    await page.locator('#partRows .part-row').nth(0).locator('input[type=text]').fill('Mike');
    for (let i = 0; i < 2; i++) {
      await page.locator('#partRows .part-row').nth(i).getByRole('button', { name: 'Record this part' }).click();
      await page.waitForSelector('#perform:not([hidden])');
      if (i === 1) {
        const mix = await page.evaluate(() => ({ visible: !document.getElementById('pfMixBox').hidden, on: document.getElementById('pfEarlier').checked }));
        check('7a. solo mode: part 2 offers the earlier part, on by default', mix.visible && mix.on, JSON.stringify(mix));
      }
      await page.click('#pfCamera');
      await page.waitForSelector('#pfRecord:not([hidden])');
      await page.click('#pfRecord');
      await page.waitForSelector('#pfTakes li', { timeout: 60000 });
      await page.getByRole('button', { name: 'Use this take' }).first().click();
      await page.waitForTimeout(300);
      await page.click('#pfBack');
      await page.waitForSelector('#setup:not([hidden])');
    }
    const solo = await main(page, `
      const p = window.ensembleOfYou.project();
      const cs = await window.ensembleOfYou.store.byProject('clips', p.id);
      return { n: cs.length, q: cs.map((c) => c.quality), parts: cs.map((c) => c.partIndex).sort(), names: cs.map((c) => c.fileName) };`);
    check('7/7a. on-device takes go straight into the project (High quality kept)', solo.n === 2 && solo.parts.join() === '0,1' && solo.q.every((q) => q === 'high'), JSON.stringify(solo));

    // ---- One-device group mode: consent is shown to each performer, even after it was accepted.
    await page.goto(base);
    await page.click('#goSetup');
    await page.fill('#pName', 'Group Test');
    await page.check('input[name=pMode][value=group]');
    await page.selectOption('#pVoices', '2');
    await page.waitForFunction(() => document.querySelectorAll('#partRows .part-row').length === 2);
    await page.locator('#partRows .part-row').nth(1).getByRole('button', { name: 'Record this part' }).click();
    await page.waitForSelector('#perform:not([hidden])');
    await page.click('#pfCamera');
    const groupDlg = await page.locator('#consentDialog').evaluate((d) => d.open);
    await page.click('#consentCancel');
    check('7/9. one-device group mode shows the consent statement to each performer', groupDlg);
    await page.goto(base + '#');
    await page.goto(base);
    const soloProject = await main(page, `return (await window.ensembleOfYou.store.all('projects')).find((p) => p.name === 'Solo Test').id;`);
    await main(page, `window.ensembleOfYou.openStitcher('${soloProject}'); return true;`);

    // ---- Stitch the solo project: roster, auto-align, export.
    await page.waitForFunction(() => document.querySelectorAll('#stClips .clip').length === 2, null, { timeout: 30000 });
    const roster = await page.locator('#stRoster').innerText();
    check('5. roster shows every part as present', /✓ Melody/.test(roster) && /✓ Harmony/.test(roster), roster);
    const timing = await page.locator('#stClips .clip .note').allInnerTexts();
    check('5. project clips line up automatically from their offsets', timing.every((t) => /Lined up automatically/.test(t)), timing.join(' | '));
    // Export a short stretch to keep the test quick.
    const range = await page.evaluate(() => [document.getElementById('stStart').value, document.getElementById('stEnd').value]);
    check('stitcher: default range starts just before the music', Math.abs(Number(range[0]) - (4 * 0.6 - 0.5)) < 0.05 && Number(range[1]) > 15, range.join('–'));
    await page.fill('#stEnd', String(Number(range[0]) + 3));
    await page.uncheck('#stAudible');
    await page.click('#stExport');
    await page.waitForSelector('#stResult:not([hidden])', { timeout: 60000 });
    const out = await main(page, `
      const v = document.getElementById('stVideo');
      await new Promise((r) => { if (v.readyState >= 1) r(); else v.onloadedmetadata = r; });
      const res = await fetch(v.src); const b = await res.blob();
      return { type: b.type, size: b.size, w: v.videoWidth, h: v.videoHeight, status: document.getElementById('stStatus').textContent };`);
    check('5/6. exports an MP4 (H.264/AAC) with title card and grid', out.type === 'video/mp4' && out.size > 20000 && out.w === 1280 && out.h === 720, JSON.stringify(out));
    await page.screenshot({ path: join(OUT, 'stitch.png'), fullPage: false });

    // ---- Cleanup removes the project's clips, even after a reload.
    await page.click('#stCleanup');
    await page.waitForTimeout(500);
    const projId = await main(page, 'return window.ensembleOfYou.st().projectId;');
    await page.reload();
    await page.waitForSelector('#goSetup');
    const left = await main(page, `return (await window.ensembleOfYou.store.byProject('clips', '${projId}')).length;`);
    check('8. after cleanup and a reload, the project\'s clips are gone', left === 0, `${left} left`);

    // ---- Stitch-only: outside clips, nudge, line up by sound.
    await page.click('#goStitch');
    await page.setInputFiles('#stFiles', outside);
    await page.waitForFunction(() => document.querySelectorAll('#stClips .clip').length === 2, null, { timeout: 30000 });
    const t0 = await page.locator('#stClips .clip .note').allInnerTexts();
    check('7b. clips without an offset are flagged for nudging', t0.every((t) => /No timing/.test(t)), t0.join(' | '));
    await page.locator('#stClips .clip').nth(1).getByRole('button', { name: '+0.1 s' }).click();
    const nudged = await main(page, 'return window.ensembleOfYou.st().clips[1].nudge;');
    check('7b. the nudge buttons move a clip', Math.abs(nudged - 0.1) < 1e-9, String(nudged));
    await page.click('#stAlign');
    await page.waitForFunction(() => /Done/.test(document.getElementById('stAlignNote').textContent), null, { timeout: 30000 });
    const lag = await main(page, 'const c = window.ensembleOfYou.st().clips; return c[1].baseOffset + c[1].nudge - (c[0].baseOffset + c[0].nudge);');
    check('7b. "Line up by sound" finds the 0.4 s shift', Math.abs(lag - 0.4) <= 0.02, `${lag.toFixed(3)} s`);
    await page.fill('#stStart', '0.5');
    await page.fill('#stEnd', '2.5');
    await page.fill('#stTitle', '');
    await page.click('#stExport');
    await page.waitForSelector('#stResult:not([hidden])', { timeout: 60000 });
    check('7b. stitch-only export works', true);

    // ---- Spoken word: the chime cue.
    const chimeLink = (await main(page, `return (await import('./src/names.js')).encodeLink({ songId: 'row-row-row', voices: 1, partIndex: 0, project: 'Poem', performer: 'Ann', cue: 'chime' });`));
    await page.goto(base + chimeLink);
    await page.waitForSelector('#perform:not([hidden])');
    const chime = await main(page, `
      const { guideEvents } = await import('./src/synth.js');
      const { songById } = await import('./src/songs.js');
      const s = window.ensembleOfYou.session();
      return guideEvents(songById(s.songId), s.voices, s.partIndex, { cue: s.cue }).events.filter((e) => e.type !== 'note').map((e) => e.type);`);
    check('7c. a chime-cue link plays one chime instead of four clicks', chime.join() === 'chime', chime.join());

    check('no errors in the page console', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    results.error = String(e.stack || e).slice(0, 600);
    console.log('ERROR', results.error);
    await page.screenshot({ path: join(OUT, 'error.png') }).catch(() => {});
  } finally {
    await browser.close();
    srv.close();
  }
  const failed = Object.entries(results).filter(([, v]) => v !== 'pass');
  console.log(`\n${Object.keys(results).length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length ? 1 : 0);
}

run();
