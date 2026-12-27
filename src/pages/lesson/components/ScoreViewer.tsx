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

export function ScoreViewer({ source }: { source: ScoreSource }) {
  const [retry, setRetry] = useState(0);
  return (
    <ScoreCanvas
      key={retry}
      source={source}
      onRetry={() => setRetry((value) => value + 1)}
    />
  );
}

function ScoreCanvas({
  source,
  onRetry,
}: {
  source: ScoreSource;
  onRetry: () => void;
}) {
  const [settings, setSettings] = useState<PracticeSettings>({
    order: 'performed',
  });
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
        renderSingleHorizontalStaffline: true,
        newSystemFromXML: false,
        newSystemFromNewPageInXML: false,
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
  }, [source]);

  function changeZoom(next: number) {
    if (!display.current) return;
    try {
      display.current.Zoom = next / 100;
      display.current.render();
      setZoom(next);
    } catch {
      display.current.AutoResizeEnabled = false;
      setPractice(null);
      setError('Could not redraw this score at the selected zoom.');
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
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
          {practice && (
            <PracticeBoundary>
              <Suspense
                fallback={<p role="status">Reading practice timeline…</p>}
              >
                <PracticeSetup
                  source={practice}
                  settings={settings}
                  onChange={setSettings}
                  hasImportWarnings={warnings.length > 0}
                >
                  <div className="ml-auto flex items-center gap-1">
                    <Button
                      size="icon-sm"
                      variant="outline"
                      aria-label="Zoom out"
                      disabled={zoom <= 50}
                      onClick={() => changeZoom(zoom - 10)}
                    >
                      <MinusIcon />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Reset zoom"
                      onClick={() => changeZoom(100)}
                    >
                      {zoom}%
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      aria-label="Zoom in"
                      disabled={zoom >= 200}
                      onClick={() => changeZoom(zoom + 10)}
                    >
                      <PlusIcon />
                    </Button>
                  </div>
                </PracticeSetup>
              </Suspense>
            </PracticeBoundary>
          )}
          {warnings.length > 0 && (
            <details className="max-h-32 shrink-0 overflow-auto [scrollbar-width:none] rounded-lg border p-3 text-sm">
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
            className="min-h-0 flex-1 basis-0 overflow-clip select-none rounded-xl border bg-white text-black"
            ref={viewport}
            role="region"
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
