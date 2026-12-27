import { lazy, Suspense } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';

import {
  defaultLesson,
  findLessonById,
  getLessonPath,
} from '@/features/musicxml/lessonCatalog';
import { NoLessonsState } from '@/pages/state/NoLessonsState';

import { ScoreViewer } from './components/ScoreViewer';
import { lessonView } from './lessonView';

const LessonRenderer = lazy(() => import('./components/LessonRenderer'));

export function LessonPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const selectedLesson = findLessonById(id);

  if (!selectedLesson) {
    if (!defaultLesson) {
      return <NoLessonsState />;
    }

    return <Navigate to={getLessonPath(defaultLesson.id)} replace />;
  }

  const view = lessonView(selectedLesson, searchParams.get('view'));
  if (view !== 'legacy') {
    return (
      <ScoreViewer
        key={`${selectedLesson.id}-${view}`}
        source={selectedLesson}
        initialPractice={view === 'interactive'}
      />
    );
  }

  return (
    <Suspense fallback={<div>Loading...</div>}>
      <div className="flex h-full min-h-0 flex-col">
        <LessonRenderer
          key={selectedLesson.id}
          selectedLesson={selectedLesson}
        />
      </div>
    </Suspense>
  );
}
