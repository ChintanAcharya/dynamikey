import { type ReactNode, useMemo } from 'react';
import { PracticePlayer } from './PracticePlayer';
import type { MusicSheet, OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { formatMidiNote } from '@/features/input/lib/noteUtils';
import type {
  PracticeOrder,
  PracticeTimeline,
} from '@/features/practice/model';
import { buildTimeline, selectTimeline } from '@/features/practice/timeline';

export type PracticeSettings = {
  order: PracticeOrder;
  partId?: string;
  staff?: number;
};

export type PracticeSource = {
  sheet: MusicSheet;
  display: OpenSheetMusicDisplay;
  viewport: HTMLDivElement;
  render: number;
  xml: string;
  scoreId: string;
};

type Props = {
  children: ReactNode;
  source: PracticeSource;
  settings: PracticeSettings;
  onChange: (settings: PracticeSettings) => void;
  hasImportWarnings: boolean;
};

function readTimeline(
  sheet: MusicSheet,
  xml: string,
  scoreId: string,
  order: PracticeOrder,
) {
  try {
    return buildTimeline(sheet, xml, scoreId, order);
  } catch (error) {
    return error instanceof Error
      ? error
      : new Error('Unable to read score timing.');
  }
}

function summary(timeline: PracticeTimeline) {
  if (!timeline.canGrade)
    return 'No reliable practice targets for this selection.';
  const count = timeline.attacks.reduce(
    (sum, group) => sum + group.notes.length,
    0,
  );
  const first = timeline.attacks[0];
  const notes = first?.notes
    .map((note) => formatMidiNote(note.midiNote))
    .join(', ');
  const measures = timeline.visits.length;
  return [
    `${measures} ${measures === 1 ? 'measure' : 'measures'}`,
    `${count} ${count === 1 ? 'note' : 'notes'}`,
    notes && `Starts on ${notes}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

const selectClass =
  'h-8 max-w-52 truncate rounded-md border bg-background px-2 text-sm';

export default function PracticeSetup({
  children,
  source,
  settings,
  onChange,
  hasImportWarnings,
}: Props) {
  const { order, partId, staff } = settings;
  const { sheet, xml, scoreId } = source;
  const result = useMemo(
    () => readTimeline(sheet, xml, scoreId, order),
    [sheet, xml, scoreId, order],
  );
  const selection = useMemo(
    () =>
      result instanceof Error ? null : selectTimeline(result, partId, staff),
    [result, partId, staff],
  );
  const part =
    selection?.parts.length === 1
      ? selection.parts[0]
      : selection?.parts.find((item) => item.id === partId);
  const blocked = hasImportWarnings || !selection?.canGrade;
  return (
    <section
      className="shrink-0 space-y-2 rounded-lg border bg-muted/30 p-3 text-sm"
      aria-label="Practice controls"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {selection && selection.parts.length > 1 && (
          <label className="flex items-center gap-1.5">
            Part
            <select
              className={selectClass}
              value={partId ?? ''}
              onChange={(event) =>
                onChange({ order, partId: event.target.value || undefined })
              }
            >
              <option value="">All parts</option>
              {selection.parts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {part && part.staffCount > 1 && (
          <label className="flex items-center gap-1.5">
            Staff
            <select
              className={selectClass}
              value={staff ?? ''}
              onChange={(event) =>
                onChange({
                  ...settings,
                  staff: Number(event.target.value) || undefined,
                })
              }
            >
              <option value="">All staves</option>
              {Array.from({ length: part.staffCount }, (_, i) => (
                <option key={i} value={i + 1}>
                  Staff {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex items-center gap-1.5">
          Order
          <select
            className={selectClass}
            value={selection?.order ?? order}
            onChange={(event) =>
              onChange({
                ...settings,
                order: event.target.value as PracticeOrder,
              })
            }
          >
            <option value="performed">Follow repeats</option>
            <option value="written">Written order</option>
          </select>
        </label>
        <p
          role="status"
          className="order-last w-full text-muted-foreground xl:order-none xl:w-auto [@media(max-height:500px)]:sr-only"
        >
          {selection && summary(selection)}
        </p>
        {children}
      </div>
      {blocked || !selection ? (
        <p className="text-xs text-muted-foreground">
          Grading is unavailable for this selection.
          {hasImportWarnings && ' Review the import warnings.'}
        </p>
      ) : (
        <PracticePlayer
          key={JSON.stringify([partId, staff, order])}
          source={source}
          timeline={selection}
        />
      )}
      {result instanceof Error && <p role="alert">{result.message}</p>}
      {selection && selection.warnings.length > 0 && (
        <ul className="max-h-24 list-disc overflow-auto [scrollbar-width:none] pl-5">
          {selection.warnings.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
