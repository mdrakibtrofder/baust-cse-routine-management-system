import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import api from "@/lib/api";
import { fmtRange12 } from "@/lib/utils";
import type { Section } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AlertTriangle, Link2, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";

export interface SectionReferences {
  section_id: string;
  class_slots: Array<{
    id: string;
    semester_id: string;
    course_id: string;
    room_id: string | null;
    day: string;
    start: string;
    end: string;
    week: "EVERY" | "EVEN" | "ODD";
    locked: boolean;
  }>;
  assignments: Array<{
    id: string;
    semester_id: string;
    course_id: string;
    teacher_ids: string[];
    combined_section_ids: string[] | null;
  }>;
}

export const fetchSectionReferences = (sectionId: string) =>
  api.get<SectionReferences>(`/sections/${sectionId}/references`);

export const referenceCount = (r: SectionReferences | null) =>
  r ? r.class_slots.length + r.assignments.length : 0;

/** Lists every class slot and teacher assignment — in every semester — that
 *  references a section, i.e. what blocks deleting it. `blocked` switches the
 *  heading to the "cannot delete" wording used after a failed delete. */
export function SectionReferencesDialog({
  section,
  onOpenChange,
  blocked = false,
  initialReferences = null,
}: {
  section: Section | null;
  onOpenChange: (open: boolean) => void;
  blocked?: boolean;
  initialReferences?: SectionReferences | null;
}) {
  const { courses, rooms, teachers, semesters, sections, active_semester_id, setActiveSemester } = useStore();
  const [refs, setRefs] = useState<SectionReferences | null>(initialReferences);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!section) return;
    if (initialReferences && initialReferences.section_id === section.id) {
      setRefs(initialReferences);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setRefs(null);
    fetchSectionReferences(section.id)
      .then((r) => !cancelled && setRefs(r))
      .catch((err) => !cancelled && toast.error(err?.message || "Failed to load references"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [section, initialReferences]);

  const courseLabel = (id: string) => {
    const c = courses.find((x) => x.id === id);
    return c ? `${c.code} — ${c.name}` : "Unknown course";
  };
  const roomLabel = (id: string | null) => (id ? rooms.find((r) => r.id === id)?.name ?? "?" : "—");
  const teacherLabel = (ids: string[]) =>
    ids.length
      ? ids.map((id) => teachers.find((t) => t.id === id)?.short_name ?? "?").join(", ")
      : "No teacher";
  const sectionName = (id: string) => sections.find((s) => s.id === id)?.name ?? "?";

  /** Group by semester; the active semester first, then by semester list order. */
  const groups = useMemo(() => {
    if (!refs) return [];
    const ids = new Set([
      ...refs.class_slots.map((s) => s.semester_id),
      ...refs.assignments.map((a) => a.semester_id),
    ]);
    const order = (id: string) => (id === active_semester_id ? -1 : semesters.findIndex((s) => s.id === id));
    return [...ids]
      .sort((a, b) => order(a) - order(b))
      .map((semId) => ({
        semId,
        name: semesters.find((s) => s.id === semId)?.name ?? "Unknown semester",
        slots: refs.class_slots.filter((s) => s.semester_id === semId),
        assignments: refs.assignments.filter((a) => a.semester_id === semId),
      }));
  }, [refs, semesters, active_semester_id]);

  const total = referenceCount(refs);

  return (
    <Dialog open={!!section} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {blocked ? (
              <AlertTriangle className="h-5 w-5 text-destructive" />
            ) : (
              <Link2 className="h-5 w-5 text-primary" />
            )}
            {blocked ? "Cannot delete" : "References of"} Section {section?.name}
            {section && (
              <span className="text-sm font-normal text-muted-foreground">
                (Level {section.level}, Term {section.term})
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            {loading
              ? "Loading references…"
              : total === 0
                ? "Nothing references this section — it can be deleted."
                : `${refs!.class_slots.length} class slot(s) and ${refs!.assignments.length} teacher assignment(s) across ${groups.length} semester(s) use this section.${blocked ? " Remove them first, then delete again." : ""}`}
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-auto space-y-5 pr-1">
          {loading && (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {groups.map((g) => (
            <div key={g.semId} className="space-y-2">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-sm">{g.name}</h3>
                {g.semId === active_semester_id ? (
                  <Badge variant="secondary">Current semester</Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 text-xs ml-auto"
                    onClick={async () => {
                      await setActiveSemester(g.semId);
                      toast.success(`Switched to ${g.name}`);
                      onOpenChange(false);
                    }}
                  >
                    Switch to this semester
                  </Button>
                )}
              </div>

              {g.slots.length > 0 && (
                <div className="rounded-md border">
                  <div className="px-3 py-1.5 text-xs font-medium bg-muted/40 border-b">
                    Class slots ({g.slots.length})
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Course</TableHead>
                        <TableHead>Day</TableHead>
                        <TableHead>Time</TableHead>
                        <TableHead>Room</TableHead>
                        <TableHead>Week</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {g.slots.map((s) => (
                        <TableRow key={s.id}>
                          <TableCell className="text-xs">
                            {courseLabel(s.course_id)}
                            {s.locked && <Lock className="inline h-3 w-3 ml-1 text-muted-foreground" />}
                          </TableCell>
                          <TableCell className="text-xs">{s.day}</TableCell>
                          <TableCell className="text-xs whitespace-nowrap">{fmtRange12(s.start, s.end)}</TableCell>
                          <TableCell className="text-xs">{roomLabel(s.room_id)}</TableCell>
                          <TableCell className="text-xs">{s.week === "EVERY" ? "Every" : s.week === "EVEN" ? "Even" : "Odd"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {g.assignments.length > 0 && (
                <div className="rounded-md border">
                  <div className="px-3 py-1.5 text-xs font-medium bg-muted/40 border-b">
                    Teacher assignments ({g.assignments.length})
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Course</TableHead>
                        <TableHead>Teachers</TableHead>
                        <TableHead>Combined with</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {g.assignments.map((a) => (
                        <TableRow key={a.id}>
                          <TableCell className="text-xs">{courseLabel(a.course_id)}</TableCell>
                          <TableCell className="text-xs">{teacherLabel(a.teacher_ids)}</TableCell>
                          <TableCell className="text-xs">
                            {a.combined_section_ids?.length
                              ? a.combined_section_ids.map((id) => `Section ${sectionName(id)}`).join(", ")
                              : "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          ))}
        </div>

        {blocked && total > 0 && (
          <p className="text-xs text-muted-foreground">
            Remove these classes from the routine and the teacher assignments from Course Load (in each semester listed), then delete the section again.
          </p>
        )}

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
