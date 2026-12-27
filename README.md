# Dynamikey

Dynamikey is a React and TypeScript app for reading MusicXML scores and practising keyboard dynamics.

## Viewing scores

Choose **Open score** in the sidebar to read a local `.musicxml`, `.xml` or `.mxl` file in your browser. The file stays on your device. To include a score in the catalog, add it to [lessons/](./lessons) and restart Vite or rebuild.

The viewer uses OpenSheetMusicDisplay 3.0.0 and supports wrapped and horizontal layouts. It converts timewise scores to partwise form and reads compressed scores through the MXL container manifest. The file and extracted XML are each limited to 32 MiB. Incomplete timewise measures, multi-score opus documents and archives without a valid manifest are unsupported.

## Practising lessons

Catalog lessons open in OSMD with practice controls visible. For a local file, choose **Practice setup**. Select the part, staff and repeat order, then choose **Play**. After a one-measure count-in, follow the blue cursor and play the marked notes. Use a MIDI keyboard or the mock keyboard configured on the Input page. The mock keys cover C4 through C5.

Green marks an on-target velocity, amber marks a velocity to review and red marks a missed note. The last result also shows timing. The metronome follows the meter and speed scales the score’s tempo changes. Pause, zoom and resize keep your grades. Reset, changing the practice selection or layout, or closing practice clears the session. Scores with unresolved import warnings or unsupported pitch or timing data remain viewable.

## Score support

| MusicXML content                                         | Display                                            | Interactive practice                                                                                         |
| -------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Pitched parts, multiple staves, voices, chords and rests | Full score in either layout                        | Select the part or staff to grade. Tied notes need one attack.                                               |
| Repeats and endings                                      | As written                                         | Follow repeats or choose written order if traversal is ambiguous.                                            |
| Grace notes, cues and ornaments                          | As rendered by OSMD                                | Grace and cue notes are skipped. Only the base pitch of an ornament is graded.                               |
| Dynamics and tempo                                       | Includes text and hairpins                         | Velocity targets follow dynamics and hairpins. Tempo changes require explicit events.                        |
| Import warnings or ambiguous pitch or timing             | Read what OSMD could render and review the warning | Grading is disabled for unresolved imports or affected selections, including unpitched and microtonal notes. |

For the 12 original exercises, **Original practice** opens the previous scrolling view during the validation release. **View score** returns to OSMD with practice closed. The new session ends at the score’s actual duration and corrects the final dynamic targets in Capstone Etude and Cresc Gentle.

See [Contributing](./CONTRIBUTING.md) for setup and rollback, and the [migration plan](./docs/osmd-migration.md#phase-4--manual-validation-and-cutover) for validation results.
