# Dynamikey

Dynamikey is a React and TypeScript app for reading MusicXML scores and practising keyboard dynamics.

## Viewing scores

Choose **Open score** in the sidebar to read a local `.musicxml`, `.xml` or `.mxl` file in your browser. The file stays on your device. To include a score in the catalog, add it to [lessons/](./lessons) and restart Vite or rebuild.

The viewer uses OpenSheetMusicDisplay 3.0.0 and supports wrapped and horizontal layouts. It converts timewise scores to partwise form and reads compressed scores through the MXL container manifest. The file and extracted XML are each limited to 32 MiB. Incomplete timewise measures, multi-score opus documents and archives without a valid manifest are unsupported.

## Practising lessons

The 12 original exercises still open in the VexFlow practice view. Select **View score** to see the complete notation, then **Practice** to return. In the score viewer, choose **Practice setup** to preview a part, staff and repeat order. The note count and starting pitches reflect your selection while all parts remain visible. Live MIDI grading is still limited to the original exercises.

- MusicXML parsing and normalization for interactive playback
- A staff view with tempo controls and transport feedback
- Web MIDI input support for hardware keyboards
- A mock keyboard input mode for local testing without MIDI hardware

For local setup and development commands, see [`CONTRIBUTING.md`](./CONTRIBUTING.md).

See the [OSMD migration plan](./docs/osmd-migration.md) for the viewer rollout and planned practice architecture.
