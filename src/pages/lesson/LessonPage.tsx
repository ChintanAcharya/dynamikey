import { Navigate, useParams } from 'react-router';

import {
  defaultLesson,
  findLessonById,
  getLessonPath,
} from '@/features/musicxml/lessonCatalog';
import { NoLessonsState } from '@/pages/state/NoLessonsState';

import { ScoreViewer } from './components/ScoreViewer';

export function LessonPage() {
  const { id } = useParams();
  const selectedLesson = findLessonById(id);

  if (!selectedLesson) {
    if (!defaultLesson) {
      return <NoLessonsState />;
    }

    return <Navigate to={getLessonPath(defaultLesson.id)} replace />;
  }

  return <ScoreViewer key={selectedLesson.id} source={selectedLesson} />;
}
