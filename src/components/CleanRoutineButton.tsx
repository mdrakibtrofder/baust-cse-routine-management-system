import { useState } from "react";
import { Eraser, Loader2 } from "lucide-react";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import { useRoutineSemester } from "@/hooks/use-routine-semester";
import { CLEAN_ROUTINE_CONFIRMATION } from "@/lib/constants";
import { useStore } from "@/lib/store";

/** Empties the active semester's routine, after the user types a confirmation. */
export function CleanRoutineButton({ disabled }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const { blocked } = useRoutineSemester();
  return (
    <>
      {/* A disabled button takes no pointer events, so the reason sits on a wrapper. */}
      <span title={blocked ?? undefined} className={blocked ? "inline-flex cursor-not-allowed" : "inline-flex"}>
      <Button
        variant="outline"
        size="sm"
        className="border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
        disabled={disabled || !!blocked}
        title={blocked ?? "Remove all classes from the active semester's routine"}
        onClick={() => setOpen(true)}
      >
        <Eraser className="h-4 w-4 mr-1.5" /> Clean Routine
      </Button>
      </span>
      {open && <CleanRoutineDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function CleanRoutineDialog({ onClose }: { onClose: () => void }) {
  const { viewed } = useRoutineSemester();
  const classSlots = useStore((s) => s.class_slots);
  const semesterId = useStore((s) => s.active_semester_id);
  const cleanRoutine = useStore((s) => s.cleanRoutine);
  const [typed, setTyped] = useState("");
  const [includeLocked, setIncludeLocked] = useState(false);
  const [busy, setBusy] = useState(false);

  const slots = classSlots.filter((s) => s.semester_id === semesterId);
  const locked = slots.filter((s) => s.locked).length;
  const count = includeLocked ? slots.length : slots.length - locked;
  const confirmed = typed.trim() === CLEAN_ROUTINE_CONFIRMATION;

  const clean = async () => {
    setBusy(true);
    try {
      const { removed, kept } = await cleanRoutine(typed, includeLocked);
      toast.success(
        `Routine cleaned: ${removed} classes removed${kept ? `, ${kept} locked kept` : ""}`,
      );
      onClose();
    } catch (e) {
      toast.error(`Routine not cleaned: ${(e as Error).message}`);
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Are you sure you want to clean the routine?</DialogTitle>
          <DialogDescription>
            This removes {count} classes from {viewed?.name}. It cannot be undone. Teacher
            assignments, lab sections, rooms and the CT schedule stay.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (confirmed && count > 0 && !busy) clean();
          }}
        >
          {locked > 0 && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={includeLocked}
                onCheckedChange={(v) => setIncludeLocked(v === true)}
              />
              Also remove {locked} locked {locked === 1 ? "class" : "classes"}
            </label>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="clean-confirm" className="block leading-relaxed">
              To confirm, type: <span className="font-semibold">{CLEAN_ROUTINE_CONFIRMATION}</span>
            </Label>
            <Input
              id="clean-confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
          </div>
          {count === 0 && (
            <p className="text-sm text-muted-foreground">There are no classes to remove.</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={!confirmed || count === 0 || busy}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <Eraser className="h-4 w-4 mr-1.5" />
              )}
              Clean routine
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
