import { createFileRoute } from "@tanstack/react-router";
import { LevelTermPage } from "@/features/combined-routine/CombinedRoutinePages";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/combined-routine/level-term")({
  head: () => ({ meta: [{ title: "Combined Routine: Level-Term · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <LevelTermPage />
    </AppShell>
  ),
});
