import { HOME_DEPT_SHORT_NAME } from "./constants";
import type { AppData, PriorityClass } from "./types";

export const isRoomMapping = (p: PriorityClass) => p.kind === "ROOM";

export interface LevelTerm {
  key: string;
  deptId: string;
  deptName: string;
  level: number;
  term: string;
}

const ltKey = (deptId: string | null, level: number, term: string) =>
  `${deptId ?? ""}|${level}|${term}`;

/** One row per department level and term: every level-term of the home department
 *  (CSE) that has sections, plus any other one that has rules. Home first. */
export function levelTermRows(
  data: AppData,
  rules: PriorityClass[],
  includeEmptyHome: boolean,
): LevelTerm[] {
  const rows = new Map<string, LevelTerm>();
  const deptName = (id: string | null) =>
    data.departments
      .find((d) => d.id === id)
      ?.short_name.trim()
      .toUpperCase() ?? HOME_DEPT_SHORT_NAME;
  const add = (deptId: string | null, level: number, term: string) => {
    const key = ltKey(deptId, level, term);
    if (!rows.has(key))
      rows.set(key, { key, deptId: deptId ?? "", deptName: deptName(deptId), level, term });
  };
  if (includeEmptyHome) {
    for (const s of data.sections)
      if (deptName(s.department_id) === HOME_DEPT_SHORT_NAME) add(s.department_id, s.level, s.term);
  }
  for (const r of rules) add(r.department_id, r.level, r.term);
  return [...rows.values()].sort(
    (a, b) =>
      Number(b.deptName === HOME_DEPT_SHORT_NAME) - Number(a.deptName === HOME_DEPT_SHORT_NAME) ||
      a.deptName.localeCompare(b.deptName) ||
      a.level - b.level ||
      a.term.localeCompare(b.term),
  );
}

export const rulesOf = (lt: LevelTerm, rules: PriorityClass[]) =>
  rules.filter((r) => ltKey(r.department_id, r.level, r.term) === lt.key);

const sorted = (ids: string[] | null | undefined) => [...(ids ?? [])].sort().join(",");

/** Rules that say the same thing for different sections, shown as one line. */
export function groupRules(
  data: AppData,
  rules: PriorityClass[],
  keyOf: (p: PriorityClass) => string,
): PriorityClass[][] {
  const groups = new Map<string, PriorityClass[]>();
  for (const r of rules) {
    const k = keyOf(r);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const firstSection = (g: PriorityClass[]) => sectionNames(data, g)[0] ?? "";
  return [...groups.values()].sort((a, b) => firstSection(a).localeCompare(firstSection(b)));
}

export const scheduleKey = (p: PriorityClass) =>
  [
    p.course_type,
    sorted(p.course_ids),
    sorted(p.room_ids),
    sorted((p.time_slots ?? []).map((t) => `${t.start}-${t.end}`)),
    sorted(p.days),
  ].join("|");

export const roomKey = (p: PriorityClass) => `${p.course_ids[0]}|${p.room_ids[0]}`;

export function sectionNames(data: AppData, rules: PriorityClass[]): string[] {
  // A section can hold the same rule twice; name it once.
  const names = rules
    .map((r) => data.sections.find((s) => s.id === r.section_id)?.name)
    .filter((n): n is string => !!n);
  return [...new Set(names)].sort();
}

const isLabCourse = (data: AppData, id: string | undefined) =>
  data.courses.find((c) => c.id === id)?.course_type.startsWith("sessional") ?? false;

/** A lab course tied to a room: a Lab Course → Room mapping, or a sessional Time &
 *  Day rule that names rooms. Both are the same records in both menus. */
export const isLabRoomMapping = (data: AppData, p: PriorityClass) =>
  isRoomMapping(p)
    ? isLabCourse(data, p.course_ids[0])
    : p.course_type === "Sessional" && p.room_ids.length > 0;

/** Room mappings of theory courses, made before mappings became lab-only. */
export const isTheoryRoomMapping = (data: AppData, p: PriorityClass) =>
  isRoomMapping(p) && !isLabCourse(data, p.course_ids[0]);
