# Ensemble of You

A small web app for making a multi-part ensemble video together. Each performer hears a guide
track in their earbuds while their phone records their face and voice (or instrument). Only the
performer is recorded, not the guide. An organizer gathers everyone's clips and stitches them into
one grid video. It all happens on people's own devices; nothing is uploaded.

It works for singing, for instruments (a family string group, say), and for spoken word, such as a
poem read by several people. One person can also record every part themselves.

Live site: https://areflectionofyou.github.io/EnsembleOfYou/

## The three steps

1. **Organizer setup** (*Start a project*)
   - Pick a built-in song and how many parts (1 to 4), or record your own guide for each part.
   - Name the project and type each performer's name.
   - Choose how people record:
     - each on their own phone,
     - taking turns on one device,
     - or "just me, every part" (solo).
   - Choose the starting cue: four clicks, or one soft chime for spoken word and free tempo.
   - Choose the audio quality: Standard or High quality.
   - The page estimates each clip's size. It gently warns from about 90 seconds, and firmly past
     2 minutes.
   - In the "own phones" mode, send each performer their part:
     - a **link** for a built-in song, or
     - a **guide file** (WAV) for a recorded guide.
2. **Performers record** (*Record my part*)
   - Open the link, or open the guide file with *Record my part*.
   - Agree to the consent statement: once per device, or every time in one-device group mode.
   - Put earbuds in and play a test sound. Calibrate the timing if you use Bluetooth.
   - Listen as often as you like. Then record takes: there's a count-in, the part name on screen,
     and lyrics that follow along for built-in songs.
   - Play a take back mixed with the guide. Then send the one you like through the share panel.
   - In the one-device and solo modes, takes go straight into the project.
   - In solo mode you can hear the parts you have already recorded while you record the next one,
     with separate volumes for the guide and the earlier parts.
3. **Organizer stitches** (*Stitch the video*)
   - Add the clips (several at once), or pick a project on this device.
   - The roster shows which parts are in and which are missing.
   - Clips line up automatically from the timing in their file names. Clips made outside the app
     can be lined up by sound, or nudged by hand.
   - Set each clip's volume, add an optional title card, preview, and make one video.
     "Boost quiet sound" (on by default) raises quiet phone recordings to a comfortable level, with a limiter so it never distorts:
     - a grid of 1, 2, 3 or 2×2 clips,
     - exported as an MP4 (H.264/AAC) in Chrome, Edge and Safari, or WebM in Firefox.
   - Share or save the video. Then tap **Clean up** to delete the project's clips and guides from
     the device.

Stitching runs in real time (a one-minute song takes about a minute) and is much faster on a laptop
than on a phone. Keep the tab open and in front while it works.

### Clip file names

A clip carries its identity in its file name, for example `HappyBirthday_Alto_Maria_o0142.mp4`:
project, part, performer, and the alignment offset in milliseconds (where the guide's first click
falls in the recording, as the performer heard it). Names use only letters, digits, dashes and
underscores. Clips should not be renamed.

### How the timing works

- The guide plays through Web Audio while the camera and microphone record through `MediaRecorder`,
  so the guide never reaches the recording.
- The app taps the microphone through an AudioWorklet, so it knows to the sample when each piece of
  sound arrived.
- After a take, it matches the recording's sound against that tap to find exactly where the
  recording started. It then subtracts the output latency (measured by calibration, or reported by
  the browser) to get the offset.
- If the match is unclear, it falls back to the recorder's start time.
- Mic processing (echo cancellation, noise suppression, auto gain) is turned off, because it
  damages sung and played tone.

### Receiving files on iPhone

A web app can't receive files straight from Messages or AirDrop on iPhone. People save the file to
Files (not Photos: Photos renames videos, losing the timing in the name), then open it in the app with *Record my part* (a guide) or *Add video files…* (a
clip). The Help screen explains this step by step.

## Privacy design

- No server, no accounts, no analytics. The site is static files on GitHub Pages.
- Takes, guides and projects live in the browser's own storage (IndexedDB) on the device that made
  them. They move between people only when someone sends a file through the system share panel.
- Built-in song links put the song, part, project and names after the `#`, which browsers never send
  to the web server.
- The consent statement and privacy notice appear before the first recording, and anytime from
  *Help*. The service never holds recordings, so there is nothing for it to transfer or remove when
  it ends.
- *Clean up* (stitcher) and *Delete my takes* (performer) delete the clips from the device.

## Built-in songs, and the public-domain rule

| Song | Parts |
|---|---|
| Happy Birthday | 1–4 (with the honoree's name) |
| Amazing Grace | 1–4 |
| Silent Night | 1–4 |
| Auld Lang Syne | 1–4 |
| Row, Row, Row Your Boat | a round for 1–4 |

All are clearly in the public domain. The arrangements were written note by note for this app. The
guide is a plain synthesized tone, made in the browser from note data, so no recordings ship with
the app.

### Adding a song

1. Make sure it is **clearly** in the public domain, words and music. If there is any doubt, leave
   it out. Most "Happy Anniversary" songs, for example, are still under copyright.
2. Add an entry to `library/PROVENANCE.md`: composer, lyricist, dates, and why it is public domain.
   The `id:` line must match the song's `id`.
3. Write the arrangement yourself in `src/songs.js`. Don't copy one from a hymnal or songbook. The
   note format is described at the top of that file.
4. Run the tests. They check that every part has the same length, that every melody note has a
   syllable, and that every song has a provenance entry.

Organizer-recorded guides can be any piece. The app reminds organizers that recording and sharing a
copyrighted song on video may need permission, and that public-domain songs are the safe choice.

## Developing

No build step: plain ES modules, HTML and CSS.

- Run locally: `python3 -m http.server` in this folder, then open http://localhost:8000/. Camera
  access needs `localhost` or HTTPS.
- Engine tests (songs, synthesis, file names, links, alignment): `node --test tests/`
- Browser checks, with a fake camera and microphone: `node tests/browser-acceptance.mjs`
  - These need Playwright or patchright with its Chromium, and `ffmpeg`.
  - They record real takes, export real videos, and check alignment, consent, cleanup and the rest.
  - Scratch files go to `tests/out/`.

The feedback link (`FEEDBACK_URL` in `src/app.js`) points to U Lab:
`https://areflectionofyou.github.io/ULab/feedback/?app=EnsembleOfYou`.

## Deploying

The site is served by GitHub Pages from the `main` branch, root folder. To deploy a change in GitHub
Desktop:

1. Choose the `EnsembleOfYou` repository, switch to your branch, and commit your changes.
2. Click *Push origin*, then *Create Pull Request*, and merge it on github.com.
3. Back in GitHub Desktop, switch to `main` and click *Fetch origin*, then *Pull origin*.

Pages rebuilds within a minute or two. To set Pages up on a new copy: on github.com, open
*Settings → Pages*, choose *Deploy from a branch*, then `main` and `/ (root)`.

## License

- Code: MIT (`LICENSE`).
- Content: CC BY 4.0 (`LICENSE-CONTENT`). This covers the song arrangements, the text and the
  icon.
- The songs themselves are public domain.

© 2026 Michael A. Heroux.
