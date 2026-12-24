import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import {
  loadLessonFile,
  type LessonSource,
} from '@/features/musicxml/lessonCatalog';
import type { Lesson } from '@/features/musicxml/lessonModel';
import { parseLessonFromXml } from '@/features/musicxml/musicXmlParser';
import VexFlowStaff from '@/features/vexflowStaff/VexFlowStaff';

type LessonRendererProps = {
  selectedLesson: LessonSource;
};

export default function LessonRenderer({
  selectedLesson,
}: LessonRendererProps) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loadLessonFile(selectedLesson, signal)
      .then((file) => file.text())
      .then((xml) => parseLessonFromXml(xml, selectedLesson.id))
      .then((result) => {
        if (!signal.aborted) setLesson(result);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [selectedLesson]);

  if (failed) {
    return (
      <p role="alert">
        Practice could not load.{' '}
        <Link className="underline" to="?view=score">
          View score
        </Link>
      </p>
    );
  }

  return (
    <section className="flex h-full min-h-0 flex-col">
      {lesson ? <VexFlowStaff lesson={lesson} /> : 'Loading practice…'}
    </section>
  );
}
