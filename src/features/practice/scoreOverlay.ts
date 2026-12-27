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
    function xAt(offset: number, length: number) {
      let [from, x] = anchors[0];
      for (let i = 1; i < anchors.length; i++) {
        const [to, end] = anchors[i];
        if (offset < to) return x + ((end - x) * (offset - from)) / (to - from);
        from = to;
        x = end;
      }
      return (
        x + ((right - x) * (offset - from)) / Math.max(length - from, 1e-8)
      );
    }
    return { top, bottom, xAt };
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
  const layout = measureLayout(display);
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
  let previousSystem = -1;
  function update(
    beat: number,
    grades: ReadonlyMap<string, NoteGrade>,
    revision: number,
    ended: boolean,
    follow: boolean,
  ) {
    const visit = timeline.visits[Math.max(0, indexAt(timeline.visits, beat))];
    const bar = layout[visit.measureIndex];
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
    if (!bar || ended) return;
    const x = bar.xAt(
      Math.max(0, beat - visit.start.value),
      visit.duration.value,
    );
    cursor.setAttribute('x', String(x * 10 - 1));
    cursor.setAttribute('y', String(bar.top * 10));
    cursor.setAttribute('height', String((bar.bottom - bar.top) * 10));
    if (!follow) {
      previousSystem = -1;
      return;
    }
    const scale = 10 * display.Zoom;
    if (viewport.scrollWidth > viewport.clientWidth) {
      viewport.scrollLeft = x * scale - viewport.clientWidth * 0.35;
    }
    if (previousSystem !== bar.top) {
      previousSystem = bar.top;
      viewport.scrollTop =
        bar.top * scale -
        Math.max(
          16,
          (viewport.clientHeight - (bar.bottom - bar.top) * scale) / 2,
        );
    }
  }
  return { update, remove: () => layer.remove() };
}
