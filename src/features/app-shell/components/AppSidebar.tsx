import { Link, useLocation } from 'react-router';
import {
  CableIcon,
  FolderOpenIcon,
  GaugeIcon,
  LibraryIcon,
  MusicIcon,
} from 'lucide-react';

import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import type { LessonSource } from '@/features/musicxml/lessonCatalog';
import { getLessonPath } from '@/features/musicxml/lessonCatalog';

import { NavMain } from './NavMain';

type AppSidebarProps = {
  defaultLessonPath: string | null;
  lessons: LessonSource[];
  selectedLessonId: string;
};

export function AppSidebar({
  defaultLessonPath,
  lessons,
  selectedLessonId,
}: AppSidebarProps) {
  const location = useLocation();
  const isLessonRoute = location.pathname.startsWith('/lesson/');
  const isInputRoute = location.pathname === '/input';
  const lessonNavItems = lessons.map((lesson) => ({
    title: lesson.title,
    url: getLessonPath(lesson.id),
    isActive: lesson.id === selectedLessonId,
  }));

  const navItems = [
    {
      title: 'Open score',
      url: '/score',
      icon: <FolderOpenIcon />,
      isActive: location.pathname === '/score',
    },
    {
      title: 'Lessons',
      url: defaultLessonPath ?? undefined,
      icon: <LibraryIcon />,
      isActive: isLessonRoute,
      items: lessonNavItems,
    },
    {
      title: 'Calibration',
      icon: <GaugeIcon />,
    },
    {
      title: 'Input',
      url: '/input',
      icon: <CableIcon />,
      isActive: isInputRoute,
    },
  ];

  return (
    <Sidebar variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            {defaultLessonPath ? (
              <SidebarMenuButton size="lg" asChild>
                <Link to={defaultLessonPath}>
                  <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                    <MusicIcon className="size-4" />
                  </div>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">MIDI</span>
                    <span className="truncate text-xs">Dynamics trainer</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            ) : (
              <SidebarMenuButton size="lg" type="button">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <MusicIcon className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">MIDI</span>
                  <span className="truncate text-xs">Dynamics trainer</span>
                </div>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="[scrollbar-width:none]">
        <NavMain items={navItems} />
      </SidebarContent>
    </Sidebar>
  );
}
