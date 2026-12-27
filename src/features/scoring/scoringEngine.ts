import type { MidiNoteEvent } from '@/features/input/types';
import type {
  TransportClock,
  TransportSnapshot,
} from '@/features/transport/transportClock';

export type NoteId = string;

export type NoteFeedbackStatus = 'hit' | 'miss' | 'warn';

export type ScoringNote = {
  id: NoteId;
  absoluteBeat: number;
  midiNote: number;
  velocityTarget: number;
};

export type NoteGrade = {
  readonly noteId: NoteId;
  readonly status: NoteFeedbackStatus;
  readonly beatDelta: number; // signed: negative = early, positive = late
  readonly velocityDelta: number; // signed: negative = softer, positive = louder
  readonly timingLabel: string; // pre-formatted by engine for display
  readonly velocityLabel: string; // pre-formatted by engine for display
  readonly gradedAt: 'input' | 'timeout';
};

type ScoringEngineConfig = {
  notes: readonly ScoringNote[];
  clock: TransportClock;
  windowMs: number;
  missGraceMs: number;
  velocityTolerance: number;
};

const TIMING_GRADE_THRESHOLDS = {
  perfect: 0.15,
  good: 0.4,
  earlyLate: 0.65,
  too: 0.9,
};

/** Signed timing error relative to the allowed window, both in the same unit. */
export function gradeTimingWindow(delta: number, window: number) {
  const ratio = window > 0 ? delta / window : 0;
  if (ratio <= -TIMING_GRADE_THRESHOLDS.too) return 'Too Early';
  if (ratio <= -TIMING_GRADE_THRESHOLDS.earlyLate) return 'Early';
  if (ratio <= -TIMING_GRADE_THRESHOLDS.good) return 'Good';
  if (Math.abs(ratio) <= TIMING_GRADE_THRESHOLDS.perfect) return 'Perfect';
  if (ratio < TIMING_GRADE_THRESHOLDS.earlyLate) return 'Good';
  if (ratio < TIMING_GRADE_THRESHOLDS.too) return 'Late';
  return 'Too Late';
}

export class ScoringEngine {
  private readonly graded = new Set<NoteId>();
  private nextPendingIndex = 0;
  private readonly gradeListeners = new Set<(grade: NoteGrade) => void>();
  private readonly config: ScoringEngineConfig;

  constructor(config: ScoringEngineConfig) {
    this.config = config;
  }

  onInputEvent(event: MidiNoteEvent) {
    if (event.type !== 'noteon') return;
    const { clock, notes, windowMs } = this.config;
    const snapshot = clock.snapshotAt(event.timestamp);
    // The first attack has the same early tolerance as every later one.
    const earlyStart =
      snapshot.phase === 'count-in' &&
      clock.elapsedAtBeat(0) - snapshot.elapsedMs <= windowMs;
    if (snapshot.phase !== 'playing' && !earlyStart) return;

    this.onTransportSnapshot(snapshot);
    const matchIndex = this.matchPerformedNote(
      event.midiNote,
      snapshot.elapsedMs,
    );
    if (matchIndex < 0) return;

    const matched = notes[matchIndex];
    const beatDelta = snapshot.currentBeat - matched.absoluteBeat;
    const timingGrade = gradeTimingWindow(
      snapshot.elapsedMs - clock.elapsedAtBeat(matched.absoluteBeat),
      windowMs,
    );
    // A single attack covers all written heads at this unison.
    for (let i = matchIndex; i < notes.length; i++) {
      const note = notes[i];
      if (note.absoluteBeat !== matched.absoluteBeat) break;
      if (note.midiNote === matched.midiNote && !this.graded.has(note.id)) {
        this.gradeInput(note, event, beatDelta, timingGrade);
      }
    }
    this.advancePendingIndex();
  }

  private matchPerformedNote(pitch: number, elapsedMs: number) {
    const { clock, notes, windowMs } = this.config;
    let closest = -1;
    let distance = Infinity;
    for (let i = this.nextPendingIndex; i < notes.length; i++) {
      const note = notes[i];
      const delta = clock.elapsedAtBeat(note.absoluteBeat) - elapsedMs;
      if (delta > windowMs) break;
      if (note.midiNote !== pitch || this.graded.has(note.id)) continue;
      const gap = Math.abs(delta);
      if (gap <= windowMs && gap < distance) {
        closest = i;
        distance = gap;
      }
    }
    return closest;
  }

  private gradeInput(
    note: ScoringNote,
    event: MidiNoteEvent,
    beatDelta: number,
    timingGrade: string,
  ) {
    const velocityDelta = event.velocity - note.velocityTarget;
    const velocityDeltaAbs = Math.abs(velocityDelta);

    const onTarget = velocityDeltaAbs <= this.config.velocityTolerance;
    const velocityLabel = onTarget
      ? 'On target'
      : `${velocityDelta > 0 ? 'Higher' : 'Lower'} by ${Math.round(velocityDeltaAbs)}`;

    const grade: NoteGrade = {
      noteId: note.id,
      status: onTarget ? 'hit' : 'warn',
      beatDelta,
      velocityDelta,
      timingLabel: timingGrade.toLowerCase(),
      velocityLabel,
      gradedAt: 'input',
    };

    this.recordGrade(grade);
  }

  reset() {
    this.graded.clear();
    this.nextPendingIndex = 0;
  }

  onGrade(listener: (grade: NoteGrade) => void): () => void {
    this.gradeListeners.add(listener);
    return () => {
      this.gradeListeners.delete(listener);
    };
  }

  private recordGrade(grade: NoteGrade) {
    this.graded.add(grade.noteId);
    for (const listener of this.gradeListeners) listener(grade);
  }

  onTransportSnapshot(snapshot: TransportSnapshot) {
    if (snapshot.phase !== 'playing' && snapshot.phase !== 'ended') return;

    const { notes, clock, windowMs, missGraceMs } = this.config;
    while (this.nextPendingIndex < notes.length) {
      const note = notes[this.nextPendingIndex];
      const deadline =
        clock.elapsedAtBeat(note.absoluteBeat) + windowMs + missGraceMs;
      if (snapshot.phase === 'playing' && snapshot.elapsedMs <= deadline) break;
      this.recordGrade({
        noteId: note.id,
        status: 'miss',
        beatDelta: snapshot.currentBeat - note.absoluteBeat,
        velocityDelta: 0,
        timingLabel: 'missed',
        velocityLabel: 'no input',
        gradedAt: 'timeout',
      });
      this.advancePendingIndex();
    }
  }

  private advancePendingIndex(): void {
    let index = this.nextPendingIndex;
    while (
      index < this.config.notes.length &&
      this.graded.has(this.config.notes[index].id)
    ) {
      index++;
    }
    this.nextPendingIndex = index;
  }
}
