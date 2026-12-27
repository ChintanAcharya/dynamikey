# Contributing

Contributions welcome. However, please raise an issue first to discuss.

## Run locally

### Prerequisites

- Node.js 24. I recommend using [nvm](https://github.com/nvm-sh/nvm) or [mise](https://mise.jdx.dev/). They will pick up the appropriate version from the nvmrc file.

### Install dependencies

```bash
npm install
```

### Start the development server

```bash
npm run dev
```

Vite will print a local URL, typically `http://localhost:5173`.

### Other useful commands

```bash
npm run build
npm run lint
npm run typecheck
npm run preview
```

## Project notes

- Application source code lives in [`src/`](./src).
- Static assets live in [`public/`](./public).
- Lesson files live in [`lessons/`](./lessons) and are loaded automatically when they use a `.musicxml`, `.xml` or `.mxl` extension.
- Web MIDI input depends on browser support and permission to access connected MIDI devices.

## Score changes

Use the [manual checklist](./AGENTS.md#adding-and-validating-scores). Run lint, typecheck and build on Node 24. Keep private scores outside the catalog for builds. Use **Open score** for local review.

The viewer loads MusicXML once for OSMD. Practice reads the loaded sheet and original XML, then draws feedback over the score.

Verify the same horizontal viewer for local and catalog files. Try `cresc-etude-waves` in a narrow window. Check that the score moves continuously across barlines, stays still when paused and returns to the beginning on reset. Wheel and touch gestures should leave the score position unchanged.
