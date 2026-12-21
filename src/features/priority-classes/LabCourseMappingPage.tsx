import { useMemo, useState } from "react";
import { ArrowRight, Edit2, Loader2, MapPin, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  groupRules,
  isLabRoomMapping,
  isRoomMapping,
  isTheoryRoomMapping,
  levelTermRows,
  roomKey,
  rulesOf,
  scheduleKey,
  sectionNames,
  type LevelTerm,
} from "@/lib/priority-groups";
import { useStore } from "@/lib/store";
import type { PriorityClass } from "@/lib/types";
import { fmtRange12 } from "@/lib/utils";
import { CourseRoomForm, type CourseRoomTarget } from "./CourseRoomForm";
import { LevelTermCell } from "./LevelTermCell";

/** Every lab course tied to a room, one row per level and term: Lab Course → Room
 *  mappings and sessional Time & Day rules that name rooms. Editing either here
 *  changes the same rule shown under Priority Classes. */
export function LabCourseMappingPage() {
  const data = useStore();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<CourseRoomTarget | null | undefined>(undefined);
  const [editingRule, setEditingRule] = useState<PriorityClass[] | null>(null);
  const [search, setSearch] = useState("");

  const inSemester = data.priority_classes.filter((p) => p.semester_id === data.active_semester_id);
  const all = inSemester.filter((p) => isLabRoomMapping(data, p));
  const theoryLeft = inSemester.filter((p) => isTheoryRoomMapping(data, p));
  const codes = (p: PriorityClass) =>
    p.course_ids.length === 0
      ? "All lab courses"
      : p.course_ids
          .map((id) => data.courses.find((c) => c.id === id)?.code ?? "Deleted course")
          .join(", ");
  const rooms = (p: PriorityClass) =>
    p.room_ids.map((id) => data.rooms.find((r) => r.id === id)?.name ?? "Deleted room").join(", ");
  const q = search.trim().toLowerCase();
  const visible = q ? all.filter((p) => `${codes(p)} ${rooms(p)}`.toLowerCase().includes(q)) : all;

  const rows = useMemo(
    () =>
      levelTermRows(data, visible, !q).map((lt) => {
        const mine = rulesOf(lt, visible);
        const lines = [
          ...groupRules(data, mine.filter(isRoomMapping), roomKey),
          ...groupRules(
            data,
            mine.filter((p) => !isRoomMapping(p)),
            scheduleKey,
          ),
        ].sort((a, b) => codes(a[0]).localeCompare(codes(b[0])));
        return { lt, lines };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data.sections,
      data.departments,
      data.priority_classes,
      data.courses,
      data.rooms,
      data.active_semester_id,
      q,
    ],
  );

  const target = (lt: LevelTerm, group?: PriorityClass[]): CourseRoomTarget => ({
    deptId: lt.deptId,
    level: lt.level,
    term: lt.term,
    sectionIds: group
      ? group.map((p) => p.section_id)
      : data.sections
          .filter(
            (s) => s.department_id === lt.deptId && s.level === lt.level && s.term === lt.term,
          )
          .map((s) => s.id),
  });

  const remove = async (group: PriorityClass[]) => {
    const fromRule = !isRoomMapping(group[0]);
    const ok = await confirm({
      title: "Remove this mapping?",
      description: fromRule
        ? `${codes(group[0])} will no longer be tied to room ${rooms(group[0])}. The rule's days and times stay in Time & Day Rules.`
        : `${codes(group[0])} will no longer be tied to room ${rooms(group[0])} for section ${sectionNames(data, group).join(", ")}.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      for (const p of group) {
        // A Time & Day rule keeps its days and times; one with nothing else left goes.
        if (fromRule && (p.days.length > 0 || (p.time_slots ?? []).length > 0))
          await data.updatePriorityClass(p.id, { room_ids: [] });
        else await data.deletePriorityClass(p.id);
      }
      toast.success("Mapping removed");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const removeTheory = async () => {
    const ok = await confirm({
      title: "Remove theory room mappings?",
      description: `${theoryLeft.length} theory course room mappings made earlier will be removed. Routine generation stops using them.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    for (const p of theoryLeft) await data.deletePriorityClass(p.id);
    toast.success("Theory room mappings removed");
  };

  const whenText = (p: PriorityClass) => {
    if (isRoomMapping(p)) return "Any day and time";
    const days = p.days.length ? p.days.join(", ") : "Any day";
    const times = (p.time_slots ?? []).length
      ? p.time_slots!.map((t) => fmtRange12(t.start, t.end)).join(", ")
      : "Any time";
    return `${days} · ${times}`;
  };

  return (
    <div>
      <PageHeader
        title="Lab Course with Class Mapping"
        subtitle="Which lab room each lab course is held in, per level, term and section"
        rightSlot={
          <Button onClick={() => setEditing(null)} className="gap-2">
            <Plus className="h-4 w-4" /> Add Mapping
          </Button>
        }
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-72 max-w-full">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search mappings"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search lab course or room…"
              className="pl-8"
            />
          </div>
          <span className="text-sm text-muted-foreground">
            Also shows sessional Time &amp; Day rules that name rooms. Changes show in both menus.
          </span>
        </div>

        {theoryLeft.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {theoryLeft.length} theory course room{" "}
            {theoryLeft.length === 1 ? "mapping" : "mappings"} made earlier{" "}
            {theoryLeft.length === 1 ? "is" : "are"} not shown here but still used by routine
            generation.
            <Button size="sm" variant="outline" onClick={removeTheory}>
              Remove them
            </Button>
          </div>
        )}

        <div className="rounded-xl border bg-card shadow-sm overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium w-40">Level & Term</th>
                <th className="px-3 py-2 font-medium">Lab Course</th>
                <th className="px-3 py-2 font-medium">Room</th>
                <th className="px-3 py-2 font-medium">Sections</th>
                <th className="px-3 py-2 font-medium">Days & Times</th>
                <th className="px-3 py-2 font-medium w-24 text-right">Actions</th>
              </tr>
            </thead>
            {rows.map(({ lt, lines }) => (
              <tbody key={lt.key} className="border-b last:border-0">
                {lines.length === 0 ? (
                  <tr>
                    <LevelTermCell lt={lt} span={1} />
                    <td colSpan={4} className="px-3 py-3 text-muted-foreground">
                      No mappings
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(target(lt))}>
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add
                      </Button>
                    </td>
                  </tr>
                ) : (
                  lines.map((g, i) => {
                    const p = g[0];
                    const first =
                      p.course_ids[0] && data.courses.find((c) => c.id === p.course_ids[0]);
                    return (
                      <tr key={p.id} className="align-top">
                        {i === 0 && (
                          <LevelTermCell
                            lt={lt}
                            span={lines.length}
                            onAdd={() => setEditing(target(lt))}
                          />
                        )}
                        <td className="px-3 py-2">
                          <span className="font-semibold">{codes(p)}</span>
                          {first && p.course_ids.length === 1 && (
                            <span className="text-muted-foreground"> · {first.name}</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                            <MapPin className="h-3.5 w-3.5 text-amber-600" />
                            {rooms(p)}
                          </span>
                        </td>
                        <td className="px-3 py-2">{sectionNames(data, g).join(", ")}</td>
                        <td className="px-3 py-2">
                          <div>{whenText(p)}</div>
                          {!isRoomMapping(p) && (
                            <Badge variant="outline" className="mt-1 text-[10px]">
                              From Time &amp; Day rule
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-1 text-right whitespace-nowrap">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            aria-label="Edit"
                            onClick={() =>
                              isRoomMapping(p) ? setEditing(target(lt, g)) : setEditingRule(g)
                            }
                          >
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            aria-label="Remove"
                            onClick={() => remove(g)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            ))}
          </table>
          {rows.length === 0 && (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No mappings match.
            </div>
          )}
        </div>
      </div>

      <Dialog open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Configure Priority Class Settings</DialogTitle>
            <DialogDescription>
              Lab Course → Room: pick the room each lab course of these sections is held in.
              Optionally pick days and time slots to pin the class to that time as a Time &amp; Day
              rule.
            </DialogDescription>
          </DialogHeader>
          {editing !== undefined && (
            <CourseRoomForm initial={editing ?? undefined} onDone={() => setEditing(undefined)} />
          )}
        </DialogContent>
      </Dialog>

      {editingRule && <RuleRoomsDialog group={editingRule} onClose={() => setEditingRule(null)} />}
    </div>
  );
}

/** Changes the rooms of a sessional Time & Day rule (every section sharing it). */
function RuleRoomsDialog({ group, onClose }: { group: PriorityClass[]; onClose: () => void }) {
  const data = useStore();
  const [picked, setPicked] = useState<string[]>(group[0].room_ids);
  const [saving, setSaving] = useState(false);
  const labRooms = data.rooms
    .filter((r) => r.room_type !== "Theory" || picked.includes(r.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const save = async () => {
    setSaving(true);
    try {
      for (const p of group) await data.updatePriorityClass(p.id, { room_ids: picked });
      toast.success("Rooms updated in the Time & Day rule");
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
          <DialogTitle>Rooms of this Time &amp; Day rule</DialogTitle>
          <DialogDescription>
            Section {sectionNames(data, group).join(", ")}. Days and times are changed under
            Priority Classes → Time &amp; Day Rules.
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto rounded-lg border p-3">
          {labRooms.map((r) => (
            <label key={r.id} className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={picked.includes(r.id)}
                onCheckedChange={(v) =>
                  setPicked((prev) => (v ? [...prev, r.id] : prev.filter((id) => id !== r.id)))
                }
              />
              {r.name} <span className="text-xs text-muted-foreground">({r.capacity} seats)</span>
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || picked.length === 0}>
            {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />} Save rooms
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
