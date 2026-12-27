import type { LessonSource } from '@/features/musicxml/lessonCatalog';

export function lessonView(lesson: LessonSource | null, view: string | null) {
  if (view === 'score') return 'score';
  if (
    lesson?.hasOriginalPractice &&
    (view === 'practice' || import.meta.env.VITE_LEGACY_PRACTICE === 'true')
  ) {
    return 'legacy';
  }
  return 'interactive';
}
