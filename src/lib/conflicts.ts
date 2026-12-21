import {
  AppData,
  ClassSlot,
  COURSE_TYPE_INFO,
  Course,
  Room,
  Section,
  WeekPattern,
} from "./types";
import { fmtRange12, roomSupportsKind } from "./utils";
import { roomAllowedForCourse } from "./room-dept";

function toMin(t: string) {
  if (!t) return 0;
  // Handle both HH:MM and HH.MM formats, and trim any whitespace or AM/PM
  const cleanTime = t.replace(/[AP]M/i, "").trim();
  const parts = cleanTime.includes(":") ? cleanTime.split(":") : cleanTime.split(".");
  const h = Number(parts[0] || 0);
  const m = Number(parts[1] || 0);
  return h * 60 + m;
}

export function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  const as = toMin(aStart);
  let ae = toMin(aEnd);
  const bs = toMin(bStart);
  let be = toMin(bEnd);

  // If end time is before start time, assume it spans to the next day
  if (ae <= as) ae += 24 * 60;
  if (be <= bs) be += 24 * 60;

  return as < be && bs < ae;
}

export function weeksOverlap(a: WeekPattern, b: WeekPattern) {
  if (a === "EVERY" || b === "EVERY") return true;
  return a === b;
}

/** Returns the first matching teacher-unavailability rule, or null */
export function teacherUnavailableAt(
  data: AppData,
  teacherId: string,
  candidate: { day: string; start: string; end: string },
) {
  return (
    data.teacher_unavailability.find(
      (u) =>
        u.teacher_id === teacherId &&
        u.day === candidate.day &&
        timesOverlap(u.start, u.end, candidate.start, candidate.end),
    ) ?? null
  );
}

/** Returns the first matching room-unavailability rule, or null */
export function roomUnavailableAt(
  data: AppData,
  roomId: string,
  candidate: { day: string; start: string; end: string },
) {
  return (
    data.room_unavailability.find(
      (u) =>
        u.room_id === roomId &&
        u.days.includes(candidate.day) &&
        timesOverlap(u.start, u.end, candidate.start, candidate.end),
    ) ?? null
  );
}

/** Slots scoped to the active semester. Skipped classes are excluded: they are
 *  never placed on the routine, so they must not occupy a room/teacher/section. */
function semSlots(data: AppData): ClassSlot[] {
  return data.class_slots.filter((s) => s.semester_id === data.active_semester_id && !s.skipped);
}
/** course_section_teachers scoped to the active semester */
function semCST(data: AppData) {
  return data.course_section_teachers.filter((c) => c.semester_id === data.active_semester_id);
}

export interface Conflict {
  type:
    | "room_double"
    | "room_capacity"
    | "room_type"
    | "teacher_double"
    | "section_double"
    | "teacher_credit"
    | "self_duplicate"
    | "teacher_unavailable"
    | "room_unavailable";
  message: string;
}

/**
 * Describes *what* is being scheduled, independent of the UI that's editing it:
 * - "section": a regular class/theory slot for one real `Section`, rostered via
 *   `CourseSectionTeacher` (`course_section_teachers`).
 * - "lab": a meeting for a virtual `CourseLabSection`, which maps to one or more
 *   real sections (`sectionIds`) and has its own teacher roster + room capacity
 *   (there's no single `Section` to read `total_students`/`id` from).
 */
export type ConflictScope =
  | { kind: "section"; section: Section }
  | { kind: "lab"; totalStudents: number; sectionIds: string[]; labSectionId?: string };

export interface ConflictCheckInput {
  data: AppData;
  course: Course;
  /** Regular-section scheduling context. Ignored when `scope` is provided; kept
   *  for backward compatibility with existing section-only call sites. */
  section?: Section;
  /** Explicit scope. Required for lab-section scheduling; optional (derived from
   *  `section`) for regular section scheduling. */
  scope?: ConflictScope;
  teacherIds: string[];
  candidate: { day: string; start: string; end: string; room_id: string | null; week: WeekPattern };
  ignoreSlotId?: string;
  ignoreSlotIds?: string[];
  siblingDrafts?: { day: string; start: string; end: string; week: WeekPattern }[];
}

/** Teacher roster occupying a given (already-persisted) class slot, whether it
 *  belongs to a regular section (via `course_section_teachers`) or a lab
 *  section (via `course_lab_sections.teacher_ids`). */
function resolveSlotTeacherIds(data: AppData, slot: ClassSlot): string[] {
  if (slot.lab_section_id) {
    const lab = data.course_lab_sections.find((g) => g.id === slot.lab_section_id);
    return lab?.teacher_ids ?? [];
  }
  const cst = semCST(data).find(
    (x) => x.course_id === slot.course_id && x.section_id === slot.section_id,
  );
  return cst?.teacher_ids ?? [];
}

/** Real section id(s) "occupied" by a given class slot — either its own
 *  `section_id`, or (for a lab meeting) every real section the owning lab
 *  section maps to. */
function resolveSlotSectionIds(data: AppData, slot: ClassSlot): string[] {
  if (slot.lab_section_id) {
    const lab = data.course_lab_sections.find((g) => g.id === slot.lab_section_id);
    return lab?.section_ids ?? [];
  }
  return slot.section_id ? [slot.section_id] : [];
}

/** Human-readable course/section labels for a persisted slot, used in conflict
 *  messages. Understands both regular-section and lab-section slots. */
function describeSlotOwner(data: AppData, slot: ClassSlot): { courseLabel: string; sectionLabel: string } {
  const otherCourse = data.courses.find((c) => c.id === slot.course_id);
  const otherSec = data.sections.find((s) => s.id === slot.section_id);
  const otherLabSection = slot.lab_section_id
    ? data.course_lab_sections.find((ls) => ls.id === slot.lab_section_id)
    : null;
  const courseLabel = otherCourse ? `${otherCourse.code} - ${otherCourse.name}` : "Sessional";
  const sectionLabel = otherLabSection
    ? otherLabSection.label
    : otherSec
      ? `Level ${otherSec.level} Term ${otherSec.term} Sec ${otherSec.name}`
      : "Lab";
  return { courseLabel, sectionLabel };
}

function resolveScope(input: ConflictCheckInput): ConflictScope {
  if (input.scope) return input.scope;
  if (input.section) return { kind: "section", section: input.section };
  throw new Error("checkConflicts requires either `scope` or `section`.");
}

export function checkConflicts(input: ConflictCheckInput): Conflict[] {
  const { data, course, teacherIds, candidate, ignoreSlotId, ignoreSlotIds } = input;
  const scope = resolveScope(input);
  const conflicts: Conflict[] = [];
  const info = COURSE_TYPE_INFO[course.course_type];
  const slots = semSlots(data);

  const totalStudents = scope.kind === "section" ? scope.section.total_students : scope.totalStudents;
  const scopeSectionIds = scope.kind === "section" ? [scope.section.id] : scope.sectionIds;

  const shouldIgnore = (slotId: string) =>
    (ignoreSlotId !== undefined && slotId === ignoreSlotId) ||
    (ignoreSlotIds !== undefined && ignoreSlotIds.includes(slotId));

  /** True when `slot` belongs to the same entity currently being edited (same
   *  course+section for regular scheduling, same lab_section_id for labs) —
   *  such slots are the entity's own other meetings, not "double-bookings". */
  const isOwnEntitySlot = (slot: ClassSlot) => {
    if (scope.kind === "section") {
      return slot.course_id === course.id && slot.section_id === scope.section.id;
    }
    return !!scope.labSectionId && slot.lab_section_id === scope.labSectionId;
  };

  if (candidate.room_id) {
    const room = data.rooms.find((r) => r.id === candidate.room_id);
    if (room) {
      if (room.capacity < totalStudents) {
        conflicts.push({
          type: "room_capacity",
          message: `Room ${room.name} capacity ${room.capacity} < ${totalStudents} students.`,
        });
      }
      if (!roomSupportsKind(room.room_type, info.roomKind)) {
        conflicts.push({
          type: "room_type",
          message: `Room ${room.name} is ${room.room_type} but course needs a ${info.roomKind} room.`,
        });
      }
    }
  }

  if (candidate.room_id) {
    for (const slot of slots) {
      if (shouldIgnore(slot.id)) continue;
      if (slot.room_id !== candidate.room_id) continue;
      if (slot.day !== candidate.day) continue;
      if (!timesOverlap(slot.start, slot.end, candidate.start, candidate.end)) continue;
      if (!weeksOverlap(slot.week, candidate.week)) continue;
      const { courseLabel, sectionLabel } = describeSlotOwner(data, slot);
      const room = data.rooms.find((r) => r.id === candidate.room_id);
      conflicts.push({
        type: "room_double",
        message: `Room ${room?.name} already booked ${slot.day} ${fmtRange12(slot.start, slot.end)} by ${courseLabel} (${sectionLabel}).`,
      });
    }
  }

  for (const tid of teacherIds) {
    for (const slot of slots) {
      if (shouldIgnore(slot.id)) continue;
      if (slot.day !== candidate.day) continue;
      if (!timesOverlap(slot.start, slot.end, candidate.start, candidate.end)) continue;
      if (!weeksOverlap(slot.week, candidate.week)) continue;
      if (isOwnEntitySlot(slot)) continue;
      const rosterIds = resolveSlotTeacherIds(data, slot);
      if (!rosterIds.includes(tid)) continue;
      const t = data.teachers.find((x) => x.id === tid);
      const { courseLabel, sectionLabel } = describeSlotOwner(data, slot);
      conflicts.push({
        type: "teacher_double",
        message: `Teacher ${t?.short_name} already teaches ${courseLabel} (${sectionLabel}) on ${slot.day} ${fmtRange12(slot.start, slot.end)}.`,
      });
    }
  }

  // Teacher unavailability
  for (const tid of teacherIds) {
    const u = teacherUnavailableAt(data, tid, candidate);
    if (u) {
      const t = data.teachers.find((x) => x.id === tid);
      conflicts.push({
        type: "teacher_unavailable",
        message: `${t?.short_name ?? "Teacher"} is unavailable on ${u.day} ${fmtRange12(u.start, u.end)}${u.reason ? ` (${u.reason})` : ""}.`,
      });
    }
  }

  // Room unavailability
  if (candidate.room_id) {
    const u = roomUnavailableAt(data, candidate.room_id, candidate);
    if (u) {
      const r = data.rooms.find((x) => x.id === candidate.room_id);
      conflicts.push({
        type: "room_unavailable",
        message: `Room ${r?.name ?? ""} is unavailable on ${candidate.day} ${fmtRange12(u.start, u.end)}${u.reason ? ` (${u.reason})` : ""}.`,
      });
    }
  }

  // Same entity, overlapping times: two meetings of the SAME course for the same
  // section (or the same lab section) that land on top of each other. These are
  // skipped by every other rule as "the entity's own slots", which is why a course
  // scheduled twice in one period used to slip through undetected.
  for (const slot of slots) {
    if (shouldIgnore(slot.id)) continue;
    if (!isOwnEntitySlot(slot)) continue;
    if (slot.day !== candidate.day) continue;
    if (!timesOverlap(slot.start, slot.end, candidate.start, candidate.end)) continue;
    if (!weeksOverlap(slot.week, candidate.week)) continue;
    const where =
      scope.kind === "section"
        ? `Section ${scope.section.name}`
        : (data.course_lab_sections.find((g) => g.id === scope.labSectionId)?.label ?? "this lab section");
    conflicts.push({
      type: "self_duplicate",
      message: `${course.code} is already scheduled for ${where} on ${slot.day} ${fmtRange12(slot.start, slot.end)} — two classes of the same course overlap.`,
    });
  }

  // Section double-booking: does any real section covered by this scope
  // (the section itself, or every section a lab meeting maps to) already have
  // a *different course's* class at this day/time?
  for (const slot of slots) {
    if (shouldIgnore(slot.id)) continue;
    if (isOwnEntitySlot(slot)) continue;
    if (slot.day !== candidate.day) continue;
    if (!timesOverlap(slot.start, slot.end, candidate.start, candidate.end)) continue;
    if (!weeksOverlap(slot.week, candidate.week)) continue;
    if (slot.course_id === course.id) continue;
    const slotSectionIds = resolveSlotSectionIds(data, slot);
    if (!slotSectionIds.some((id) => scopeSectionIds.includes(id))) continue;
    const { courseLabel, sectionLabel } = describeSlotOwner(data, slot);
    conflicts.push({
      type: "section_double",
      message: `Section ${sectionLabel} already has ${courseLabel} on ${slot.day} ${fmtRange12(slot.start, slot.end)}.`,
    });
  }

  if (input.siblingDrafts) {
    for (const sd of input.siblingDrafts) {
      if (!sd.day || !sd.start) continue;
      if (sd === (candidate as any)) continue;
      if (sd.day !== candidate.day) continue;

      // Multiple classes of the same course must be on different days
      // Unless they are on different weeks (ODD/EVEN)
      if (weeksOverlap(sd.week, candidate.week)) {
        conflicts.push({
          type: "self_duplicate",
          message: `Another class for ${course.code} is already scheduled on ${candidate.day}.`,
        });
        break;
      }
    }
  }

  return conflicts;
}

export function teacherAssignedCreditUsed(data: AppData, teacherId: string): number {
  let total = 0;
  for (const cst of semCST(data)) {
    if (!cst.teacher_ids.includes(teacherId)) continue;
    const c = data.courses.find((x) => x.id === cst.course_id);
    if (!c) continue;

    // Credit hours = theory hours + 2 * sessional hours
    total += Number(c.theory || 0) + 2 * Number(c.sessional || 0);
  }
  return total;
}

export function teacherWouldExceed(
  data: AppData,
  teacherId: string,
  course: Course,
  section: Section,
  coteachers: number,
): { exceeds: boolean; current: number; assigned: number; addition: number } {
  const t = data.teachers.find((x) => x.id === teacherId);
  const assigned = t ? Number(t.assigned_credit_hours || 0) : 0;
  if (!t) return { exceeds: false, current: 0, assigned: 0, addition: 0 };
  const current = teacherAssignedCreditUsed(data, teacherId);
  const existing = semCST(data).find(
    (x) => x.course_id === course.id && x.section_id === section.id,
  );
  const alreadyOnIt = existing?.teacher_ids.includes(teacherId);

  // Credit hours = theory hours + 2 * sessional hours
  const weight = Number(course.theory || 0) + 2 * Number(course.sessional || 0);

  if (alreadyOnIt) return { exceeds: false, current, assigned, addition: 0 };
  return {
    exceeds: assigned > 0 && current + weight > assigned + 0.001,
    current,
    assigned,
    addition: weight,
  };
}

export function teachersBusyAt(
  data: AppData,
  teacherIds: string[],
  candidate: { day: string; start: string; end: string; week: WeekPattern },
  ignoreSlotId?: string,
  /** The entity currently being edited, so its own other meetings aren't
   *  reported as a clash. Pass `lab_section_id` for lab scheduling, or
   *  `section_id` for regular section scheduling. */
  ignoreEntity?: { course_id: string; section_id?: string | null; lab_section_id?: string | null },
): { teacherId: string; slot: ClassSlot } | null {
  for (const slot of semSlots(data)) {
    if (slot.id === ignoreSlotId) continue;
    if (slot.day !== candidate.day) continue;
    if (!timesOverlap(slot.start, slot.end, candidate.start, candidate.end)) continue;
    if (!weeksOverlap(slot.week, candidate.week)) continue;
    if (ignoreEntity) {
      if (ignoreEntity.lab_section_id) {
        if (slot.lab_section_id === ignoreEntity.lab_section_id) continue;
      } else if (
        slot.course_id === ignoreEntity.course_id &&
        slot.section_id === ignoreEntity.section_id
      ) {
        continue;
      }
    }
    const rosterIds = resolveSlotTeacherIds(data, slot);
    for (const tid of teacherIds) {
      if (rosterIds.includes(tid)) return { teacherId: tid, slot };
    }
  }
  return null;
}

export function findAvailableRooms(
  data: AppData,
  course: Course,
  scope: ConflictScope,
  candidate: { day: string; start: string; end: string; week: WeekPattern },
  ignoreSlotId?: string,
  teacherIds: string[] = [],
  siblingDrafts: { day: string; start: string; end: string; week: WeekPattern }[] = [],
  includeOtherDeptRooms = false,
): Room[] {
  // First, check if there's any conflict that is NOT room-dependent (Teacher, Section, or Self-Duplicate)
  const baseConflicts = checkConflicts({
    data,
    course,
    scope,
    teacherIds,
    candidate: { ...candidate, room_id: null },
    ignoreSlotId,
    siblingDrafts,
  });

  // If there are teacher, section, or day-duplicate conflicts, no room can fix that
  const fatalConflicts = baseConflicts.filter(c =>
    c.type === 'teacher_double' ||
    c.type === 'teacher_unavailable' ||
    c.type === 'section_double' ||
    c.type === 'self_duplicate'
  );

  if (fatalConflicts.length > 0) return [];

  // Now check each room for capacity, type, double-booking, and room-unavailability.
  // Department rule: home-dept courses use home rooms, other-dept courses use
  // home + their own department's rooms — unless explicitly asked to include the rest.
  return data.rooms.filter((room) => {
    if (!includeOtherDeptRooms && !roomAllowedForCourse(room, course, data.departments)) {
      return false;
    }
    const roomConflicts = checkConflicts({
      data,
      course,
      scope,
      teacherIds,
      candidate: { ...candidate, room_id: room.id },
      ignoreSlotId,
      siblingDrafts,
    });
    return roomConflicts.length === 0;
  });
}

export interface SuggestedSlot {
  day: string;
  start: string;
  end: string;
  room: Room;
}

export function findAllConflictFreeSlots(
  data: AppData,
  course: Course,
  scope: ConflictScope,
  teacherIds: string[],
  ignoreSlotId?: string,
  siblingDrafts: { day: string; start: string; end: string; week: WeekPattern }[] = [],
  week: WeekPattern = "EVERY",
  includeOtherDeptRooms = false,
): SuggestedSlot[] {
  const suggestions: SuggestedSlot[] = [];
  const info = COURSE_TYPE_INFO[course.course_type];
  const periods = data.periods
    .filter((p) => p.kind === info.roomKind)
    .sort((a, b) => a.start.localeCompare(b.start));

  for (const day of data.days) {
    for (const period of periods) {
      const candidate = { day: day.name, start: period.start, end: period.end, week };

      const rooms = findAvailableRooms(
        data,
        course,
        scope,
        candidate,
        ignoreSlotId,
        teacherIds,
        siblingDrafts,
        includeOtherDeptRooms,
      );

      for (const room of rooms) {
        suggestions.push({
          day: day.name,
          start: period.start,
          end: period.end,
          room,
        });
        // Stop if we have plenty of options to avoid performance issues
        if (suggestions.length >= 100) return suggestions;
      }
    }
  }
  return suggestions;
}

// ---------- Dependency analysis (for protected deletes) ----------

export interface Dependency {
  kind: "class_slot" | "assignment" | "course" | "section" | "room";
  description: string;
}

/** All dependencies for a teacher across all semesters */
export function teacherDependencies(data: AppData, teacherId: string): Dependency[] {
  const deps: Dependency[] = [];
  for (const cst of data.course_section_teachers) {
    if (!cst.teacher_ids.includes(teacherId)) continue;
    const c = data.courses.find((x) => x.id === cst.course_id);
    const s = data.sections.find((x) => x.id === cst.section_id);
    const sem = data.semesters.find((x) => x.id === cst.semester_id);
    deps.push({
      kind: "assignment",
      description: `${c?.code ?? "?"} (Sec ${s?.name ?? "?"}) · ${sem?.name ?? cst.semester_id}`,
    });
  }
  return deps;
}

export function roomDependencies(data: AppData, roomId: string): Dependency[] {
  const deps: Dependency[] = [];
  for (const slot of data.class_slots) {
    if (slot.room_id !== roomId) continue;
    const c = data.courses.find((x) => x.id === slot.course_id);
    const s = data.sections.find((x) => x.id === slot.section_id);
    const sem = data.semesters.find((x) => x.id === slot.semester_id);
    deps.push({
      kind: "class_slot",
      description: `${c?.code ?? "?"} (Sec ${s?.name ?? "?"}) · ${slot.day} ${fmtRange12(slot.start, slot.end)} · ${sem?.name ?? ""}`,
    });
  }
  return deps;
}

export function sectionDependencies(data: AppData, sectionId: string): Dependency[] {
  const deps: Dependency[] = [];
  for (const slot of data.class_slots) {
    if (slot.section_id !== sectionId) continue;
    const c = data.courses.find((x) => x.id === slot.course_id);
    const sem = data.semesters.find((x) => x.id === slot.semester_id);
    deps.push({
      kind: "class_slot",
      description: `${c?.code ?? "?"} · ${slot.day} ${fmtRange12(slot.start, slot.end)} · ${sem?.name ?? ""}`,
    });
  }
  for (const cst of data.course_section_teachers) {
    if (cst.section_id !== sectionId) continue;
    const c = data.courses.find((x) => x.id === cst.course_id);
    const sem = data.semesters.find((x) => x.id === cst.semester_id);
    deps.push({
      kind: "assignment",
      description: `Teacher assignment for ${c?.code ?? "?"} · ${sem?.name ?? ""}`,
    });
  }
  return deps;
}

export function courseDependencies(data: AppData, courseId: string): Dependency[] {
  const deps: Dependency[] = [];
  for (const slot of data.class_slots) {
    if (slot.course_id !== courseId) continue;
    const s = data.sections.find((x) => x.id === slot.section_id);
    const sem = data.semesters.find((x) => x.id === slot.semester_id);
    deps.push({
      kind: "class_slot",
      description: `Sec ${s?.name ?? "?"} · ${slot.day} ${fmtRange12(slot.start, slot.end)} · ${sem?.name ?? ""}`,
    });
  }
  for (const cst of data.course_section_teachers) {
    if (cst.course_id !== courseId) continue;
    const s = data.sections.find((x) => x.id === cst.section_id);
    const sem = data.semesters.find((x) => x.id === cst.semester_id);
    deps.push({
      kind: "assignment",
      description: `Teacher assignment · Sec ${s?.name ?? "?"} · ${sem?.name ?? ""}`,
    });
  }
  return deps;
}

/** All courses/sections/rooms still pointing at this department.
 *  Department delete is blocked while any of these exist (deleting them would
 *  otherwise silently null out department_id via the DB's ON DELETE SET NULL). */
export function departmentDependencies(data: AppData, departmentId: string): Dependency[] {
  const deps: Dependency[] = [];
  for (const c of data.courses) {
    if (c.department_id !== departmentId) continue;
    deps.push({ kind: "course", description: `Course ${c.code} — ${c.name}` });
  }
  for (const s of data.sections) {
    if (s.department_id !== departmentId) continue;
    deps.push({ kind: "section", description: `Section ${s.name} · Level ${s.level}, Term ${s.term}` });
  }
  for (const r of data.rooms) {
    if (r.department_id !== departmentId) continue;
    deps.push({ kind: "room", description: `Room ${r.name} (${r.room_type})` });
  }
  return deps;
}

export function periodDependencies(data: AppData, periodId: string): Dependency[] {
  const period = data.periods.find((p) => p.id === periodId);
  if (!period) return [];
  const deps: Dependency[] = [];
  for (const slot of data.class_slots) {
    if (slot.start !== period.start || slot.end !== period.end) continue;
    const c = data.courses.find((x) => x.id === slot.course_id);
    const s = data.sections.find((x) => x.id === slot.section_id);
    const sem = data.semesters.find((x) => x.id === slot.semester_id);
    deps.push({
      kind: "class_slot",
      description: `${c?.code ?? "?"} (Sec ${s?.name ?? "?"}) · ${slot.day} · ${sem?.name ?? ""}`,
    });
  }
  return deps;
}

export function dayDependencies(data: AppData, dayName: string): Dependency[] {
  const deps: Dependency[] = [];
  for (const slot of data.class_slots) {
    if (slot.day !== dayName) continue;
    const c = data.courses.find((x) => x.id === slot.course_id);
    const s = data.sections.find((x) => x.id === slot.section_id);
    const sem = data.semesters.find((x) => x.id === slot.semester_id);
    deps.push({
      kind: "class_slot",
      description: `${c?.code ?? "?"} (Sec ${s?.name ?? "?"}) · ${fmtRange12(slot.start, slot.end)} · ${sem?.name ?? ""}`,
    });
  }
  return deps;
}
