import { timesOverlap } from "./conflicts";
import { courseCode, judgePlacement, placementOf } from "./placement";
import { COURSE_TYPE_INFO, type AppData, type ClassSlot, type Period } from "./types";

/** A blank place on a routine grid, judged for the class being dragged. */
export interface DropTarget {
  day: string;
  start: string;
  end: string;
  /** Number of grid columns the place covers. */
  span: number;
  /** Course the section already attends then — the class cannot be dropped here. */
  blockedBy: string | null;
  /** Problems the move would cause but that the user may accept. */
  conflicts: string[];
}

export const dropKey = (day: string, periodId: string) => `${day}|${periodId}`;

export function isSessional(data: AppData, slot: ClassSlot): boolean {
  const course = data.courses.find((c) => c.id === slot.course_id);
  return !!course && COURSE_TYPE_INFO[course.course_type].roomKind === "sessional";
}

/** Any class can be dragged unless it is locked in place. */
export const isMovable = (slot: ClassSlot) => !slot.locked;

/** Times the class may take: a theory class any run of theory columns as long as
 *  itself, a sessional class only the configured sessional periods. */
export function candidateTimes(
  data: AppData,
  slot: ClassSlot,
  columns: Period[],
  isBreak: (periodId: string) => boolean,
): { start: string; end: string; covered: Period[] }[] {
  if (isSessional(data, slot)) {
    return data.periods
      .filter((p) => p.kind === "sessional" && !isBreak(p.id))
      .map(({ start, end }) => {
        const covered = columns.filter((c) => timesOverlap(c.start, c.end, start, end));
        while (covered.length && isBreak(covered[0].id)) covered.shift();
        return { start, end, covered };
      })
      .filter((t) => t.covered.length > 0);
  }
  const length = Math.max(
    1,
    columns.filter((p) => timesOverlap(slot.start, slot.end, p.start, p.end)).length,
  );
  return columns
    .map((first, i) => {
      const covered = columns.slice(i, i + length);
      return { start: first.start, end: covered[covered.length - 1].end, covered };
    })
    .filter(
      ({ covered }) =>
        covered.length === length &&
        // Columns made up for odd times are not real periods.
        covered.every((p) => !isBreak(p.id) && data.periods.some((x) => x.id === p.id)),
    );
}

/** Every blank place on the visible grid that suits `slot`, keyed by `dropKey` of
 *  its first column. `visible` is what the grid shows (one section's, teacher's or
 *  room's classes) and decides what counts as blank. */
export function findDropTargets(
  data: AppData,
  slot: ClassSlot,
  columns: Period[],
  isBreak: (periodId: string) => boolean,
  visible: ClassSlot[],
): Map<string, DropTarget> {
  const targets = new Map<string, DropTarget>();
  const times = candidateTimes(data, slot, columns, isBreak);
  for (const { name: day } of data.days) {
    for (const { start, end, covered } of times) {
      if (visible.some((s) => s.day === day && timesOverlap(s.start, s.end, start, end))) continue;
      const { blockedBy, conflicts } = judgePlacement(data, slot, {
        ...placementOf(slot),
        day,
        start,
        end,
      });
      targets.set(dropKey(day, covered[0].id), {
        day,
        start,
        end,
        span: covered.length,
        blockedBy: blockedBy && courseCode(data, blockedBy),
        conflicts: conflicts
          // The room stays the same, so its size and type are not the move's doing.
          .filter((c) => c.type !== "room_capacity" && c.type !== "room_type")
          .map((c) => c.message),
      });
    }
  }
  return targets;
}
