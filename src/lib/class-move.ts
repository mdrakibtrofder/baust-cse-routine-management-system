import { checkConflicts, timesOverlap, type Conflict } from "./conflicts";
import { slotSectionIds } from "./routine-scope";
import { COURSE_TYPE_INFO, type AppData, type ClassSlot, type Period } from "./types";

/** A blank place on a section routine where a class can be dropped. */
export interface DropTarget {
  day: string;
  start: string;
  end: string;
  /** Teacher/room problems the move would cause; empty when it is free. */
  conflicts: Conflict[];
}

export const dropKey = (day: string, periodId: string) => `${day}|${periodId}`;

/** Theory classes of a real section can be dragged. Lab-group meetings cannot
 *  (they are shared by several sections), nor can locked classes. */
export function isMovable(data: AppData, slot: ClassSlot): boolean {
  if (slot.locked || slot.lab_section_id || !slot.section_id) return false;
  const course = data.courses.find((c) => c.id === slot.course_id);
  return !!course && COURSE_TYPE_INFO[course.course_type].roomKind === "theory";
}

/** Every blank place `slot` fits in, keyed by `dropKey` of the first column it
 *  would cover. A class spanning several columns needs that many in a row. */
export function findDropTargets(
  data: AppData,
  slot: ClassSlot,
  columns: Period[],
  isBreak: (periodId: string) => boolean,
): Map<string, DropTarget> {
  const targets = new Map<string, DropTarget>();
  const course = data.courses.find((c) => c.id === slot.course_id);
  const section = data.sections.find((s) => s.id === slot.section_id);
  if (!course || !section) return targets;

  // A combined class has to be free for all of its sections, not only the one on screen.
  const sectionIds = slotSectionIds(data, slot);
  const sectionSlots = data.class_slots.filter(
    (s) =>
      s.semester_id === data.active_semester_id &&
      s.id !== slot.id &&
      slotSectionIds(data, s).some((id) => sectionIds.includes(id)),
  );
  const teacherIds =
    data.course_section_teachers.find(
      (x) =>
        x.semester_id === data.active_semester_id &&
        x.course_id === slot.course_id &&
        x.section_id === slot.section_id,
    )?.teacher_ids ?? [];
  const span = Math.max(
    1,
    columns.filter((p) => timesOverlap(slot.start, slot.end, p.start, p.end)).length,
  );
  const isRealPeriod = (p: Period) => data.periods.some((x) => x.id === p.id);

  for (const { name: day } of data.days) {
    columns.forEach((first, i) => {
      const covered = columns.slice(i, i + span);
      if (covered.length < span || covered.some((p) => isBreak(p.id) || !isRealPeriod(p))) return;
      const { start } = first;
      const { end } = covered[covered.length - 1];
      if (sectionSlots.some((s) => s.day === day && timesOverlap(s.start, s.end, start, end)))
        return;

      const conflicts = checkConflicts({
        data,
        course,
        section,
        teacherIds,
        candidate: { day, start, end, room_id: slot.room_id, week: slot.week },
        ignoreSlotId: slot.id,
        // The room stays the same, so its size and type are not the move's doing.
      }).filter((c) => c.type !== "room_capacity" && c.type !== "room_type");
      targets.set(dropKey(day, first.id), { day, start, end, conflicts });
    });
  }
  return targets;
}
