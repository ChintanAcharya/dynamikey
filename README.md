# Dynamikey

Dynamikey is a React and TypeScript app for reading MusicXML scores and practising keyboard dynamics.

## Viewing scores

Choose **Open score** in the sidebar to read a local `.musicxml`, `.xml` or `.mxl` file in your browser. The file stays on your device. To include a score in the catalog, add it to [lessons/](./lessons) and restart Vite or rebuild.

The viewer uses OpenSheetMusicDisplay 3.0.0 and supports wrapped and horizontal layouts. It converts timewise scores to partwise form and reads compressed scores through the MXL container manifest. The file and extracted XML are each limited to 32 MiB. Incomplete timewise measures, multi-score opus documents and archives without a valid manifest are unsupported.

## Practising lessons

Open **Practice setup** in the score viewer. Select the part, staff and repeat order, then choose **Play**. After a one-measure count-in, follow the blue cursor and play the marked notes. Use a MIDI keyboard or the mock keyboard configured on the Input page. The mock keys cover C4 through C5.

Green marks an on-target velocity, amber marks a velocity to review and red marks a missed note. The last result also shows timing. The metronome follows the meter and speed scales the score’s tempo changes. Pause, zoom and resize keep your grades. Reset, changing the practice selection or layout, or closing practice clears the session. Scores with unresolved import warnings or unsupported pitch or timing data remain viewable.

The 12 bundled exercises still open in their original VexFlow practice view. Choose **View score** to use OSMD or **Original practice** to switch back.

- MusicXML parsing and normalization for interactive playback
- A staff view with tempo controls and transport feedback
- Web MIDI input support for hardware keyboards
- A mock keyboard input mode for local testing without MIDI hardware

For local setup and development commands, see [`CONTRIBUTING.md`](./CONTRIBUTING.md).

See the [OSMD migration plan](./docs/osmd-migration.md) for the viewer rollout and planned practice architecture.
