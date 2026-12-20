import { createFileRoute } from "@tanstack/react-router";
import { SectionGapsPage } from "@/features/insights/GapLoadPages";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/insights/sections")({
  head: () => ({ meta: [{ title: "Section Gaps & Load · Routine Manager" }] }),
  component: () => (
    <AppShell>
      <SectionGapsPage />
    </AppShell>
  ),
});
