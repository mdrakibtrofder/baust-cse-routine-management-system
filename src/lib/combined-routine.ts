import { timesOverlap, weeksOverlap } from "./conflicts";
import { HOME_DEPT_SHORT_NAME } from "./constants";
import { slotSectionIds, slotTeacherIds } from "./routine-scope";
import type { AppData, ClassSlot, Course, Period, Section } from "./types";
import { compareTimeValues } from "./utils";

/** One class with everything the combined views print already looked up. */
export interface CombinedClass {
  slot: ClassSlot;
  course: Course | undefined;
  sections: Section[];
  /** "Lab A" when the class belongs to a lab section. */
  labLabel: string | null;
  teachers: { id: string; name: string }[];
  room: { id: string; name: string } | null;
  /** Keys of the level-terms it belongs to; a merged class can have several. */
  groups: string[];
}

/** A department's level-term, e.g. CSE Level 1, Term II. */
export interface LevelTerm {
  key: string;
  dept: string;
  level: number;
  term: string;
  /** "1-II", with the department in front when it is not the home one. */
  label: string;
}

const deptName = (data: AppData, id: string | null) =>
  data.departments.find((d) => d.id === id)?.short_name ?? HOME_DEPT_SHORT_NAME;

function levelTermOf(data: AppData, x: Section | Course): LevelTerm {
  const dept = deptName(data, x.department_id);
  const short = `${x.level}-${x.term}`;
  return {
    key: `${dept}|${short}`,
    dept,
    level: x.level,
    term: x.term,
    label: dept === HOME_DEPT_SHORT_NAME ? short : `${dept} ${short}`,
  };
}

/** Every scheduled class of the active semester, and the level-terms in display order. */
export function combinedRoutine(data: AppData): { classes: CombinedClass[]; levelTerms: LevelTerm[] } {
  const levelTerms = new Map<string, LevelTerm>();
  const add = (x: Section | Course) => {
    const lt = levelTermOf(data, x);
    levelTerms.set(lt.key, lt);
    return lt.key;
  };
  data.sections.forEach(add);

  const classes = data.class_slots
    .filter((s) => s.semester_id === data.active_semester_id && !s.skipped)
    .map((slot): CombinedClass => {
      const course = data.courses.find((c) => c.id === slot.course_id);
      const sections = slotSectionIds(data, slot)
        .map((id) => data.sections.find((s) => s.id === id))
        .filter((s): s is Section => !!s)
        .sort((a, b) => a.name.localeCompare(b.name));
      const room = data.rooms.find((r) => r.id === slot.room_id);
      return {
        slot,
        course,
        sections,
        labLabel: data.course_lab_sections.find((g) => g.id === slot.lab_section_id)?.label ?? null,
        teachers: slotTeacherIds(data, slot).map((id) => ({
          id,
          name: data.teachers.find((t) => t.id === id)?.short_name ?? "?",
        })),
        room: room ? { id: room.id, name: room.name } : null,
        // A class with no section left still shows, under its course's level-term.
        groups: sections.length ? [...new Set(sections.map(add))] : course ? [add(course)] : [],
      };
    })
    .sort(
      (a, b) =>
        (a.course?.code ?? "").localeCompare(b.course?.code ?? "") ||
        (a.sections[0]?.name ?? "").localeCompare(b.sections[0]?.name ?? ""),
    );

  const away = (lt: LevelTerm) => (lt.dept === HOME_DEPT_SHORT_NAME ? 0 : 1);
  return {
    classes,
    levelTerms: [...levelTerms.values()].sort(
      (a, b) =>
        away(a) - away(b) ||
        a.dept.localeCompare(b.dept) ||
        a.level - b.level ||
        a.term.localeCompare(b.term),
    ),
  };
}

/** The one-hour time slots of a day. A break is a row only when a class sits in it. */
export function combinedPeriods(data: AppData, classes: CombinedClass[]): Period[] {
  return data.periods
    .filter(
      (p) =>
        p.kind === "theory" &&
        (!(p.is_break || /break/i.test(p.name)) ||
          classes.some((c) => timesOverlap(c.slot.start, c.slot.end, p.start, p.end))),
    )
    .sort((a, b) => compareTimeValues(a.start, b.start));
}

/** Classes running during a period; a 3-hour lab runs in each period it covers. */
export const classesAt = (classes: CombinedClass[], day: string, p: Period) =>
  classes.filter((c) => c.slot.day === day && timesOverlap(c.slot.start, c.slot.end, p.start, p.end));

/** How many of the classes meet in an odd and in an even week. */
export const weekCounts = (classes: CombinedClass[]) => ({
  odd: classes.filter((c) => weeksOverlap(c.slot.week, "ODD")).length,
  even: classes.filter((c) => weeksOverlap(c.slot.week, "EVEN")).length,
});

/** Assigned classes of a level-term that have no day and time yet, as "CSE 1101 (A)". */
export function unscheduledOf(data: AppData, levelTerm: string): string[] {
  const semester = data.active_semester_id;
  const inGroup = (id: string) => {
    const s = data.sections.find((x) => x.id === id);
    return !!s && levelTermOf(data, s).key === levelTerm;
  };
  const code = (id: string) => data.courses.find((c) => c.id === id)?.code ?? "?";
  const slots = data.class_slots.filter((s) => s.semester_id === semester && !s.skipped);
  const labs = data.course_lab_sections.filter((g) => g.semester_id === semester);

  return [
    ...data.course_section_teachers
      .filter(
        (a) =>
          a.semester_id === semester &&
          inGroup(a.section_id) &&
          // A course taught through lab sections is scheduled there instead.
          !labs.some((g) => g.course_id === a.course_id && g.section_ids.includes(a.section_id)) &&
          !slots.some(
            (s) => s.course_id === a.course_id && slotSectionIds(data, s).includes(a.section_id),
          ),
      )
      .map((a) => `${code(a.course_id)} (${data.sections.find((s) => s.id === a.section_id)?.name})`),
    ...labs
      .filter((g) => g.section_ids.some(inGroup) && !slots.some((s) => s.lab_section_id === g.id))
      .map((g) => `${code(g.course_id)} (${g.label})`),
  ].sort();
}
