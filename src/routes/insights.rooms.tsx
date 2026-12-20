import { createFileRoute } from "@tanstack/react-router";
import { EmptyRoomsPage } from "@/features/insights/EmptyRoomsPage";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/insights/rooms")({
  head: () => ({ meta: [{ title: "Empty Rooms · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <EmptyRoomsPage />
    </AppShell>
  ),
});
