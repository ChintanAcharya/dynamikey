# AGENTS.md

This file provides guidance to AI coding agents when working with code in this repository.

## Commands

```bash
npm run dev          # Start Vite dev server (http://localhost:5173)
npm run build        # Production build
npm run lint         # ESLint
npm run typecheck    # TypeScript type-check (tsc -b)
npm run preview      # Preview production build
```

There is no test suite. Pre-commit hooks (via lefthook) run Prettier automatically on staged files — no need to run it manually.

Node.js 24 is required (version pinned in `.nvmrc`).

## Architecture

The app is a single-page React 19 + TypeScript app built with Vite 8. Path aliases are configured so `@/` maps to `src/`.

### Score loading and rendering

OpenSheetMusicDisplay (OSMD) 3.0.0 is the only renderer. Both entry points use `src/pages/lesson/components/ScoreViewer.tsx`. Keep notation independent of grading so an unsupported practice selection still leaves the score readable.

1. `src/features/musicxml/lessonCatalog.ts` discovers assets with Vite's `import.meta.glob`. It reserves existing `.musicxml` IDs before resolving duplicate names and fetches a Blob on demand. `LocalScorePage.tsx` passes a browser File directly from the picker or drop area.
2. `prepareScore` in `src/features/musicxml/scoreLoader.ts` detects ZIP data by content, reads the MXL manifest and extracts the first listed root with `fflate`. The input and extracted score each have a 32 MiB limit. The loader converts timewise to partwise XML, normalizes playback-only tempo directions and returns XML, expected counts and warnings.
3. `ScoreViewer` lazy-loads OSMD and owns its SVG, viewport and lifecycle. It checks part and measure counts and collects OSMD errors. Configure OSMD for one horizontal staff line before loading. Ignore XML system and page breaks. All score routes show the same controls. Cleanup aborts pending work and destroys the OSMD instance.
4. `PracticeSetup.tsx` is lazy-loaded alongside the rendered score. It receives the loaded sheet and normalized XML. Import warnings or an unreliable selection disable grading. A practice error boundary keeps the viewer usable if setup fails.

### Practice timeline

The files below live in `src/features/practice/`.

- `timeline.ts` builds a `PracticeTimeline` from the sheet and XML. `selectTimeline` filters grading targets by part and staff while retaining the full notation and elapsed time. Group simultaneous pitches into attacks and link tied noteheads to one attack.
- `visits.ts` uses OSMD's iterator to resolve repeats and endings with bounded traversal. Unverified navigation falls back to written order with a warning. `quarters.ts` keeps positions and durations in rational quarter notes, including pickups and silent measures.
- `pitches.ts` handles transposition. Preserve written pitch for notation and use sounding MIDI pitch for grading. `maps.ts` resolves meter, explicit tempo events, dynamics and hairpins using velocity targets from `src/features/musicxml/dynamicTargets.ts`.
- `model.ts` distinguishes a performed note's unique `id` from its written `sourceIds`. Repeated visits have separate grades even when they point to the same drawn notehead. A tie can span multiple written IDs.

### Transport and visual feedback

`usePracticeSession.ts` owns the clock, scorer, metronome and grades for one timeline. It advances via `requestAnimationFrame` and exposes snapshots through `useSyncExternalStore`. `src/features/transport/transportClock.ts` converts between elapsed milliseconds and quarter-note positions across count-in, tempo changes, speed adjustments and pauses. Use the same clock for input timestamps and playback.

`PracticePlayer.tsx` attaches `scoreOverlay.ts` to the OSMD SVG. Each render invalidates graphical references. Rebuild the overlay on zoom or resize and keep session state outside it. The score viewport clips overflow. Position the SVG from the transport clock with a CSS translation. Adjacent measures share the next downbeat as an interpolation anchor. Keep repeat jumps separate. Pause and reflow preserve grades. Reset and changes of part, staff or repeat order clear them.

### Input

Two input sources share a single pub/sub bus (`src/features/input/lib/inputBus.ts`):

- **Web MIDI** — `useWebMidiAccess` subscribes to `MIDIInput` message events and emits `MidiNoteEvent` onto the bus.
- **Mock keyboard** — `useMockKeyboardInput` maps computer keyboard keys to MIDI notes and emits the same event type.

`InputRuntimeProvider` / `useInputRuntime` expose combined input state (active notes, MIDI device list, velocity) to the component tree via context.

### Feedback / scoring

`usePracticeSession` connects the input bus to `src/features/scoring/scoringEngine.ts` for timing and velocity feedback per occurrence. The scorer matches the nearest pending attack of the same pitch within 200 ms. Chord tones can arrive in any order. A single input grades simultaneous unisons independently against their velocity targets. The velocity tolerance is 12 MIDI units and the miss grace period is 30 ms.

### Pages & routing

Routes are defined in `App.tsx` using React Router 7. Pages (`src/pages/`) are lazy-loaded:

- `/lesson/:id` — `LessonPage` (catalog score)
- `/score` — local file picker and the same score viewer
- `/input` — `InputPage` (MIDI device management + mock keyboard)

`AppLayout` provides the sidebar shell. The sidebar is built with shadcn/ui components.

### UI components

`src/components/ui/` contains shadcn/ui primitives. Feature-specific components live inside their feature directory (e.g. `src/features/app-shell/components/`).

### Adding and validating scores

Place catalog files in `lessons/` with a `.musicxml`, `.xml` or `.mxl` extension and restart Vite or rebuild. Keep private scores out of the build. Use **Open score** for local checks.

Run lint, typecheck and build under Node 24. For score changes, follow the [contributor guidance](CONTRIBUTING.md#score-changes) and [support matrix](README.md#score-support).

- The 12 original exercises contain 66 measures and 276 practice targets. Check counts, warnings and the first and last measures when changing import or timing.
- Check malformed XML recovery, MXL, timewise conversion, multipart and grand staff scores, and fast navigation. Confirm one active viewer after switching.
- Exercise mock and MIDI input, chords, ties, repeat visits, staff selection, tempo changes and reset. Verify that zoom and resize preserve position and grades. Check automatic horizontal movement across barlines in a small window.
- For rendering changes, measure initial render, reflow, scrolling frame times and memory on a long score. Record the browser, hardware and fixture so results are comparable.

### Known OSMD gaps

- **Multi-score MXL archives.** `scoreLoader.ts` silently loads the first manifest root and can enable grading even when the archive contains multiple scores. Detect multiple MusicXML candidates and explain the ambiguity before grading. Distinguish additional scores from alternate formats such as PDF.
- **Missing note markers.** `scoreOverlay.ts` skips a note when OSMD supplies no graphical position. The scorer can still grade it. Provide a visible fallback, such as a chord marker with individual pitch results. Check shared noteheads, displaced chord tones and cross-staff notes after reflow.
- **Physical MIDI and metronome synchronization.** Mock input and on-screen tempo changes were checked. Repeat chord, repeat, restart and resize checks with a physical MIDI keyboard. Listen for alignment between the click, count-in and playhead across meter, tempo and speed changes.
- **Long orchestral scores.** The existing benchmark used 160 repetitions of one exercise measure. Validate a full orchestral score through its final measure on the same browser and hardware. Compare render time, reflow, frame intervals and memory across repeated score changes. Check that the cursor and grades stay aligned.
