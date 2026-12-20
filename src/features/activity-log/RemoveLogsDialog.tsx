import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import api from "@/lib/api";
import type { ActivityLogFacets } from "@/lib/types";
import { dayEnd, dayStart, versionLabel } from "./log-range";

/** Removes log lines for a date range or a range of routine versions. Shows how
 *  many lines match before anything is deleted; the routine itself is untouched. */
export function RemoveLogsDialog({
  semesterId,
  versions,
  onClose,
  onRemoved,
}: {
  semesterId: string;
  versions: ActivityLogFacets["versions"];
  onClose: () => void;
  onRemoved: () => void;
}) {
  const [mode, setMode] = useState<"date" | "version">("date");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vFrom, setVFrom] = useState("");
  const [vTo, setVTo] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** The chosen range, or null while it is incomplete or runs backwards. */
  const range = useMemo(() => {
    if (mode === "date")
      return from && to && from <= to ? { from: dayStart(from), to: dayEnd(to) } : null;
    return vFrom && vTo && Number(vFrom) <= Number(vTo)
      ? { version_from: Number(vFrom), version_to: Number(vTo) }
      : null;
  }, [mode, from, to, vFrom, vTo]);

  const backwards =
    mode === "date" ? !!from && !!to && from > to : !!vFrom && !!vTo && Number(vFrom) > Number(vTo);

  useEffect(() => {
    setCount(null);
    setProblem(null);
    if (!range) return;
    let stale = false;
    api
      .post<{ count: number }>("/activity-logs/purge", {
        semester_id: semesterId,
        ...range,
        dry_run: true,
      })
      .then((r) => !stale && setCount(r.count))
      .catch((e: Error) => !stale && setProblem(e.message));
    return () => {
      stale = true;
    };
  }, [range, semesterId]);

  const remove = async () => {
    if (!range) return;
    setBusy(true);
    try {
      const r = await api.post<{ count: number }>("/activity-logs/purge", {
        semester_id: semesterId,
        ...range,
      });
      toast.success(`Removed ${r.count} log ${r.count === 1 ? "entry" : "entries"}`);
      onRemoved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  const ascending = [...versions].sort((a, b) => a.version - b.version);
  const versionSelect = (id: string, value: string, set: (v: string) => void) => (
    <Select value={value} onValueChange={set}>
      <SelectTrigger id={id}>
        <SelectValue placeholder="Choose version" />
      </SelectTrigger>
      <SelectContent>
        {ascending.map((v) => (
          <SelectItem key={v.version} value={String(v.version)}>
            {versionLabel(v.version)} ({v.entries} {v.entries === 1 ? "entry" : "entries"})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Remove logs</DialogTitle>
          <DialogDescription>
            Only the log entries are removed. The routine, teachers and rooms stay as they are.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="date">By date</TabsTrigger>
            <TabsTrigger value="version">By routine version</TabsTrigger>
          </TabsList>
          <TabsContent value="date" className="pt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rm-from">From</Label>
                <Input
                  id="rm-from"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rm-to">To</Label>
                <Input id="rm-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Both days are included. This covers the selected semester and changes shared by all
              semesters, such as courses and periods.
            </p>
          </TabsContent>
          <TabsContent value="version" className="pt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rm-vfrom">From version</Label>
                {versionSelect("rm-vfrom", vFrom, setVFrom)}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rm-vto">To version</Label>
                {versionSelect("rm-vto", vTo, setVTo)}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Removes each version's entry and every change made while that version was current.
            </p>
          </TabsContent>
        </Tabs>

        <p className="text-sm min-h-5" aria-live="polite">
          {backwards ? (
            <span className="text-rose-700">The start must not be after the end.</span>
          ) : problem ? (
            <span className="text-rose-700">{problem}</span>
          ) : count === null ? null : count === 0 ? (
            "No entries in this range."
          ) : (
            `${count} ${count === 1 ? "entry" : "entries"} will be removed for good.`
          )}
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={remove} disabled={busy || !count}>
            <Trash2 className="h-4 w-4 mr-1.5" />
            {count ? `Remove ${count} ${count === 1 ? "entry" : "entries"}` : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
