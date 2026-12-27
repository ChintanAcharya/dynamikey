import { useLayoutEffect, useMemo, useRef } from 'react';
import { formatMidiNote } from '@/features/input/lib/noteUtils';
import type { PracticeTimeline } from '@/features/practice/model';
import { attachOverlay, indexAt } from '@/features/practice/scoreOverlay';
import { usePracticeSession } from '@/features/practice/usePracticeSession';
import { TransportButtons } from '@/features/transport/TransportButtons';
import type { PracticeSource } from './PracticeSetup';

type Props = {
  source: PracticeSource;
  timeline: PracticeTimeline;
};

export function PracticePlayer({ source, timeline }: Props) {
  const session = usePracticeSession(timeline);
  const { snapshot, grades, lastGrade, revision } = session;
  const { currentBeat, phase } = snapshot;
  const running = phase === 'count-in' || phase === 'playing';
  const overlay = useRef<ReturnType<typeof attachOverlay>>(undefined);

  // OSMD replaces the SVG on resize and zoom. Keep transport and grade
  // state outside the layout index so they survive every redraw.
  useLayoutEffect(() => {
    const layer = attachOverlay(
      source.display,
      source.viewport,
      source.scoreId,
      timeline,
    );
    overlay.current = layer;
    return () => {
      layer?.remove();
      overlay.current = undefined;
    };
  }, [source, timeline]);

  useLayoutEffect(() => {
    overlay.current?.update(
      currentBeat,
      grades,
      revision,
      phase === 'ended',
      running,
    );
    if (phase === 'idle') {
      source.viewport.scrollTo(0, 0);
    }
  }, [currentBeat, grades, revision, phase, running, source, timeline]);

  const pitches = useMemo(
    () =>
      new Map(
        timeline.attacks.flatMap((group) =>
          group.notes.map(
            (note) => [note.id, formatMidiNote(note.midiNote)] as const,
          ),
        ),
      ),
    [timeline],
  );

  const visit =
    timeline.visits[Math.max(0, indexAt(timeline.visits, currentBeat))];
  const totals = useMemo(() => {
    const counts = { hit: 0, warn: 0, miss: 0 };
    for (const grade of grades.values()) counts[grade.status]++;
    return counts;
  }, [grades]);

  return (
    <div className="space-y-2 border-t pt-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <TransportButtons
          size="sm"
          isRunning={running}
          onPlayPause={running ? session.pause : session.start}
          onReset={session.reset}
        />
        <label className="flex items-center gap-2">
          Speed
          <select
            className="h-8 rounded-md border bg-background px-2 tabular-nums"
            value={session.speed}
            onChange={(event) => {
              session.setSpeed(Number(event.target.value));
              event.target.blur();
            }}
          >
            {[0.25, 0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2].map((rate) => (
              <option key={rate} value={rate}>
                {Math.round(rate * 100)}%
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={session.metronome}
            onChange={(event) => {
              session.setMetronome(event.target.checked);
              event.target.blur();
            }}
          />
          Metronome
        </label>
        <span className="text-muted-foreground tabular-nums">
          ♩ = {Math.round(session.bpm)}
        </span>
        <span className="ml-auto font-medium tabular-nums">
          {phase === 'count-in'
            ? `Count in · ${session.countInRemaining}`
            : phase === 'ended'
              ? 'Finished'
              : `${phase === 'paused' ? 'Paused · ' : ''}Measure ${visit.measureIndex + 1}`}
        </span>
      </div>
      <progress
        className="block h-1 w-full accent-blue-600"
        aria-label="Practice position"
        value={Math.max(0, currentBeat)}
        max={timeline.duration.value}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
        <span className="text-blue-700 dark:text-blue-300">Expected</span>
        <span className="text-emerald-700 dark:text-emerald-300">
          {totals.hit} correct
        </span>
        <span className="text-amber-700 dark:text-amber-300">
          {totals.warn} to review
        </span>
        <span className="text-red-700 dark:text-red-300">
          {totals.miss} missed
        </span>
        <span className="ml-auto text-muted-foreground">
          {lastGrade
            ? [
                pitches.get(lastGrade.noteId),
                lastGrade.timingLabel,
                lastGrade.velocityLabel,
              ].join(' · ')
            : 'Use MIDI or keyboard keys A–K'}
        </span>
      </div>
    </div>
  );
}
