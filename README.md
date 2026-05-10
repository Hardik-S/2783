# BhashaQuest V3

This repository contains the third BhashaQuest Qt desktop application workspace. The active application is under `BhashaQuestV3/`; the root-level files are handoff notes and project context.

## Repository Layout

```text
.
|-- BhashaQuestV3/
|   |-- BhashaQuestV3.pro       # Maintained Qt/qmake project
|   |-- CMakeLists.txt          # Alternate Qt6 CMake entrypoint
|   |-- src/
|   |   |-- core/               # Domain logic, controllers, content loading
|   |   `-- ui/                 # Qt widget views and custom widgets
|   |-- assets/audio/           # Runtime audio clips copied beside builds
|   |-- scripts/                # Audio generation helper
|   `-- Deliverable 2 - Report/ # Course design artifacts
`-- CLAUDE.md                   # Historical local-workspace handoff notes
```

## Build Entry Points

Use `BhashaQuestV3/BhashaQuestV3.pro` for the maintained Qt Creator/qmake workflow:

```powershell
cd BhashaQuestV3
qmake BhashaQuestV3.pro
mingw32-make
```

Qt Creator can also open `BhashaQuestV3/CMakeLists.txt` when a Qt6 kit is configured, but the project README identifies qmake as the maintained path.

The qmake project copies `src/core/data/content.json` and `assets/` into the build output after linking. If audio or content appears missing at runtime, first check that the build directory has a copied `content.json` and `assets/audio/` folder.

## Generated Files

The checked-in `Makefile.Debug`, `Makefile.Release`, `debug/`, and `release/` paths were generated from a local Qt installation. Treat them as historical build outputs, not portable source of truth. Regenerate local build files from `BhashaQuestV3.pro` or `CMakeLists.txt` instead of editing those outputs directly.

## Development Notes

- Keep code changes inside `BhashaQuestV3/` unless updating repository-level documentation.
- Do not rely on the absolute Windows paths in `CLAUDE.md`; they describe the original local workspace and are not portable clone instructions.
- The application is a CS 3307 language-learning project with MCQ, translation, tile-order, spaced repetition, profile, and audio playback flows.
