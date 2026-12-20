import { createFileRoute } from "@tanstack/react-router";
import { TeacherGapsPage } from "@/features/insights/GapLoadPages";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/insights/teachers")({
  head: () => ({ meta: [{ title: "Teacher Gaps & Load · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <TeacherGapsPage />
    </AppShell>
  ),
});
