import { createFileRoute } from "@tanstack/react-router";
import { SkippedClassesPage } from "@/features/skipped-classes/SkippedClassesPage";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/skipped-classes")({
  head: () => ({ meta: [{ title: "Skipped Classes · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <SkippedClassesPage />
    </AppShell>
  ),
});
