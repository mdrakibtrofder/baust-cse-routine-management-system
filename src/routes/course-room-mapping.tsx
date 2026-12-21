import { createFileRoute } from "@tanstack/react-router";
import { CourseRoomMappingPage } from "@/features/priority-classes/CourseRoomMappingPage";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/course-room-mapping")({
  head: () => ({ meta: [{ title: "Course Room Mapping · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <CourseRoomMappingPage />
    </AppShell>
  ),
});
