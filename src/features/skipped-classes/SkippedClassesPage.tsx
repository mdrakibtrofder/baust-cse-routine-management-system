import { useMemo, useState } from "react";
import { FlaskConical, Plus, SkipForward, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { HOME_DEPT_SHORT_NAME } from "@/lib/constants";
import { useStore } from "@/lib/store";
import type { Course } from "@/lib/types";
import { cn, tagColorClasses } from "@/lib/utils";

const TERM_ORDER = ["I", "II"];

type Store = ReturnType<typeof useStore.getState>;

/** One class that can be skipped: a course for one section, or one lab section. */
interface ClassItem {
  key: string;
  course: Course;
  label: string;
  isLab: boolean;
  skipped: boolean;
  placed: number;
  skip: (skipped: boolean) => Promise<void>;
}

/** Every class of the active semester, with whether it is skipped and how many
 *  classes it has in the routine. Sections a lab section covers count through it. */
function allClasses(data: Store, homeDeptId: string | undefined): ClassItem[] {
  // Same pairing as Course Load: a course's own department's sections; none means home.
  const dept = (id: string | null | undefined) => id || homeDeptId || "";
  const sem = data.active_semester_id;
  const slots = data.class_slots.filter((s) => s.semester_id === sem);
  const labs = data.course_lab_sections.filter((g) => g.semester_id === sem);
  const items: ClassItem[] = [];
  for (const g of labs) {
    const course = data.courses.find((c) => c.id === g.course_id);
    if (!course) continue;
    const names = g.section_ids
      .map((id) => data.sections.find((s) => s.id === id)?.name)
      .filter(Boolean);
    items.push({
      key: g.id,
      course,
      label: `Lab ${g.label}${names.length ? ` (Section ${names.join(", ")})` : ""}`,
      isLab: true,
      skipped: !!g.skipped,
      placed: slots.filter((s) => s.lab_section_id === g.id).length,
      skip: (skipped) => data.updateLabSection(g.id, { skipped }),
    });
  }
  for (const section of data.sections) {
    for (const course of data.courses) {
      if (course.level !== section.level || course.term !== section.term) continue;
      if (dept(course.department_id) !== dept(section.department_id)) continue;
      if (labs.some((g) => g.course_id === course.id && g.section_ids.includes(section.id)))
        continue;
      const cst = data.course_section_teachers.find(
        (x) => x.semester_id === sem && x.course_id === course.id && x.section_id === section.id,
      );
      items.push({
        key: `${course.id}|${section.id}`,
        course,
        label: `Section ${section.name}`,
        isLab: false,
        skipped: !!cst?.skipped,
        placed: slots.filter(
          (s) => s.course_id === course.id && s.section_id === section.id && !s.lab_section_id,
        ).length,
        skip: (skipped) => data.setClassSkipped(course.id, section.id, skipped),
      });
    }
  }
  return items;
}

const groupKey = (c: Course) => `${c.department_id ?? ""}|${c.level}|${c.term}`;

/** Classes left out of routine generation: they get no room, day or time. A class
 *  can be skipped only while it has no classes in the routine, and it stops being
 *  skipped as soon as it is given one. */
export function SkippedClassesPage() {
  const data = useStore();
  const [adding, setAdding] = useState(false);
  const homeDept = data.departments.find(
    (d) => d.short_name.trim().toUpperCase() === HOME_DEPT_SHORT_NAME,
  );

  const classes = useMemo(
    () => allClasses(data, homeDept?.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data.class_slots,
      data.course_lab_sections,
      data.course_section_teachers,
      data.courses,
      data.sections,
      data.active_semester_id,
      homeDept?.id,
    ],
  );
  const skipped = classes.filter((c) => c.skipped);

  const groups = useMemo(() => {
    const map = new Map<string, ClassItem[]>();
    for (const c of skipped)
      map.set(groupKey(c.course), [...(map.get(groupKey(c.course)) ?? []), c]);
    const home = (c: Course) => (!c.department_id || c.department_id === homeDept?.id ? 0 : 1);
    return [...map.values()]
      .map((items) =>
        items.sort(
          (a, b) => a.course.code.localeCompare(b.course.code) || a.label.localeCompare(b.label),
        ),
      )
      .sort((a, b) => {
        const x = a[0].course;
        const y = b[0].course;
        return (
          home(x) - home(y) ||
          x.level - y.level ||
          TERM_ORDER.indexOf(x.term) - TERM_ORDER.indexOf(y.term)
        );
      });
  }, [skipped, homeDept?.id]);

  const unskip = async (c: ClassItem) => {
    try {
      await c.skip(false);
      toast.success(`${c.course.code} ${c.label} will be placed again`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const unskipAll = async () => {
    for (const c of skipped) await c.skip(false);
    toast.success("All classes unskipped");
  };

  return (
    <div>
      <PageHeader
        title="Skipped Classes"
        subtitle="Classes left without room, day or time. Routine generation leaves them out."
        rightSlot={
          <Button onClick={() => setAdding(true)} className="gap-2">
            <Plus className="h-4 w-4" /> Skip a class
          </Button>
        }
      />
      <div className="p-4 sm:p-6 space-y-6">
        {skipped.length > 0 && (
          <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-slate-100 p-3">
            <div className="flex items-center gap-2 text-slate-800">
              <SkipForward className="h-4 w-4" />
              <span className="font-medium">
                {skipped.length} skipped {skipped.length === 1 ? "class" : "classes"}
              </span>
            </div>
            <Button variant="outline" size="sm" className="bg-white" onClick={unskipAll}>
              Unskip all
            </Button>
          </div>
        )}
        {groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <SkipForward className="h-12 w-12 text-muted-foreground opacity-50 mb-4" />
            <h3 className="text-lg font-medium text-muted-foreground">No skipped classes</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-md">
              Skip a class from Course Load (the Skip button shows while a class has no schedule) or
              with “Skip a class” above.
            </p>
          </div>
        ) : (
          groups.map((items) => {
            const c = items[0].course;
            const dept = data.departments.find((d) => d.id === c.department_id) ?? homeDept;
            return (
              <div
                key={groupKey(c)}
                className="rounded-xl border bg-card shadow-sm overflow-hidden"
              >
                <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
                  <span className="font-semibold">
                    Level {c.level}, Term {c.term}
                  </span>
                  {dept && (
                    <Badge
                      variant="outline"
                      className={cn("text-[10px]", tagColorClasses(dept.id, dept.short_name))}
                    >
                      {dept.short_name}
                    </Badge>
                  )}
                </div>
                <table className="w-full table-fixed text-sm">
                  <tbody>
                    {items.map((it) => (
                      <tr key={it.key} className="border-b last:border-0">
                        <td className="px-4 py-2 font-semibold w-32">{it.course.code}</td>
                        <td className="truncate px-4 py-2 text-muted-foreground">
                          {it.course.name}
                        </td>
                        <td className="w-56 px-4 py-2">
                          <span className="inline-flex items-center gap-1">
                            {it.isLab && <FlaskConical className="h-3.5 w-3.5 text-purple-600" />}
                            {it.label}
                          </span>
                        </td>
                        <td className="w-44 px-4 py-2 text-xs text-muted-foreground">
                          No room, day or time
                        </td>
                        <td className="w-28 px-4 py-2 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1"
                            onClick={() => unskip(it)}
                          >
                            <Undo2 className="h-3.5 w-3.5" /> Unskip
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })
        )}
      </div>
      {adding && <SkipClassDialog classes={classes} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Picks a class with no schedule and skips it. */
function SkipClassDialog({ classes, onClose }: { classes: ClassItem[]; onClose: () => void }) {
  const departments = useStore((s) => s.departments);
  const [group, setGroup] = useState("");
  const [picked, setPicked] = useState("");
  const [saving, setSaving] = useState(false);

  const free = classes.filter((c) => !c.skipped && c.placed === 0);
  const groupOptions = [...new Map(free.map((c) => [groupKey(c.course), c.course])).values()]
    .sort((a, b) => a.level - b.level || TERM_ORDER.indexOf(a.term) - TERM_ORDER.indexOf(b.term))
    .map((c) => ({
      value: groupKey(c),
      label: `Level ${c.level} Term ${c.term} · ${departments.find((d) => d.id === c.department_id)?.short_name ?? "—"}`,
    }));
  const classOptions = free
    .filter((c) => groupKey(c.course) === group)
    .sort((a, b) => a.course.code.localeCompare(b.course.code) || a.label.localeCompare(b.label))
    .map((c) => ({ value: c.key, label: `${c.course.code} · ${c.label} — ${c.course.name}` }));
  const chosen = free.find((c) => c.key === picked);

  const save = async () => {
    if (!chosen) return;
    setSaving(true);
    try {
      await chosen.skip(true);
      toast.success(`${chosen.course.code} ${chosen.label} skipped`);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Skip a class</DialogTitle>
          <DialogDescription>
            A skipped class gets no room, day or time, and routine generation leaves it out. Only
            classes with nothing in the routine are listed.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Level &amp; term</Label>
            <Combobox
              options={groupOptions}
              value={group}
              onValueChange={(v) => {
                setGroup(v);
                setPicked("");
              }}
              placeholder="Pick level and term"
              className="w-full"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Class</Label>
            <Combobox
              options={classOptions}
              value={picked}
              onValueChange={setPicked}
              placeholder={group ? "Pick a class" : "Pick level and term first"}
              searchPlaceholder="Search course…"
              className="w-full"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!chosen || saving} className="gap-1.5">
            <SkipForward className="h-4 w-4" /> Skip class
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
