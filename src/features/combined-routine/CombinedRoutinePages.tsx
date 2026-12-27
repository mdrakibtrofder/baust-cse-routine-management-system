import { useMemo, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { RoomRoutineLink, SectionRoutineLink, TeacherRoutineLink } from "@/components/RoutineLink";
import { Button } from "@/components/ui/button";
import {
  classesAt,
  combinedPeriods,
  combinedRoutine,
  unscheduledOf,
  weekCounts,
  type CombinedClass,
} from "@/lib/combined-routine";
import { useStore } from "@/lib/store";
import type { Period } from "@/lib/types";
import { cn, fmtDayTitle, fmtRange12, sortDays } from "@/lib/utils";

const COLORS = [
  "border-l-blue-500 bg-blue-50 text-blue-950",
  "border-l-emerald-500 bg-emerald-50 text-emerald-950",
  "border-l-amber-500 bg-amber-50 text-amber-950",
  "border-l-violet-500 bg-violet-50 text-violet-950",
  "border-l-rose-500 bg-rose-50 text-rose-950",
  "border-l-cyan-500 bg-cyan-50 text-cyan-950",
  "border-l-lime-500 bg-lime-50 text-lime-950",
  "border-l-fuchsia-500 bg-fuchsia-50 text-fuchsia-950",
];
const colorAt = (i: number) => COLORS[Math.max(i, 0) % COLORS.length];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;

function useCombined() {
  const data = useStore();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { classes, levelTerms } = useMemo(() => combinedRoutine(data), [
    data.class_slots,
    data.courses,
    data.sections,
    data.rooms,
    data.teachers,
    data.departments,
    data.course_section_teachers,
    data.course_lab_sections,
    data.active_semester_id,
  ]);
  return { data, classes, levelTerms };
}

/** Days across, times down, with the number of classes in every cell. */
function CombinedGrid({
  classes,
  periods,
  children,
}: {
  classes: CombinedClass[];
  periods: Period[];
  children: (classes: CombinedClass[], period: Period) => ReactNode;
}) {
  const days = sortDays(useStore((s) => s.days));
  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
      <table className="w-full min-w-[1000px] table-fixed border-collapse text-xs">
        <thead>
          <tr className="bg-muted">
            <th className="sticky left-0 z-10 w-[104px] border-b border-r bg-muted px-2 py-2 text-left">Time</th>
            {days.map((d) => (
              <th key={d.id} className="border-b border-r px-2 py-2 text-center last:border-r-0">
                {fmtDayTitle(d.name)}
                <span className="ml-1.5 font-normal text-muted-foreground">
                  {plural(classes.filter((c) => c.slot.day === d.name).length, "class")}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((p) => (
            <tr key={p.id} className="border-b last:border-b-0">
              <th className="sticky left-0 z-10 border-r bg-muted px-2 py-2 text-left align-top text-[11px]">
                {fmtRange12(p.start, p.end)}
                {(p.is_break || /break/i.test(p.name)) && (
                  <div className="font-normal text-muted-foreground">Break</div>
                )}
              </th>
              {days.map((d) => {
                const here = classesAt(classes, d.name, p);
                const { odd, even } = weekCounts(here);
                return (
                  <td key={d.id} className="border-r p-1.5 align-top last:border-r-0">
                    {here.length === 0 ? (
                      <div className="py-1 text-center text-muted-foreground">No class</div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-bold">{plural(here.length, "class")}</span>
                          {(odd !== here.length || even !== here.length) && (
                            <span className="text-[10px] text-muted-foreground">
                              odd weeks {odd}, even weeks {even}
                            </span>
                          )}
                        </div>
                        {children(here, p)}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ClassCard({ c, period, color }: { c: CombinedClass; period: Period; color: string }) {
  const { slot } = c;
  const longer = slot.start !== period.start || slot.end !== period.end;
  return (
    <div className={cn("rounded border-l-[3px] px-1.5 py-1 text-[11px] leading-snug", color)}>
      <div className="font-bold" title={c.course?.name}>
        {c.course?.code ?? "Class"}
        {slot.week !== "EVERY" && (
          <span className="ml-1 font-medium">({slot.week === "ODD" ? "odd" : "even"} weeks)</span>
        )}
      </div>
      <div className="flex flex-wrap gap-x-1.5">
        <span>
          {c.labLabel ? `${c.labLabel}, ` : ""}Sec{" "}
          {c.sections.length === 0 && "?"}
          {c.sections.map((s, i) => (
            <span key={s.id}>
              {i > 0 && "+"}
              <SectionRoutineLink sectionId={s.id}>{s.name}</SectionRoutineLink>
            </span>
          ))}
        </span>
        <span>
          {c.teachers.length === 0 && "No teacher"}
          {c.teachers.map((t, i) => (
            <span key={t.id}>
              {i > 0 && ", "}
              <TeacherRoutineLink teacherId={t.id}>{t.name}</TeacherRoutineLink>
            </span>
          ))}
        </span>
        {c.room ? (
          <RoomRoutineLink roomId={c.room.id} className="font-medium">{c.room.name}</RoomRoutineLink>
        ) : (
          <span>No room</span>
        )}
      </div>
      {longer && <div className="text-[10px] opacity-75">{fmtRange12(slot.start, slot.end)}</div>}
    </div>
  );
}

/** Every class of the department in one grid, grouped by level-term inside each time slot. */
export function TimeDayPage() {
  const { data, classes, levelTerms } = useCombined();
  const [details, setDetails] = useState(true);
  const periods = combinedPeriods(data, classes);

  return (
    <div>
      <PageHeader
        title="Combined Routine: Time & Day"
        subtitle="Every class of all levels, terms and sections by day and time"
        rightSlot={
          <Button variant="outline" size="sm" onClick={() => setDetails((v) => !v)}>
            {details ? <EyeOff className="mr-1.5 h-4 w-4" /> : <Eye className="mr-1.5 h-4 w-4" />}
            {details ? "Show counts only" : "Show classes"}
          </Button>
        }
      />
      <div className="space-y-3 p-4 sm:p-6">
        <p className="text-sm text-muted-foreground">
          {plural(classes.length, "class")} a week. A 3-hour lab is counted in every time slot it runs through.
        </p>
        <CombinedGrid classes={classes} periods={periods}>
          {(here, p) =>
            levelTerms.map((lt, i) => {
              const own = here.filter((c) => c.groups.includes(lt.key));
              if (own.length === 0) return null;
              if (!details)
                return (
                  <div key={lt.key} className={cn("flex justify-between rounded border-l-[3px] px-1.5 py-0.5", colorAt(i))}>
                    <span className="font-semibold">{lt.label}</span>
                    <span>{own.length}</span>
                  </div>
                );
              return (
                <div key={lt.key} className="space-y-1">
                  <div className="text-[10px] font-bold text-muted-foreground">
                    {lt.label} · {own.length}
                  </div>
                  {own.map((c) => (
                    <ClassCard key={c.slot.id} c={c} period={p} color={colorAt(i)} />
                  ))}
                </div>
              );
            })
          }
        </CombinedGrid>
      </div>
    </div>
  );
}

/** All courses of one level-term, with its sections side by side in one grid. */
export function LevelTermPage() {
  const { data, classes, levelTerms } = useCombined();
  const [picked, setPicked] = useState<string | null>(null);
  const [courseId, setCourseId] = useState<string | null>(null);
  const current = levelTerms.find((l) => l.key === picked) ?? levelTerms[0];

  const own = classes.filter((c) => current && c.groups.includes(current.key));
  const courses = [...new Map(own.flatMap((c) => (c.course ? [[c.course.id, c.course] as const] : []))).values()];
  const sections = data.sections
    .filter((s) => own.some((c) => c.sections.some((x) => x.id === s.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const shown = courseId ? own.filter((c) => c.course?.id === courseId) : own;
  const missing = current ? unscheduledOf(data, current.key) : [];

  const chip = (active: boolean) =>
    cn(
      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
      active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
    );

  return (
    <div>
      <PageHeader
        title="Combined Routine: Level-Term"
        subtitle="All courses of a level-term, with every section in one routine"
      />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="space-y-3 rounded-xl border bg-card p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 w-20 text-sm font-semibold">Level-Term</span>
            {levelTerms.map((lt) => (
              <button
                key={lt.key}
                type="button"
                aria-pressed={lt.key === current?.key}
                className={chip(lt.key === current?.key)}
                onClick={() => {
                  setPicked(lt.key);
                  setCourseId(null);
                }}
              >
                {lt.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 w-20 text-sm font-semibold">Course</span>
            <button type="button" aria-pressed={!courseId} className={chip(!courseId)} onClick={() => setCourseId(null)}>
              All courses ({courses.length})
            </button>
            {courses.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.name}
                aria-pressed={courseId === c.id}
                className={chip(courseId === c.id)}
                onClick={() => setCourseId(courseId === c.id ? null : c.id)}
              >
                {c.code}
              </button>
            ))}
          </div>
        </div>

        {current && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">
              {current.dept} Level {current.level}, Term {current.term}
            </span>
            <span className="text-muted-foreground">{plural(shown.length, "class")} a week</span>
            {sections.map((s, i) => (
              <span key={s.id} className={cn("rounded border-l-[3px] px-1.5 py-0.5 text-[11px]", colorAt(i))}>
                Section {s.name}
              </span>
            ))}
          </div>
        )}
        {missing.length > 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="font-semibold">No day and time yet:</span> {missing.join(", ")}
          </p>
        )}

        <CombinedGrid classes={shown} periods={combinedPeriods(data, shown)}>
          {(here, p) =>
            here.map((c) => (
              <ClassCard
                key={c.slot.id}
                c={c}
                period={p}
                color={colorAt(sections.findIndex((s) => s.id === c.sections[0]?.id))}
              />
            ))
          }
        </CombinedGrid>
      </div>
    </div>
  );
}
