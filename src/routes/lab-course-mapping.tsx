import { createFileRoute } from "@tanstack/react-router";
import { LabCourseMappingPage } from "@/features/priority-classes/LabCourseMappingPage";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/lab-course-mapping")({
  head: () => ({ meta: [{ title: "Lab Course with Class Mapping · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <LabCourseMappingPage />
    </AppShell>
  ),
});
