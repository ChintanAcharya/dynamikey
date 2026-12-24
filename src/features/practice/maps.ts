import type { MusicSheet } from 'opensheetmusicdisplay';
import { DYNAMIC_TARGETS } from '../musicxml/dynamicTargets';
import type { Quarter, Visit } from './model';
import { measureSpan } from './visits';
import { fromWhole, plus, quarter } from './quarters';

type Tempo = { start: Quarter; bpm: number };
type Meter = { start: Quarter; beats: number; beatUnit: number };
type Mark = {
  start: Quarter;
  velocity?: number;
  ramp?: { end: Quarter; direction: 1 | -1 };
};
type Level = {
  start: Quarter;
  velocity: number;
  ramp?: { end: Quarter; target: number };
};

// Find the active segment, including the last of several changes on a beat.
function activeIndex(events: { start: Quarter }[], position: number) {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (events[middle].start.value <= position) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

function interpolate(level: Level | undefined, position: number) {
  if (!level) return DYNAMIC_TARGETS.mf;
  const { start, velocity, ramp } = level;
  if (!ramp) return velocity;
  const progress = Math.min(
    1,
    (position - start.value) / (ramp.end.value - start.value),
  );
  return Math.round(velocity + progress * (ramp.target - velocity));
}

function nextVelocity(current: number, direction: 1 | -1) {
  const levels = Object.values(DYNAMIC_TARGETS);
  if (direction < 0) levels.reverse();
  return levels.find((level) => (level - current) * direction > 0) ?? current;
}

function buildCurve(marks: Mark[]) {
  marks.sort((a, b) => a.start.value - b.start.value);
  const levels: Level[] = [];
  for (const [index, mark] of marks.entries()) {
    const { start, ramp } = mark;
    const velocity = mark.velocity ?? interpolate(levels.at(-1), start.value);
    const level: Level = { start, velocity };
    if (ramp && ramp.end.value > start.value) {
      const next = marks[index + 1];
      // A wedge without a matching level implies one dynamic step.
      const target =
        next?.velocity !== undefined &&
        (next.velocity - velocity) * ramp.direction > 0
          ? next.velocity
          : nextVelocity(velocity, ramp.direction);
      level.ramp = { end: ramp.end, target };
    }
    levels.push(level);
  }
  return levels;
}

function writtenDynamics(sheet: MusicSheet, starts: Quarter[]) {
  const staves = sheet.Instruments.flatMap((part) =>
    part.Staves.map(() => [] as Mark[]),
  );
  for (const measure of sheet.SourceMeasures) {
    measure.StaffLinkedExpressions.forEach((expressions, index) => {
      for (const expression of expressions) {
        const label = expression.InstantaneousDynamic?.DynamicExpression;
        const wedge = expression.StartingContinuousDynamic;
        const end = wedge?.EndMultiExpression;
        const mark: Mark = {
          start: plus(
            starts[measure.measureListIndex],
            fromWhole(expression.PlaybackTimestamp ?? expression.Timestamp),
          ),
        };
        if (label && Object.hasOwn(DYNAMIC_TARGETS, label)) {
          mark.velocity =
            DYNAMIC_TARGETS[label as keyof typeof DYNAMIC_TARGETS];
        }
        if (end) {
          // OSMD stores the stop's direction offset separately from its timestamp.
          mark.ramp = {
            end: plus(
              plus(
                starts[end.SourceMeasureParent.measureListIndex],
                fromWhole(end.Timestamp),
              ),
              end.EndOffsetFraction
                ? fromWhole(end.EndOffsetFraction)
                : quarter(0),
            ),
            direction: wedge.DynamicType === 0 ? 1 : -1,
          };
        }
        if (mark.velocity !== undefined || mark.ramp) staves[index].push(mark);
      }
    });
  }
  const dynamics = new Map<string, Level[][]>();
  let index = 0;
  for (const part of sheet.Instruments) {
    const curves = part.Staves.map(() => buildCurve(staves[index++]));
    // A single line of dynamics on a grand staff normally applies to both hands.
    const marked = curves.filter((curve) => curve.length);
    dynamics.set(
      part.IdString,
      marked.length === 1 ? curves.map(() => marked[0]) : curves,
    );
  }
  return dynamics;
}

export function buildMaps(sheet: MusicSheet, visits: Visit[]) {
  let position = quarter(0);
  const starts = sheet.SourceMeasures.map((measure) => {
    const start = position;
    position = plus(start, measureSpan(measure));
    return start;
  });
  const dynamics = writtenDynamics(sheet, starts);
  const tempo: Tempo[] = [];
  const meter: Meter[] = [];
  const measures = sheet.SourceMeasures;

  const writtenTempo = measures
    .flatMap((measure) =>
      measure.TempoExpressions.flatMap((expression) => {
        const bpm =
          expression.PlaybackTempoInBpm ??
          expression.InstantaneousTempo?.TempoInQuarterNotesPerMinute;
        return bpm > 0 && Number.isFinite(bpm)
          ? [
              {
                start: plus(
                  starts[measure.measureListIndex],
                  fromWhole(
                    expression.PlaybackTimestamp ?? expression.Timestamp,
                  ),
                ),
                bpm,
              },
            ]
          : [];
      }),
    )
    .sort((a, b) => a.start.value - b.start.value);

  function setTempo(start: Quarter, bpm: number) {
    if (tempo.at(-1)?.bpm !== bpm) tempo.push({ start, bpm });
  }

  for (const { measureIndex, start, duration } of visits) {
    const signature = measures[measureIndex].ActiveTimeSignature;
    const beats = signature.GetExpandedNumerator();
    const beatUnit = signature.Denominator;
    if (meter.at(-1)?.beats !== beats || meter.at(-1)?.beatUnit !== beatUnit) {
      meter.push({ start, beats, beatUnit });
    }

    const written = starts[measureIndex];
    const currentIndex = activeIndex(writtenTempo, written.value);
    const current = writtenTempo[currentIndex];
    setTempo(start, current?.bpm ?? (sheet.DefaultStartTempoInBpm || 60));
    for (let i = currentIndex + 1; i < writtenTempo.length; i++) {
      const event = writtenTempo[i];
      if (event.start.value >= written.value + duration.value) break;
      const delta = plus(
        event.start,
        quarter(-written.numerator, written.denominator),
      );
      setTempo(plus(start, delta), event.bpm);
    }
  }

  function velocityAt(position: number, partId: string, staff: number) {
    const visit = visits[activeIndex(visits, position)];
    const curve = dynamics.get(partId)?.[staff - 1];
    if (!visit || !curve) return DYNAMIC_TARGETS.mf;
    const written =
      starts[visit.measureIndex].value + (position - visit.start.value);
    return interpolate(curve[activeIndex(curve, written)], written);
  }
  return { tempo, meter, writtenDynamics: dynamics, velocityAt };
}
