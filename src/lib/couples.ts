import { timesOverlap } from "./conflicts";
import { blockedMessage, judgePlacement } from "./placement";
import { slotSectionIds, slotTeacherIds } from "./routine-scope";
import type { AppData, ClassSlot, WeekPattern } from "./types";

/** Why two 0.75 credit labs would make a good couple. */
export type CoupleReason = "same-course" | "same-level" | "same-teacher";

export interface CoupleSuggestion {
  slot: ClassSlot;
  reason: CoupleReason;
  /** Teachers both labs have in common (ids). */
  sharedTeacherIds: string[];
  /** Problems if the lab moves into the anchor's room, and if it keeps its own. */
  inAnchorRoom: string[];
  inOwnRoom: string[];
  /** Labs it is already coupled with; moving it would break that couple. */
  currentPartners: ClassSlot[];
}

/** Labs that run in alternate weeks and can therefore share a time slot. */
export const isCoupleable = (data: AppData, slot: ClassSlot) =>
  data.courses.find((c) => c.id === slot.course_id)?.course_type === "sessional_0.75";

const shares = (a: string[], b: string[]) => a.some((x) => b.includes(x));

const oppositeWeeks = (a: WeekPattern, b: WeekPattern) =>
  (a === "ODD" && b === "EVEN") || (a === "EVEN" && b === "ODD");

function coupleableSlots(data: AppData): ClassSlot[] {
  return data.class_slots.filter(
    (s) => s.semester_id === data.active_semester_id && isCoupleable(data, s),
  );
}

/** Labs already filling the other week of this lab's time slot, in the same room or
 *  for the same section or teacher. */
export function couplePartners(data: AppData, slot: ClassSlot): ClassSlot[] {
  return coupleableSlots(data).filter(
    (s) =>
      s.id !== slot.id &&
      s.day === slot.day &&
      timesOverlap(s.start, s.end, slot.start, slot.end) &&
      oppositeWeeks(s.week, slot.week) &&
      ((!!s.room_id && s.room_id === slot.room_id) ||
        shares(slotSectionIds(data, s), slotSectionIds(data, slot)) ||
        shares(slotTeacherIds(data, s), slotTeacherIds(data, slot))),
  );
}

/** The week the partner gets. An anchor running every week becomes odd-week. */
export const partnerWeek = (anchor: ClassSlot): WeekPattern =>
  anchor.week === "EVEN" ? "ODD" : "EVEN";

/** Every lab worth coupling with `anchor`, conflict-free ones first. */
export function suggestCouples(data: AppData, anchor: ClassSlot): CoupleSuggestion[] {
  const anchorCourse = data.courses.find((c) => c.id === anchor.course_id);
  if (!anchorCourse) return [];
  const anchorTeachers = slotTeacherIds(data, anchor);
  const already = new Set(couplePartners(data, anchor).map((s) => s.id));

  const problems = (slot: ClassSlot, room_id: string | null) => {
    const { blockedBy, conflicts } = judgePlacement(
      data,
      slot,
      { day: anchor.day, start: anchor.start, end: anchor.end, room_id, week: partnerWeek(anchor) },
      [anchor.id, slot.id],
    );
    return [
      ...(blockedBy ? [blockedMessage(data, blockedBy)] : []),
      ...conflicts.map((c) => c.message),
    ];
  };

  const out: CoupleSuggestion[] = [];
  for (const slot of coupleableSlots(data)) {
    if (slot.id === anchor.id || already.has(slot.id)) continue;
    const course = data.courses.find((c) => c.id === slot.course_id)!;
    const sharedTeacherIds = slotTeacherIds(data, slot).filter((id) => anchorTeachers.includes(id));
    const sameLevel =
      course.level === anchorCourse.level &&
      course.term === anchorCourse.term &&
      course.department_id === anchorCourse.department_id;
    const reason: CoupleReason | null =
      course.id === anchorCourse.id
        ? "same-course"
        : sameLevel
          ? "same-level"
          : sharedTeacherIds.length > 0
            ? "same-teacher"
            : null;
    if (!reason) continue;
    const inAnchorRoom = problems(slot, anchor.room_id);
    out.push({
      slot,
      reason,
      sharedTeacherIds,
      inAnchorRoom,
      inOwnRoom: slot.room_id === anchor.room_id ? inAnchorRoom : problems(slot, slot.room_id),
      currentPartners: couplePartners(data, slot),
    });
  }
  const rank = (s: CoupleSuggestion) =>
    Math.min(s.inAnchorRoom.length, s.inOwnRoom.length) * 10 +
    (s.slot.locked ? 5 : 0) +
    (s.currentPartners.length ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b));
}
