# Work Package: Ensemble of You, phase one (guide-track multi-part recording app)

**Owner:** Michael A. Heroux
**Date:** December 13, 2026
**Target:** `AReflectionOfYou/EnsembleOfYou` at `~/GitHub/AReflectionOfYou/EnsembleOfYou` (new repo)

## Goal

Build a simple web app that lets a group make a multi-part ensemble video. Each singer hears a guide track in their earbuds while their phone records their face and voice. Only the singer goes into the recording, not the guide. An organizer collects everyone's clips and stitches them into one grid video, all on their own devices. Nothing is stored on a server.

## Background

Mike records multi-part harmony videos of himself. He plays a simple melody voice memo through an earbud from one device while recording on a second device, then stitches the parts into one video. That works because every part follows the same guide, so tempo, timing and pitch line up. He recently made two birthday chorus videos for his daughters this way, with Claude doing the stitching, and liked how easy it was.

He wants to do this with other people, so this app handles one guide and one recording on the same phone. Apps like Acapella (PicPlayPost) and BandLab already do this. This app is Mike's own simple, private version for the A Reflection of You collection. It must use its own name and design, and must not copy Acapella's look or branding.

The app launches in **U Lab**, the A Reflection of You space where early participants help shape new apps (spec: `AReflectionOfYou/ULab/docs/specs/2026-12-13-u-lab.md`). Participants there give feedback on its design.

The main use is singers recording alone on their own phones. The second use is a group in one room taking turns on one device. Both use the same recording flow.

**Not just singing.** Singing is where it started, but the app works for any coordinated performance: voices, instruments (for example a family string group playing violin parts), or spoken word like a poem recited by several people. A guide track is just audio to follow, and the recorder and stitcher don't care what's being performed. A third use: **one performer recording every part herself**, the way Mike does now with his voice. For example, Mike's daughter-in-law, a professional violinist, could record each part of a piece on her own phone, and the app stitches them together for her.

## Decisions already made

- **Three-part workflow:** (1) organizer setup, (2) singers record, (3) organizer stitches. Both the singer's side and the organizer's side live in this one app.
- **Web app (PWA), static hosting on GitHub Pages, no backend.** The guide plays through Web Audio, and the camera and mic record through `getUserMedia` + `MediaRecorder`, so only the mic signal is recorded. Rejected: a native app (too heavy for phase one) and the phone's Camera app (it stops other audio when it starts recording).
- **No server storage of personal content.** Clips and guides stay on devices: in browser storage (IndexedDB/OPFS) while someone is working, and as files they share. They move between people only through the system share panel (text, AirDrop, email and so on), the same way as Mike's other games. Rejected: uploading to a shared bucket, because of personal data.
- **Receiving files on iPhone:** a web app can't receive files straight from the share panel on iOS. So people save a received guide or clip to Files or Photos, then open it with a file picker in the app. Design this in from the start, with clear instructions on screen.
- **Guide track sources:**
  - *Built-in library:* songs that are clearly in the public domain, with one to four voices. The organizer picks how many voices. The arrangements are original, written note by note for this app (never copied from a copyrighted hymnal or songbook). The guide audio is generated in the browser from note data with a simple, clear tone, so no audio recordings are needed. Organizers share a built-in guide as a **link** (song + part + project info in the URL).
  - *Organizer-recorded:* the organizer records their own guide in the app, privately on their own device, one per part if they want several parts. They share it as a file. Built-in instructions ask the organizer to open with a short sung cue on the starting pitch ("da da da da"), so singers know their note.
- **Legal bar for the library:** no gray areas. Every song needs a provenance note in the repo (composer, lyricist, dates, and why it's public domain). Happy Birthday is fine: the melody is "Good Morning to All" (1893), and a 2016 US settlement ended the copyright claim on the lyrics. Most "Happy Anniversary" songs are still under copyright and are excluded. Leave out any song whose public-domain status is uncertain.
- **Count-in:** every guide starts with a count-in of four clicks at the song's tempo. The app adds the count-in automatically to organizer-recorded guides too.
- **Alignment:** the app records the exact offset between guide start and recording start (adjusted for output latency) and saves it with the clip. The stitcher uses this offset to line up clips automatically. The count-in and sung cue are backups.
- **Headphones:** before recording, the app asks the singer to put headphones on and offers a quick check. Wired earbuds are recommended. Bluetooth adds delay, so there is a simple latency calibration (for example, tapping along to clicks), and the app saves the measured value per device and applies it to the offset.
- **Recording settings for singing:** turn off echo cancellation, noise suppression and auto gain on the mic if the browser allows it, because they damage sung tone.
- **Singer screen:** part name shown clearly; lyrics on screen, advancing with the music for built-in songs; a **listen-only** mode to play the guide as often as they like without recording; unlimited retakes; play back a take mixed with the guide before choosing it; share the chosen take.
- **Clip identity:** each clip carries song, part name, singer name and the alignment offset, encoded in the file name (for example `HappyBirthday_Alto_Maria_o0142.mp4`). It travels as a single file through the share panel. The file name must use only letters, digits, dashes and underscores.
- **File size and length:** fixed recording quality tuned for sending by text: about 480p video at a modest bitrate, with audio at higher priority (around 128 kbps), aiming for roughly 3 MB per minute. Clip length follows the guide length. During setup, the organizer sees an estimated clip size for their guide, a gentle warning from about 90 seconds, and a firmer warning past about 2 minutes. Plain SMS may reject large files, so recommend iMessage, AirDrop, email or a messaging app.
- **General wording:** the interface says "parts" and "performers", not "voices" and "singers", everywhere except inside a built-in song's own part names (e.g. "Alto"). This spec still says "singer" in places for readability. It means any performer.
- **Solo multi-part mode:** one person records all the parts on one device. Each new part is recorded against the guide, **optionally mixed with the parts she's already recorded** (on by default, with separate volume for guide and earlier parts), so she can tune and blend as she goes. Takes go straight into the stitch project, with no sharing step. This is the same mechanism as one-device group mode, with one performer name.
- **Audio quality setting:** "Standard" (the text-friendly default above) and "High quality" (about 256 kbps audio or higher, with all mic processing off). Instruments, and solo projects whose clips never leave the device, will usually want High quality. The size estimate updates with the setting, and the app warns that High-quality clips may be too big for texting, so AirDrop, email or a shared folder work better.
- **Starting cue for spoken word:** the four-click count-in can be swapped for a softer single cue (one tone or chime) for recitation or free-tempo pieces. The alignment offset works the same either way.
- **Stitch-only use:** an organizer can skip setup entirely. They gather clips any way they like (recorded with this app or not, with any guide or none) and use just the stitcher. Clips without an alignment offset in the file name get a simple manual nudge control, plus an optional "line up by sound" auto-align that matches the opening cue or the audio itself, if that's practical.
- **One-device group mode:** same recording flow. Each singer enters their name before their take. If the organizer's device is the recording device, takes go straight into the stitch project without sharing.
- **Stitcher (organizer side):** import clips with a multi-file picker; check them against the expected parts (who's in, who's missing); auto-align; separate volume for each voice; grid layout for 1 to 4 voices (2×2 for four); optional title card (e.g. "Happy Birthday, Maria"); preview; export one MP4 (H.264/AAC) for wide compatibility. It must accept iPhone (MP4/H.264) and Android (WebM or MP4) clips. Using ffmpeg.wasm is fine. Tell organizers that stitching is much faster on a laptop than on a phone.
- **Cleanup:** after export, one clear button deletes the project's clips and guides from the device.
- **Standing policies in CLAUDE.md apply.** This app collects people's video and voices, so the **consent statement and privacy notice are required (policy 4)** on the recording screen before the first take. Phase one has no service storage, so word them for that. They should say that recordings stay on the singer's device until the singer chooses to send them to the organizer, that the organizer controls the finished video, and that the app keeps no copies on any server. The consent statement still has to cover the end-of-service-term rule: since nothing is held by the service, there is nothing to transfer or remove. Say so plainly. This is a new personal-media app: **add `AReflectionOfYou/EnsembleOfYou` to the personal-media repo list** in `maherou/claude-skills` (`claude-config/personal-media-repos.txt` and the work-package skill's `references/scope.md`).
- **Songs in the finished videos:** the app only offers public-domain built-in songs. The organizer-guide instructions include a short note that recording and sharing copyrighted songs on video may need permission, and that public-domain songs are the safe choice.

## Deliverables

1. New repo `AReflectionOfYou/EnsembleOfYou`: static PWA deployable to GitHub Pages, with `LICENSE` (MIT), `LICENSE-CONTENT` (CC BY 4.0), the copyright notice on the main screen, and a README.
2. **Organizer setup:** choose a built-in song and number of voices (1–4), or record a custom guide for each part; name the project; assign parts to singer names; share each part as a link (built-in) or file (custom); size estimate and length warnings; guide-recording instructions (starting-pitch cue, copyright note).
3. **Built-in library:** a note-data format and in-browser synthesizer; Happy Birthday plus two or three other clearly public-domain songs (hymns, carols or folk songs), each arranged for 1, 2, 3 and 4 voices, with lyrics timing and a provenance note in `library/PROVENANCE.md`.
4. **Singer recording:** open a guide from a link or file; consent and privacy screen; headphone check and latency calibration; listen-only mode; count-in, lyrics and part label; recording; retakes; mixed playback; share the chosen take with the encoded file name.
5. **One-device group mode** and **solo multi-part mode** (hear guide plus earlier parts while recording the next one), as described above.
5a. Audio quality setting (Standard / High quality), the spoken-word starting-cue option, and stitch-only use, including manual nudge for clips without an offset.
6. **Stitcher:** import, roster check, auto-align, per-voice volume, grid layouts for 1–4 voices, title card, preview, MP4 export, then a share/save button and cleanup.
7. On-screen help for iPhone users on saving received files to Files and opening them in the app.
8. A small "Share feedback" button after exporting a video and after sharing a take, linking to `https://areflectionofyou.github.io/ULab/feedback/?app=EnsembleOfYou`. Keep the app name in one constant or config value.
9. README: what the app does, the three-part flow, privacy design, the public-domain rule for adding songs, and how to deploy.

## Acceptance tests

1. On an iPhone with wired earbuds, open a Happy Birthday alto link, play listen-only twice, record a take, and play it back: the singer's voice is clear and the guide can't be heard in the recording. (Deliverable 4)
2. Repeat on an Android phone (David's Samsung is a good test). (Deliverable 4)
3. As organizer, record a custom guide: it starts with four clicks, the size estimate shows, and a 2½-minute guide triggers the firm warning. (Deliverable 2)
4. Send a one-minute take by iMessage and AirDrop: the file is about 3 MB or less and arrives intact. (Deliverables 4, 7)
5. Four singers (two iPhone, two Android) each record a part of a four-voice built-in song and send their takes. On a laptop, the organizer imports all four, the roster shows all parts, the voices line up by ear without manual nudging, and the exported MP4 plays on an iPhone and a Mac with a 2×2 grid and title card. (Deliverables 3, 6)
6. Do the same with one Bluetooth singer after calibration: their part is in time. (Deliverable 4)
7. One-device mode: three people take turns on one iPad, and their takes go straight into the stitcher. (Deliverable 5)
7a. Solo mode with an instrument: on one phone, record part 1 of a four-part built-in song on violin (or any instrument) in High quality, then record parts 2–4 hearing the guide plus the earlier parts. The export lines up and the instrument sounds clean, without the pumping or muffling that mic processing causes. (Deliverables 5, 5a)
7b. Stitch-only: import four clips recorded outside the app, nudge them into line by hand, and export. (Deliverable 5a)
7c. Spoken word: record a poem with the single-chime cue. It aligns like the others. (Deliverable 5a)
8. Tap cleanup: the project's clips no longer appear in the app after a reload. (Deliverable 6)
9. The consent statement and privacy notice show before the first recording, and the copyright notice is on the main screen. (Deliverable 1)
10. `library/PROVENANCE.md` has an entry for every built-in song. (Deliverable 3)

## Out of scope

- Any server, account system or cloud storage of clips.
- Live, real-time singing together over the network.
- Pitch correction, effects, reverb or other audio processing beyond volume and alignment.
- Manual timeline editing beyond what's needed to fix a misaligned clip (a simple nudge is fine if auto-align isn't enough).
- Layouts for more than four voices.
- Copyrighted songs in the built-in library.
- Native iOS or Android apps.
- Sheet music display and transposing built-in arrangements for particular instruments (later phase). In phase one, instrumentalists use the built-in guides as they are, or the organizer records a custom guide for their instruments.

## Assumptions and open questions

- **Assumption:** alignment metadata travels in the file name instead of a sidecar file, so each clip is one file to share.
- **Assumption:** about 480p and about 3 MB per minute is the quality target; adjust if test 4 shows it's too big or looks poor.
- **Assumption:** phase one uses a simple synthesized guide tone (no recorded instruments or voices) for built-in songs.
- **Ask Mike before deciding:** which songs besides Happy Birthday go into the library. Propose a short list with provenance notes first.
- **Ask Mike before deciding:** the final wording of the consent statement and privacy notice.

## Done checklist

- [x] All acceptance tests that can run without phones pass (see Outcome); the phone and ear tests are listed for Mike.
- [x] README updated for anything a user or maintainer needs to know.
- [x] Nothing committed that breaks a standing policy.
- [x] Repo added to the personal-media list in `maherou/claude-skills`.
- [x] Any git steps for Mike given as GitHub Desktop actions.
- [x] Outcome section added at the bottom of this spec.
- [x] Reviewer run on the branch; anything serious fixed and the reviewer run once more; its final report saved in `docs/reviews/` and its verdict given to Mike.

## Outcome

Built on branch `phase-one`. The repo is `AReflectionOfYou/EnsembleOfYou`, published with GitHub
Pages at https://areflectionofyou.github.io/EnsembleOfYou/.

**Decisions Mike made**

- Songs: Happy Birthday, Amazing Grace, Silent Night, Auld Lang Syne, and Row, Row, Row Your Boat
  (as a round). Each has 1-, 2-, 3- and 4-part versions and an entry in `library/PROVENANCE.md`.
- The consent and privacy wording is the draft he approved.
- The repo is public. The `make-public` override is recorded in CLAUDE.md.

**How it was built**

- **Static PWA, no backend.** IndexedDB holds projects, takes and guides. A service worker gives
  offline use.
- **Alignment.**
  - An AudioWorklet taps the mic with exact frame times.
  - After each take, the recording's audio is cross-correlated with the tap to find where the
    recording started, to the sample.
  - The output latency (calibrated, or reported by the browser) is then applied.
  - The offset goes in the file name: `Project_Part_Performer_o0142.mp4`.
- **Stitching.**
  - Runs in real time on a canvas, with Web Audio mixing.
  - The grid is 1, 2, 3 across, or 2×2, with an optional title card.
  - MediaRecorder makes MP4 (H.264/AAC) natively in current Chrome, Edge and Safari, so
    ffmpeg.wasm wasn't needed. Firefox makes WebM, with a note.
- **Stitch-only clips.** Clips without an offset get "Line up by sound" (matching their onset
  envelopes) and nudge buttons.
- **Organizer guides.** Recorded as 22 kHz WAV, with the count-in (or chime) mixed in at time 0.

**Acceptance tests**

- Run automatically, in headless Chromium with a fake camera and mic
  (`node tests/browser-acceptance.mjs`, 31 checks):
  - Test 3: the custom guide starts with four clicks, the size estimate shows, and the firm,
    gentle and no-warning thresholds all work.
  - Test 4, file size half: standard quality under 3.6 MB a minute.
  - Test 7: takes go straight into the project, and group mode shows consent to each performer.
  - Test 7a, mechanics: part 2 hears part 1, and High quality is kept.
  - Test 7b: outside clips are flagged; nudge and "line up by sound" find a 0.4 s shift; export
    works.
  - Test 7c: a chime-cue link plays one chime.
  - Test 8: cleanup, then reload, leaves no clips.
  - Test 9: consent before the first take, and the copyright notice with its links.
  - Test 10: every song has a provenance entry (Node test).
  - Test 5, mechanics: roster, auto-alignment, and MP4 export at 1280×720 with a title card.
  - Also checked: mic processing off, the file name format, offset matched by correlation, link
    sharing, and take sharing with the feedback button.
- **Engine tests:** `node --test tests/` runs 11 tests on songs, synthesis, names, links and
  alignment. The alignment test recovers a known shift to the sample.
- **Still needs Mike and real phones:**
  - Tests 1, 2 and 6: an iPhone with wired earbuds, an Android phone, and Bluetooth after
    calibration.
  - Test 4, the sending half: iMessage and AirDrop.
  - Test 5, by ear, across two iPhones and two Android phones.
  - Test 7a, by ear.
  - Test 7, on an iPad.
  - An ear check of all five melodies and arrangements. They were written from memory, and the
    reviewer corrected the Auld Lang Syne chorus against a printed tune.

**Deferred to phase two**

- Each phone's microphone input delay isn't measured. It cancels out between phones of the same
  kind, but could differ by tens of milliseconds between an iPhone and an Android phone (test 5
  will show it).
- Calibration is one value per device. There's a reminder to recalibrate after changing earbuds.

**Done checklist:** the reviewer ran twice, and its final verdict was "merge after small fixes".
That last fix is applied: the Auld Lang Syne chorus lyric line. The reports are in
`docs/reviews/2026-12-13-phase-one.md`.
