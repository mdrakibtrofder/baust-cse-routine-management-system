import { useMemo, useState } from "react";
import { BookOpen, FlaskConical, Search } from "lucide-react";
import { NonDepartmentalToggle } from "@/components/NonDepartmentalToggle";
import { PageHeader } from "@/components/PageHeader";
import { RoomRoutineLink } from "@/components/RoutineLink";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HOME_DEPT_SHORT_NAME } from "@/lib/constants";
import { roomSlots, roomSlotState, type RoomSlot, type RoomSlotState } from "@/lib/insights";
import { roomDeptShort, sortHomeDeptFirst } from "@/lib/room-dept";
import { useStore } from "@/lib/store";
import { cn, fmtDayTitle, fmtRange12, roomSupportsKind, sortDays } from "@/lib/utils";

type Kind = "sessional" | "theory";

/** Which slots of which room are empty on each day. */
export function EmptyRoomsPage() {
  const data = useStore();
  const [kind, setKind] = useState<Kind>("sessional");
  const [showOther, setShowOther] = useState(false);
  const [search, setSearch] = useState("");

  const days = useMemo(() => sortDays(data.days), [data.days]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const slots = useMemo(() => roomSlots(data, kind), [data.periods, kind]);

  const ofKind = data.rooms.filter((r) => roomSupportsKind(r.room_type, kind));
  const isHome = (r: (typeof ofKind)[number]) =>
    roomDeptShort(r, data.departments) === HOME_DEPT_SHORT_NAME;
  const otherCount = ofKind.filter((r) => !isHome(r)).length;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const semester = data.class_slots.filter((s) => s.semester_id === data.active_semester_id);
    const visible = ofKind
      .filter((r) => (showOther || isHome(r)) && (!q || r.name.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return sortHomeDeptFirst(visible, (r) => roomDeptShort(r, data.departments)).map((room) => {
      const classes = semester.filter((s) => s.room_id === room.id);
      const byDay = days.map((d) =>
        slots.map((at) => roomSlotState(data, room, d.name, at, classes)),
      );
      return { room, byDay, emptyCount: byDay.flat().filter((s) => s.empty === "always").length };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data.rooms,
    data.class_slots,
    data.room_unavailability,
    data.departments,
    data.active_semester_id,
    kind,
    showOther,
    search,
    days,
    slots,
  ]);

  /** Rooms free in each slot of each day — the quick answer to "where can I put a class?". */
  const freeRooms = days.map((_, d) =>
    slots.map((_, s) => rows.filter((r) => r.byDay[d][s].empty === "always").length),
  );
  const total = rows.reduce((n, r) => n + r.emptyCount, 0);

  return (
    <div>
      <PageHeader title="Empty Rooms" subtitle="Which slots are empty in each room, day by day" />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-sm">
          <Tabs value={kind} onValueChange={(v) => setKind(v as Kind)}>
            <TabsList>
              <TabsTrigger value="sessional" className="gap-1.5">
                <FlaskConical className="h-3.5 w-3.5" /> Lab rooms
              </TabsTrigger>
              <TabsTrigger value="theory" className="gap-1.5">
                <BookOpen className="h-3.5 w-3.5" /> Theory rooms
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative w-52">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search rooms"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search room…"
              className="pl-8"
            />
          </div>
          <NonDepartmentalToggle
            checked={showOther}
            onChange={setShowOther}
            label="Show other departments' rooms"
            hint={`(${otherCount})`}
            title={`Include rooms outside ${HOME_DEPT_SHORT_NAME}`}
          />
          <span className="ml-auto text-sm text-muted-foreground">
            {rows.length} rooms · {total} empty slots a week
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <LegendItem className="border-emerald-400 bg-emerald-100" label="Empty" />
          <LegendItem
            className="border-amber-400 bg-amber-50"
            label="Empty in odd or even weeks only"
          />
          <LegendItem className="border-border bg-muted" label="In use" />
          <LegendItem className="border-rose-300 bg-rose-50" label="Room marked unavailable" />
        </div>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card py-12 text-center text-sm text-muted-foreground">
            {search
              ? "No rooms match."
              : `No ${kind === "theory" ? "theory" : "lab"} rooms in this semester.`}
          </div>
        ) : (
          <div className="rounded-xl border bg-card shadow-sm overflow-x-auto">
            <table className="w-full min-w-[1150px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium w-32">Room</th>
                  {days.map((d) => (
                    <th key={d.id} className="px-3 py-2 font-medium">
                      {fmtDayTitle(d.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ room, byDay, emptyCount }) => (
                  <tr key={room.id} className="border-b align-top">
                    <td className="px-3 py-3">
                      <RoomRoutineLink roomId={room.id} className="font-semibold text-primary">
                        {room.name}
                      </RoomRoutineLink>
                      <div className="text-xs text-muted-foreground">
                        {room.capacity} seats
                        {!isHome(room) && ` · ${roomDeptShort(room, data.departments)}`}
                      </div>
                      <div className="text-xs text-muted-foreground">{emptyCount} empty</div>
                    </td>
                    {byDay.map((states, d) => (
                      <td key={days[d].id} className="px-3 py-3">
                        <div className={cn("grid gap-1", kind === "theory" && "grid-cols-3")}>
                          {states.map((state, s) => (
                            <SlotChip
                              key={slots[s].start}
                              at={slots[s]}
                              state={state}
                              compact={kind === "theory"}
                            />
                          ))}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-muted/40 align-top text-xs">
                  <td className="px-3 py-3 font-semibold">Rooms empty</td>
                  {freeRooms.map((counts, d) => (
                    <td key={days[d].id} className="px-3 py-3">
                      <div className={cn("grid gap-1", kind === "theory" && "grid-cols-3")}>
                        {counts.map((n, s) => (
                          <span key={slots[s].start}>
                            {slots[s].label}: <span className="font-semibold">{n}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SlotChip({
  at,
  state,
  compact,
}: {
  at: RoomSlot;
  state: RoomSlotState;
  compact: boolean;
}) {
  const data = useStore();
  const codes = [
    ...new Set(
      state.classes.map((s) => data.courses.find((c) => c.id === s.course_id)?.code ?? "Class"),
    ),
  ].join(", ");
  const text = state.unavailable
    ? "Unavailable"
    : state.empty === "always"
      ? "Empty"
      : state.empty === "never"
        ? codes
        : `${state.empty === "ODD" ? "Odd" : "Even"} weeks empty`;
  const detail = [state.unavailable, codes].filter(Boolean).join(" · ");
  return (
    <div
      title={`${at.label} · ${fmtRange12(at.start, at.end)} · ${text}${detail && detail !== text ? ` · ${detail}` : ""}`}
      className={cn(
        "rounded border px-1.5 py-1 text-[11px] leading-tight",
        state.unavailable
          ? "border-rose-300 bg-rose-50 text-rose-700"
          : state.empty === "always"
            ? "border-emerald-400 bg-emerald-100 text-emerald-900"
            : state.empty === "never"
              ? "border-border bg-muted text-muted-foreground"
              : "border-amber-400 bg-amber-50 text-amber-900",
      )}
    >
      <span className="font-semibold">{at.label}</span>
      {compact ? <div className="truncate">{text}</div> : <span> · {text}</span>}
    </div>
  );
}

function LegendItem({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-3.5 w-3.5 rounded-sm border", className)} /> {label}
    </span>
  );
}
