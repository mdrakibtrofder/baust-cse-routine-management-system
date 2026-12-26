import { ACTIVE_ROUTINE_PROTECTED } from "@/lib/constants";
import { useStore } from "@/lib/store";

/** Generating and cleaning are only allowed on the active semester (set in
 *  Semester Settings), and not while that semester's routine is protected.
 *  `blocked` says why not. */
export function useRoutineSemester() {
  const viewed = useStore((s) => s.semesters.find((x) => x.id === s.active_semester_id));
  const active = useStore((s) => s.semesters.find((x) => x.is_active));
  const blocked = !viewed
    ? "No semester is selected."
    : !active
      ? "No semester is active. Set one active in Semester Settings."
      : viewed.id !== active.id
        ? `${viewed.name} is not the active semester. Switch to ${active.name}, or set ${viewed.name} active in Semester Settings.`
        : ACTIVE_ROUTINE_PROTECTED
          ? `Generate Routine and Clean Routine are turned off for the active semester, ${active.name}.`
          : null;
  return { viewed, active, blocked };
}
