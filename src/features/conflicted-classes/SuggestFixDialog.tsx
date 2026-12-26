import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ConflictTag } from "@/components/ConflictTag";
import { ClassCard } from "@/components/SwapRoomModal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { suggestFixes, type ConflictFix } from "@/lib/conflict-fixes";
import type { Conflict } from "@/lib/conflicts";
import { courseCode } from "@/lib/placement";
import { useStore } from "@/lib/store";
import type { ClassSlot, Room } from "@/lib/types";
import { fmtDayTitle, fmtRange12 } from "@/lib/utils";

const PAGE = 8;

const GROUPS: { kind: ConflictFix["kind"]; title: string }[] = [
  { kind: "room", title: "Change the room, keep the time" },
  { kind: "week", title: "Change the week, keep the time" },
  { kind: "time", title: "Move to another time" },
];

/** Lists the places where a conflicted class would fit, and applies the chosen one. */
export function SuggestFixDialog({
  slot,
  conflicts,
  onClose,
}: {
  slot: ClassSlot;
  conflicts: Conflict[];
  onClose: () => void;
}) {
  const data = useStore();
  const [fixes, setFixes] = useState<ConflictFix[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState(PAGE);

  // Trying every time and room takes a moment, so let the dialog appear first.
  useEffect(() => {
    const t = setTimeout(() => setFixes(suggestFixes(useStore.getState(), slot)), 30);
    return () => clearTimeout(t);
  }, [slot]);

  const apply = async (fix: ConflictFix, roomId: string) => {
    setSaving(true);
    const room = fix.rooms.find((r) => r.id === roomId);
    try {
      await data.moveClassSlot(
        slot.id,
        { day: fix.day, start: fix.start, end: fix.end, week: fix.week, room_id: roomId },
        fix.remaining.length > 0,
      );
      toast.success(
        `${courseCode(data, slot)} is now ${fmtDayTitle(fix.day)} ${fmtRange12(fix.start, fix.end)} in room ${room?.name}`,
      );
      onClose();
    } catch (e) {
      toast.error(`Not changed: ${(e as Error).message}`);
      setSaving(false);
    }
  };

  const partial = !!fixes?.length && fixes[0].remaining.length > 0;

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Solve the conflict of {courseCode(data, slot)}</DialogTitle>
          <DialogDescription>
            Every suggestion was checked against its teachers, sections and rooms. Only this class
            moves.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[260px_1fr]">
          <div className="space-y-3">
            <ClassCard slot={slot} highlight compact />
            {conflicts.map((c, i) => (
              <div
                key={i}
                className="space-y-1 rounded border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-800"
              >
                <ConflictTag type={c.type} />
                <div>{c.message}</div>
              </div>
            ))}
          </div>

          <div className="min-w-0 space-y-5">
            {fixes === null ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Looking for free places…
              </div>
            ) : fixes.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No better place for this class. Try solving the other class named in the conflict,
                or change its teacher.
              </div>
            ) : (
              <>
                {partial && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    No place is completely free. These leave fewer conflicts than now.
                  </div>
                )}
                {GROUPS.map(({ kind, title }) => {
                  const group = fixes.slice(0, shown).filter((f) => f.kind === kind);
                  if (group.length === 0) return null;
                  return (
                    <section key={kind} className="space-y-2">
                      <h3 className="text-sm font-semibold">{title}</h3>
                      {group.map((f) => (
                        <FixRow
                          key={`${f.day}-${f.start}-${f.week}`}
                          fix={f}
                          showWeek={f.week !== slot.week}
                          currentRoomId={slot.room_id}
                          disabled={saving}
                          onApply={(roomId) => apply(f, roomId)}
                        />
                      ))}
                    </section>
                  );
                })}
                {fixes.length > shown && (
                  <Button variant="outline" size="sm" onClick={() => setShown(fixes.length)}>
                    Show {fixes.length - shown} more
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FixRow({
  fix,
  showWeek,
  currentRoomId,
  disabled,
  onApply,
}: {
  fix: ConflictFix;
  showWeek: boolean;
  currentRoomId: string | null;
  disabled: boolean;
  onApply: (roomId: string) => void;
}) {
  const [roomId, setRoomId] = useState(fix.rooms[0].id);
  const roomLabel = (r: Room) =>
    `Room ${r.name} (${r.id === currentRoomId ? "same room" : `${r.capacity} seats`})`;
  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-44 flex-1 text-sm">
          <span className="font-semibold">{fmtDayTitle(fix.day)}</span>{" "}
          {fmtRange12(fix.start, fix.end)}
          {showWeek && (
            <div className="text-xs text-muted-foreground">
              Runs in {fix.week.toLowerCase()} weeks
            </div>
          )}
        </div>
        {fix.rooms.length === 1 ? (
          <span className="w-48 text-sm">{roomLabel(fix.rooms[0])}</span>
        ) : (
          <Select value={roomId} onValueChange={setRoomId} disabled={disabled}>
            <SelectTrigger className="w-48" aria-label="Room">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {fix.rooms.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {roomLabel(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          size="sm"
          variant={fix.remaining.length ? "outline" : "default"}
          disabled={disabled}
          onClick={() => onApply(roomId)}
        >
          {fix.remaining.length === 0 && <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />}
          Use this
        </Button>
      </div>
      {fix.remaining.map((m, i) => (
        <div key={i} className="text-xs text-amber-800">
          Still a problem: {m}
        </div>
      ))}
    </div>
  );
}
