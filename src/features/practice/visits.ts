import type { MusicSheet, SourceMeasure } from 'opensheetmusicdisplay';
import type { PracticeOrder, TimelineIssue, Visit } from './model';
import { fromWhole, plus, quarter } from './quarters';

// OSMD's iterator resolves repeats and endings. We only need the resulting
// measure order. Building the contents from the written measures keeps source
// identity independent of visits, hidden voices and cursor position.
function performedOrder(sheet: MusicSheet): number[] | undefined {
  const iterator = sheet.MusicPartManager.getIterator();
  const order: number[] = [];
  const counts = new Map<number, number>();
  let previousStart = -1;
  let previousOffset = -1;
  let steps = 0;
  while (!iterator.EndReached) {
    const index = iterator.CurrentMeasureIndex;
    const offset = iterator.CurrentRelativeInMeasureTimestamp.RealValue;
    const start = iterator.CurrentEnrolledTimestamp.RealValue - offset;
    // OSMD stores timestamps as whole-note fractions. Only use floats here
    // to recognize visit boundaries, never to accumulate practice positions.
    if (
      ++steps > 500_000 ||
      !Number.isFinite(start) ||
      start < previousStart - 1e-8
    ) {
      return;
    }
    if (index !== order.at(-1) || start > previousStart + 1e-8) {
      const visits = (counts.get(index) ?? 0) + 1;
      if (visits > 64 || order.length >= 50_000) return;
      counts.set(index, visits);
      order.push(index);
      previousStart = start;
    } else if (offset <= previousOffset) {
      return;
    }
    previousOffset = offset;
    iterator.moveToNext();
  }
  return order;
}

// OSMD reports zero duration for a completely empty bar. Preserve its
// metered silence, but never pad a pickup or an explicitly unmetered bar.
export function measureSpan(measure: SourceMeasure) {
  const span = fromWhole(measure.Duration);
  if (span.value > 0) return span;
  if (
    !measure.ImplicitMeasureFromXml &&
    !measure.VerticalSourceStaffEntryContainers.length &&
    measure.ActiveTimeSignature?.RealValue > 0
  ) {
    return fromWhole(measure.ActiveTimeSignature);
  }
  throw new Error('A measure has no reliable duration.');
}

export function buildVisits(
  sheet: MusicSheet,
  xml: Document,
  requested: PracticeOrder,
  issues: TimelineIssue[],
) {
  let order = requested;
  let indices = sheet.SourceMeasures.map((_, index) => index);
  if (
    order === 'performed' &&
    (sheet.Repetitions.some(
      (repetition) => repetition.UserNumberOfRepetitions > 1,
    ) ||
      xml.querySelector('repeat, ending, sound[dacapo], sound[dalsegno]'))
  ) {
    let performed: number[] | undefined;
    try {
      performed = performedOrder(sheet);
    } catch {
      // A broken navigation instruction still permits written-order practice.
    }
    const missingJump =
      xml.querySelector(
        'repeat[direction="backward"]:not([times="1"]), sound[dacapo="yes"], sound[dalsegno]',
      ) && !performed?.some((index, i) => index <= performed[i - 1]);
    if (
      !performed?.length ||
      missingJump ||
      sheet.SourceMeasures.some(
        (m) => !m.VerticalSourceStaffEntryContainers.length,
      )
    ) {
      issues.push({
        message:
          'Repeat navigation could not be verified. Using written order.',
        blocking: false,
      });
      order = 'written';
    } else {
      indices = performed;
    }
  }
  let duration = quarter(0);
  const visits: Visit[] = indices.map((measureIndex) => {
    const span = measureSpan(sheet.SourceMeasures[measureIndex]);
    const start = duration;
    duration = plus(start, span);
    return { measureIndex, start, duration: span };
  });
  return { visits, duration, order };
}
