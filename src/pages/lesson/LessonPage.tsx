import { Navigate, useParams, useSearchParams } from 'react-router';

import {
  defaultLesson,
  findLessonById,
  getLessonPath,
} from '@/features/musicxml/lessonCatalog';
import { NoLessonsState } from '@/pages/state/NoLessonsState';

import { ScoreViewer } from './components/ScoreViewer';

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

  const initialPractice = searchParams.get('view') !== 'score';
  return (
    <ScoreViewer
      key={`${selectedLesson.id}-${initialPractice}`}
      source={selectedLesson}
      initialPractice={initialPractice}
    />
  );
}
