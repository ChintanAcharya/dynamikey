import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { subscribeInput } from '@/features/input/lib/inputBus';
import { DEFAULT_SCORING } from '@/features/musicxml/lessonModel';
import {
  ScoringEngine,
  type NoteGrade,
} from '@/features/scoring/scoringEngine';
import {
  TransportClock,
  type TransportSnapshot,
} from '@/features/transport/transportClock';
import useMetronomeAudio from '@/features/transport/useMetronomeAudio';
import type { PracticeTimeline } from './model';

const missGraceMs = 30;

function meterPulse(meter: PracticeTimeline['maps']['meter'][number]) {
  // Compound meters such as 6/8 and 9/8 count in dotted beats.
  const compound =
    meter.beatUnit >= 8 && meter.beats >= 6 && meter.beats % 3 === 0;
  return ((compound ? 3 : 1) * 4) / meter.beatUnit;
}

function createSession(
  timeline: PracticeTimeline,
  click: (accent: boolean) => void,
) {
  const { tempo, meter } = timeline.maps;
  const first = meter[0];
  const countInBeats = (first.beats * 4) / first.beatUnit;
  const tempoBpm = tempo[0].bpm;
  const totalBeats = timeline.duration.value;
  const last = timeline.attacks.at(-1);
  const windowMs = DEFAULT_SCORING.timingToleranceMs;
  const clock = new TransportClock({
    tempoBpm,
    totalBeats,
    countInBeats,
    tempoChanges: tempo.map(({ start, bpm }) => ({ beat: start.value, bpm })),
    lastAttack: last && {
      beat: last.start.value,
      windowMs: windowMs + missGraceMs,
    },
  });
  const scorer = new ScoringEngine({
    notes: timeline.attacks.flatMap((attack) =>
      attack.notes.map((note) => ({
        id: note.id,
        midiNote: note.midiNote,
        absoluteBeat: attack.start.value,
        velocityTarget: note.velocityTarget,
      })),
    ),
    performanceTiming: { clock, windowMs, missGraceMs },
    tempoBpm,
    totalBeats,
    timingWindowBeats: (windowMs * tempoBpm) / 60000,
    missGraceBeats: (missGraceMs * tempoBpm) / 60000,
    velocityTolerance: DEFAULT_SCORING.velocityTolerance,
  });

  const grades = new Map<string, NoteGrade>();
  let latest: NoteGrade | null = null;
  let revision = 0;
  let speed = 1;
  let metronome = true;
  let frame: number | undefined;
  let previousPulse: number | undefined;
  let visitIndex = 0;
  let meterIndex = 0;
  const listeners = new Set<() => void>();

  scorer.onGrade((grade) => {
    grades.set(grade.noteId, grade);
    latest = grade;
    revision++;
  });

  function updatePulse({ phase, currentBeat }: TransportSnapshot) {
    if (
      (phase !== 'count-in' && phase !== 'playing') ||
      currentBeat >= totalBeats
    )
      return;
    while (timeline.visits[visitIndex + 1]?.start.value <= currentBeat)
      visitIndex++;
    while (meter[meterIndex + 1]?.start.value <= currentBeat) meterIndex++;
    const visit = timeline.visits[visitIndex];
    const activeMeter = meter[meterIndex];
    const pulse = meterPulse(activeMeter);
    const start = phase === 'count-in' ? -countInBeats : visit.start.value;
    const tick = Math.floor((currentBeat - start) / pulse);
    const position = start + tick * pulse;
    if (previousPulse === position) return;
    previousPulse = position;
    const pickup =
      phase === 'playing' &&
      visitIndex === 0 &&
      visit.duration.value < countInBeats;
    if (metronome) click(tick === 0 && !pickup);
  }

  function read(
    snapshot: TransportSnapshot,
    previous?: { grades: ReadonlyMap<string, NoteGrade>; revision: number },
  ) {
    return {
      snapshot,
      grades:
        previous?.revision === revision ? previous.grades : new Map(grades),
      revision,
      lastGrade: latest,
      bpm: clock.bpmAtBeat(snapshot.currentBeat),
      countInRemaining: Math.max(
        0,
        Math.ceil(-snapshot.currentBeat / meterPulse(first)),
      ),
      speed,
      metronome,
    };
  }
  let state = read(clock.update(0));

  function publish(snapshot: TransportSnapshot) {
    state = read(snapshot, state);
    for (const listener of listeners) listener();
  }

  function tick() {
    frame = undefined;
    const snapshot = clock.update(performance.now());
    scorer.onTransportSnapshot(snapshot);
    updatePulse(snapshot);
    publish(snapshot);
    if (snapshot.phase === 'playing' || snapshot.phase === 'count-in')
      frame = requestAnimationFrame(tick);
  }

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }

  function reset() {
    stop();
    clock.reset();
    scorer.reset();
    grades.clear();
    latest = null;
    revision++;
    previousPulse = undefined;
    visitIndex = meterIndex = 0;
    publish(clock.update(performance.now()));
  }

  function start() {
    if (!timeline.canGrade || frame !== undefined) return;
    if (clock.getPhase() === 'ended') reset();
    clock.start(performance.now());
    tick();
  }

  function pause() {
    stop();
    const now = performance.now();
    clock.pause(now);
    const snapshot = clock.update(now);
    scorer.onTransportSnapshot(snapshot);
    publish(snapshot);
  }

  function setSpeed(value: number) {
    if (!Number.isFinite(value)) return;
    speed = Math.min(2, Math.max(0.25, value));
    const now = performance.now();
    clock.setSpeed(speed, now);
    publish(clock.update(now));
  }

  function setMetronome(value: boolean) {
    metronome = value;
    publish(state.snapshot);
  }

  function connect() {
    const unsubscribe = subscribeInput((event) => {
      if (event.type !== 'noteon' || frame === undefined) return;
      scorer.onInputEvent(event);
      if (revision !== state.revision) publish(state.snapshot);
    });
    return () => {
      unsubscribe();
      stop();
    };
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    start,
    pause,
    reset,
    setSpeed,
    setMetronome,
    connect,
    subscribe,
    getSnapshot: () => state,
  };
}

export function usePracticeSession(timeline: PracticeTimeline) {
  const { playClick, ensureAudioContext } = useMetronomeAudio();
  const session = useMemo(
    () => createSession(timeline, playClick),
    [timeline, playClick],
  );
  useEffect(() => session.connect(), [session]);
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  function enableAudio() {
    void ensureAudioContext().catch(() => session.setMetronome(false));
  }
  function start() {
    if (state.metronome) enableAudio();
    session.start();
  }
  function setMetronome(value: boolean) {
    if (value) enableAudio();
    session.setMetronome(value);
  }
  function restart() {
    session.reset();
    start();
  }
  return {
    ...state,
    start,
    pause: session.pause,
    reset: session.reset,
    restart,
    setSpeed: session.setSpeed,
    setMetronome,
  };
}
