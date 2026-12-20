import { timesOverlap, weeksOverlap } from "./conflicts";
import { COURSE_TYPE_INFO, type AppData, type ClassSlot, type Period, type Room } from "./types";
import { compareTimeValues } from "./utils";

type AlternateWeek = "ODD" | "EVEN";
const WEEKS: AlternateWeek[] = ["ODD", "EVEN"];

export const ordinal = (n: number) => `${n}${["st", "nd", "rd"][n - 1] ?? "th"}`;

const isBreak = (p: Period) => !!p.is_break || /break/i.test(p.name);

function periodsOfKind(data: AppData, kind: Period["kind"]): Period[] {
  return data.periods
    .filter((p) => p.kind === kind && !isBreak(p))
    .sort((a, b) => compareTimeValues(a.start, b.start));
}

/** The day's class periods in order; their position + 1 is the period number. */
export const classPeriods = (data: AppData) => periodsOfKind(data, "theory");

/** A run of empty periods with classes before and after it. */
export interface Gap {
  /** Numbers of the classes on either side, e.g. 1 and 3 when the 2nd is empty. */
  after: number;
  before: number;
  hours: number;
  /** Set when the gap exists only in odd or only in even weeks. */
  week: AlternateWeek | null;
}

export interface DayLoad {
  /** Per period: which weeks it has a class in, or that it lies in a gap. */
  cells: ("free" | "gap" | "busy" | AlternateWeek)[];
  gaps: Gap[];
  /** Class hours in the busier of the two weeks. */
  hours: number;
}

/** Gaps and hours of one section's or teacher's day. Odd and even weeks are judged
 *  separately, because a 0.75 credit lab leaves a hole every other week. */
export function dayLoad(data: AppData, slots: ClassSlot[], periods: Period[]): DayLoad {
  const perWeek = WEEKS.map((week) => {
    const inWeek = slots.filter((s) => weeksOverlap(s.week, week));
    const busy = periods.map((p) =>
      inWeek.some((s) => timesOverlap(s.start, s.end, p.start, p.end)),
    );
    // A class outside every configured period still counts towards the day's hours.
    const outside = inWeek
      .filter((s) => !periods.some((p) => timesOverlap(s.start, s.end, p.start, p.end)))
      .reduce((sum, s) => {
        const course = data.courses.find((c) => c.id === s.course_id);
        return sum + (course ? COURSE_TYPE_INFO[course.course_type].classDuration / 60 : 1);
      }, 0);
    const gaps: Omit<Gap, "week">[] = [];
    let last = -1;
    busy.forEach((b, i) => {
      if (!b) return;
      if (last >= 0 && i - last > 1)
        gaps.push({ after: last + 1, before: i + 1, hours: i - last - 1 });
      last = i;
    });
    return { busy, gaps, hours: busy.filter(Boolean).length + outside };
  });

  const [odd, even] = perWeek;
  const same = (a: Omit<Gap, "week">, b: Omit<Gap, "week">) =>
    a.after === b.after && a.before === b.before;
  const gaps: Gap[] = [
    ...odd.gaps.map((g) => ({
      ...g,
      week: even.gaps.some((e) => same(e, g)) ? null : ("ODD" as const),
    })),
    ...even.gaps
      .filter((g) => !odd.gaps.some((o) => same(o, g)))
      .map((g) => ({ ...g, week: "EVEN" as const })),
  ].sort((a, b) => a.after - b.after);

  return {
    gaps,
    hours: Math.max(odd.hours, even.hours),
    cells: periods.map((_, i) => {
      if (odd.busy[i] && even.busy[i]) return "busy";
      if (odd.busy[i]) return "ODD";
      if (even.busy[i]) return "EVEN";
      return gaps.some((g) => i + 1 > g.after && i + 1 < g.before) ? "gap" : "free";
    }),
  };
}

/** A bookable slot of a room's day: one period for theory, one sessional block for labs. */
export interface RoomSlot {
  /** "2nd" for a theory period, "1st–3rd" for a sessional block. */
  label: string;
  start: string;
  end: string;
}

export function roomSlots(data: AppData, kind: Period["kind"]): RoomSlot[] {
  const periods = classPeriods(data);
  if (kind === "theory")
    return periods.map((p, i) => ({ label: ordinal(i + 1), start: p.start, end: p.end }));
  return periodsOfKind(data, "sessional").map((block) => {
    const covered = periods.flatMap((p, i) =>
      timesOverlap(p.start, p.end, block.start, block.end) ? [i + 1] : [],
    );
    return {
      label: covered.length
        ? `${ordinal(covered[0])}–${ordinal(covered[covered.length - 1])}`
        : block.name,
      start: block.start,
      end: block.end,
    };
  });
}

export interface RoomSlotState {
  /** ODD / EVEN: empty in only those weeks. */
  empty: "always" | AlternateWeek | "never";
  classes: ClassSlot[];
  unavailable: string | null;
}

export function roomSlotState(
  data: AppData,
  room: Room,
  day: string,
  at: RoomSlot,
  roomClasses: ClassSlot[],
): RoomSlotState {
  const blocked = data.room_unavailability.find(
    (u) =>
      u.room_id === room.id &&
      u.days.includes(day) &&
      timesOverlap(u.start, u.end, at.start, at.end),
  );
  const classes = roomClasses.filter(
    (s) => s.day === day && timesOverlap(s.start, s.end, at.start, at.end),
  );
  const free = WEEKS.filter((w) => !classes.some((s) => weeksOverlap(s.week, w)));
  return {
    classes,
    unavailable: blocked ? blocked.reason || "Unavailable" : null,
    empty: blocked || free.length === 0 ? "never" : free.length === 2 ? "always" : free[0],
  };
}
