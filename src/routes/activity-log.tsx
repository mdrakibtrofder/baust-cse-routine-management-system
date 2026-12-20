import { createFileRoute } from "@tanstack/react-router";
import { ActivityLogPage } from "@/features/activity-log/ActivityLogPage";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/activity-log")({
  head: () => ({ meta: [{ title: "Activity Log · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <ActivityLogPage />
    </AppShell>
  ),
});
