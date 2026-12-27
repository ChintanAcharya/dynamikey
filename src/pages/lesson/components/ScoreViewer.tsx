import {
  Component,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MinusIcon, PlusIcon, RotateCwIcon } from 'lucide-react';
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { Link } from 'react-router';
import type { PracticeSettings, PracticeSource } from './PracticeSetup';

import { Button } from '@/components/ui/button';
import {
  loadLessonFile,
  type LessonSource,
} from '@/features/musicxml/lessonCatalog';
import { prepareScore } from '@/features/musicxml/scoreLoader';

const PracticeSetup = lazy(() => import('./PracticeSetup'));

type ScoreSource = LessonSource | File;

const layouts = ['Wrapped', 'Horizontal'] as const;
type Layout = (typeof layouts)[number];

export function ScoreViewer({
  source,
  initialPractice = false,
}: {
  source: ScoreSource;
  initialPractice?: boolean;
}) {
  const [layout, setLayout] = useState<Layout>('Wrapped');
  const [retry, setRetry] = useState(0);

  const [settings, setSettings] = useState<PracticeSettings>({
    order: 'performed',
  });
  const [showSetup, setShowSetup] = useState(initialPractice);

  // OSMD requires the horizontal layout option before loading the document.
  return (
    <ScoreCanvas
      key={`${layout}-${retry}`}
      source={source}
      settings={settings}
      onSettingsChange={setSettings}
      showSetup={showSetup}
      onToggleSetup={() => setShowSetup(!showSetup)}
      layout={layout}
      onLayoutChange={setLayout}
      onRetry={() => setRetry((value) => value + 1)}
    />
  );
}

type CanvasProps = {
  source: ScoreSource;
  settings: PracticeSettings;
  onSettingsChange: (settings: PracticeSettings) => void;
  showSetup: boolean;
  onToggleSetup: () => void;
  layout: Layout;
  onLayoutChange: (layout: Layout) => void;
  onRetry: () => void;
};

function ScoreCanvas({
  source,
  layout,
  onLayoutChange,
  onRetry,
  settings,
  onSettingsChange,
  showSetup,
  onToggleSetup,
}: CanvasProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [practice, setPractice] = useState<PracticeSource | null>(null);
  const ready = !!practice;
  const [zoom, setZoom] = useState(100);
  const display = useRef<OpenSheetMusicDisplay | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let stage = 'open the file';
    let instance: OpenSheetMusicDisplay | undefined;

    async function open() {
      const file =
        source instanceof File ? source : await loadLessonFile(source, signal);
      if (signal.aborted) return;
      const { xml, warnings, partCount, measureCount } =
        await prepareScore(file);
      if (signal.aborted) return;
      stage = 'load the notation';
      const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
      if (!container.current || signal.aborted) return;
      instance = new OpenSheetMusicDisplay(container.current, {
        backend: 'svg',
        autoResize: true,
        renderSingleHorizontalStaffline: layout === 'Horizontal',
        newSystemFromXML: layout === 'Wrapped',
        newSystemFromNewPageInXML: layout === 'Wrapped',
        disableCursor: true,
        followCursor: false,
      });
      await instance.load(xml);
      if (signal.aborted) return;
      stage = 'draw the score';
      const { SheetErrors, SourceMeasures } = instance.Sheet;
      if (!SourceMeasures.length) throw new Error('No measures were found.');
      if (
        instance.Sheet.Instruments.length !== partCount ||
        SourceMeasures.length !== measureCount
      ) {
        warnings.push(
          'The imported part or measure count differs from the file. Some notation may be missing.',
        );
      }
      instance.OnRender = () => {
        if (!signal.aborted)
          setPractice(
            (previous) =>
              previous && { ...previous, render: previous.render + 1 },
          );
      };
      instance.render();
      display.current = instance;
      setWarnings([
        ...warnings,
        ...SheetErrors.Errors,
        ...Object.entries(SheetErrors.measureErrors).flatMap(
          ([number, errors]) =>
            errors.map((message) => `Measure ${number} — ${message}`),
        ),
      ]);
      const scoreId =
        source instanceof File
          ? JSON.stringify([source.name, source.size, source.lastModified])
          : source.path;
      if (viewport.current)
        setPractice({
          sheet: instance.Sheet,
          xml,
          scoreId,
          display: instance,
          viewport: viewport.current,
          render: 0,
        });
    }

    open().catch((reason: unknown) => {
      if (signal.aborted) return;
      instance?.destroy();
      instance = undefined;
      const detail = reason instanceof Error ? reason.message : String(reason);
      setError(`Could not ${stage}. ${detail}`);
    });
    return () => {
      controller.abort();
      display.current = null;
      instance?.destroy();
    };
  }, [source, layout]);

  function changeZoom(next: number) {
    const scroller = viewport.current;
    if (!display.current || !scroller) return;
    try {
      const x = scroller.scrollLeft / scroller.scrollWidth;
      const y = scroller.scrollTop / scroller.scrollHeight;
      display.current.Zoom = next / 100;
      display.current.render();
      scroller.scrollLeft = x * scroller.scrollWidth;
      scroller.scrollTop = y * scroller.scrollHeight;
      setZoom(next);
    } catch {
      display.current.AutoResizeEnabled = false;
      setPractice(null);
      setError('Could not redraw this score at the selected zoom.');
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex gap-1 rounded-lg bg-muted p-1"
          role="group"
          aria-label="Score layout"
        >
          {layouts.map((label) => (
            <Button
              key={label}
              size="sm"
              variant={layout === label ? 'outline' : 'ghost'}
              aria-pressed={layout === label}
              onClick={() => onLayoutChange(label)}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button
          size="sm"
          variant={showSetup && ready ? 'secondary' : 'default'}
          aria-expanded={showSetup && ready}
          disabled={!ready}
          onClick={onToggleSetup}
        >
          {showSetup && ready ? 'Close practice' : 'Practice setup'}
        </Button>
        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Zoom out"
            disabled={!ready || zoom <= 50}
            onClick={() => changeZoom(zoom - 10)}
          >
            <MinusIcon />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Reset zoom"
            disabled={!ready}
            onClick={() => changeZoom(100)}
          >
            {zoom}%
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Zoom in"
            disabled={!ready || zoom >= 200}
            onClick={() => changeZoom(zoom + 10)}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>
      {error ? (
        <div className="space-y-3 rounded-xl border p-5">
          <p role="alert" className="text-sm break-words">
            {error}
          </p>
          <div className="flex gap-2">
            <Button onClick={onRetry}>
              <RotateCwIcon /> Retry
            </Button>
            {!(source instanceof File) && (
              <Button variant="outline" asChild>
                <Link to="/score">Open another file</Link>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {practice && showSetup && (
            <PracticeBoundary>
              <Suspense
                fallback={<p role="status">Reading practice timeline…</p>}
              >
                <PracticeSetup
                  source={practice}
                  settings={settings}
                  onChange={onSettingsChange}
                  hasImportWarnings={warnings.length > 0}
                />
              </Suspense>
            </PracticeBoundary>
          )}
          {warnings.length > 0 && (
            <details className="max-h-32 shrink-0 overflow-auto rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer">
                Review {warnings.length} import{' '}
                {warnings.length === 1 ? 'warning' : 'warnings'}
              </summary>
              <ul className="mt-2 list-disc pl-5">
                {warnings.map((message, index) => (
                  <li key={index}>{message}</li>
                ))}
              </ul>
            </details>
          )}
          {!ready && (
            <p role="status" className="text-sm text-muted-foreground">
              Opening score…
            </p>
          )}
          <div
            className="min-h-80 flex-1 basis-0 overflow-auto rounded-xl border bg-white text-black"
            ref={viewport}
            tabIndex={0}
            aria-label="Sheet music"
          >
            <div ref={container} />
          </div>
        </>
      )}
    </section>
  );
}

// Keep the rendered score available if practice fails to load or initialize.
class PracticeBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <p role="alert" className="text-sm">
          Practice is unavailable. You can still read the score.
        </p>
      );
    }
    return this.props.children;
  }
}
