import { useRef, useState } from 'react';
import { FileMusicIcon, FolderOpenIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ScoreViewer } from './components/ScoreViewer';

export default function LocalScorePage() {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [revision, setRevision] = useState(0);

  function openFile(next?: File) {
    if (!next) return;
    setFile(next);
    setRevision((value) => value + 1);
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        openFile(event.dataTransfer.files[0]);
      }}
    >
      <input
        hidden
        ref={picker}
        type="file"
        accept=".musicxml,.xml,.mxl"
        onChange={(event) => {
          openFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {file ? (
        <div className="flex items-center justify-between gap-3">
          <h1 className="truncate font-medium" title={file.name}>
            {file.name}
          </h1>
          <Button variant="outline" onClick={() => picker.current?.click()}>
            <FolderOpenIcon /> Open another file
          </Button>
        </div>
      ) : (
        <section className="flex flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-8 text-center">
          <FileMusicIcon className="size-10 text-primary" />
          <h1 className="text-xl font-semibold">Open a MusicXML score</h1>
          <p className="text-muted-foreground text-sm">
            Drop a .musicxml, .xml or .mxl file here to view it on this device.
          </p>
          <Button onClick={() => picker.current?.click()}>
            <FolderOpenIcon /> Choose file
          </Button>
          <p className="text-xs text-muted-foreground">
            Files stay in your browser. Choose Practice setup after opening a
            score.
          </p>
        </section>
      )}
      {file && <ScoreViewer key={revision} source={file} />}
    </div>
  );
}
