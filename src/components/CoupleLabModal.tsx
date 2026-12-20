import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Link2, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { ClassCard, DAY_FULL } from "@/components/SwapRoomModal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  couplePartners,
  partnerWeek,
  suggestCouples,
  type CoupleReason,
  type CoupleSuggestion,
} from "@/lib/couples";
import { courseCode } from "@/lib/placement";
import { useStore } from "@/lib/store";
import type { ClassSlot } from "@/lib/types";
import { cn, fmtRange12 } from "@/lib/utils";

const GROUPS: { reason: CoupleReason; title: string }[] = [
  { reason: "same-course", title: "Same course, another section" },
  { reason: "same-level", title: "Same level and term, another 0.75 credit course" },
  { reason: "same-teacher", title: "Same teacher, another level or term" },
];

const weekName = (w: string) => (w === "EVERY" ? "every week" : `${w.toLowerCase()} weeks`);

/** Suggests labs to fill the other week of a 0.75 credit lab's time slot. The
 *  chosen lab moves to this one; conflicts are shown but can be accepted. */
export function CoupleLabModal({ slot, onClose }: { slot: ClassSlot; onClose: () => void }) {
  const data = useStore();
  const [saving, setSaving] = useState<string | null>(null);

  const suggestions = useMemo(
    () => suggestCouples(data, slot),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      slot,
      data.class_slots,
      data.course_section_teachers,
      data.course_lab_sections,
      data.rooms,
      data.teacher_unavailability,
      data.room_unavailability,
    ],
  );
  const partners = useMemo(
    () => couplePartners(data, slot),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slot, data.class_slots],
  );

  const couple = async (s: CoupleSuggestion, keepRoom: boolean, force: boolean) => {
    setSaving(s.slot.id);
    try {
      await data.coupleClassSlots(slot.id, s.slot.id, { keep_room: keepRoom, force });
      toast.success(
        `${courseCode(data, s.slot)} now shares this slot in ${weekName(partnerWeek(slot))}`,
      );
      onClose();
    } catch (e) {
      toast.error(`Not coupled: ${(e as Error).message}`);
      setSaving(null);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Couple {courseCode(data, slot)} with another 0.75 credit lab</DialogTitle>
          <DialogDescription>
            The lab you choose moves to {DAY_FULL[slot.day] ?? slot.day},{" "}
            {fmtRange12(slot.start, slot.end)} and runs in {weekName(partnerWeek(slot))}.
            {slot.week === "EVERY" && " This class runs every week now and changes to odd weeks."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[240px_1fr]">
          <div className="space-y-3">
            <div className="text-sm font-semibold">This class ({weekName(slot.week)})</div>
            <ClassCard slot={slot} highlight compact />
            {partners.length > 0 && (
              <>
                <div className="text-sm font-semibold">Already coupled with</div>
                {partners.map((p) => (
                  <ClassCard key={p.id} slot={p} compact />
                ))}
              </>
            )}
          </div>

          <div className="space-y-5 min-w-0">
            {suggestions.length === 0 && (
              <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                No other 0.75 credit lab shares this course, level and term, or teacher.
              </div>
            )}
            {GROUPS.map(({ reason, title }) => {
              const group = suggestions.filter((s) => s.reason === reason);
              if (group.length === 0) return null;
              return (
                <section key={reason} className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    {title}{" "}
                    <span className="font-normal text-muted-foreground">({group.length})</span>
                  </h3>
                  {group.map((s) => (
                    <SuggestionRow
                      key={s.slot.id}
                      anchor={slot}
                      suggestion={s}
                      busy={saving !== null}
                      saving={saving === s.slot.id}
                      onCouple={(keepRoom, force) => couple(s, keepRoom, force)}
                    />
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SuggestionRow({
  anchor,
  suggestion: s,
  busy,
  saving,
  onCouple,
}: {
  anchor: ClassSlot;
  suggestion: CoupleSuggestion;
  busy: boolean;
  saving: boolean;
  onCouple: (keepRoom: boolean, force: boolean) => void;
}) {
  const data = useStore();
  const roomName = (id: string | null) => data.rooms.find((r) => r.id === id)?.name ?? "no room";
  const sameRoom = s.slot.room_id === anchor.room_id;
  // Start on whichever room causes fewer problems; the shared room wins a tie.
  const [keepRoom, setKeepRoom] = useState(!sameRoom && s.inOwnRoom.length < s.inAnchorRoom.length);
  const problems = keepRoom ? s.inOwnRoom : s.inAnchorRoom;
  const locked = s.slot.locked || (anchor.week === "EVERY" && anchor.locked);
  const shared = s.sharedTeacherIds
    .map((id) => data.teachers.find((t) => t.id === id)?.short_name)
    .filter(Boolean)
    .join(", ");

  return (
    <div className="grid gap-3 items-start rounded-xl border p-3 sm:grid-cols-[220px_1fr]">
      <ClassCard slot={s.slot} compact />
      <div className="flex flex-col gap-2 text-xs min-w-0">
        <div className="text-muted-foreground">
          Runs {weekName(s.slot.week)} now{shared && ` · same teacher: ${shared}`}
        </div>
        {!sameRoom && (
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label="Room after coupling"
          >
            {[false, true].map((keep) => (
              <button
                key={String(keep)}
                type="button"
                role="radio"
                aria-checked={keepRoom === keep}
                onClick={() => setKeepRoom(keep)}
                className={cn(
                  "rounded-md border px-2 py-1 font-medium",
                  keepRoom === keep
                    ? "border-primary bg-primary/10 text-primary"
                    : "hover:bg-muted",
                )}
              >
                {keep
                  ? `Keep room ${roomName(s.slot.room_id)}`
                  : `Share room ${roomName(anchor.room_id)}`}
              </button>
            ))}
          </div>
        )}
        {s.currentPartners.length > 0 && (
          <div className="text-amber-800">
            Moving it breaks its couple with{" "}
            {s.currentPartners.map((p) => courseCode(data, p)).join(", ")}.
          </div>
        )}
        {problems.length === 0 ? (
          <div className="flex items-center gap-1.5 text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> No conflict
          </div>
        ) : (
          problems.map((p, i) => (
            <div
              key={i}
              className="flex gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-amber-900"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" /> {p}
            </div>
          ))
        )}
        <div className="mt-auto flex justify-end pt-1">
          {locked ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Lock className="h-3.5 w-3.5" /> Locked. Unlock it to couple.
            </span>
          ) : (
            <Button
              size="sm"
              variant={problems.length > 0 ? "outline" : "default"}
              disabled={busy}
              onClick={() => onCouple(keepRoom, problems.length > 0)}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5 mr-1.5" />
              )}
              {problems.length > 0 ? "Couple anyway" : "Couple"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
