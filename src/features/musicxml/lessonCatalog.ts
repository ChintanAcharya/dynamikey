export type LessonSource = {
  id: string;
  title: string;
  path: string;
  hasOriginalPractice: boolean;
};

// Only the original exercises are known to work with the legacy parser.
const originalPracticeFiles = new Set([
  'capstone-etude.musicxml',
  'cresc-basic.musicxml',
  'cresc-dim-combined.musicxml',
  'cresc-etude-waves.musicxml',
  'cresc-gentle.musicxml',
  'dim-basic.musicxml',
  'dim-cresc-combined.musicxml',
  'dim-etude-whispers.musicxml',
  'dim-gentle.musicxml',
  'static-contrast.musicxml',
  'static-loud.musicxml',
  'static-soft.musicxml',
]);

// Preserve binary MXL data and XML encodings until the score is opened.
const lessonUrls = import.meta.glob<string>('/lessons/*.{musicxml,xml,mxl}', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
});

/** Convert a lesson file stem into a human-friendly title. */
function toTitle(slug: string) {
  return slug
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function buildCatalog(): LessonSource[] {
  const paths = Object.keys(lessonUrls);
  const usedIds = new Set<string>();
  const lessons: LessonSource[] = [];
  // Reserve existing .musicxml routes before disambiguating other formats.
  const originals = paths.filter((path) => path.endsWith('.musicxml'));
  const others = paths.filter((path) => !path.endsWith('.musicxml'));
  for (const path of [...originals, ...others]) {
    const fileName = path.slice(path.lastIndexOf('/') + 1);
    const stem = fileName.slice(0, fileName.lastIndexOf('.'));
    let id = stem;
    if (usedIds.has(id)) {
      id = fileName;
      while (usedIds.has(id)) id += '-';
    }
    usedIds.add(id);
    lessons.push({
      id,
      title: id === stem ? toTitle(stem) : fileName,
      path,
      hasOriginalPractice: originalPracticeFiles.has(fileName),
    });
  }
  return lessons.sort((a, b) => a.path.localeCompare(b.path));
}

export const lessons = buildCatalog();
export const defaultLesson = lessons[0] ?? null;

export function findLessonById(id: string | undefined) {
  return lessons.find((lesson) => lesson.id === id) ?? null;
}

export async function loadLessonFile(
  lesson: LessonSource,
  signal?: AbortSignal,
) {
  const response = await fetch(lessonUrls[lesson.path], { signal });
  if (!response.ok)
    throw new Error(`Could not fetch ${lesson.title} (${response.status}).`);
  return response.blob();
}

export function getLessonPath(id: string) {
  return `/lesson/${encodeURIComponent(id)}`;
}
