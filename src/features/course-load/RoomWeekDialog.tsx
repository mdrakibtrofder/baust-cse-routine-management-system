import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { roomUnavailableAt, timesOverlap } from "@/lib/conflicts";
import { slotSectionIds, slotTeacherIds } from "@/lib/routine-scope";
import { useStore } from "@/lib/store";
import type { ClassSlot, Period, Room } from "@/lib/types";
import { cn, compareTimeValues, fmtDayTitle, fmtRange12, sortDays } from "@/lib/utils";

/** One room's whole week: a row for each time slot, a column for each day. */
export function RoomWeekDialog({
  room,
  periods,
  current,
  onClose,
}: {
  room: Room;
  periods: Period[];
  /** The class being scheduled, outlined when it is set to this room. */
  current?: { day: string; start: string; end: string };
  onClose: () => void;
}) {
  const data = useStore();
  const days = sortDays(data.days);
  const booked = data.class_slots.filter(
    (s) => s.semester_id === data.active_semester_id && s.room_id === room.id && !s.skipped,
  );

  const sectionLabel = (slot: ClassSlot) => {
    const sections = slotSectionIds(data, slot)
      .map((id) => data.sections.find((s) => s.id === id))
      .filter((s) => !!s)
      .map((s) => `${s.level}-${s.term} ${s.name}`)
      .join(", ");
    const lab = data.course_lab_sections.find((g) => g.id === slot.lab_section_id)?.label;
    return lab ? `${lab} (${sections})` : `Sec ${sections}`;
  };
  const teacherLabel = (slot: ClassSlot) =>
    slotTeacherIds(data, slot)
      .map((id) => data.teachers.find((t) => t.id === id)?.short_name)
      .filter(Boolean)
      .join(", ");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Time vs Day Availability at {room.name}</DialogTitle>
          <DialogDescription>
            Capacity {room.capacity}. Shows the classes already saved in the routine.
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-auto rounded-md border">
          <table className="w-full min-w-[760px] table-fixed border-collapse text-xs">
            <thead className="bg-muted">
              <tr>
                <th className="w-[130px] border-b border-r px-2 py-2 text-left">Time</th>
                {days.map((d) => (
                  <th key={d.id} className="border-b border-r px-2 py-2 text-center">{fmtDayTitle(d.name)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.id} className="border-b">
                  <th className="border-r bg-muted px-2 py-2 text-left font-mono text-[11px]">{fmtRange12(p.start, p.end)}</th>
                  {days.map((d) => {
                    const classes = booked.filter(
                      (s) => s.day === d.name && timesOverlap(s.start, s.end, p.start, p.end),
                    );
                    const closed = roomUnavailableAt(data, room.id, { day: d.name, start: p.start, end: p.end });
                    // One odd-week or even-week class leaves the other weeks free.
                    const freeWeek =
                      !closed && classes.length > 0 && classes.every((s) => s.week !== "EVERY" && s.week === classes[0].week)
                        ? classes[0].week === "ODD" ? "even" : "odd"
                        : null;
                    const isCurrent =
                      current?.day === d.name &&
                      compareTimeValues(current.start, p.start) === 0 &&
                      compareTimeValues(current.end, p.end) === 0;
                    return (
                      <td key={d.id} className="border-r p-1 align-top">
                        <div
                          className={cn(
                            "min-h-[44px] space-y-1 rounded border px-1.5 py-1.5 text-[10px]",
                            closed || (classes.length > 0 && !freeWeek)
                              ? "border-red-300 bg-red-100 text-red-900"
                              : freeWeek
                                ? "border-yellow-300 bg-yellow-100 text-yellow-900"
                                : "flex items-center justify-center border-success/30 bg-success/10 font-bold text-success",
                            isCurrent && "ring-2 ring-blue-500",
                          )}
                        >
                          {closed && (
                            <div className="font-semibold">Unavailable{closed.reason ? `: ${closed.reason}` : ""}</div>
                          )}
                          {classes.map((s) => (
                            <div key={s.id}>
                              <div className="font-bold">
                                {data.courses.find((c) => c.id === s.course_id)?.code ?? "Class"}
                                {s.week !== "EVERY" && ` (${s.week.toLowerCase()} weeks)`}
                              </div>
                              <div>{[sectionLabel(s), teacherLabel(s)].filter(Boolean).join(" · ")}</div>
                            </div>
                          ))}
                          {freeWeek && <div className="font-semibold">Free in {freeWeek} weeks</div>}
                          {!closed && classes.length === 0 && "Free"}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
