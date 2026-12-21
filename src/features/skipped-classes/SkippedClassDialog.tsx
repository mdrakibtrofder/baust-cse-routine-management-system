import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Save, SkipForward } from "lucide-react";
import { COURSE_TYPE_INFO, type ClassSlot } from "@/lib/types";
import { HOME_DEPT_SHORT_NAME } from "@/lib/constants";
import { sortDays } from "@/lib/utils";
import { toast } from "sonner";

interface SkippedClassDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Slot being edited, or null to add a new skipped class. */
  slot?: ClassSlot | null;
}

/** Department a course/section belongs to, defaulting to the home department. */
function deptKey(deptId: string | null | undefined, homeDeptId?: string | null) {
  return deptId || homeDeptId || "__none__";
}

export function SkippedClassDialog({ open, onOpenChange, slot }: SkippedClassDialogProps) {
  const data = useStore();
  const editing = !!slot;

  const homeDept = useMemo(
    () => data.departments.find((d) => d.short_name.trim().toUpperCase() === HOME_DEPT_SHORT_NAME),
    [data.departments],
  );

  const courses = useMemo(
    () => [...data.courses].sort((a, b) => a.code.localeCompare(b.code)),
    [data.courses],
  );

  const [courseId, setCourseId] = useState("");
  const [targetValue, setTargetValue] = useState("");
  const [day, setDay] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [week, setWeek] = useState<"EVERY" | "EVEN" | "ODD">("EVERY");
  const [saving, setSaving] = useState(false);

  const course = useMemo(() => courses.find((c) => c.id === courseId) ?? null, [courses, courseId]);
  const roomKind = course ? COURSE_TYPE_INFO[course.course_type].roomKind : "theory";

  const orderedDays = useMemo(() => sortDays(data.days), [data.days]);

  /** Periods this course kind can sit in. */
  const periods = useMemo(
    () =>
      data.periods
        .filter(
          (p) => p.kind === roomKind && !p.is_break && !p.name.toLowerCase().includes("break"),
        )
        .sort((a, b) => a.start.localeCompare(b.start)),
    [data.periods, roomKind],
  );

  const rooms = useMemo(
    () => [...data.rooms].sort((a, b) => a.name.localeCompare(b.name)),
    [data.rooms],
  );

  /** Selectable targets for the chosen course: its lab sections when it has
   *  any, otherwise its own level-term sections. */
  const targets = useMemo(() => {
    if (!course) return [] as { value: string; label: string }[];
    const labSections = data.course_lab_sections.filter(
      (g) => g.course_id === course.id && g.semester_id === data.active_semester_id,
    );
    if (labSections.length > 0) {
      return labSections
        .map((g) => ({ value: `lab:${g.id}`, label: g.label }))
        .sort((a, b) => a.label.localeCompare(b.label));
    }
    const dk = deptKey(course.department_id, homeDept?.id);
    return data.sections
      .filter(
        (s) =>
          s.level === course.level &&
          s.term === course.term &&
          deptKey(s.department_id, homeDept?.id) === dk,
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ value: `sec:${s.id}`, label: `Section ${s.name}` }));
  }, [course, data.course_lab_sections, data.sections, data.active_semester_id, homeDept]);

  // Reset / prefill the form whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    if (slot) {
      setCourseId(slot.course_id);
      setTargetValue(slot.lab_section_id ? `lab:${slot.lab_section_id}` : `sec:${slot.section_id}`);
      setDay(slot.day);
      setRoomId(slot.room_id ?? "");
      setWeek(slot.week);
      const period = data.periods.find((p) => p.start === slot.start && p.end === slot.end);
      setPeriodId(period?.id ?? "");
    } else {
      setCourseId("");
      setTargetValue("");
      setDay(orderedDays[0]?.name ?? "");
      setRoomId("");
      setWeek("EVERY");
      setPeriodId("");
    }
    // Only re-run when the dialog opens or the edited slot changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slot]);

  // Keep the target / period / week valid when the course changes.
  useEffect(() => {
    if (!course) return;
    setTargetValue((prev) => {
      if (targets.some((t) => t.value === prev)) return prev;
      return targets[0]?.value ?? "";
    });
    if (!editing) {
      setWeek(COURSE_TYPE_INFO[course.course_type].weekPattern);
    }
    setPeriodId((prev) => {
      if (periods.some((p) => p.id === prev)) return prev;
      return periods[0]?.id ?? "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, targets.length, periods.length]);

  /** Priority Class rule covering the chosen course-section (mutually exclusive). */
  const coveringPriority = useMemo(() => {
    if (!course || !targetValue.startsWith("sec:")) return null;
    const sectionId = targetValue.slice(4);
    return (
      data.priority_classes.find(
        (p) =>
          p.semester_id === data.active_semester_id &&
          p.section_id === sectionId &&
          (!p.course_ids || p.course_ids.length === 0 || p.course_ids.includes(course.id)),
      ) ?? null
    );
  }, [course, targetValue, data.priority_classes, data.active_semester_id]);

  const handleSave = async () => {
    if (!course) {
      toast.error("Select a course");
      return;
    }
    if (!targetValue) {
      toast.error("Select a section or lab section");
      return;
    }
    const period = periods.find((p) => p.id === periodId);
    if (!day || !period) {
      toast.error("Select a day and a time slot");
      return;
    }
    if (coveringPriority) {
      toast.error("This course-section already has a Priority Class rule — remove it first");
      return;
    }

    const isLab = targetValue.startsWith("lab:");
    const targetId = targetValue.slice(4);
    setSaving(true);
    try {
      await data.upsertClassSlot({
        ...(editing && slot ? { id: slot.id } : {}),
        course_id: course.id,
        section_id: isLab ? null : targetId,
        lab_section_id: isLab ? targetId : null,
        day,
        start: period.start,
        end: period.end,
        room_id: roomId || null,
        week,
        skipped: true,
      });
      toast.success(editing ? "Skipped class updated" : "Skipped class added");
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to save skipped class");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <SkipForward className="h-4 w-4 text-rose-600" />
            {editing ? "Edit Skipped Class" : "Add New Skipped Class"}
          </DialogTitle>
          <DialogDescription>
            A skipped class is never placed on the routine while it stays on this list. It cannot
            also be locked or covered by a Priority Class rule.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Course</Label>
            <Select value={courseId} onValueChange={setCourseId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a course" />
              </SelectTrigger>
              <SelectContent>
                {courses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Section / Lab Section</Label>
            <Select value={targetValue} onValueChange={setTargetValue} disabled={!course}>
              <SelectTrigger>
                <SelectValue placeholder={course ? "Select a section" : "Select a course first"} />
              </SelectTrigger>
              <SelectContent>
                {targets.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Day</Label>
              <Select value={day} onValueChange={setDay}>
                <SelectTrigger>
                  <SelectValue placeholder="Day" />
                </SelectTrigger>
                <SelectContent>
                  {orderedDays.map((d) => (
                    <SelectItem key={d.id} value={d.name}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Time</Label>
              <Select value={periodId} onValueChange={setPeriodId}>
                <SelectTrigger>
                  <SelectValue placeholder="Time" />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.start}–{p.end}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Room (optional)</Label>
              <Select
                value={roomId || "__none__"}
                onValueChange={(v) => setRoomId(v === "__none__" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Room" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">No room</SelectItem>
                  {rooms.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Week</Label>
              <Select value={week} onValueChange={(v) => setWeek(v as "EVERY" | "EVEN" | "ODD")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EVERY">Every week</SelectItem>
                  <SelectItem value="EVEN">Even weeks</SelectItem>
                  <SelectItem value="ODD">Odd weeks</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {coveringPriority && (
            <div className="text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
              This course-section already has a Priority Class rule. A class cannot be skipped and
              priority at the same time — remove the priority rule first.
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 mt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || !!coveringPriority} className="gap-1.5">
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving…" : editing ? "Save Changes" : "Add Skipped Class"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
