import { createFileRoute } from "@tanstack/react-router";
import { TimeDayPage } from "@/features/combined-routine/CombinedRoutinePages";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/combined-routine/time-day")({
  head: () => ({ meta: [{ title: "Combined Routine: Time & Day · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <TimeDayPage />
    </AppShell>
  ),
});
