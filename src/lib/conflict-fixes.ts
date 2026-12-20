import { candidateTimes } from "./class-move";
import { currentConflicts, judgePlacement, type Placement } from "./placement";
import { roomAllowedForCourse } from "./room-dept";
import {
  COURSE_TYPE_INFO,
  type AppData,
  type ClassSlot,
  type Room,
  type WeekPattern,
} from "./types";
import { compareTimeValues, roomSupportsKind, sortDays } from "./utils";

/** One way out of a conflict. All `rooms` work equally; the class's own room is
 *  first when it is one of them. */
export interface ConflictFix {
  kind: "room" | "week" | "time";
  day: string;
  start: string;
  end: string;
  week: WeekPattern;
  rooms: Room[];
  /** Problems that would be left. Empty for a full fix. */
  remaining: string[];
}

const isBreak = (p: { is_break?: boolean; name: string }) => !!p.is_break || /break/i.test(p.name);

/** Places for `slot` that leave no conflict at all: another room at the same time,
 *  the opposite week (0.75 credit labs), then other times, same day first. When
 *  there is none, the few places that leave fewer problems than now. */
export function suggestFixes(data: AppData, slot: ClassSlot): ConflictFix[] {
  const course = data.courses.find((c) => c.id === slot.course_id);
  if (!course) return [];
  const kind = COURSE_TYPE_INFO[course.course_type].roomKind;
  const columns = data.periods
    .filter((p) => p.kind === "theory" && !isBreak(p))
    .sort((a, b) => compareTimeValues(a.start, b.start));
  const breakIds = new Set(data.periods.filter(isBreak).map((p) => p.id));
  const now = { day: slot.day, start: slot.start, end: slot.end };
  const sameTime = (t: typeof now) =>
    t.day === now.day &&
    compareTimeValues(t.start, now.start) === 0 &&
    compareTimeValues(t.end, now.end) === 0;

  // A course should not meet a section twice in one day.
  const siblingDays = new Set(
    data.class_slots
      .filter(
        (s) =>
          s.semester_id === slot.semester_id &&
          s.id !== slot.id &&
          s.course_id === slot.course_id &&
          s.section_id === slot.section_id &&
          (s.lab_section_id ?? null) === (slot.lab_section_id ?? null),
      )
      .map((s) => s.day),
  );
  const times = candidateTimes(data, slot, columns, (id) => breakIds.has(id));
  const places = [
    now,
    ...sortDays(data.days)
      .filter((d) => d.name === slot.day || !siblingDays.has(d.name))
      .flatMap((d) => times.map(({ start, end }) => ({ day: d.name, start, end })))
      .filter((t) => !sameTime(t)),
  ];
  const weeks: WeekPattern[] =
    course.course_type === "sessional_0.75"
      ? [slot.week, ...(["ODD", "EVEN"] as const).filter((w) => w !== slot.week)]
      : [slot.week];
  const rooms = data.rooms
    .filter(
      (r) =>
        r.id === slot.room_id ||
        (roomSupportsKind(r.room_type, kind) && roomAllowedForCourse(r, course, data.departments)),
    )
    .sort((a, b) => Number(b.id === slot.room_id) - Number(a.id === slot.room_id));

  const full: ConflictFix[] = [];
  const partial: ConflictFix[] = [];
  const currentCount = currentConflicts(data, slot).length;

  for (const week of weeks) {
    for (const t of places) {
      const at = (room_id: string | null): Placement => ({ ...t, week, room_id });
      const base = judgePlacement(data, slot, at(null));
      if (base.blockedBy) continue;
      const judged = rooms
        .filter((r) => !(sameTime(t) && week === slot.week && r.id === slot.room_id))
        .map((room) => ({
          room,
          left: judgePlacement(data, slot, at(room.id)).conflicts.map((c) => c.message),
        }));
      const fewest = Math.min(...judged.map((j) => j.left.length));
      const best = judged.filter((j) => j.left.length === fewest);
      if (best.length === 0 || fewest >= currentCount) continue;
      const fix: ConflictFix = {
        kind: sameTime(t) ? (week === slot.week ? "room" : "week") : "time",
        ...t,
        week,
        // Rooms in a partial fix have different problems, so only offer the first.
        rooms: fewest === 0 ? best.map((j) => j.room) : [best[0].room],
        remaining: best[0].left,
      };
      (fewest === 0 ? full : partial).push(fix);
    }
  }

  const order = { room: 0, week: 1, time: 2 };
  const rank = (f: ConflictFix) =>
    f.remaining.length * 1000 +
    order[f.kind] * 100 +
    (f.day === slot.day ? 0 : 20) +
    (f.week === slot.week ? 0 : 10) +
    (f.rooms[0]?.id === slot.room_id ? 0 : 5);
  // Array.sort is stable, so equal ranks stay in day and time order.
  return full.length > 0
    ? full.sort((a, b) => rank(a) - rank(b))
    : partial.sort((a, b) => rank(a) - rank(b)).slice(0, 5);
}
