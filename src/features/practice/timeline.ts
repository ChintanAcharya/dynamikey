import { TieTypes, type MusicSheet, type Note } from 'opensheetmusicdisplay';
import { buildMaps } from './maps';
import type {
  Attack,
  PracticeNote,
  PracticeOrder,
  PracticeTimeline,
  Quarter,
  TimelineIssue,
} from './model';
import { readPitchMappings } from './pitches';
import { equal, fromWhole, plus } from './quarters';
import { buildVisits } from './visits';

function* writtenNotes(
  sheet: MusicSheet,
  scoreId: string,
  measureIndex: number,
) {
  const measure = sheet.SourceMeasures[measureIndex];
  // Cross-staff voices can be linked to multiple staff entries.
  const seen = new Set<Note>();
  for (const [
    position,
    column,
  ] of measure.VerticalSourceStaffEntryContainers.entries()) {
    for (const entry of column.StaffEntries) {
      if (!entry) continue;
      for (const [event, voiceEntry] of entry.VoiceEntries.entries()) {
        const voice = voiceEntry.ParentVoice.VoiceId;
        for (const [chord, note] of voiceEntry.Notes.entries()) {
          if (seen.has(note) || note.isRest()) continue;
          seen.add(note);
          const staff = note.ParentStaff.Id;
          const partId = note.ParentStaff.ParentInstrument.IdString;
          const sourceId = JSON.stringify([
            scoreId,
            partId,
            measureIndex,
            staff,
            voice,
            position,
            event,
            chord,
          ]);
          yield {
            sourceId,
            note,
            partId,
            staff,
            voice,
            offset: fromWhole(column.Timestamp),
          };
        }
      }
    }
  }
}

/** Resolve written IDs to OSMD source objects without retaining stale SVG nodes. */
export function sourceNoteIndex(sheet: MusicSheet, scoreId: string) {
  const index = new Map<string, Note>();
  for (const i of sheet.SourceMeasures.keys()) {
    for (const { sourceId, note } of writtenNotes(sheet, scoreId, i))
      index.set(sourceId, note);
  }
  return index;
}

type Sustain = { target: PracticeNote; end: Quarter };

export function buildTimeline(
  sheet: MusicSheet,
  xml: string,
  scoreId: string,
  order: PracticeOrder = 'performed',
): PracticeTimeline {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const parts = sheet.Instruments.map((part) => ({
    id: part.IdString,
    name: part.Name || part.IdString,
    staffCount: part.Staves.length,
  }));
  const issues: TimelineIssue[] = [];
  const sequence = buildVisits(sheet, document, order, issues);
  const maps = buildMaps(sheet, sequence.visits);
  const transpose = readPitchMappings(document, issues);
  const attacks: Attack[] = [];
  const pending = new Map<Note, Sustain>();
  const pendingByPitch = new Map<string, Sustain>();

  for (const [visitIndex, visit] of sequence.visits.entries()) {
    const { measureIndex } = visit;
    for (const { note, offset, partId, staff, voice, sourceId } of writtenNotes(
      sheet,
      scoreId,
      measureIndex,
    )) {
      if (
        note.IsGraceNote ||
        note.ParentVoiceEntry.IsGrace ||
        note.IsCueNote ||
        !note.isVisible()
      )
        continue;
      const start = plus(visit.start, offset);
      const duration = fromWhole(note.Length);
      if (
        duration.value <= 0 ||
        offset.value < 0 ||
        offset.value >= visit.duration.value
      ) {
        issues.push({
          partId,
          staff,
          blocking: true,
          message: 'A note has an invalid onset or duration.',
        });
        continue;
      }
      // OSMD's pitch zero is C0, one octave above MIDI zero.
      const writtenMidi = note.Pitch?.getHalfTone() + 12;
      const midiNote = writtenMidi + transpose(partId, measureIndex, staff);
      if (!Number.isInteger(midiNote) || midiNote < 0 || midiNote > 127) {
        issues.push({
          partId,
          staff,
          blocking: true,
          message: 'A note cannot be mapped to a MIDI key.',
        });
        continue;
      }

      // A second ending can have an incoming tie with no written predecessor
      // in OSMD. Only continue it from the same pitch at the exact played end.
      const key = JSON.stringify([partId, staff, voice, midiNote]);
      const sustain =
        pending.get(note) ??
        (note.TieStopWithoutStartDirection !== undefined
          ? pendingByPitch.get(key)
          : undefined);
      let target: PracticeNote;
      if (
        sustain &&
        equal(sustain.end, start) &&
        sustain.target.midiNote === midiNote
      ) {
        target = sustain.target;
        target.sourceIds.push(sourceId);
        target.duration = plus(target.duration, duration);
      } else {
        target = {
          id: `${sourceId}@${visitIndex}`,
          sourceIds: [sourceId],
          partId,
          staff,
          voice,
          measureIndex,
          midiNote,
          writtenMidi,
          duration,
          velocityTarget: maps.velocityAt(start.value, partId, staff),
        };
        const last = attacks.at(-1);
        if (last && equal(last.start, start)) last.notes.push(target);
        else attacks.push({ start, notes: [target] });
      }
      pending.delete(note);
      pendingByPitch.delete(key);
      for (const tie of note.NoteTies) {
        if (tie.Type !== TieTypes.SIMPLE) continue;
        const next = tie.Notes[tie.Notes.indexOf(note) + 1];
        if (next) {
          const continuation = { target, end: plus(start, duration) };
          pending.set(next, continuation);
          pendingByPitch.set(key, continuation);
        }
      }
    }
  }
  return selectTimeline({
    ...sequence,
    parts,
    attacks,
    maps,
    issues,
    warnings: [],
    canGrade: false,
  });
}

/** Select from the full timeline. The measure spans and expression maps stay intact. */
export function selectTimeline(
  timeline: PracticeTimeline,
  partId?: string,
  staff?: number,
): PracticeTimeline {
  const matches = (item: { partId?: string; staff?: number }) =>
    (partId === undefined ||
      item.partId === undefined ||
      item.partId === partId) &&
    (staff === undefined || item.staff === undefined || item.staff === staff);
  const attacks = timeline.attacks
    .map(({ start, notes }) => ({ start, notes: notes.filter(matches) }))
    .filter(({ notes }) => notes.length);
  const issues = timeline.issues.filter(matches);
  const warnings = new Set(issues.map((issue) => issue.message));
  if (!attacks.length)
    warnings.add('No playable pitches in the current selection.');
  return {
    ...timeline,
    attacks,
    warnings: Array.from(warnings),
    canGrade: attacks.length > 0 && !issues.some((issue) => issue.blocking),
  };
}
