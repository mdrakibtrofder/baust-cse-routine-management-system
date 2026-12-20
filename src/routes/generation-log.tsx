import { createFileRoute } from "@tanstack/react-router";
import { GenerationLogPage } from "@/features/routine/GenerationLogPage";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/generation-log")({
  head: () => ({ meta: [{ title: "Last Generation Log · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <GenerationLogPage />
    </AppShell>
  ),
});
