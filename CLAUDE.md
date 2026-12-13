# Ensemble of You

This is a personal-media app (policy 3 standing exception, policy 4 applies). It records people's
faces and voices, but in phase one nothing is stored on any server. Clips and guides stay on
people's devices (IndexedDB) and move only through the system share panel.

- Never commit recordings, test takes of real people, or guide recordings of real voices. The test
  fixtures are synthesized (tests/out/, git-ignored).
- Keep the consent statement and privacy notice (src/app.js `CONSENT_HTML`, `PRIVACY_TEXT`)
  accurate if storage ever changes.
- Built-in songs must be clearly public domain, with an entry in library/PROVENANCE.md.

## Policy overrides

- 2026-12-13 `make-public`: the repo may be public (needed for GitHub Pages). It holds only code and synthesized song data; no personal media is ever stored in it. Mike's decision when phase one was set up.
