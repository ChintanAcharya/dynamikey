import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import type { NoteGrade } from '@/features/scoring/scoringEngine';
import type { PracticeTimeline } from './model';
import { sourceNoteIndex } from './timeline';

const svgNS = 'http://www.w3.org/2000/svg';
const colors = {
  expected: '#2563eb',
  hit: '#059669',
  warn: '#d97706',
  miss: '#dc2626',
};

// The last onset at or before this position. Timestamps are in quarter notes.
export function indexAt(events: { start: { value: number } }[], beat: number) {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (events[mid].start.value <= beat) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

// OSMD uses ten SVG units per staff space. Zoom is applied by the SVG viewBox.
function measureLayout(display: OpenSheetMusicDisplay) {
  return display.GraphicSheet.MeasureList.map((row) => {
    const measure = row.find((m) => m?.ParentMusicSystem);
    if (!measure) return;
    const lines = measure.ParentMusicSystem.StaffLines;
    const last = lines.at(-1);
    if (!last) return;
    const top = lines[0].PositionAndShape.AbsolutePosition.y - 1.5;
    const bottom =
      last.PositionAndShape.AbsolutePosition.y + last.StaffHeight + 1.5;
    const left = measure.PositionAndShape.AbsolutePosition.x;
    const right = left + measure.PositionAndShape.Size.width;
    const points = new Map<number, number>();
    points.set(0, left + measure.beginInstructionsWidth);
    for (const staff of row) {
      for (const entry of staff?.staffEntries ?? []) {
        if (staff.isMultiRestMeasure() || staff.hasOnlyRests) continue;
        const time = entry.relInMeasureTimestamp.RealValue * 4;
        points.set(time, entry.PositionAndShape.AbsolutePosition.x);
      }
    }
    const anchors = [...points].sort(([a], [b]) => a - b);
    return { top, bottom, right, anchors, system: measure.ParentMusicSystem };
  });
}

type Anchor = { beat: number; x: number; slope: number };

// Interpolate through note positions with a continuous velocity. The harmonic
// mean of adjacent slopes keeps the cubic monotone even across uneven spacing.
function motionPath(
  display: OpenSheetMusicDisplay,
  timeline: PracticeTimeline,
) {
  const measures = measureLayout(display);
  let run: Anchor[] = [];
  return timeline.visits.map((visit, i) => {
    const bar = measures[visit.measureIndex];
    if (!bar) return;
    const start = visit.start.value;
    const duration = visit.duration.value;
    // Each uninterrupted run shares its downbeats. Keep jumps independent
    // so repeat destinations never influence the approach to a barline.
    const anchors = run;
    const first = anchors.length;
    for (const [offset, x] of bar.anchors) {
      if (offset >= 0 && offset < duration)
        anchors.push({ beat: start + offset, x, slope: 0 });
    }
    const next = timeline.visits[i + 1];
    // The next downbeat is the endpoint of this bar. Only stop at the
    // barline for a jump, system change or the end of the performance.
    const continues =
      next?.measureIndex === visit.measureIndex + 1 &&
      measures[next.measureIndex]?.system === bar.system;
    const last = anchors.length;
    if (!continues) {
      anchors.push({ beat: start + duration, x: bar.right, slope: 0 });
      run = [];
    }

    for (let j = Math.max(1, first); j < anchors.length; j++) {
      const point = anchors[j];
      const prev = anchors[j - 1];
      const slope = (point.x - prev.x) / (point.beat - prev.beat);
      point.slope = slope;
      if (j === 1) prev.slope = slope;
      else if (prev.slope * slope <= 0) prev.slope = 0;
      else prev.slope = (2 * prev.slope * slope) / (prev.slope + slope);
    }

    function xAt(beat: number) {
      let j = first;
      while (j + 1 < last && anchors[j + 1].beat <= beat) j++;
      const a = anchors[j];
      const b = anchors[j + 1];
      const span = b.beat - a.beat;
      const t = Math.max(0, Math.min(1, (beat - a.beat) / span));
      return (
        a.x +
        (b.x - a.x) * t * t * (3 - 2 * t) +
        span * t * (1 - t) * ((1 - t) * a.slope - t * b.slope)
      );
    }
    return { top: bar.top, bottom: bar.bottom, xAt };
  });
}

export function attachOverlay(
  display: OpenSheetMusicDisplay,
  viewport: HTMLDivElement,
  scoreId: string,
  timeline: PracticeTimeline,
) {
  const svg = viewport.querySelector('svg');
  if (!svg) return;
  const path = motionPath(display, timeline);
  const startX = path[0]?.xAt(0) ?? 0;
  const layer = document.createElementNS(svgNS, 'g');
  layer.setAttribute('pointer-events', 'none');
  layer.setAttribute('aria-hidden', 'true');
  const cursor = document.createElementNS(svgNS, 'rect');
  cursor.setAttribute('fill', '#2563eb');
  cursor.setAttribute('width', '2');
  cursor.setAttribute('opacity', '0.75');
  layer.append(cursor);
  const heads = new Map<string, SVGCircleElement>();
  for (const [id, note] of sourceNoteIndex(display.Sheet, scoreId)) {
    const position =
      display.EngravingRules.GNote(note)?.PositionAndShape.AbsolutePosition;
    if (!position) continue;
    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', String(position.x * 10));
    circle.setAttribute('cy', String(position.y * 10));
    circle.setAttribute('r', '7');
    circle.setAttribute('stroke-width', '2');
    circle.setAttribute('fill-opacity', '0.23');
    heads.set(id, circle);
  }
  svg.append(layer);

  const visible = new Map<string, keyof typeof colors>();
  // Repeated visits share the same drawn head. The latest visit replaces
  // the previous grade, while a tie can point to several written heads.
  function paint(
    beat: number,
    grades: ReadonlyMap<string, NoteGrade>,
    ended: boolean,
  ) {
    const next = new Map<string, keyof typeof colors>();
    const current = indexAt(timeline.attacks, beat);
    const visit = timeline.visits[Math.max(0, indexAt(timeline.visits, beat))];
    // Preview one pending chord. Keep its unplayed pitches visible until
    // the scorer closes their input window, even for a very short chord.
    let expected = Math.max(0, current);
    while (
      expected < timeline.attacks.length &&
      timeline.attacks[expected].notes.every((note) => grades.has(note.id))
    )
      expected++;

    for (let i = 0; i < timeline.attacks.length; i++) {
      const attack = timeline.attacks[i];
      if (i > expected) break;
      for (const note of attack.notes) {
        // A new visit to this measure invalidates its previous visual grades.
        // Keep the occurrence grades themselves for the session totals.
        if (
          note.measureIndex === visit.measureIndex &&
          attack.start.value < visit.start.value
        )
          continue;
        const grade = grades.get(note.id);
        for (const id of note.sourceIds) {
          if (grade) next.set(id, grade.status);
          else if (!ended && i === expected) {
            // On a repeat, keep the previous result until the new pass begins.
            if (!next.has(id) || attack.start.value <= beat)
              next.set(id, 'expected');
          } else next.delete(id);
        }
      }
    }
    for (const id of visible.keys()) {
      if (!next.has(id)) {
        heads.get(id)?.remove();
        visible.delete(id);
      }
    }
    for (const [id, status] of next) {
      if (visible.get(id) === status) continue;
      const head = heads.get(id);
      if (!head) continue;
      head.setAttribute('stroke', colors[status]);
      head.setAttribute('fill', colors[status]);
      layer.append(head);
      visible.set(id, status);
    }
  }

  let previous = '';
  const style = svg.style;
  let position = { x: startX, top: 0, bottom: 0 };
  let width = viewport.clientWidth;
  let height = viewport.clientHeight;
  function placeScore() {
    const scale = 10 * display.Zoom;
    const anchor = Math.min(
      width * 0.5,
      Math.max(width * 0.35, startX * scale),
    );
    const left = Math.max(0, position.x * scale - anchor);
    const top =
      position.top * scale -
      Math.max(16, (height - (position.bottom - position.top) * scale) / 2);
    style.translate = `${-left}px ${-top}px`;
  }
  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    placeScore();
  });
  resize.observe(viewport);

  function update(
    beat: number,
    grades: ReadonlyMap<string, NoteGrade>,
    revision: number,
    ended: boolean,
  ) {
    const index = Math.max(0, indexAt(timeline.visits, beat));
    const visit = timeline.visits[index];
    const bar = path[index];
    const key = [
      indexAt(timeline.attacks, beat),
      revision,
      ended,
      visit.start.value,
    ].join('/');
    if (previous !== key) {
      paint(beat, grades, ended);
      previous = key;
    }
    cursor.style.display = bar && !ended ? '' : 'none';
    if (!bar) return;
    const x = bar.xAt(beat);
    position = { x, top: bar.top, bottom: bar.bottom };
    placeScore();
    cursor.setAttribute('x', String(x * 10 - 1));
    cursor.setAttribute('y', String(bar.top * 10));
    cursor.setAttribute('height', String((bar.bottom - bar.top) * 10));
  }
  return {
    update,
    remove() {
      resize.disconnect();
      svg.style.translate = '';
      layer.remove();
    },
  };
}
