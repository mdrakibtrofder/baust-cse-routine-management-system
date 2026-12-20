import {
  checkConflicts,
  timesOverlap,
  weeksOverlap,
  type Conflict,
  type ConflictScope,
} from "./conflicts";
import { slotSectionIds, slotTeacherIds } from "./routine-scope";
import type { AppData, ClassSlot, CourseLabSection } from "./types";
import { fmtRange12 } from "./utils";

/** Where and when a class meets. */
export type Placement = Pick<ClassSlot, "day" | "start" | "end" | "room_id" | "week">;

export const placementOf = ({ day, start, end, room_id, week }: ClassSlot): Placement => ({
  day,
  start,
  end,
  room_id,
  week,
});

/** Students in one lab group: the mapped sections split over the course's groups. */
function labStudents(data: AppData, lab: CourseLabSection): number {
  const students = data.sections
    .filter((s) => lab.section_ids.includes(s.id))
    .reduce((sum, s) => sum + s.total_students, 0);
  const groups = data.course_lab_sections.filter(
    (g) => g.course_id === lab.course_id && g.semester_id === lab.semester_id,
  ).length;
  return groups > 0 ? Math.ceil(students / groups) : students;
}

/** Conflict-check scope of a saved class, for regular sections and lab groups alike. */
export function scopeOfSlot(data: AppData, slot: ClassSlot): ConflictScope | null {
  if (slot.lab_section_id) {
    const lab = data.course_lab_sections.find((g) => g.id === slot.lab_section_id);
    return lab
      ? {
          kind: "lab",
          totalStudents: labStudents(data, lab),
          sectionIds: lab.section_ids,
          labSectionId: lab.id,
        }
      : null;
  }
  const section = data.sections.find((s) => s.id === slot.section_id);
  return section ? { kind: "section", section } : null;
}

/** Conflicts a saved class has where it is now. */
export function currentConflicts(data: AppData, slot: ClassSlot): Conflict[] {
  const course = data.courses.find((c) => c.id === slot.course_id);
  const scope = scopeOfSlot(data, slot);
  if (!course || !scope) return [];
  return checkConflicts({
    data,
    course,
    scope,
    teacherIds: slotTeacherIds(data, slot),
    candidate: placementOf(slot),
    ignoreSlotId: slot.id,
  });
}

/** What would be wrong with `slot` at `at`. `blockedBy` is a class its students
 *  already attend then — including combined and lab classes; `conflicts` are the
 *  teacher, room and lab-group problems. Mirrors `judgePlacement` in the backend's
 *  class-slots.service.ts. */
export function judgePlacement(
  data: AppData,
  slot: ClassSlot,
  at: Placement,
  ignoreSlotIds: string[] = [slot.id],
): { blockedBy: ClassSlot | null; conflicts: Conflict[] } {
  const course = data.courses.find((c) => c.id === slot.course_id);
  const scope = scopeOfSlot(data, slot);
  if (!course || !scope) return { blockedBy: null, conflicts: [] };

  const sectionIds = slotSectionIds(data, slot);
  const busy = data.class_slots.filter(
    (s) =>
      s.semester_id === data.active_semester_id &&
      !ignoreSlotIds.includes(s.id) &&
      s.day === at.day &&
      timesOverlap(s.start, s.end, at.start, at.end) &&
      weeksOverlap(s.week, at.week) &&
      slotSectionIds(data, s).some((id) => sectionIds.includes(id)),
  );
  const bothLabs = (s: ClassSlot) => !!s.lab_section_id && !!slot.lab_section_id;
  const blockedBy =
    busy.find((s) => !bothLabs(s) || s.lab_section_id === slot.lab_section_id) ?? null;

  const conflicts = checkConflicts({
    data,
    course,
    scope,
    teacherIds: slotTeacherIds(data, slot),
    candidate: at,
    ignoreSlotIds,
  }).filter((c) => c.type !== "section_double" && c.type !== "self_duplicate");
  // Lab groups of one course split the section and may meet together; labs of
  // different courses clash only if the same students attend both.
  const labClash = busy.find((s) => bothLabs(s) && s.course_id !== slot.course_id);
  if (labClash) {
    conflicts.push({
      type: "section_double",
      message: `The section also has a lab of ${courseCode(data, labClash)} at that time.`,
    });
  }
  return { blockedBy, conflicts };
}

export const courseCode = (data: AppData, slot: ClassSlot) =>
  data.courses.find((c) => c.id === slot.course_id)?.code ?? "another class";

export const blockedMessage = (data: AppData, by: ClassSlot) =>
  `The section already has ${courseCode(data, by)} on ${by.day} ${fmtRange12(by.start, by.end)}.`;
