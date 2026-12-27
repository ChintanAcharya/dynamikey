import { Suspense } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router';

import { AppSidebar } from '@/features/app-shell/components/AppSidebar';
import { InputRuntimeProvider } from '@/features/input/InputRuntimeContext';
import {
  defaultLesson,
  findLessonById,
  getLessonPath,
  lessons,
} from '@/features/musicxml/lessonCatalog';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { lessonView } from '@/pages/lesson/lessonView';

export function AppLayout() {
  const location = useLocation();
  const { id } = useParams();
  const selectedLesson = findLessonById(id);
  const defaultLessonPath = defaultLesson
    ? getLessonPath(defaultLesson.id)
    : null;
  const isInputRoute = location.pathname === '/input';
  const [searchParams] = useSearchParams();
  const isLegacy =
    lessonView(selectedLesson, searchParams.get('view')) === 'legacy';
  const breadcrumbTitle = isInputRoute
    ? 'Input'
    : (selectedLesson?.title ?? 'Open score');

  return (
    <InputRuntimeProvider>
      <SidebarProvider>
        <AppSidebar
          defaultLessonPath={defaultLessonPath}
          lessons={lessons}
          selectedLessonId={selectedLesson?.id ?? ''}
        />
        <SidebarInset className="min-w-0">
          <header className="flex h-16 shrink-0 items-center gap-2">
            <div className="flex min-w-0 items-center gap-2 px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator
                orientation="vertical"
                className="mr-2 data-[orientation=vertical]:h-4"
              />
              <Breadcrumb>
                <BreadcrumbList>
                  {selectedLesson ? (
                    <>
                      <BreadcrumbItem className="hidden md:block">
                        {defaultLessonPath ? (
                          <BreadcrumbLink asChild>
                            <Link to={defaultLessonPath}>Lessons</Link>
                          </BreadcrumbLink>
                        ) : (
                          <BreadcrumbPage>Lessons</BreadcrumbPage>
                        )}
                      </BreadcrumbItem>
                      <BreadcrumbSeparator className="hidden md:block" />
                    </>
                  ) : null}
                  <BreadcrumbItem>
                    <BreadcrumbPage className="line-clamp-1">
                      {breadcrumbTitle}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            </div>
            {selectedLesson?.hasOriginalPractice && (
              <Button className="mr-4 ml-auto" variant="outline" asChild>
                <Link to={isLegacy ? '?view=score' : '?view=practice'}>
                  {isLegacy ? 'View score' : 'Original practice'}
                </Link>
              </Button>
            )}
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 pt-0">
            <Suspense fallback={<RouteContentSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </InputRuntimeProvider>
  );
}

function RouteContentSkeleton() {
  return (
    <section className="flex flex-1 flex-col gap-4">
      <Skeleton className="h-12 w-48 rounded-2xl" />
      <Skeleton className="min-h-64 flex-1 rounded-3xl" />
    </section>
  );
}
