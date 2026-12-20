import { useMemo, useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { NonDepartmentalToggle } from "@/components/NonDepartmentalToggle";
import { PageHeader } from "@/components/PageHeader";
import { RoutineLink } from "@/components/RoutineLink";
import { Input } from "@/components/ui/input";
import { HOME_DEPT_SHORT_NAME, MAX_CLASS_HOURS_PER_DAY } from "@/lib/constants";
import { classPeriods, dayLoad, ordinal, type DayLoad, type Gap } from "@/lib/insights";
import { sortHomeDeptFirst, teacherDeptShort } from "@/lib/room-dept";
import { buildTeacherSlotMap, slotSectionIds } from "@/lib/routine-scope";
import { useStore } from "@/lib/store";
import type { ClassSlot, Period } from "@/lib/types";
import { cn, fmtDayTitle, fmtRange12, sortDays } from "@/lib/utils";

interface Subject {
  id: string;
  name: string;
  detail: string;
  dept: string;
  slots: ClassSlot[];
}

export function SectionGapsPage() {
  const data = useStore();
  const subjects = useMemo(() => {
    const bySection = new Map<string, ClassSlot[]>(data.sections.map((s) => [s.id, []]));
    for (const slot of data.class_slots) {
      if (slot.semester_id !== data.active_semester_id) continue;
      for (const id of slotSectionIds(data, slot)) bySection.get(id)?.push(slot);
    }
    return [...data.sections]
      .sort(
        (a, b) => a.level - b.level || a.term.localeCompare(b.term) || a.name.localeCompare(b.name),
      )
      .map((s): Subject => {
        const dept =
          data.departments
            .find((d) => d.id === s.department_id)
            ?.short_name.trim()
            .toUpperCase() ?? HOME_DEPT_SHORT_NAME;
        return {
          id: s.id,
          name: `${dept} ${s.level}-${s.term} ${s.name}`,
          detail: `Level ${s.level}, Term ${s.term}, Section ${s.name}`,
          dept,
          slots: bySection.get(s.id) ?? [],
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data.sections,
    data.class_slots,
    data.departments,
    data.course_section_teachers,
    data.course_lab_sections,
    data.active_semester_id,
  ]);
  return <GapLoadPage kind="section" subjects={subjects} />;
}

export function TeacherGapsPage() {
  const data = useStore();
  const subjects = useMemo(() => {
    const byTeacher = buildTeacherSlotMap(data);
    return [...data.teachers]
      .sort((a, b) => a.short_name.localeCompare(b.short_name))
      .map(
        (t): Subject => ({
          id: t.id,
          name: t.short_name,
          detail: t.name,
          dept: teacherDeptShort(t),
          slots: byTeacher.get(t.id) ?? [],
        }),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data.teachers,
    data.class_slots,
    data.course_section_teachers,
    data.course_lab_sections,
    data.active_semester_id,
  ]);
  return <GapLoadPage kind="teacher" subjects={subjects} />;
}

const gapText = (g: Gap) =>
  `No class between ${ordinal(g.after)} and ${ordinal(g.before)}${g.week ? ` (${g.week.toLowerCase()} weeks)` : ""}`;

const isOver = (load: DayLoad) => load.hours > MAX_CLASS_HOURS_PER_DAY;

function GapLoadPage({ kind, subjects }: { kind: "section" | "teacher"; subjects: Subject[] }) {
  const data = useStore();
  const [showOther, setShowOther] = useState(false);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [search, setSearch] = useState("");

  const days = useMemo(() => sortDays(data.days), [data.days]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const periods = useMemo(() => classPeriods(data), [data.periods]);

  const otherCount = subjects.filter(
    (s) => s.dept !== HOME_DEPT_SHORT_NAME && s.slots.length > 0,
  ).length;
  const inScope = useMemo(() => {
    const visible = subjects.filter((s) => showOther || s.dept === HOME_DEPT_SHORT_NAME);
    return sortHomeDeptFirst(visible, (s) => s.dept)
      .filter((s) => s.slots.length > 0)
      .map((s) => ({
        ...s,
        loads: days.map((d) =>
          dayLoad(
            data,
            s.slots.filter((x) => x.day === d.name),
            periods,
          ),
        ),
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects, showOther, days, periods, data.courses]);
  const idle = subjects.filter(
    (s) => (showOther || s.dept === HOME_DEPT_SHORT_NAME) && s.slots.length === 0,
  ).length;

  const q = search.trim().toLowerCase();
  const rows = inScope.filter(
    (s) =>
      (!q || `${s.name} ${s.detail}`.toLowerCase().includes(q)) &&
      (!problemsOnly || s.loads.some((l) => l.gaps.length > 0 || isOver(l))),
  );
  const daysWithGaps = inScope.reduce(
    (n, s) => n + s.loads.filter((l) => l.gaps.length > 0).length,
    0,
  );
  const overloaded = inScope.flatMap((s) =>
    s.loads.flatMap((l, i) =>
      isOver(l) ? [{ id: s.id, name: s.name, day: days[i].name, hours: l.hours }] : [],
    ),
  );
  const plural = kind === "section" ? "sections" : "teachers";

  return (
    <div>
      <PageHeader
        title={kind === "section" ? "Section Gaps & Load" : "Teacher Gaps & Load"}
        subtitle={`Empty periods between classes, and days with more than ${MAX_CLASS_HOURS_PER_DAY} class hours`}
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-sm">
          <div className="relative w-64 max-w-full">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label={`Search ${plural}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={kind === "section" ? "Search level, term, section…" : "Search teacher…"}
              className="pl-8"
            />
          </div>
          <NonDepartmentalToggle
            checked={showOther}
            onChange={setShowOther}
            label={`Show other departments' ${plural}`}
            hint={`(${otherCount})`}
            title={`Include ${plural} outside ${HOME_DEPT_SHORT_NAME}`}
          />
          <NonDepartmentalToggle
            checked={problemsOnly}
            onChange={setProblemsOnly}
            label="Only with a gap or long day"
            hint=""
            title={`Hide ${plural} whose week has no gap and no long day`}
          />
          <span className="ml-auto text-sm text-muted-foreground">
            {rows.length} {plural} · {daysWithGaps} days with a gap
            {idle > 0 && ` · ${idle} without classes not shown`}
          </span>
        </div>

        {overloaded.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {overloaded.length} {overloaded.length === 1 ? "day has" : "days have"} more than{" "}
              {MAX_CLASS_HOURS_PER_DAY} class hours
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {overloaded.map((o) => (
                <RoutineLink
                  key={`${o.id}-${o.day}`}
                  kind={kind}
                  id={o.id}
                  className="rounded border border-rose-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-rose-100"
                >
                  {o.name} · {fmtDayTitle(o.day)} · {o.hours} h
                </RoutineLink>
              ))}
            </div>
          </div>
        )}

        <Legend periods={periods} />

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card py-12 text-center text-sm text-muted-foreground">
            {inScope.length === 0
              ? `No ${plural} with classes in this semester.`
              : `No ${plural} match.`}
          </div>
        ) : (
          <div className="rounded-xl border bg-card shadow-sm overflow-x-auto">
            <table className="w-full min-w-[1150px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium w-40">
                    {kind === "section" ? "Section" : "Teacher"}
                  </th>
                  {days.map((d) => (
                    <th key={d.id} className="px-3 py-2 font-medium">
                      {fmtDayTitle(d.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b last:border-0 align-top">
                    <td className="px-3 py-3">
                      <RoutineLink
                        kind={kind}
                        id={s.id}
                        className="text-left font-semibold text-primary"
                      >
                        {s.name}
                      </RoutineLink>
                      <div className="text-xs text-muted-foreground">{s.detail}</div>
                      {kind === "teacher" && s.dept !== HOME_DEPT_SHORT_NAME && (
                        <div className="text-xs text-muted-foreground">{s.dept}</div>
                      )}
                    </td>
                    {s.loads.map((load, i) => (
                      <td
                        key={days[i].id}
                        className={cn("px-3 py-3", isOver(load) && "bg-rose-50")}
                      >
                        <DayCell load={load} periods={periods} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

const CELL_STYLE: Record<DayLoad["cells"][number], string> = {
  busy: "bg-primary text-primary-foreground border-primary",
  ODD: "bg-primary/25 text-foreground border-primary/50",
  EVEN: "bg-primary/25 text-foreground border-primary/50",
  gap: "bg-amber-200 text-amber-900 border-amber-400",
  free: "bg-background text-muted-foreground border-border",
};
const CELL_TITLE: Record<DayLoad["cells"][number], string> = {
  busy: "class",
  ODD: "class in odd weeks",
  EVEN: "class in even weeks",
  gap: "gap between classes",
  free: "no class",
};

function DayCell({ load, periods }: { load: DayLoad; periods: Period[] }) {
  if (load.hours === 0) return <span className="text-xs text-muted-foreground">No classes</span>;
  return (
    <div className="space-y-1.5">
      <div className="flex gap-0.5">
        {load.cells.map((c, i) => (
          <span
            key={periods[i].id}
            title={`${ordinal(i + 1)} period, ${fmtRange12(periods[i].start, periods[i].end)}: ${CELL_TITLE[c]}`}
            className={cn(
              "flex h-5 w-4 items-center justify-center rounded-sm border text-[10px] font-semibold",
              CELL_STYLE[c],
            )}
          >
            {i + 1}
          </span>
        ))}
      </div>
      <div
        className={cn(
          "flex items-center gap-1 text-xs",
          isOver(load) ? "font-semibold text-rose-700" : "text-muted-foreground",
        )}
      >
        {isOver(load) && <AlertTriangle className="h-3.5 w-3.5" />}
        {load.hours} h{isOver(load) && `, over ${MAX_CLASS_HOURS_PER_DAY}`}
      </div>
      {load.gaps.map((g) => (
        <div key={`${g.after}-${g.before}-${g.week}`} className="text-xs text-amber-800">
          {gapText(g)}
        </div>
      ))}
    </div>
  );
}

function Legend({ periods }: { periods: Period[] }) {
  const item = (state: DayLoad["cells"][number], label: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-3.5 w-3.5 rounded-sm border", CELL_STYLE[state])} /> {label}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {item("busy", "Class")}
      {item("ODD", "Class in odd or even weeks only")}
      {item("gap", "Gap between classes")}
      {item("free", "No class")}
      {periods.length > 0 && (
        <span>
          Boxes are the 1st to {ordinal(periods.length)} class periods. One period counts as 1 hour,
          a sessional as 3.
        </span>
      )}
    </div>
  );
}
