import { isSessional } from "./class-move";
import { checkConflicts, type Conflict } from "./conflicts";
import type { AppData, ClassSlot } from "./types";

/** A conflict one of two swapped classes would have at the other's day and time. */
export interface SwapConflict {
  conflict: Conflict;
  side: "A" | "B";
  /** True when the class has this problem only because of the swap. */
  caused: boolean;
}

/** Why `slot` cannot be swapped from a section's routine, or null if it can. */
export const swapBlockedReason = (slot: ClassSlot): string | null =>
  slot.lab_section_id || !slot.section_id
    ? "This class is shared by lab groups, so it cannot be swapped here."
    : null;

/** Whether two classes of one section's routine may trade places: both theory or
 *  both sessional, at different times, and neither shared by lab groups. */
export function canSwapClasses(data: AppData, a: ClassSlot, b: ClassSlot): boolean {
  return (
    a.id !== b.id &&
    !swapBlockedReason(a) &&
    !swapBlockedReason(b) &&
    isSessional(data, a) === isSessional(data, b) &&
    !(a.day === b.day && a.start === b.start && a.end === b.end)
  );
}

/** Conflicts each class would hit at the OTHER class's day/time. Both slots are
 *  ignored, because they move together. */
export function swapConflicts(data: AppData, a: ClassSlot, b: ClassSlot): SwapConflict[] {
  const forSide = (moving: ClassSlot, destination: ClassSlot, side: "A" | "B"): SwapConflict[] => {
    const course = data.courses.find((c) => c.id === moving.course_id);
    const section = data.sections.find((s) => s.id === moving.section_id);
    if (!course || !section) return [];
    const assignment = data.course_section_teachers.find(
      (x) =>
        x.semester_id === data.active_semester_id &&
        x.course_id === moving.course_id &&
        x.section_id === moving.section_id,
    );
    return checkConflicts({
      data,
      course,
      section,
      teacherIds: assignment?.teacher_ids ?? [],
      candidate: {
        day: destination.day,
        start: destination.start,
        end: destination.end,
        room_id: moving.room_id,
        week: moving.week,
      },
      ignoreSlotIds: [a.id, b.id],
    }).map((conflict) => ({
      conflict,
      side,
      // The room stays the same, and so may the day.
      caused:
        conflict.type !== "room_capacity" &&
        conflict.type !== "room_type" &&
        !(conflict.type === "self_duplicate" && moving.day === destination.day),
    }));
  };
  return [...forSide(a, b, "A"), ...forSide(b, a, "B")];
}
