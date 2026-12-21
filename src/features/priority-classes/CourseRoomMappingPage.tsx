import { useMemo, useState } from "react";
import { ArrowRight, Edit2, MapPin, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  groupRules,
  isRoomMapping,
  levelTermRows,
  roomKey,
  rulesOf,
  sectionNames,
  type LevelTerm,
} from "@/lib/priority-groups";
import { useStore } from "@/lib/store";
import type { PriorityClass } from "@/lib/types";
import { CourseRoomForm, type CourseRoomTarget } from "./CourseRoomForm";

/** Every course-to-room mapping of the semester, one row per level and term. */
export function CourseRoomMappingPage() {
  const data = useStore();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<CourseRoomTarget | null | undefined>(undefined);
  const [search, setSearch] = useState("");

  const all = data.priority_classes.filter(
    (p) => p.semester_id === data.active_semester_id && isRoomMapping(p),
  );
  const course = (p: PriorityClass) => data.courses.find((c) => c.id === p.course_ids[0]);
  const room = (p: PriorityClass) => data.rooms.find((r) => r.id === p.room_ids[0]);
  const q = search.trim().toLowerCase();
  const visible = q
    ? all.filter((p) =>
        `${course(p)?.code} ${course(p)?.name} ${room(p)?.name}`.toLowerCase().includes(q),
      )
    : all;
  const rows = useMemo(
    () =>
      levelTermRows(data, visible, !q).map((lt) => ({
        lt,
        groups: groupRules(data, rulesOf(lt, visible), roomKey),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sections, data.departments, data.priority_classes, data.active_semester_id, q],
  );

  const sortedGroups = (groups: PriorityClass[][]) =>
    [...groups].sort((a, b) => (course(a[0])?.code ?? "").localeCompare(course(b[0])?.code ?? ""));

  const remove = async (group: PriorityClass[]) => {
    const ok = await confirm({
      title: "Remove this mapping?",
      description: `${course(group[0])?.code} will no longer be tied to room ${room(group[0])?.name ?? ""} for section ${sectionNames(data, group).join(", ")}.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      for (const p of group) await data.deletePriorityClass(p.id);
      toast.success("Mapping removed");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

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

  return (
    <div>
      <PageHeader
        title="Course Room Mapping"
        subtitle="Which room each course is held in, per level, term and section"
        rightSlot={
          <Button onClick={() => setEditing(null)} className="gap-2">
            <Plus className="h-4 w-4" /> Add Mapping
          </Button>
        }
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="relative w-72 max-w-full">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search mappings"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search course or room…"
              className="pl-8"
            />
          </div>
          <span className="text-sm text-muted-foreground">{all.length} section mappings</span>
        </div>

        <div className="rounded-xl border bg-card shadow-sm overflow-x-auto">
          <table className="w-full min-w-[800px] text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium w-40">Level & Term</th>
                <th className="px-3 py-2 font-medium">Course</th>
                <th className="px-3 py-2 font-medium">Room</th>
                <th className="px-3 py-2 font-medium">Sections</th>
                <th className="px-3 py-2 font-medium w-24 text-right">Actions</th>
              </tr>
            </thead>
            {rows.map(({ lt, groups }) => {
              const lines = sortedGroups(groups);
              return (
                <tbody key={lt.key} className="border-b last:border-0">
                  {lines.length === 0 ? (
                    <tr>
                      <LevelTermCell lt={lt} span={1} />
                      <td colSpan={3} className="px-3 py-3 text-muted-foreground">
                        No mappings
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(target(lt))}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> Add
                        </Button>
                      </td>
                    </tr>
                  ) : (
                    lines.map((g, i) => (
                      <tr key={g[0].id} className="align-top">
                        {i === 0 && (
                          <LevelTermCell
                            lt={lt}
                            span={lines.length}
                            onAdd={() => setEditing(target(lt))}
                          />
                        )}
                        <td className="px-3 py-2">
                          <span className="font-semibold">
                            {course(g[0])?.code ?? "Deleted course"}
                          </span>
                          <span className="text-muted-foreground"> · {course(g[0])?.name}</span>
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                            <MapPin className="h-3.5 w-3.5 text-amber-600" />
                            {room(g[0])?.name ?? "Deleted room"}
                          </span>
                        </td>
                        <td className="px-3 py-2">{sectionNames(data, g).join(", ")}</td>
                        <td className="px-3 py-1 text-right whitespace-nowrap">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            aria-label="Edit"
                            onClick={() => setEditing(target(lt, g))}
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
                    ))
                  )}
                </tbody>
              );
            })}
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
              Course → Room: pick the room each course of these sections is held in.
            </DialogDescription>
          </DialogHeader>
          {editing !== undefined && (
            <CourseRoomForm initial={editing ?? undefined} onDone={() => setEditing(undefined)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function LevelTermCell({
  lt,
  span,
  onAdd,
}: {
  lt: LevelTerm;
  span: number;
  onAdd?: () => void;
}) {
  return (
    <td rowSpan={span} className="border-r bg-muted/20 px-3 py-3 align-top">
      <div className="font-semibold">
        Level {lt.level} Term {lt.term}
      </div>
      <div className="text-xs text-muted-foreground">{lt.deptName}</div>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="mt-1 text-xs font-medium text-primary hover:underline"
        >
          + Add
        </button>
      )}
    </td>
  );
}
