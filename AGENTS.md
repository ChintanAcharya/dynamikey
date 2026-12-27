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

### Data flow: MusicXML → rendered notation

1. **Lesson catalog** (`src/features/musicxml/lessonCatalog.ts`) — uses `import.meta.glob` to discover `.musicxml`, `.xml` and `.mxl` files in `lessons/` at build time. `loadLessonFile` fetches a Blob on demand.
2. **Score viewer** — `src/features/musicxml/scoreLoader.ts` prepares XML for OSMD, including MXL extraction and timewise conversion. The viewer bypasses the practice parser.
3. **Practice timeline** (`src/features/practice/timeline.ts`) reads the loaded OSMD sheet and XML to resolve visits, pitch, timing and expression for the selected part or staff. Keep the score readable if grading is unavailable.
4. **Overlay** (`src/features/practice/scoreOverlay.ts`) maps positions and grades to the OSMD SVG after each reflow.
5. **Original practice** uses `musicXmlParser.ts` and `src/features/vexflowStaff/lib/scrollingRenderer.ts` only for the 12 original exercises during the validation release.

### Transport

`TransportClock` (`src/features/transport/transportClock.ts`) is a plain class that advances beats from `performance.now()`. It supports count-in, play, pause, and end phases. `src/features/practice/usePracticeSession.ts` drives the clock and metronome with the score tempo and meter maps. Original practice uses `useLessonTransport`.

### Input

Two input sources share a single pub/sub bus (`src/features/input/lib/inputBus.ts`):

- **Web MIDI** — `useWebMidiAccess` subscribes to `MIDIInput` message events and emits `MidiNoteEvent` onto the bus.
- **Mock keyboard** — `useMockKeyboardInput` maps computer keyboard keys to MIDI notes and emits the same event type.

`InputRuntimeProvider` / `useInputRuntime` expose combined input state (active notes, MIDI device list, velocity) to the component tree via context.

### Feedback / scoring

`usePracticeSession` connects the input bus to `src/features/scoring/scoringEngine.ts` for timing and velocity feedback per occurrence. Original practice uses `useMidiLessonFeedback`.

### Pages & routing

Routes are defined in `App.tsx` using React Router 7. Pages (`src/pages/`) are lazy-loaded:

- `/lesson/:id` — `LessonPage` (OSMD with practice open, `?view=score` to collapse it, `?view=practice` for original exercises only)
- `/score` — local MusicXML viewer
- `/input` — `InputPage` (MIDI device management + mock keyboard)

`AppLayout` provides the sidebar shell. The sidebar is built with shadcn/ui components.

### UI components

`src/components/ui/` contains shadcn/ui primitives. Feature-specific components live inside their feature directory (e.g. `src/features/vexflowStaff/components/`).

### Adding a lesson

Drop a `.musicxml`, `.xml` or `.mxl` file into `lessons/`. Vite's glob import picks it up automatically on the next dev server restart or build for viewing and supported practice. See [manual validation](docs/osmd-migration.md#phase-4--manual-validation-and-cutover) and [rollback instructions](CONTRIBUTING.md#score-changes).
