import { BookOpen, Calendar, Clock, Copy, Edit2, MapPin, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  groupRules,
  isRoomMapping,
  levelTermRows,
  roomKey,
  rulesOf,
  scheduleKey,
  sectionNames,
  type LevelTerm,
} from "@/lib/priority-groups";
import { useStore } from "@/lib/store";
import type { PriorityClass } from "@/lib/types";
import { cn, fmtRange12 } from "@/lib/utils";
import { LevelTermCell } from "./LevelTermCell";

/** Time and day rules, one row per level and term; identical rules of several
 *  sections share one line. */
export function ScheduleRulesTable({
  rules,
  showEmpty,
  onAdd,
  onEdit,
  onDuplicate,
  onDelete,
  onEditRoom,
}: {
  rules: PriorityClass[];
  showEmpty: boolean;
  onAdd: (lt: LevelTerm) => void;
  onEdit: (group: PriorityClass[]) => void;
  onDuplicate: (group: PriorityClass[]) => void;
  onDelete: (group: PriorityClass[]) => void;
  /** Opens a Lab Course → Room mapping. */
  onEditRoom: (group: PriorityClass[]) => void;
}) {
  const data = useStore();
  const rows = levelTermRows(data, rules, showEmpty).map((lt) => ({
    lt,
    groups: [
      ...groupRules(
        data,
        rulesOf(lt, rules).filter((p) => !isRoomMapping(p)),
        scheduleKey,
      ),
      ...groupRules(data, rulesOf(lt, rules).filter(isRoomMapping), roomKey),
    ],
  }));
  const badges = (
    items: { key: string; label: string }[],
    empty: string,
    className: string,
    icon: React.ReactNode,
  ) =>
    items.length === 0 ? (
      <span className="text-xs text-muted-foreground italic">{empty}</span>
    ) : (
      <div className="flex flex-wrap gap-1">
        {items.map((i) => (
          <Badge
            key={i.key}
            variant="outline"
            className={cn("text-[10px] gap-1 py-0 h-5", className)}
          >
            {icon} {i.label}
          </Badge>
        ))}
      </div>
    );

  return (
    <div className="rounded-xl border bg-card shadow-sm overflow-x-auto">
      <table className="w-full min-w-[1000px] text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium w-36">Level & Term</th>
            <th className="px-3 py-2 font-medium w-28">Sections</th>
            <th className="px-3 py-2 font-medium">Courses</th>
            <th className="px-3 py-2 font-medium">Rooms</th>
            <th className="px-3 py-2 font-medium">Time Slots</th>
            <th className="px-3 py-2 font-medium">Days</th>
            <th className="px-3 py-2 font-medium w-28 text-right">Actions</th>
          </tr>
        </thead>
        {rows.map(({ lt, groups }) => (
          <tbody key={lt.key} className="border-b last:border-0">
            {groups.length === 0 ? (
              <tr>
                <LevelTermCell lt={lt} span={1} />
                <td colSpan={5} className="px-3 py-3 text-muted-foreground">
                  No priority rules
                </td>
                <td className="px-3 py-3 text-right">
                  <Button size="sm" variant="ghost" onClick={() => onAdd(lt)}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add
                  </Button>
                </td>
              </tr>
            ) : (
              groups.map((g, i) => {
                const r = g[0];
                const lab = isRoomMapping(r);
                return (
                  <tr key={r.id} className="align-top hover:bg-muted/20">
                    {i === 0 && (
                      <LevelTermCell lt={lt} span={groups.length} onAdd={() => onAdd(lt)} />
                    )}
                    <td className="px-3 py-2">
                      <div className="font-semibold">{sectionNames(data, g).join(", ")}</div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "mt-1 text-[10px]",
                          r.course_type === "Theory"
                            ? "bg-blue-50 border-blue-200 text-blue-700"
                            : "bg-emerald-50 border-emerald-200 text-emerald-700",
                        )}
                      >
                        {lab ? "Lab room" : r.course_type}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      {badges(
                        r.course_ids.map((id) => ({
                          key: id,
                          label: data.courses.find((c) => c.id === id)?.code ?? id,
                        })),
                        "All courses",
                        "",
                        <BookOpen className="h-2.5 w-2.5" />,
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {badges(
                        r.room_ids.map((id) => ({
                          key: id,
                          label: data.rooms.find((x) => x.id === id)?.name ?? id,
                        })),
                        "Any room",
                        "bg-amber-50 border-amber-200 text-amber-800",
                        <MapPin className="h-2.5 w-2.5 text-amber-600" />,
                      )}
                    </td>
                    {lab ? (
                      <td colSpan={2} className="px-3 py-2 text-xs text-muted-foreground">
                        Lab Course → Room mapping, any day and time
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-2">
                          {badges(
                            (r.time_slots ?? []).map((t) => ({
                              key: t.start,
                              label: fmtRange12(t.start, t.end),
                            })),
                            "Any time",
                            "bg-blue-50 border-blue-200 text-blue-800",
                            <Clock className="h-2.5 w-2.5 text-blue-600" />,
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {badges(
                            r.days.map((d) => ({ key: d, label: d })),
                            "Any day",
                            "bg-purple-50 border-purple-200 text-purple-800 font-mono",
                            <Calendar className="h-2.5 w-2.5 text-purple-600" />,
                          )}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-1 text-right whitespace-nowrap">
                      {!lab && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label="Duplicate"
                          onClick={() => onDuplicate(g)}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label="Edit"
                        onClick={() => (lab ? onEditRoom(g) : onEdit(g))}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        aria-label="Delete"
                        onClick={() => onDelete(g)}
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
    </div>
  );
}
