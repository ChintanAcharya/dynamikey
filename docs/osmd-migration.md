# OpenSheetMusicDisplay migration plan

**Decision** Proceed with a viewer prototype on OSMD 3.0.0. Keep the practice cutover conditional on the checks below. This review covers public documentation and tagged source. See the phase 1 browser observations below. The Bach arrangement remains unverified.

## Feasibility review

| Phase                   | Confidence                             | Main dependency                                                              |
| ----------------------- | -------------------------------------- | ---------------------------------------------------------------------------- |
| 1. Viewer               | High for partwise XML and standard MXL | Convert timewise scores and detect partial imports.                          |
| 2. Timeline             | Medium to high for pitched parts       | Verify repeat visits, pitch conversion and dynamics against known events.    |
| 3. Interactive practice | Medium                                 | Prove independent chord feedback and continuous motion across layout breaks. |
| 4. Cutover              | Conditional on manual review           | Require measured parity before retiring the current renderer.                |

### What OSMD provides and where Dynamikey must intervene

**Input and lifecycle.** [OSMD 3.0.0](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/releases/tag/3.0.0) provides stale-load handling, container resize tracking and `destroy()`. Pass a local File as a Blob to [load](https://opensheetmusicdisplay.github.io/classdoc/classes/OpenSheetMusicDisplay.html#load) because ordinary strings can be treated as URLs. The [loader](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/3.0.0/src/OpenSheetMusicDisplay/OpenSheetMusicDisplay.ts#L350-L366) explicitly rejects roots other than score-partwise. Convert score-timewise before OSMD reads it, using the [MusicXML structure and reference transformations](https://www.w3.org/2021/06/musicxml40/tutorial/structure-of-musicxml-files/) as a reference. Treat multi-score opus files as a separate selection problem. A successful load may skip individual malformed elements. Check [sheet errors](https://opensheetmusicdisplay.github.io/classdoc/classes/MusicSheet.html) and compare expected parts and measures before enabling grading.

**Archives.** The [MXL reader](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/3.0.0/src/Common/FileIO/Mxl.ts#L56-L96) already resolves the first manifest root and can fall back to another XML file. Use it for trusted catalog archives. Its extraction path does not expose an expanded-byte budget. For user files enforce a streaming output limit before passing extracted XML to OSMD. Validate the selected root, report ambiguity and run the same timewise conversion for compressed input.

**Timing and pitch.** Start with `Sheet.MusicPartManager.getIterator()` independently of the visible cursor. The [iterator](https://opensheetmusicdisplay.github.io/classdoc/classes/MusicPartManagerIterator.html) exposes current voice entries, written position, unfolded playback position and jumps. Snapshot values as it advances. Use `CurrentSourceTimestamp` for layout and `CurrentEnrolledTimestamp` for repeat visits. Convert whole-note fractions to quarter units once. Check that a quarter advances by 1, and that a repeated downbeat has two increasing playback positions at one written location. Use [measure duration](https://opensheetmusicdisplay.github.io/classdoc/classes/SourceMeasure.html) to include trailing silence. Compare explicit tempo events between onsets with [iterator BPM behavior](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/3.0.0/src/MusicalScore/MusicParts/MusicPartManagerIterator.ts#L326-L345). Gradual tempo interpolation is optional and disabled by default. Keep velocity calibration in Dynamikey.

Do not pass raw half tones to MIDI scoring. [VoiceGenerator](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/3.0.0/src/MusicalScore/ScoreIO/VoiceGenerator.ts#L524) and [Pitch](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/3.0.0/src/Common/DataObjects/Pitch.ts#L210) yield 48 for written C4 before transposition. Expect MIDI 60 for concert C4. Verify sounding pitch with a transposing part and avoid applying transposition twice.

**Chord feedback.** [GraphicalNote.FromNote](https://opensheetmusicdisplay.github.io/classdoc/classes/GraphicalNote.html#fromnote) links model objects to graphics. In [the SVG implementation](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/3.0.0/src/MusicalScore/Graphical/VexFlow/VexFlowGraphicalNote.ts#L567-L572), coloring loops over all returned heads of the stave note. Prototype separate pitch markers using graphical positions. Never infer pitch solely from SVG child order. Test adjacent displaced heads, cross-staff notes and a shared unison. If mapping is ambiguous, display a chord-level marker with a per-pitch result list. Keep grades in session state and reapply them in [OnRender](https://opensheetmusicdisplay.github.io/classdoc/classes/OpenSheetMusicDisplay.html#onrender) because SVG references expire.

**Scrolling.** OSMD offers horizontal layout and cursor following. Its [incremental horizontal renderer](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/3.0.0/src/OpenSheetMusicDisplay/OpenSheetMusicDisplay.ts#L1442-L1456) lays out the full range first, then draws successive batches. Forced breaks and width limits can still create multiple systems. Use the app clock for smooth motion, disable competing cursor following, and index by system plus position. Preload the next batch before a seek or jump. Compare full and incremental rendering for startup, frame time and memory through the last measure. Incremental drawing alone does not guarantee bounded memory.

### Decision after the prototype

Proceed with the timeline once written notes map reliably to repeat visits and layout anchors. Ship the viewer independently if per-pitch feedback or performance falls short. Keep existing practice available until the new path passes the same input sequences. Record the tested OSMD version, browser, fixture and observed failure for each exception.

The first milestone is opening a score even when Dynamikey cannot grade it. The final milestone is replacing the custom engraving pipeline while preserving scrolling practice, MIDI feedback and dynamics training for the 12 bundled lessons.

## Architecture and rollout

Today [LessonRenderer](../src/pages/lesson/components/LessonRenderer.tsx) waits for [the lesson parser](../src/features/musicxml/musicXmlParser.ts) before it can show anything. The parser selects the first part and drops rests. The [renderer](../src/features/vexflowStaff/lib/measurePrep.ts) then puts every pitch in one voice. Changing voice strictness alone would still misrepresent simultaneous events.

Use one loaded score for two consumers. OSMD draws the notation. A separate adapter extracts practice data from OSMD's source model and consults the original XML for missing semantics. Keep OSMD types inside the integration layer. Never rebuild notation from the practice timeline.

| Boundary          | Responsibility                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| Score loader      | Read a catalog entry or local file, unpack and validate it, and retain the original source for diagnostics.    |
| Score viewer      | Own the OSMD instance, SVG, layout and mapping from source note IDs to rendered positions.                     |
| Practice timeline | Describe selected parts, ordered attacks, sustained notes, dynamics, meter and tempo independently of the DOM. |
| Practice session  | Synchronize the transport, metronome, input, scoring and feedback with the timeline.                           |

Ship the viewer alongside legacy practice first. Keep the existing lesson URLs and input page. During migration, let users return to the old practice view for bundled lessons. Remove that route option only after phase 4 passes. A score that renders but lacks a trustworthy timeline stays readable with a specific explanation of the practice limitation.

## Phase 1 — Open and display complete scores

**User outcome** Open a local file or catalog score and see all its parts without starting a practice session.

1. Pin opensheetmusicdisplay@3.0.0 and lazy-load the viewer on the lesson route. In [lessonCatalog.ts](../src/features/musicxml/lessonCatalog.ts), support XML text and binary MXL assets, preserve existing IDs and handle duplicate basenames. Add a local file picker that keeps the score in the browser.
2. Read XML by content, report malformed documents and distinguish partwise from timewise scores. For MXL, resolve the score through the container manifest, limit decompression and report missing or invalid roots. Normalize timewise input to partwise in the loader and verify part order and measure alignment. Track unverified variants explicitly.
3. Replace the unconditional lesson parse in the viewer path with an OSMD SVG component. Handle load and render errors separately, offer retry or another file, and prevent stale loads after navigation. Clean up on unmount and test React Strict Mode. Reflow on container resize.
4. Start with wrapped notation. Prototype continuous horizontal layout before building scoring. Set the horizontal option before loading, test explicit system breaks, and compare long-score rendering cost with wrapped mode. Retain wrapped mode when one long SVG is impractical.
5. Prove that two simultaneous voices, individual chord tones and tied notes can be identified and located after zoom and resize. Compare cursor results with graphical note references. If the cursor groups pitches, use the source-to-graphical mapping for per-note overlays. Record limitations before committing to the phase 2 identity scheme.

**Exit checks** All 12 lessons open through OSMD with the custom parser bypassed. Verify a multipart score, piano grand staff, rests, tuplets and an MXL archive against a trusted reference. A malformed file produces a recoverable error. Switching scores leaves one active viewer. Measure initial render and resize time on a long score.

**Bach regression** The reported _Air on the G String_ file is absent from this checkout. When available, record the exact arrangement, file hash, format and original failure. Compare visible parts, first and last measures, clefs, voice alignment and dynamics with the source. Use an authorized multipart fixture in the meantime and keep the exact reproduction open.

### Phase 1 browser observations

In a temporary viewer using the app loader and OSMD 3.0.0, all 12 bundled files produced an SVG and retained their 66 measures in total. A compressed timewise example with reversed part order in the measure rendered the piano grand staff first, then the second instrument, matching the part list. The simultaneous bass note, tied chord and whole-measure rest remained aligned.

The integrated viewer recovered from a malformed XML catalog entry by opening a valid MXL score. Explicit tuplet start and stop notation produced triplet brackets. Timing ratios alone did not.

After changing the container from 940 to 650 CSS pixels and zooming to 120%, the cursor still returned separate graphical notes for the three pitches and the bass voice. Each chord pitch had a distinct vertical position, but each returned all three SVG noteheads. Advancing the cursor found the tied continuations at a new horizontal position. For phase 2, retain source IDs and refresh graphical coordinates after each layout. Independent coloring and displaced or shared heads still need validation before practice cutover.

One local in-app browser run repeated a bundled exercise measure 160 times with an explicit system break halfway through. Synchronous render and reflow times were 49 and 56 ms wrapped, 149 and 143 ms horizontal. These figures exclude file loading and browser paint. They support starting with wrapped layout, but are insufficient to set performance budgets for orchestral scores.

## Phase 2 — Build the practice timeline

**User outcome** Select a part or staff to practise while keeping the full score visible.

1. Introduce a practice model alongside [Lesson](../src/features/musicxml/lessonModel.ts). Assign stable IDs from score identity, part, measure ordinal, staff, voice, source event and chord position. Retain the source references across reflows. Give each repeat visit a separate occurrence ID so grades can differ on each pass.
2. Express score positions as rational quarter-note units. Accumulate actual measure spans across aligned parts, accounting for pickups, rests, simultaneous voices and meter changes. Preserve empty bars. Remove duration guessing and the synthetic final rest from this path. Represent any end-of-session grace period in the session.
3. Group simultaneous attacks, retain each pitch and duration, and merge tie chains into one attack linked to all written noteheads. Preserve written and sounding pitch for transposing parts. Keep grace notes and ornaments visible and initially ungraded. Flag unsupported percussion or ambiguous pitch mappings.
4. Build meter, tempo and dynamics maps. Normalize tempo beat units, retain explicit dynamics and interpolate hairpins using existing velocity targets. Use OSMD repeat and ending traversal with a visit limit and progress checks. If navigation is ambiguous, offer a clearly labelled written-order mode.
5. Add part and staff selection. Filter scoring targets without changing layout or shortening surrounding rests. Expose unsupported features and disable grading where timing or pitch cannot be established reliably.

**Exit checks** Manually compare timeline onsets, durations, pitches, velocity targets and occurrence IDs against representative scores. A pickup shifts the next downbeat correctly. Concurrent voices share elapsed time. A tied pitch requires one attack. Reflow preserves IDs. Compare all bundled lessons with their existing expected targets and document intentional timing corrections.

### Phase 2 implementation and manual checks

**Practice setup** builds a [timeline](../src/features/practice/timeline.ts) on demand from the loaded OSMD sheet. Pick a part and then a staff, or use the staff selector directly for solo piano. Written order skips repeat traversal. This preview is separate from the original exercises’ live grading.

- Compared all 276 notes across the 12 exercises. Pitch, onset, duration and velocity matched after converting legacy beats to quarter notes and fixing two legacy dynamic labels. Capstone ends at ff (105) and Cresc Gentle at mp (55). The old substring matching reduced these to f (90) and p (40). The new timeline omits the extra rest measure.
- Verified pickup and empty-bar spans, simultaneous parts, a transposing part, ties, meter and tempo changes, repeats and alternate endings using temporary variations of bundled material. Selecting one staff in the browser kept both measures and the full notation visible while changing the target count from 17 to 1.
- In a local 72-measure piano file, all 1,504 target IDs survived a 120% redraw in a simulated DOM. The two staves had 766 and 738 targets and the same duration. OSMD reported an extra 1/480 quarter in measure 26. The timeline preserves that source span.
- [Expression maps](../src/features/practice/maps.ts) use quarter-note BPM and explicit tempo events. Gradual tempo text alone does not generate a tempo curve. A hairpin without a matching target advances one calibrated level. A single staff carrying all dynamics supplies the other staves of that instrument too.
- The preview excludes grace and cue notes and retains only the base pitch of ornaments. Unpitched and microtonal notes, ambiguous transpositions and playback ties without written ties block grading for the affected selection. The viewer also flags import warnings. Recheck these conditions when connecting the transport in phase 3.

## Phase 3 — Restore interactive practice

**User outcome** Practise in sync with the displayed score using MIDI or the mock keyboard, including chords and changing tempo.

1. Move the reusable controls and hooks out of [VexFlowStaff](../src/features/vexflowStaff/VexFlowStaff.tsx). Keep the input bus and device management unchanged. Allow switching between viewing and practice without reloading the file.
2. Extend [TransportClock](../src/features/transport/transportClock.ts) with score-position to elapsed-time conversion in both directions. Apply user speed changes proportionally to the tempo map. Preserve position on pause, resume and speed changes. Derive count-in and metronome accents from meter. Use the same clock for input timestamps and feedback.
3. Index layout anchors by score position after each render. Interpolate within systems during rests and sustained notes, jump at repeat boundaries and follow system changes in wrapped mode. Rebuild coordinates on resize while preserving the current occurrence. Update the overlay and scroll position per frame without re-engraving.
4. Extend the [scoring engine](../src/features/scoring/scoringEngine.ts) matcher to pair each input with one eligible pitch inside the millisecond window. Accept chord tones in any order. Expire missing tones independently. For simultaneous unisons on one keyboard, share one attack across matching written heads. Preserve timing and velocity grades.
5. Show expected, hit, missed and velocity feedback on the correct noteheads. Clear grades on restart and keep them on pause or resize. Test feedback on both sides of a repeat.

**Exit checks** Use MIDI and the mock keyboard to try complete, partial, late and reordered chords, repeated pitches, ties and tempo changes. Confirm that an unselected part never generates misses. Manually verify scrolling, count-in, pause, restart and dynamic feedback with both input sources. Keep legacy practice available until parity is established.

### Phase 3 implementation and manual checks

[Practice setup](../src/pages/lesson/components/PracticeSetup.tsx) now starts a [practice session](../src/features/practice/usePracticeSession.ts) for a supported selection. The clock maps quarter positions to and from elapsed milliseconds across tempo and speed changes. The metronome uses dotted beats for compound meters. The input bus, velocity targets, timing labels and transport controls are shared with the original exercises.

The [score overlay](../src/features/practice/scoreOverlay.ts) uses the OSMD SVG coordinate system. It rebuilds after zoom or reflow, interpolates between staff entries and follows each measure visit. A repeat replaces old visual grades in the revisited measure while retaining the overall totals. Switching layout, selection or order starts a new session. Closing practice leaves the score loaded.

Manual checks covered mock input, a partially played chord, repeat grading, zoom while paused, speed adjustment, resume, reset and final totals. Direct clock and scoring checks covered out-of-order chords, unisons, repeated pitches and tempo changes. The piano score supplied for phase 2 was used for a simulated DOM check of independent markers. Hardware MIDI, audible click synchronization and sustained performance on long orchestral scores still need verification before cutover.

## Phase 4 — Manual validation and cutover

**User outcome** Open and practise supported scores by default, with clear feedback when a file or feature is unsupported.

Use the checklist below during manual review. Automated tests are deferred until after the migration.

| Coverage    | Required checks                                                                                                                                |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Import      | Equivalent XML and MXL, timewise conversion, malformed XML, corrupt archives, duplicate names and rapid navigation                             |
| Engraving   | All bundled lessons, multipart and grand staff, clef and key changes, notation details, system breaks, Bach when supplied                      |
| Timeline    | Pickups, silent bars, tuplets, independent voices, ties, changing meter and tempo, repeats, endings and hairpins                               |
| Interaction | MIDI and mock input, chord matching, selection, overlay alignment after resize, scrolling, recovery and restart                                |
| Performance | Compare first render, peak memory, repeated score changes and scrolling frame times with the phase 1 baseline on the same browser and hardware |

1. Record the scores, browser, expected behavior and observed results for each manual check. Keep private scores local.
2. Run `npm run lint`, `npm run typecheck` and `npm run build` under Node 24. Set measured performance budgets before cutover. Block release on unexplained regressions, missing parts or misaligned grades.
3. Make OSMD the default once the matrix passes. Retain the legacy switch for one validation release. If practice regresses, restore the old bundled lesson path while keeping the general viewer accessible.
4. Remove obsolete VexFlow drawing, layout, duration and hairpin code after validation. Remove direct dependencies only after checking remaining imports. Update README, AGENTS.md and contributor instructions with the new architecture, manual checklist and known limitations.

**Done when** The manual checks pass, existing practice behavior is accounted for, and the support matrix distinguishes display, interactive practice and known limitations. Keep the specific Bach issue open until the original file passes.

## OSMD references

Recheck these live API pages against the pinned source on each upgrade.

- [OpenSheetMusicDisplay lifecycle](https://opensheetmusicdisplay.github.io/classdoc/classes/OpenSheetMusicDisplay.html)
- [Rendering options and horizontal layout](https://opensheetmusicdisplay.github.io/classdoc/interfaces/IOSMDOptions.html#renderSingleHorizontalStaffline)
- [Cursor access to source and graphical notes](https://opensheetmusicdisplay.github.io/classdoc/classes/Cursor.html)
