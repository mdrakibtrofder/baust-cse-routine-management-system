import { useStore } from "@/lib/store";

/** Generating and cleaning are only allowed on the active semester (set in
 *  Semester Settings). `blocked` says why not when another one is on screen. */
export function useRoutineSemester() {
  const viewed = useStore((s) => s.semesters.find((x) => x.id === s.active_semester_id));
  const active = useStore((s) => s.semesters.find((x) => x.is_active));
  const blocked = !viewed
    ? "No semester is selected."
    : !active
      ? "No semester is active. Set one active in Semester Settings."
      : viewed.id !== active.id
        ? `${viewed.name} is not the active semester. Switch to ${active.name}, or set ${viewed.name} active in Semester Settings.`
        : null;
  return { viewed, active, blocked };
}
