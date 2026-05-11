# Modern Bhasha Quest Surface (`modern/`)

## Why this repo was selected

- Selection date: `2026-05-11` (run time `legacy-repo-rebuilder`).
- Target repo: `Hardik-S/2783`.
- Selection method: live GitHub `repo list` + `createdAt` filter older than six months + `Get-Random` index.
- Repository is a Qt/C++ desktop language-learning app, and it had no prior `modern/` modernization path in this automation.

## Old → New map

This new surface preserves the primary legacy behavior from `BhashaQuestV3`:

- Preserved exercise set and definitions by loading legacy `src/core/data/content.json`.
- Preserved exercise types:
  - `MCQ`
  - `Translate`
  - `TileOrder`
- Preserved lesson content model:
  - skill language grouping
  - exercise IDs, prompts, options, and answer keys
- Preserved scoring flow intent:
  - graded attempts
  - streak- and attempt-style tracking
- Preserved language/skill filtering concept by exposing Language and Skill controls.

## Modern extension (new)

- New web-first UX with:
  - adaptive session loop
  - filter-based exercise selection (language/skill/type)
  - mode selection (`adaptive`, `review`, `random`)
  - local profile persistence with XP/streak/accuracy
  - due-based scheduling and review behavior
  - session history with export
  - character helper bank for selected skill
- New resilience mode:
  - fallback content if remote `data/content.json` load fails
- Accessibility and usability upgrades:
  - semantic sections
  - explicit button labels
  - keyboard-friendly Enter submission path for translation questions

## Rejected approaches

- Did not port full Qt UI layout because this run is scoped to preserving behavior and making a web surface first.
- Did not implement live audio playback yet because legacy app media files are desktop-bundled and browser compatibility was outside this run.
- Did not add tests for UI logic since this repository currently has no existing JS test setup.

## Run and verify

- `modern/index.html` + `modern/app.js` + `modern/styles.css` provide a complete runnable surface.
- `modern/data/content.json` is copied from the legacy content source to ensure behavioral continuity.
- Browser-level smoke guidance:
  - open `modern/index.html` in a local static server and start a session
  - exercise MCQ/Translate/TileOrder and submit a few responses
  - confirm profile counters and history update
  - use “Export Session JSON” to persist evidence

## Next logical improvement

- Add deterministic seed mode for reproducible reviewer-facing exercises.
- Add optional audio playback via static assets with explicit disabled fallback copy for unavailable clips.
- Add one-click “repeat hardest” mode using historical wrong-answer telemetry.
