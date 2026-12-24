import type { TimelineIssue } from './model';

// OSMD retains only the last transpose instruction for the entire instrument.
// Map each measure to its active offsets. Staff zero is the part-wide default.
export function readPitchMappings(xml: Document, issues: TimelineIssue[]) {
  const mappings = new Map<string, Map<number, number>[]>();
  for (const part of xml.querySelectorAll('score-partwise > part')) {
    const partId = part.id;
    let offsets = new Map<number, number>();
    const measures: Map<number, number>[] = [];
    mappings.set(partId, measures);
    for (const measure of part.querySelectorAll(':scope > measure')) {
      for (const instruction of measure.querySelectorAll(
        'attributes > transpose',
      )) {
        const staff = Number(instruction.getAttribute('number'));
        const chromatic = Number(
          instruction.querySelector('chromatic')?.textContent,
        );
        const octaves = Number(
          instruction.querySelector('octave-change')?.textContent ?? 0,
        );
        const offset = chromatic + octaves * 12;
        if (
          !Number.isInteger(offset) ||
          instruction.querySelector('double') ||
          instruction.matches('note ~ attributes > transpose')
        ) {
          issues.push({
            partId,
            staff: staff || undefined,
            blocking: true,
            message:
              'This transposition cannot be mapped reliably to a keyboard.',
          });
        }
        offsets = staff ? new Map(offsets) : new Map();
        offsets.set(staff, offset);
      }
      measures.push(offsets);
    }

    // Unpitched display positions look like pitched notes in OSMD. It
    // also reads ties from <tied> rather than playback-only <tie> elements.
    const blocked = new Set<number>();
    for (const element of part.querySelectorAll(
      'note > unpitched, pitch > alter, note > tie',
    )) {
      if (
        element.localName === 'alter' &&
        Number.isInteger(Number(element.textContent))
      )
        continue;
      const note = element.closest('note');
      if (!note) continue;
      const staff = Number(note.querySelector('staff')?.textContent ?? 1);
      if (blocked.has(staff)) continue;
      const tie = element.localName === 'tie';
      if (tie && note.querySelector('notations > tied')) continue;
      blocked.add(staff);
      issues.push({
        partId,
        staff,
        blocking: true,
        message: tie
          ? 'Playback ties without written tie marks cannot be verified.'
          : 'Unpitched or microtonal notes cannot be graded on a MIDI keyboard.',
      });
    }
    if (part.querySelector('grace, cue, ornaments')) {
      issues.push({
        partId,
        blocking: false,
        message:
          'Grace notes, cue notes and ornament embellishments are excluded from grading.',
      });
    }
  }
  return (partId: string, index: number, staff: number) => {
    const offsets = mappings.get(partId)?.[index];
    return offsets?.get(staff) ?? offsets?.get(0) ?? 0;
  };
}
