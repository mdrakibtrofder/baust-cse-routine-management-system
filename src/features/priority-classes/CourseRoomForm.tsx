import { useEffect, useMemo, useState } from "react";
import { ListChecks, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { NonDepartmentalToggle } from "@/components/NonDepartmentalToggle";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { HOME_DEPT_SHORT_NAME } from "@/lib/constants";
import { isRoomMapping } from "@/lib/priority-groups";
import { roomAllowedForCourse } from "@/lib/room-dept";
import { useStore } from "@/lib/store";
import { COURSE_TYPE_INFO, type Course } from "@/lib/types";
import { cn, roomSupportsKind } from "@/lib/utils";

export interface CourseRoomTarget {
  deptId: string;
  level: number;
  term: string;
  sectionIds: string[];
}

const NONE = "__none__";

/** Maps each course of a level and term to the room it is held in, for one or
 *  more sections at once. Only courses whose room was changed are saved. */
export function CourseRoomForm({
  initial,
  onDone,
}: {
  initial?: CourseRoomTarget;
  onDone: () => void;
}) {
  const data = useStore();
  const homeDept = data.departments.find(
    (d) => d.short_name.trim().toUpperCase() === HOME_DEPT_SHORT_NAME,
  );
  const [deptId, setDeptId] = useState(initial?.deptId ?? homeDept?.id ?? "");
  const [level, setLevel] = useState(String(initial?.level ?? 1));
  const [term, setTerm] = useState(initial?.term ?? "I");
  const [sectionIds, setSectionIds] = useState<string[]>(initial?.sectionIds ?? []);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [showOther, setShowOther] = useState(false);
  const [saving, setSaving] = useState(false);

  const sections = useMemo(
    () =>
      data.sections
        .filter((s) => s.department_id === deptId && s.level === Number(level) && s.term === term)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.sections, deptId, level, term],
  );

  // A new level or term starts with all of its sections ticked and nothing changed.
  const [ltKey, setLtKey] = useState(`${deptId}|${level}|${term}`);
  useEffect(() => {
    const key = `${deptId}|${level}|${term}`;
    if (key === ltKey) {
      if (!initial && sectionIds.length === 0 && sections.length)
        setSectionIds(sections.map((s) => s.id));
      return;
    }
    setLtKey(key);
    setSectionIds(sections.map((s) => s.id));
    setChoices({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deptId, level, term, sections]);

  /** Courses these sections take: their assignments and lab groups this semester,
   *  plus the department's own courses of this level and term. */
  const courses = useMemo(() => {
    const ids = new Set<string>();
    for (const a of data.course_section_teachers) {
      if (a.semester_id === data.active_semester_id && sectionIds.includes(a.section_id))
        ids.add(a.course_id);
    }
    for (const g of data.course_lab_sections) {
      if (
        g.semester_id === data.active_semester_id &&
        g.section_ids.some((id) => sectionIds.includes(id))
      )
        ids.add(g.course_id);
    }
    return data.courses
      .filter((c) => c.course_type.startsWith("sessional"))
      .filter(
        (c) =>
          ids.has(c.id) ||
          (c.department_id === deptId && c.level === Number(level) && c.term === term),
      )
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [
    data.course_section_teachers,
    data.course_lab_sections,
    data.courses,
    data.active_semester_id,
    sectionIds,
    deptId,
    level,
    term,
  ]);

  const mappings = data.priority_classes.filter(
    (p) =>
      p.semester_id === data.active_semester_id &&
      isRoomMapping(p) &&
      sectionIds.includes(p.section_id),
  );
  const roomName = (id: string) => data.rooms.find((r) => r.id === id)?.name ?? "deleted room";
  const sectionName = (id: string) => data.sections.find((s) => s.id === id)?.name ?? "";

  /** Sessional Time & Day rules of the ticked sections that name rooms for the course. */
  const rulesFor = (course: Course) =>
    data.priority_classes.filter(
      (p) =>
        p.semester_id === data.active_semester_id &&
        !isRoomMapping(p) &&
        p.course_type === "Sessional" &&
        p.room_ids.length > 0 &&
        sectionIds.includes(p.section_id) &&
        (p.course_ids.length === 0 || p.course_ids.includes(course.id)),
    );

  /** What is saved now for a course over the ticked sections. A course with no
   *  Lab Course → Room mapping shows the rooms its Time & Day rule gives it. */
  const current = (course: Course) => {
    const mine = mappings.filter((m) => m.course_ids[0] === course.id);
    const rules = mine.length === 0 ? rulesFor(course) : [];
    if (rules.length > 0) {
      const rooms = [...new Set(rules.flatMap((p) => p.room_ids))];
      const covered = new Set(rules.map((p) => p.section_id)).size === sectionIds.length;
      const value = rooms.length === 1 && covered ? rooms[0] : undefined;
      const note = value
        ? null
        : rooms.map(roomName).join(", ") + (covered ? "" : " for some sections");
      return { value, note, fromRule: true };
    }
    const rooms = [...new Set(mine.map((m) => m.room_ids[0]))];
    const same = rooms.length === 1 && mine.length === sectionIds.length ? rooms[0] : undefined;
    const note =
      mine.length === 0 || same
        ? null
        : rooms
            .map(
              (r) =>
                `${roomName(r)} for ${mine
                  .filter((m) => m.room_ids[0] === r)
                  .map((m) => sectionName(m.section_id))
                  .join(", ")}`,
            )
            .join("; ") + (mine.length < sectionIds.length ? "; other sections have none" : "");
    return { value: same, note, fromRule: false };
  };

  const roomOptions = (course: Course) => {
    const kind = COURSE_TYPE_INFO[course.course_type].roomKind;
    return [
      { value: NONE, label: "No room" },
      ...data.rooms
        .filter(
          (r) =>
            roomSupportsKind(r.room_type, kind) &&
            (showOther || roomAllowedForCourse(r, course, data.departments)),
        )
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .map((r) => ({ value: r.id, label: `${r.name} · ${r.room_type}, ${r.capacity} seats` })),
    ];
  };

  const changed = Object.keys(choices);

  /** Time & Day rules that belong to this one course alone: changing the course's
   *  room changes them, so the room stays in one place. */
  const ownRules = (courseId: string) => {
    const course = data.courses.find((c) => c.id === courseId);
    if (!course || current(course).fromRule === false) return [];
    const rules = rulesFor(course);
    return rules.every((p) => p.course_ids.length === 1) ? rules : [];
  };

  const save = async () => {
    setSaving(true);
    try {
      const viaRule = changed.filter((id) => ownRules(id).length > 0);
      const viaMapping = changed.filter((id) => !viaRule.includes(id));
      for (const id of viaRule) {
        const room = choices[id] === NONE ? null : choices[id];
        for (const p of ownRules(id)) {
          if (room) await data.updatePriorityClass(p.id, { room_ids: [room] });
          else if (p.days.length > 0 || (p.time_slots ?? []).length > 0)
            await data.updatePriorityClass(p.id, { room_ids: [] });
          else await data.deletePriorityClass(p.id);
        }
      }
      if (viaMapping.length > 0)
        await data.saveCourseRooms({
          department_id: deptId,
          level: Number(level),
          term,
          section_ids: sectionIds,
          mappings: viaMapping.map((course_id) => ({
            course_id,
            room_id: choices[course_id] === NONE ? null : choices[course_id],
          })),
        });
      toast.success(
        `Saved ${changed.length} lab room ${changed.length === 1 ? "mapping" : "mappings"}`,
      );
      onDone();
    } catch (e) {
      toast.error(`Not saved: ${(e as Error).message}`);
      setSaving(false);
    }
  };

  const allTicked = sections.length > 0 && sectionIds.length === sections.length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label>Department</Label>
          <Combobox
            options={data.departments.map((d) => ({ value: d.id, label: d.short_name }))}
            value={deptId}
            onValueChange={setDeptId}
            className="w-full"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Level</Label>
          <Combobox
            options={["1", "2", "3", "4"].map((l) => ({ value: l, label: `Level ${l}` }))}
            value={level}
            onValueChange={setLevel}
            className="w-full"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Term</Label>
          <Combobox
            options={["I", "II"].map((t) => ({ value: t, label: `Term ${t}` }))}
            value={term}
            onValueChange={setTerm}
            className="w-full"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Sections</Label>
          {sections.length > 1 && (
            <button
              type="button"
              onClick={() => setSectionIds(allTicked ? [] : sections.map((s) => s.id))}
              className={cn(
                "inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold",
                allTicked
                  ? "bg-primary text-primary-foreground"
                  : "text-primary bg-primary/10 hover:bg-primary/20",
              )}
            >
              <ListChecks className="h-3 w-3" /> {allTicked ? "Unselect all" : "Select all"}
            </button>
          )}
        </div>
        {sections.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sections in this level and term.</p>
        ) : (
          <div className="flex flex-wrap gap-4 rounded-lg border p-3">
            {sections.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={sectionIds.includes(s.id)}
                  onCheckedChange={(v) =>
                    setSectionIds((prev) =>
                      v ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                    )
                  }
                />
                Section {s.name}
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Lab Course → Room</Label>
          <NonDepartmentalToggle
            checked={showOther}
            onChange={setShowOther}
            label="Show other departments' rooms"
            hint=""
            title="Offer rooms of every department"
          />
        </div>
        {sectionIds.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tick at least one section.</p>
        ) : courses.length === 0 ? (
          <p className="text-sm text-muted-foreground">These sections have no lab courses.</p>
        ) : (
          <div className="divide-y rounded-lg border">
            {courses.map((c) => {
              const now = current(c);
              return (
                <div key={c.id} className="grid grid-cols-[1fr_260px] items-center gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{c.code}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {c.name} ·{" "}
                      {COURSE_TYPE_INFO[c.course_type].roomKind === "sessional"
                        ? "Sessional"
                        : "Theory"}
                    </div>
                    {now.note && !(c.id in choices) && (
                      <div className="text-xs text-amber-700">Now: {now.note}</div>
                    )}
                    {now.fromRule && !(c.id in choices) && (
                      <div className="text-xs text-indigo-700">From Time &amp; Day rule</div>
                    )}
                  </div>
                  <Combobox
                    options={roomOptions(c)}
                    value={choices[c.id] ?? now.value ?? ""}
                    onValueChange={(v) => setChoices((prev) => ({ ...prev, [c.id]: v }))}
                    placeholder={
                      now.note ? (now.fromRule ? now.note : "Different rooms") : "No room"
                    }
                    searchPlaceholder="Search room…"
                    className={cn("w-full", c.id in choices && "border-primary")}
                  />
                </div>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Routine generation puts these lab courses in their room first. When the room is full at
          every time, the course is placed in another room.
        </p>
      </div>

      <div className="flex items-center justify-end gap-3 border-t pt-4">
        <span className="text-xs text-muted-foreground">
          {changed.length ? `${changed.length} changed` : "Pick a room for a course to change it"}
        </span>
        <Button variant="outline" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving || changed.length === 0 || sectionIds.length === 0}>
          {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />} Save mapping
        </Button>
      </div>
    </div>
  );
}
