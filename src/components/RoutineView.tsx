import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { cn, compareTimeValues, fmtTime12, fmtRange12, sortDays, fmtDayTitle } from "@/lib/utils";
import { BookOpen, MapPin, Coffee, FlaskConical, FileSpreadsheet, FileText, FileType, FileJson, Image as ImageIcon, Eye, Users, Ban, Archive, Repeat2, ArrowLeftRight, Move, Link2, AlertTriangle, List, MousePointerClick } from "lucide-react";
import { COURSE_TYPE_INFO, type ClassSlot, type Section } from "@/lib/types";
import { timesOverlap, type Conflict } from "@/lib/conflicts";
import { Button } from "@/components/ui/button";
import {
  exportRoutineExcel, exportRoutineExcelPro, exportRoutinePdf, exportRoutineDocx,
  exportRoutineJson, exportRoutineImage, exportAllRoutinesDocxZip,
} from "@/lib/routine-export";
import { toast } from "sonner";
import { RoutineCourseSummary } from "@/components/RoutineCourseSummary";
import { RoutineTeacherSummary } from "@/components/RoutineTeacherSummary";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ClassScheduleModal } from "@/features/course-load/ClassScheduleModal";
import { SwapRoomModal } from "@/components/SwapRoomModal";
import { SwapClassModal } from "@/components/SwapClassModal";
import { CoupleLabModal } from "@/components/CoupleLabModal";
import { couplePartners, isCoupleable } from "@/lib/couples";
import { candidateSectionsForCourse } from "@/lib/course-sections";
import { filterScopeSlots } from "@/lib/routine-scope";
import { dropKey, findDropTargets, isMovable, type DropTarget } from "@/lib/class-move";
import { canSwapClasses, swapBlockedReason, swapConflicts } from "@/lib/class-swap";
import { currentConflicts } from "@/lib/placement";
import { ConflictTag, ConflictTags } from "@/components/ConflictTag";
import { useConfirm } from "@/components/ConfirmDialog";
import { TeacherRoutineLink, RoomRoutineLink, SectionRoutineLink } from "@/components/RoutineLink";

const DEFAULT_DEPT = "CSE";

export type RoutineScope =
  | { kind: "teacher"; teacher_id: string }
  | { kind: "room"; room_id: string }
  | { kind: "section"; section_id: string }
  | { kind: "all" };

/** A grid showing all class meetings for the active semester, filtered by scope.
 *  Days × Periods. Each cell shows: course code, teacher short, room, section.
 *
 *  Mirrors the visual style of the user's reference screenshot.
 */
export function RoutineView({
  scope,
  title,
  subtitle,
  // Optional externally-controlled swap state (lifted to parent for tab-reset)
  swapMode: swapModeProp,
  swapTarget: swapTargetProp,
  onSwapModeChange,
  onSwapTargetChange,
}: {
  scope: RoutineScope;
  title?: string;
  subtitle?: string;
  swapMode?: boolean;
  swapTarget?: ClassSlot | null;
  onSwapModeChange?: (v: boolean) => void;
  onSwapTargetChange?: (v: ClassSlot | null) => void;
}) {
  const data = useStore();

  const [showPreview, setShowPreview] = useState(false);
  const [showUnavailability, setShowUnavailability] = useState(false);
  /** Which cell's schedule modal to open — covers both regular class cells
   *  (mode="section") and lab-section cells (mode="lab"), so every cell type
   *  on any routine grid opens the same ClassScheduleModal. `slot_id` lets
   *  the modal focus the exact meeting/session that was clicked. */
  const [editTarget, setEditTarget] = useState<
    | { mode: "section"; course_id: string; section_id: string; slot_id: string }
    | { mode: "lab"; course_id: string; lab_section_id: string; slot_id: string }
    | null
  >(null);
  // Internal swap state — used when parent does NOT pass external state
  /** Class-swap mode is section-scoped and always local to this view: two cells
   *  of THIS section's routine trade day/time (with their course, teacher and room). */
  const [classSwapMode, setClassSwapMode] = useState(false);
  const [classSwapTarget, setClassSwapTarget] = useState<ClassSlot | null>(null);
  /** How the second class is chosen: from a list in a dialog, or by clicking it. */
  const [classSwapStyle, setClassSwapStyle] = useState<"list" | "click">("list");
  const [firstPickId, setFirstPickId] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [showConflicts, setShowConflicts] = useState(false);
  /** Couple mode: 0.75 credit labs offer a partner for their other week. */
  const [coupleMode, setCoupleMode] = useState(false);
  const [coupleTarget, setCoupleTarget] = useState<ClassSlot | null>(null);
  const [swapModeInternal, setSwapModeInternal] = useState(false);
  const [swapTargetInternal, setSwapTargetInternal] = useState<ClassSlot | null>(null);

  // Resolve: prefer externally-controlled state when parent provides handlers
  const swapMode = onSwapModeChange !== undefined ? (swapModeProp ?? false) : swapModeInternal;
  const swapTarget = onSwapTargetChange !== undefined ? (swapTargetProp ?? null) : swapTargetInternal;
  const setSwapMode = onSwapModeChange ?? setSwapModeInternal;
  const setSwapTarget = onSwapTargetChange ?? setSwapTargetInternal;

  const editCourse = editTarget ? data.courses.find((c) => c.id === editTarget.course_id) ?? null : null;
  const editSection =
    editTarget?.mode === "section" ? data.sections.find((s) => s.id === editTarget.section_id) ?? null : null;
  const editCandidateSections = useMemo(
    () => (editTarget?.mode === "lab" && editCourse ? candidateSectionsForCourse(data, editCourse) : []),
    [editTarget, editCourse, data],
  );

  /** Unavailable windows relevant to this scope, normalized to {day, start, end, reason}.
   *  Only populated for teacher/room scopes — sections/rooms-as-a-whole don't have a single owner. */
  const unavailabilityEntries = useMemo(() => {
    if (scope.kind === "teacher") {
      return data.teacher_unavailability
        .filter((u) => u.teacher_id === scope.teacher_id)
        .map((u) => ({ day: u.day, start: u.start, end: u.end, reason: u.reason }));
    }
    if (scope.kind === "room") {
      return data.room_unavailability
        .filter((u) => u.room_id === scope.room_id)
        .flatMap((u) => u.days.map((day) => ({ day, start: u.start, end: u.end, reason: u.reason })));
    }
    return [];
  }, [data.teacher_unavailability, data.room_unavailability, scope]);

  const canShowUnavailability = scope.kind === "teacher" || scope.kind === "room";

  const isBreakPeriod = (p: { name: string; is_break?: boolean }) => p.is_break || /break/i.test(p.name);

  /** Class being dragged to a blank cell. */
  const [dragSlot, setDragSlot] = useState<ClassSlot | null>(null);
  const dragging = dragSlot !== null;

  const theoryPeriods = useMemo(() => {
    // 14:30 = 2:30 PM is the boundary; default view only shows periods before this
    const EXTENDED_CUTOFF = "14:30";
    const showBreaks = data.app_settings.show_break_column;

    const configured = [...data.periods]
      .filter(p => p.kind === "theory")
      .filter(p => showBreaks || !isBreakPeriod(p))
      .sort((a, b) => compareTimeValues(a.start, b.start));

    const defaultPeriods = configured.filter(p => compareTimeValues(p.start, EXTENDED_CUTOFF) < 0);

    // Check whether any slot falls at or after 2:30 PM — determines whether the afternoon
    // columns are shown at all by default.
    const semesterSlots = data.class_slots.filter(s => s.semester_id === data.active_semester_id);
    const hasExtendedSlots = semesterSlots.some(s => compareTimeValues(s.start, EXTENDED_CUTOFF) >= 0);

    // While dragging they are always shown: the afternoon may be where the class goes.
    const extendedConfigured = hasExtendedSlots || dragging
      ? configured.filter(p => compareTimeValues(p.start, EXTENDED_CUTOFF) >= 0)
      : [];
    const allPeriods = [...defaultPeriods, ...extendedConfigured];

    const seen = new Set<string>();
    const synthetic: typeof configured = [];
    const synthesizeFor = (start: string, end: string, requireExtendedCutoff: boolean) => {
      if (requireExtendedCutoff && compareTimeValues(start, EXTENDED_CUTOFF) < 0) return;
      const key = `${start}|${end}`;
      if (seen.has(key)) return;
      seen.add(key);
      if (!allPeriods.some(p => timesOverlap(p.start, p.end, start, end)) &&
          !synthetic.some(p => timesOverlap(p.start, p.end, start, end))) {
        synthetic.push({ id: `__syn__${key}`, name: `${start}–${end}`, kind: "theory", start, end } as any);
      }
    };
    // Class slots only ever synthesize a column for the afternoon extension (matches prior behavior).
    for (const s of semesterSlots) synthesizeFor(s.start, s.end, true);
    // Unavailability windows are freeform (not constrained to any period), so always give them
    // a column if nothing already covers their time range, morning or afternoon.
    for (const u of unavailabilityEntries) synthesizeFor(u.start, u.end, false);

    if (synthetic.length === 0 && extendedConfigured.length === 0) return defaultPeriods;
    return [...allPeriods, ...synthetic].sort((a, b) => compareTimeValues(a.start, b.start));
  }, [data.periods, data.class_slots, data.active_semester_id, unavailabilityEntries, data.app_settings.show_break_column, dragging]);

  const days = useMemo(() => sortDays(data.days), [data.days]);

  const slots = useMemo(() => filterScopeSlots(data, scope), [data, scope]);

  const isBreak = (pid: string) => {
    const p = data.periods.find((x) => x.id === pid);
    return !!p && isBreakPeriod(p);
  };

  const confirm = useConfirm();
  const [hoverCell, setHoverCell] = useState<string | null>(null);
  const canDrag = scope.kind !== "all" && !swapMode && !classSwapMode && !coupleMode;
  const dropTargets = useMemo(
    () => (dragSlot ? findDropTargets(data, dragSlot, theoryPeriods, isBreak, slots) : new Map<string, DropTarget>()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dragSlot, theoryPeriods, slots],
  );

  const endDrag = () => {
    setDragSlot(null);
    setHoverCell(null);
  };

  const dropOn = async (target: DropTarget) => {
    const slot = dragSlot;
    endDrag();
    if (!slot) return;
    const code = data.courses.find((c) => c.id === slot.course_id)?.code ?? "Class";
    const place = `${fmtDayTitle(target.day)} ${fmtRange12(target.start, target.end)}`;
    const force = target.conflicts.length > 0;
    if (force) {
      const ok = await confirm({
        title: `Move ${code} to ${place}?`,
        description: (
          <span className="block space-y-2">
            <span className="block">This place is blank here, but the move causes a conflict:</span>
            {target.conflicts.map((c, i) => (
              <span key={i} className="block rounded border border-amber-200 bg-amber-50 px-2 py-1 text-amber-900">
                {c}
              </span>
            ))}
          </span>
        ),
        confirmLabel: "Move anyway",
      });
      if (!ok) return;
    }
    try {
      await data.moveClassSlot(slot.id, { day: target.day, start: target.start, end: target.end }, force);
      toast.success(`${code} moved to ${place}`);
    } catch (e: any) {
      toast.error(`${code} was not moved: ${e.message}`);
    }
  };

  /** Conflicts of every class on this routine, worked out only while they are shown. */
  const conflictsBySlot = useMemo(() => {
    const map = new Map<string, Conflict[]>();
    if (!showConflicts) return map;
    for (const s of slots) {
      const found = currentConflicts(data, s);
      if (found.length > 0) map.set(s.id, found);
    }
    return map;
  }, [showConflicts, slots, data]);

  const clickSwap = classSwapMode && classSwapStyle === "click";
  const firstPick = clickSwap ? (slots.find((s) => s.id === firstPickId) ?? null) : null;

  const tableRef = useRef<HTMLTableElement>(null);
  /** The swap about to be drawn: where each card was, and the time it is moving to. */
  const pendingSwap = useRef<{ id: string; x: number; y: number; to: string }[] | null>(null);
  const timeKey = (s: ClassSlot) => `${s.day}|${s.start}|${s.end}`;

  /** Position of a class card inside the table, so scrolling does not matter. */
  const cardAt = (id: string) => {
    const table = tableRef.current;
    const el = table?.querySelector<HTMLElement>(`[data-slot-id="${id}"]`);
    if (!table || !el) return null;
    const box = el.getBoundingClientRect();
    const origin = table.getBoundingClientRect();
    return { el, x: box.left - origin.left, y: box.top - origin.top };
  };

  // Once the swapped classes are in their new cells, slide each card there from its old one.
  useLayoutEffect(() => {
    const moves = pendingSwap.current;
    if (!moves) return;
    const arrived = moves.every((m) => {
      const s = slots.find((x) => x.id === m.id);
      return s && timeKey(s) === m.to;
    });
    if (!arrived) return;
    pendingSwap.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const m of moves) {
      const now = cardAt(m.id);
      if (!now) continue;
      const dx = m.x - now.x;
      const dy = m.y - now.y;
      const glow = "0 0 0 3px oklch(0.65 0.14 190), 0 12px 28px -6px rgba(0,0,0,0.35)";
      now.el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, boxShadow: glow, zIndex: 30 },
          { transform: `translate(${dx / 2}px, ${dy / 2}px) scale(1.06)`, boxShadow: glow, zIndex: 30, offset: 0.4 },
          { transform: "none", boxShadow: glow, zIndex: 30, offset: 0.8 },
          { transform: "none", zIndex: 30 },
        ],
        { duration: 1100, easing: "ease-in-out" },
      );
    }
  }, [slots]);

  const codeOf = (s: ClassSlot) => data.courses.find((c) => c.id === s.course_id)?.code ?? "Class";

  /** Saves a swap and lets the cards slide to their new cells. */
  const runSwap = async (a: ClassSlot, b: ClassSlot, force: boolean) => {
    pendingSwap.current = ([[a, b], [b, a]] as const).flatMap(([from, to]) => {
      const card = cardAt(from.id);
      return card ? [{ id: from.id, x: card.x, y: card.y, to: timeKey(to) }] : [];
    });
    try {
      await data.swapClassSlots(a.id, b.id, force);
    } catch (e) {
      pendingSwap.current = null;
      throw e;
    }
  };

  const undoSwap = async (a: ClassSlot, b: ClassSlot) => {
    const current = useStore.getState().class_slots;
    const nowA = current.find((s) => s.id === a.id);
    const nowB = current.find((s) => s.id === b.id);
    if (!nowA || !nowB || timeKey(nowA) !== timeKey(b) || timeKey(nowB) !== timeKey(a)) {
      toast.error("These classes have changed since the swap, so it cannot be undone.");
      return;
    }
    try {
      await runSwap(nowA, nowB, true);
      toast.success("Swap undone");
    } catch (e: any) {
      toast.error(`The swap was not undone: ${e.message}`);
    }
  };

  /** Second click of click-to-swap: swaps at once, and asks first only if it causes a problem. */
  const swapPicked = async (a: ClassSlot, b: ClassSlot) => {
    const found = swapConflicts(data, a, b);
    const caused = found.filter((f) => f.caused);
    const notes = [a, b].filter((s) => s.locked).map((s) => `${codeOf(s)} is locked. The swap moves it anyway.`);
    if (a.week !== b.week) notes.push("One class runs in different weeks from the other. Each keeps its own weeks.");

    setSwapping(true);
    try {
      if (caused.length > 0 || notes.length > 0) {
        const ok = await confirm({
          title: `Swap ${codeOf(a)} and ${codeOf(b)}?`,
          description: (
            <span className="block space-y-2">
              {caused.map(({ conflict, side }, i) => (
                <span key={i} className="block space-y-1 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-900">
                  <span className="flex items-center gap-1.5 font-semibold">
                    {codeOf(side === "A" ? a : b)} <ConflictTag type={conflict.type} />
                  </span>
                  <span className="block">{conflict.message}</span>
                </span>
              ))}
              {notes.map((n) => (
                <span key={n} className="block rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-900">
                  {n}
                </span>
              ))}
            </span>
          ),
          confirmLabel: "Swap anyway",
        });
        if (!ok) return;
      }
      // Problems the classes already had, such as a small room, must not stop the swap.
      await runSwap(a, b, found.length > 0);
      toast.success(`${codeOf(a)} and ${codeOf(b)} swapped`, {
        duration: 8000,
        action: { label: "Undo", onClick: () => void undoSwap(a, b) },
      });
    } catch (e: any) {
      toast.error(`The classes were not swapped: ${e.message}`);
    } finally {
      setFirstPickId(null);
      setSwapping(false);
    }
  };

  /** What clicking a card does in click-to-swap mode. */
  const pickStateOf = (s: ClassSlot): PickState => {
    const blocked = swapBlockedReason(s);
    if (blocked) return { state: "off", reason: blocked };
    if (!firstPick) return { state: "choice", onPick: () => setFirstPickId(s.id) };
    if (s.id === firstPick.id) return { state: "first", onPick: () => setFirstPickId(null) };
    if (!canSwapClasses(data, firstPick, s)) {
      return { state: "off", reason: "A theory class swaps only with a theory class, and a sessional only with a sessional, at another time." };
    }
    return { state: "choice", onPick: () => void swapPicked(firstPick, s) };
  };

  // When > 6 columns, table scrolls horizontally — no font reduction
  const isExtended = theoryPeriods.length > 6;
  // Default 6-col view gets wider cells; extended view keeps standard width and scrolls
  const colMinWidth = isExtended ? 120 : 150;

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        {(title || subtitle) && (
          <div>
            {title && <h2 className="text-lg font-semibold">{title}</h2>}
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
          </div>
        )}
        <div className="flex gap-1.5 ml-auto flex-wrap">
          {canShowUnavailability && (
            <Button
              size="sm"
              variant="outline"
              className={cn(
                "h-7 text-xs",
                showUnavailability && "bg-rose-100 border-rose-300 text-rose-700 hover:bg-rose-200",
              )}
              onClick={() => setShowUnavailability((v) => !v)}
            >
              <Ban className="h-3.5 w-3.5 mr-1" />
              {showUnavailability ? "Hide" : "Show"} Unavailability
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            aria-pressed={showConflicts}
            className={cn(
              "h-7 text-xs font-semibold",
              showConflicts
                ? "bg-red-600 border-red-600 text-white hover:bg-red-700 hover:text-white"
                : "border-red-300 text-red-700 hover:bg-red-50",
            )}
            onClick={() => setShowConflicts((v) => !v)}
          >
            <AlertTriangle className="h-3.5 w-3.5 mr-1" />
            {showConflicts ? "Hide" : "Show"} Conflicts
          </Button>
          {/* Swap Room button — shown for teacher, room and section views */}
          {scope.kind !== "all" && (
            <Button
              size="sm"
              variant="outline"
              className={cn(
                "h-7 text-xs font-semibold transition-all duration-200",
                swapMode
                  ? "text-white border-violet-500 shadow-md shadow-violet-200"
                  : "border-violet-300 text-violet-700 hover:bg-violet-50",
              )}
              style={swapMode ? { background: "linear-gradient(135deg, oklch(0.50 0.18 290), oklch(0.42 0.20 260))" } : undefined}
              onClick={() => {
                setSwapMode(!swapMode);
                setSwapTarget(null);
                setClassSwapMode(false);
                setCoupleMode(false);
              }}
            >
              <Repeat2 className="h-3.5 w-3.5 mr-1" />
              {swapMode ? "Hide Swap" : "Swap Room"}
            </Button>
          )}
          {/* Swap Class — exchange the day/time of two classes of THIS section */}
          {scope.kind === "section" && (
            <Button
              size="sm"
              variant="outline"
              className={cn(
                "h-7 text-xs font-semibold transition-all duration-200",
                classSwapMode
                  ? "text-white border-teal-500 shadow-md shadow-teal-200"
                  : "border-teal-300 text-teal-700 hover:bg-teal-50",
              )}
              style={classSwapMode ? { background: "linear-gradient(135deg, oklch(0.55 0.14 190), oklch(0.45 0.13 210))" } : undefined}
              onClick={() => {
                setClassSwapMode((v) => !v);
                setClassSwapTarget(null);
                setFirstPickId(null);
                setSwapMode(false);
                setSwapTarget(null);
                setCoupleMode(false);
              }}
            >
              <ArrowLeftRight className="h-3.5 w-3.5 mr-1" />
              {classSwapMode ? "Hide Class Swap" : "Swap Class"}
            </Button>
          )}
          {/* Couple — pair 0.75 credit labs that run in alternate weeks */}
          {scope.kind !== "all" && (
            <Button
              size="sm"
              variant="outline"
              className={cn(
                "h-7 text-xs font-semibold",
                coupleMode
                  ? "bg-fuchsia-700 border-fuchsia-700 text-white hover:bg-fuchsia-800 hover:text-white"
                  : "border-fuchsia-300 text-fuchsia-700 hover:bg-fuchsia-50",
              )}
              aria-pressed={coupleMode}
              title="Pair 0.75 credit labs that run in odd and even weeks"
              onClick={() => {
                setCoupleMode((v) => !v);
                setSwapMode(false);
                setSwapTarget(null);
                setClassSwapMode(false);
              }}
            >
              <Link2 className="h-3.5 w-3.5 mr-1" />
              {coupleMode ? "Hide Couple" : "Couple 0.75 Lab"}
            </Button>
          )}
          <Button size="sm" variant="outline" className="h-7 text-xs bg-primary/5 border-primary/20 text-primary hover:bg-primary/10"
            onClick={() => setShowPreview(true)}>
            <Eye className="h-3.5 w-3.5 mr-1" /> Preview
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs"
            onClick={() => { try { exportRoutinePdf(data, scope); } catch (e: any) { toast.error(e.message); } }}>
            <FileText className="h-3.5 w-3.5 mr-1" /> PDF
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs"
            onClick={() => { try { exportRoutineExcel(data, scope); } catch (e: any) { toast.error(e.message); } }}>
            <FileSpreadsheet className="h-3.5 w-3.5 mr-1" /> Excel
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs"
            title="Excel with compact cells — course code + teacher only (e.g. CSE 4215 MAS)"
            onClick={() => { try { exportRoutineExcelPro(data, scope); } catch (e: any) { toast.error(e.message); } }}>
            <FileSpreadsheet className="h-3.5 w-3.5 mr-1 text-emerald-600" /> Excel Pro
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs"
            onClick={async () => { try { await exportRoutineDocx(data, scope); } catch (e: any) { toast.error(e.message); } }}>
            <FileType className="h-3.5 w-3.5 mr-1" /> DOCX
          </Button>

          <Button size="sm" variant="outline" className="h-7 text-xs"
            onClick={() => { try { exportRoutineJson(data, scope); } catch (e: any) { toast.error(e.message); } }}>
            <FileJson className="h-3.5 w-3.5 mr-1" /> JSON
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs"
            onClick={() => { try { exportRoutineImage(data, scope); } catch (e: any) { toast.error(e.message); } }}>
            <ImageIcon className="h-3.5 w-3.5 mr-1" /> Image
          </Button>
        </div>
      </div>

      {showConflicts && (
        <div className="flex flex-wrap items-center gap-2 text-xs" role="status">
          <span className={cn("font-semibold", conflictsBySlot.size > 0 ? "text-red-700" : "text-emerald-700")}>
            {conflictsBySlot.size > 0
              ? `${conflictsBySlot.size} of ${slots.length} classes here have a conflict`
              : "No class here has a conflict"}
          </span>
          <ConflictTags conflicts={[...conflictsBySlot.values()].flat()} showCounts />
        </div>
      )}

      {classSwapMode && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <div className="inline-flex overflow-hidden rounded-md border border-teal-300" role="group" aria-label="How to swap">
            {(
              [
                ["list", List, "Choose from list"],
                ["click", MousePointerClick, "Click two classes"],
              ] as const
            ).map(([style, Icon, label]) => (
              <button
                key={style}
                type="button"
                aria-pressed={classSwapStyle === style}
                disabled={swapping}
                onClick={() => {
                  setClassSwapStyle(style);
                  setFirstPickId(null);
                }}
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-1 font-semibold",
                  classSwapStyle === style ? "bg-teal-700 text-white" : "bg-background text-teal-700 hover:bg-teal-50",
                )}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
          <span role="status">
            {!clickSwap
              ? "Use the swap button on a class, then choose the other class from a list."
              : swapping
                ? "Swapping…"
                : firstPick
                  ? `${codeOf(firstPick)} is selected. Click the class to swap it with, or click it again to cancel.`
                  : "Click the first class, then the second. They swap right away."}
          </span>
        </div>
      )}

      {coupleMode && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link2 className="h-3.5 w-3.5 shrink-0" />
          {slots.some((s) => isCoupleable(data, s))
            ? "Click a 0.75 credit lab to see which labs can share its time in the opposite week."
            : "This routine has no 0.75 credit lab."}
        </p>
      )}

      {canDrag && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Move className="h-3.5 w-3.5 shrink-0" />
          Drag a class onto a blank cell to move it. Sessional classes fit only the sessional time slots. Green is free, amber has a conflict, red means the section already has a class.
        </p>
      )}

      <div className="rounded-xl overflow-hidden border bg-card shadow-sm">
        <div className="overflow-auto">
          <table ref={tableRef} className="w-full border-collapse text-xs [&_th]:border [&_td]:border [&_th]:border-border [&_td]:border-border">
            <thead>
              <tr style={{ background: "linear-gradient(135deg, oklch(0.65 0.16 155), oklch(0.52 0.15 180))", color: "var(--primary-foreground)" }}>
                <th className="text-left px-3 py-3 font-semibold sticky left-0 z-10 border-r-2 border-primary-foreground/20 text-white" style={{ background: "var(--gradient-primary)" }}>
                  Day
                </th>
                {theoryPeriods.map((p) => (
                  <th
                    key={p.id}
                    className={cn(
                      "px-2 py-3 text-center font-semibold whitespace-nowrap border-l border-primary-foreground/20 text-white",
                      isBreak(p.id) && "bg-amber-400/90 text-amber-950",
                      isExtended ? "text-xs" : "text-sm",
                    )}
                    style={{ 
                      minWidth: colMinWidth,
                      background: isBreak(p.id) ? undefined : "linear-gradient(135deg, oklch(0.65 0.16 155), oklch(0.52 0.15 180))"
                    }}
                  >
                    <div>{fmtTime12(p.start)}</div>
                    <div className="opacity-70 text-[10px]">to</div>
                    <div>{fmtTime12(p.end)}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => {
                let skipCount = 0;
                let skipUnavail = 0;
                return (
                  <tr key={d.id} className="border-t" style={{ height: isExtended ? 120 : 150 }}>
                    <td
                      className="px-3 font-bold text-primary-foreground align-middle sticky left-0 z-10"
                      style={{ background: "var(--gradient-primary)", minWidth: 90 }}
                    >
                      <div className="text-sm uppercase">{fmtDayTitle(d.name)}</div>
                      <div className="text-[10px] font-normal opacity-80">{dayLong(d.name)}</div>
                    </td>
                    {theoryPeriods.map((p) => {
                      if (skipCount > 0) {
                        skipCount--;
                        return null;
                      }
                      if (skipUnavail > 0) {
                        skipUnavail--;
                        return null;
                      }

                      if (isBreak(p.id)) {
                        return (
                          <td key={p.id} className="bg-amber-100/70 align-middle text-center p-2">
                            <Coffee className="h-4 w-4 mx-auto text-amber-700" />
                            <div className="text-[10px] font-bold text-amber-900 mt-1">BREAK</div>
                            <div className="text-[9px] text-amber-700">
                              {fmtRange12(p.start, p.end)}
                            </div>
                          </td>
                        );
                      }

                      const cellSlots = slots.filter(
                        (s) => s.day === d.name && timesOverlap(s.start, s.end, p.start, p.end)
                      );
                      const starting = cellSlots.filter((s) => s.start === p.start);

                      if (starting.length === 0) {
                        const spanning = cellSlots.find((s) => s.start < p.start);
                        if (spanning) return null;

                        const key = dropKey(d.name, p.id);
                        const target = dropTargets.get(key);
                        if (target) {
                          skipCount = target.span - 1;
                          return (
                            <DropCell
                              key={p.id}
                              target={target}
                              hovered={hoverCell === key}
                              onHover={(over) => setHoverCell(over ? key : null)}
                              onDrop={() => dropOn(target)}
                            />
                          );
                        }

                        if (showUnavailability && unavailabilityEntries.length > 0) {
                          const cellUnavail = unavailabilityEntries.filter(
                            (u) => u.day === d.name && timesOverlap(u.start, u.end, p.start, p.end),
                          );
                          // Unavailability times are freeform and don't have to align to a period
                          // boundary, so "starting" means no earlier period already overlaps this
                          // same entry — not a literal string match on start time.
                          const startingUnavail = cellUnavail.filter(
                            (u) => !theoryPeriods.some(
                              (tp) => compareTimeValues(tp.start, p.start) < 0 && timesOverlap(u.start, u.end, tp.start, tp.end),
                            ),
                          );
                          if (startingUnavail.length > 0) {
                            const maxSpan = Math.max(
                              1,
                              ...startingUnavail.map(
                                (u) => theoryPeriods.filter((tp) => timesOverlap(u.start, u.end, tp.start, tp.end)).length,
                              ),
                            );
                            skipUnavail = maxSpan - 1;
                            return (
                              <td key={p.id} colSpan={maxSpan} className="bg-rose-50 align-middle text-center p-2 border-rose-200">
                                <Ban className="h-4 w-4 mx-auto text-rose-600" />
                                <div className="text-[10px] font-bold text-rose-800 mt-1 uppercase">Unavailable</div>
                                {startingUnavail.map((u, i) => (
                                  <div key={i} className="text-[9px] text-rose-700 leading-tight">
                                    {u.reason}
                                  </div>
                                ))}
                              </td>
                            );
                          }
                        }

                        return <td key={p.id} className="p-1.5" />;
                      }

                      const maxColSpan = Math.max(1, ...starting.map(s =>
                        theoryPeriods.filter(tp => timesOverlap(s.start, s.end, tp.start, tp.end)).length
                      ));
                      skipCount = maxColSpan - 1;

                      // Overlapping unavailability is shown alongside the class (opacity overlay), never hidden.
                      const overlapUnavail =
                        showUnavailability && unavailabilityEntries.length > 0
                          ? unavailabilityEntries.filter(
                              (u) => u.day === d.name && starting.some((s) => timesOverlap(u.start, u.end, s.start, s.end)),
                            )
                          : [];

                      return (
                        <td key={p.id} colSpan={maxColSpan} className="p-1.5 align-top relative">
                          <div className="h-full space-y-1.5">
                            {starting.map((s) => (
                              <RoutineCell
                                key={s.id}
                                slot={s}
                                large={!isExtended}
                                swapMode={swapMode || (classSwapMode && !clickSwap)}
                                pick={clickSwap ? pickStateOf(s) : undefined}
                                pickDisabled={swapping}
                                conflicts={conflictsBySlot.get(s.id)}
                                swapKind={classSwapMode ? "class" : "room"}
                                dragging={dragSlot?.id === s.id}
                                onDragStart={canDrag && isMovable(s) ? () => setDragSlot(s) : undefined}
                                onDragEnd={endDrag}
                                couple={
                                  coupleMode
                                    ? !isCoupleable(data, s)
                                      ? "none"
                                      : couplePartners(data, s).length > 0
                                        ? "coupled"
                                        : "single"
                                    : undefined
                                }
                                onSwap={
                                  classSwapMode && !clickSwap && !s.lab_section_id && s.section_id
                                    ? () => setClassSwapTarget(s)
                                    : swapMode && !s.lab_section_id && s.section_id
                                      ? () => setSwapTarget(s)
                                      : undefined
                                }
                                onEdit={
                                  coupleMode
                                    ? isCoupleable(data, s)
                                      ? () => setCoupleTarget(s)
                                      : undefined
                                    : swapMode || classSwapMode
                                    ? undefined
                                    : () =>
                                        setEditTarget(
                                          s.lab_section_id
                                            ? { mode: "lab", course_id: s.course_id, lab_section_id: s.lab_section_id, slot_id: s.id }
                                            : s.section_id
                                              ? { mode: "section", course_id: s.course_id, section_id: s.section_id, slot_id: s.id }
                                              : null,
                                        )
                                }
                              />
                            ))}
                          </div>
                          {overlapUnavail.length > 0 && (
                            <div className="absolute inset-1 rounded-lg bg-rose-500/15 border-2 border-rose-400/60 pointer-events-none flex flex-col items-center justify-center backdrop-blur-[0.5px]">
                              <Ban className="h-4 w-4 text-rose-700/80" />
                              <div className="text-[9px] font-bold text-rose-800/90 uppercase">Unavailable</div>
                              {overlapUnavail.map((u, i) => (
                                <div key={i} className="text-[8px] text-rose-700/80 leading-tight px-1 text-center">
                                  {u.reason}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {days.length === 0 && (
                <tr>
                  <td colSpan={theoryPeriods.length + 1} className="text-center py-8 text-muted-foreground">
                    No days configured.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <RoutineCourseSummary scope={scope} />
      <RoutineTeacherSummary scope={scope} />

      {editTarget?.mode === "section" && editCourse && editSection && (
        <ClassScheduleModal
          mode="section"
          open={!!editTarget}
          onOpenChange={(v) => !v && setEditTarget(null)}
          course={editCourse}
          section={editSection}
          focusMeetingId={editTarget.slot_id}
        />
      )}

      {editTarget?.mode === "lab" && editCourse && (
        <ClassScheduleModal
          mode="lab"
          open={!!editTarget}
          onOpenChange={(v) => !v && setEditTarget(null)}
          course={editCourse}
          sections={editCandidateSections}
          focusEntityId={editTarget.lab_section_id}
          focusMeetingId={editTarget.slot_id}
        />
      )}

      {swapTarget && (
        <SwapRoomModal
          slot={swapTarget}
          onClose={() => setSwapTarget(null)}
        />
      )}

      {classSwapTarget && scope.kind === "section" && (
        <SwapClassModal
          slot={classSwapTarget}
          sectionId={scope.section_id}
          onClose={() => setClassSwapTarget(null)}
        />
      )}

      {coupleTarget && <CoupleLabModal slot={coupleTarget} onClose={() => setCoupleTarget(null)} />}

      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-w-[95vw] max-h-[95vh] overflow-y-auto p-0">
          <div className="p-6 space-y-6 bg-white">
            <div className="flex items-center justify-between border-b pb-6 gap-4">
              <img src="/BAUST.jpeg" alt="BAUST Logo" className="h-16 w-16 shrink-0 object-contain" />
              <div className="flex-1 text-center space-y-1">
                <h1 className="text-xl font-bold uppercase tracking-wider">{title || "Class Routine"}</h1>
                {subtitle && <p className="text-sm text-muted-foreground font-medium uppercase">{subtitle}</p>}
                <p className="text-xs text-muted-foreground mt-2">Generated on {new Date().toLocaleDateString()} · {DEFAULT_DEPT} Department</p>
              </div>
              <div className="w-16 shrink-0" />
            </div>
            
            <div className="overflow-x-auto border rounded-lg shadow-sm">
              <table className="w-full border-collapse text-[10px] leading-tight [&_th]:border [&_td]:border [&_th]:border-slate-300 [&_td]:border-slate-300">
                <thead>
                  <tr style={{ background: "linear-gradient(135deg, oklch(0.65 0.16 155), oklch(0.52 0.15 180))", color: "white" }}>
                    <th className="px-3 py-4 font-bold text-center uppercase tracking-wider w-20 text-white" style={{ background: "var(--gradient-primary)" }}>Day</th>
                    {theoryPeriods.map((p) => (
                      <th 
                        key={p.id} 
                        className={cn(
                          "px-2 py-4 text-center font-bold min-w-[120px] text-white",
                          isBreak(p.id) && "bg-amber-100 text-amber-900"
                        )}
                        style={{
                          background: isBreak(p.id) ? undefined : "linear-gradient(135deg, oklch(0.65 0.16 155), oklch(0.52 0.15 180))"
                        }}
                      >
                        <div className="text-[11px] mb-1">{fmtTime12(p.start)} - {fmtTime12(p.end)}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {days.map((d) => {
                    let skipCount = 0;
                    let skipUnavail = 0;
                    return (
                      <tr key={d.id}>
                        <td className="px-3 py-4 font-bold text-center border-r-2 border-slate-300 text-white" style={{ background: "var(--gradient-primary)" }}>
                          <div className="text-sm">{fmtDayTitle(d.name)}</div>
                          <div className="text-[8px] font-normal opacity-80 uppercase">{dayLong(d.name)}</div>
                        </td>
                        {theoryPeriods.map((p) => {
                          if (skipCount > 0) { skipCount--; return null; }
                          if (skipUnavail > 0) { skipUnavail--; return null; }
                          if (isBreak(p.id)) {
                            return (
                              <td key={p.id} className="bg-amber-50 text-center p-2 align-middle opacity-80">
                                <Coffee className="h-4 w-4 mx-auto text-amber-600 mb-1 opacity-50" />
                                <div className="font-bold text-amber-900 tracking-widest text-[9px]">BREAK</div>
                              </td>
                            );
                          }
                          const cellSlots = slots.filter(s => s.day === d.name && timesOverlap(s.start, s.end, p.start, p.end));
                          const starting = cellSlots.filter(s => s.start === p.start);
                          if (starting.length === 0) {
                            if (cellSlots.find(s => s.start < p.start)) return null;

                            if (showUnavailability && unavailabilityEntries.length > 0) {
                              const cellUnavail = unavailabilityEntries.filter(
                                (u) => u.day === d.name && timesOverlap(u.start, u.end, p.start, p.end),
                              );
                              const startingUnavail = cellUnavail.filter(
                                (u) => !theoryPeriods.some(
                                  (tp) => compareTimeValues(tp.start, p.start) < 0 && timesOverlap(u.start, u.end, tp.start, tp.end),
                                ),
                              );
                              if (startingUnavail.length > 0) {
                                const maxSpan = Math.max(
                                  1,
                                  ...startingUnavail.map(
                                    (u) => theoryPeriods.filter((tp) => timesOverlap(u.start, u.end, tp.start, tp.end)).length,
                                  ),
                                );
                                skipUnavail = maxSpan - 1;
                                return (
                                  <td key={p.id} colSpan={maxSpan} className="bg-rose-50 text-center p-2 align-middle opacity-90">
                                    <Ban className="h-4 w-4 mx-auto text-rose-600 mb-1" />
                                    <div className="font-bold text-rose-800 tracking-widest text-[9px]">UNAVAILABLE</div>
                                    {startingUnavail.map((u, i) => (
                                      <div key={i} className="text-[8px] text-rose-700">{u.reason}</div>
                                    ))}
                                  </td>
                                );
                              }
                            }

                            return <td key={p.id} className="p-1" />;
                          }
                          const colSpan = Math.max(1, ...starting.map(s => theoryPeriods.filter(tp => timesOverlap(s.start, s.end, tp.start, tp.end)).length));
                          skipCount = colSpan - 1;

                          const overlapUnavail =
                            showUnavailability && unavailabilityEntries.length > 0
                              ? unavailabilityEntries.filter(
                                  (u) => u.day === d.name && starting.some((s) => timesOverlap(u.start, u.end, s.start, s.end)),
                                )
                              : [];

                          return (
                            <td key={p.id} colSpan={colSpan} className="p-2 align-top relative">
                              <div className="space-y-2">
                                {starting.map(s => {
                                  const course = data.courses.find(c => c.id === s.course_id);
                                  const sec = data.sections.find(sec => sec.id === s.section_id);
                                  const room = data.rooms.find(r => r.id === s.room_id);
                                  const cst = data.course_section_teachers.find(x => x.semester_id === data.active_semester_id && x.course_id === s.course_id && x.section_id === s.section_id);
                                  const tshorts = (cst?.teacher_ids ?? []).map(tid => data.teachers.find(t => t.id === tid)?.short_name).filter(Boolean);
                                  
                                  // Format section for preview
                                  const getPreviewDeptShortName = (deptId: string | null) => {
                                    if (!deptId) return "CSE";
                                    const dept = data.departments.find(d => d.id === deptId);
                                    return dept?.short_name || "CSE";
                                  };
                                  const formatPreviewSection = (s: Section) => {
                                    const dept = getPreviewDeptShortName(s.department_id);
                                    return `${dept} L${s.level}T${s.term} ${s.name}`;
                                  };
                                  
                                  return (
                                    <div key={s.id} className="p-2 border rounded bg-slate-50 shadow-sm space-y-1.5 border-slate-200">
                                      <div className="flex justify-between items-start gap-1">
                                        <span className="font-bold text-slate-900">{course?.code}</span>
                                        <div className="flex gap-1">
                                          {tshorts.map(ts => <span key={ts} className="px-1 py-0.5 bg-blue-600 text-white font-bold rounded-[2px] text-[8px]">{ts}</span>)}
                                        </div>
                                      </div>
                                      <div className="text-slate-700 font-medium text-[9px] truncate">{course?.name}</div>
                                      <div className="flex gap-1.5 pt-1">
                                        <span className="px-1.5 py-0.5 bg-orange-500 text-white font-bold rounded-[2px] text-[8px] flex items-center gap-0.5">
                                          <MapPin className="h-2 w-2" /> {room?.name}
                                        </span>
                                        {sec && (
                                          <span className="px-1.5 py-0.5 bg-emerald-600 text-white font-bold rounded-[2px] text-[8px]">
                                            {formatPreviewSection(sec)}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              {overlapUnavail.length > 0 && (
                                <div className="absolute inset-1 rounded bg-rose-500/15 border-2 border-rose-400/60 pointer-events-none flex flex-col items-center justify-center">
                                  <Ban className="h-3.5 w-3.5 text-rose-700/80" />
                                  <div className="text-[8px] font-bold text-rose-800/90 uppercase">Unavailable</div>
                                  {overlapUnavail.map((u, i) => (
                                    <div key={i} className="text-[7px] text-rose-700/80 leading-tight px-1 text-center">
                                      {u.reason}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="pt-6 border-t">
              <div className="text-lg font-bold text-slate-800 mb-4 uppercase tracking-tight flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                Course Load Summary
              </div>
              <RoutineCourseSummary scope={scope} />
            </div>

            <div className="pt-6 border-t">
              <div className="text-lg font-bold text-slate-800 mb-4 uppercase tracking-tight flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Teacher Details
              </div>
              <RoutineTeacherSummary scope={scope} />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A blank place shown while a class is dragged, coloured by what dropping does. */
function DropCell({
  target,
  hovered,
  onHover,
  onDrop,
}: {
  target: DropTarget;
  hovered: boolean;
  onHover: (over: boolean) => void;
  onDrop: () => void;
}) {
  const state = target.blockedBy ? "blocked" : target.conflicts.length > 0 ? "conflict" : "free";
  const style = {
    free: ["border-emerald-400 bg-emerald-50 text-emerald-700", "border-solid bg-emerald-200"],
    conflict: ["border-amber-400 bg-amber-50 text-amber-800", "border-solid bg-amber-200"],
    blocked: ["border-rose-300 bg-rose-50 text-rose-700", ""],
  }[state];
  const label = { free: "Free", conflict: "Conflict", blocked: `Section has ${target.blockedBy}` }[state];
  const handlers =
    state === "blocked"
      ? {}
      : {
          onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (!hovered) onHover(true);
          },
          onDragLeave: (e: React.DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHover(false);
          },
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            onDrop();
          },
        };
  return (
    <td colSpan={target.span} className="p-1.5" {...handlers}>
      <div
        className={cn(
          "flex h-full min-h-20 items-center justify-center rounded-lg border-2 border-dashed p-1 text-center text-[11px] font-semibold",
          style[0],
          hovered && style[1],
        )}
      >
        {hovered ? "Drop here" : label}
      </div>
    </td>
  );
}

/** How a card behaves while two classes are being clicked to swap. */
type PickState =
  | { state: "choice" | "first"; onPick: () => void }
  | { state: "off"; reason: string };

function RoutineCell({
  slot,
  large,
  onEdit,
  swapMode,
  swapKind = "room",
  onSwap,
  dragging,
  onDragStart,
  onDragEnd,
  couple,
  pick,
  pickDisabled,
  conflicts,
}: {
  slot: ClassSlot;
  large?: boolean;
  onEdit?: () => void;
  swapMode?: boolean;
  /** Which swap the overlay button starts — room exchange or full class (time) swap. */
  swapKind?: "room" | "class";
  onSwap?: () => void;
  dragging?: boolean;
  /** Present only when this class may be dragged to a blank cell. */
  onDragStart?: () => void;
  onDragEnd?: () => void;
  /** In couple mode: whether this lab has a partner, needs one, or cannot have one. */
  couple?: "none" | "single" | "coupled";
  pick?: PickState;
  pickDisabled?: boolean;
  /** Conflicts to show on the card. */
  conflicts?: Conflict[];
}) {
  const data = useStore();
  const course = data.courses.find((c) => c.id === slot.course_id);
  const section = data.sections.find((s) => s.id === slot.section_id);
  const room = data.rooms.find((r) => r.id === slot.room_id);

  // Helper to get department short name
  const getDeptShortName = (deptId: string | null) => {
    if (!deptId) return "CSE"; // default
    const dept = data.departments.find(d => d.id === deptId);
    return dept?.short_name || "CSE";
  };

  // Helper to format section string with level, term, and name
  const formatSection = (s: Section) => {
    const dept = getDeptShortName(s.department_id);
    return `${dept} ${s.level}-${s.term} ${s.name}`;
  };

  // Lab section slot: resolve teachers, label, and mapped sections from the lab section
  const labSection = slot.lab_section_id
    ? data.course_lab_sections.find((g) => g.id === slot.lab_section_id)
    : null;

  const labMappedSections = useMemo(() => {
    if (!labSection) return [];
    return labSection.section_ids
      .map((id) => data.sections.find((s) => s.id === id))
      .filter(Boolean) as typeof data.sections;
  }, [labSection, data.sections]);

  const cst = labSection
    ? null
    : data.course_section_teachers.find(
        (x) =>
          x.semester_id === data.active_semester_id &&
          x.course_id === slot.course_id &&
          x.section_id === slot.section_id,
      );

  // For sessional_3.0 split mode, resolve which teacher(s) teach this specific slot
  const effectiveTeacherIds = useMemo(() => {
    if (labSection) return labSection.teacher_ids;
    if (cst?.slot_teacher_ids?.length) {
      const siblings = data.class_slots
        .filter(s =>
          s.semester_id === data.active_semester_id &&
          s.course_id === slot.course_id &&
          s.section_id === slot.section_id &&
          !s.lab_section_id
        )
        .sort((a, b) => {
          const days = ["SUN","MON","TUE","WED","THU","FRI","SAT"];
          const da = days.indexOf(a.day), db = days.indexOf(b.day);
          if (da !== db) return da - db;
          return a.start.localeCompare(b.start);
        });
      const idx = siblings.findIndex(s => s.id === slot.id);
      if (idx >= 0 && cst.slot_teacher_ids[idx]?.length) return cst.slot_teacher_ids[idx];
    }
    return cst?.teacher_ids ?? [];
  }, [labSection, cst, slot, data.class_slots, data.active_semester_id]);

  // Sections combined into this slot (only for regular slots with combined_section_ids)
  const combinedSections = useMemo(() => {
    if (!cst?.combined_section_ids?.length) return [];
    return cst.combined_section_ids
      .map((id) => data.sections.find((s) => s.id === id))
      .filter(Boolean) as typeof data.sections;
  }, [cst, data.sections]);

  const teachers = effectiveTeacherIds
    .map((tid) => data.teachers.find((t) => t.id === tid))
    .filter(Boolean) as { id: string; short_name: string }[];

  if (!course) return null;
  const info = COURSE_TYPE_INFO[course.course_type];
  const isSessional = info.roomKind === "sessional";

  return (
    <div
      data-slot-id={slot.id}
      title={pick?.state === "off" ? pick.reason : undefined}
      onClick={onEdit}
      draggable={!!onDragStart}
      onDragStart={
        onDragStart &&
        ((e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", course.code);
          // Chrome cancels a drag if the page changes during dragstart itself.
          setTimeout(onDragStart, 0);
        })
      }
      onDragEnd={onDragStart && onDragEnd}
      className={cn(
        onDragStart && "active:cursor-grabbing",
        dragging && "opacity-40",
        couple === "none" && "opacity-40",
        "rounded-lg border bg-background transition-all border-border/60 h-full flex flex-col relative",
        "shadow-[0_2px_6px_-1px_rgba(0,0,0,0.1),0_1px_3px_-1px_rgba(0,0,0,0.06)]",
        "hover:shadow-[0_4px_14px_-2px_rgba(0,0,0,0.15)] hover:-translate-y-px z-[1] hover:z-[2]",
        onEdit && "cursor-pointer hover:border-primary/50",
        swapMode && "ring-1 ring-violet-300/60 hover:ring-violet-400",
        conflicts && "border-red-400 bg-red-50 ring-1 ring-red-400",
        pick?.state === "off" && "opacity-40",
        pick?.state === "choice" && "ring-1 ring-teal-400 hover:ring-2 hover:ring-teal-600",
        pick?.state === "first" && "ring-[3px] ring-teal-600",
        couple === "single" && "ring-2 ring-fuchsia-500",
        couple === "coupled" && "ring-2 ring-emerald-500",
        large ? "px-3 py-3 gap-2.5" : "px-2 py-2 gap-2",
      )}>
      {/* Covers the whole card, so its links do not get in the way of picking it. */}
      {pick && pick.state !== "off" && (
        <button
          type="button"
          disabled={pickDisabled}
          aria-pressed={pick.state === "first"}
          aria-label={`${course.code}, ${fmtDayTitle(slot.day)} ${fmtRange12(slot.start, slot.end)}`}
          onClick={pick.onPick}
          className="absolute inset-0 z-10 cursor-pointer rounded-lg disabled:cursor-wait"
        />
      )}
      {/* Swap mode button — top-right overlay */}
      {swapMode && onSwap && (
        <button
          onClick={(e) => { e.stopPropagation(); onSwap(); }}
          className={cn(
            "absolute top-1 right-1 z-10 flex items-center justify-center rounded-full",
            "text-white shadow-md transition-all duration-150",
            "hover:scale-110 active:scale-95",
            large ? "h-6 w-6" : "h-5 w-5",
          )}
          style={{
            background: swapKind === "class"
              ? "linear-gradient(135deg, oklch(0.55 0.14 190), oklch(0.45 0.13 210))"
              : "linear-gradient(135deg, oklch(0.50 0.18 290), oklch(0.42 0.20 260))",
          }}
          title={swapKind === "class" ? "Swap this class with another class of this section" : "Swap room"}
        >
          {swapKind === "class"
            ? <ArrowLeftRight className={large ? "h-3.5 w-3.5" : "h-3 w-3"} />
            : <Repeat2 className={large ? "h-3.5 w-3.5" : "h-3 w-3"} />}
        </button>
      )}
      {(couple === "single" || couple === "coupled") && (
        <div
          className={cn(
            "flex items-center gap-1 text-[11px] font-semibold",
            couple === "single" ? "text-fuchsia-700" : "text-emerald-700",
          )}
        >
          <Link2 className="h-3.5 w-3.5" />
          {couple === "single" ? "Needs a couple" : "Coupled"}
        </div>
      )}
      {/* Course code + teacher badges */}
      <div className="flex items-start justify-between gap-1.5">
        <div className={cn("flex items-center gap-1.5 font-bold font-mono", large ? "text-base" : "text-sm")}>
          {isSessional ? (
            <FlaskConical className={large ? "h-4 w-4 text-purple-600" : "h-3.5 w-3.5 text-purple-600"} />
          ) : (
            <BookOpen className={large ? "h-4 w-4 text-blue-600" : "h-3.5 w-3.5 text-blue-600"} />
          )}
          {course.code}
          {labSection && (
            <span className={cn(
              "rounded bg-purple-100 text-purple-700 font-bold",
              large ? "px-1.5 py-0.5 text-[11px]" : "px-1 py-0.5 text-[9px]",
            )}>
              {labSection.label}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1 items-end">
          {teachers.map((t) => (
            <TeacherRoutineLink
              key={t.short_name}
              teacherId={t.id}
              className={cn(
                "rounded bg-blue-100 text-blue-800 font-bold uppercase hover:bg-blue-200",
                large ? "px-2 py-0.5 text-[11px]" : "px-1.5 py-0.5 text-[9px]",
              )}
            >
              {t.short_name}
            </TeacherRoutineLink>
          ))}
          {slot.week !== "EVERY" && (
            <span className={cn(
              "rounded bg-fuchsia-100 text-fuchsia-800 font-bold uppercase",
              large ? "px-2 py-0.5 text-[11px]" : "px-1.5 py-0.5 text-[9px]",
            )}>
              #{slot.week}
            </span>
          )}
        </div>
      </div>

      {/* Room + section badges */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {room && (
          <RoomRoutineLink
            roomId={room.id}
            className={cn(
              "inline-flex items-center gap-1 font-bold rounded bg-orange-500 text-white shadow-sm hover:bg-orange-600",
              large ? "px-2 py-1 text-[11px]" : "px-1.5 py-0.5 text-[10px]",
            )}
          >
            <MapPin className={large ? "h-3 w-3" : "h-2.5 w-2.5"} />
            {room.name}
          </RoomRoutineLink>
        )}
        {labSection && course && labMappedSections.length > 0 && (
          <span className={cn(
            "inline-flex items-center gap-1 font-bold rounded shadow-sm",
            large ? "px-2 py-1 text-[11px]" : "px-1.5 py-0.5 text-[10px]",
            isSessional ? "bg-emerald-500 text-white" : "bg-sky-500 text-white",
          )}>
            {labMappedSections.map((s) => formatSection(s)).join("+")}
          </span>
        )}
        {!labSection && section && course && (
          <SectionRoutineLink
            sectionId={section.id}
            className={cn(
              "inline-flex items-center gap-1 font-bold rounded shadow-sm",
              large ? "px-2 py-1 text-[11px]" : "px-1.5 py-0.5 text-[10px]",
              isSessional ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-sky-500 text-white hover:bg-sky-600",
            )}
          >
            {formatSection(section)}
            {combinedSections.map((s) => `+${formatSection(s)}`).join("")}
          </SectionRoutineLink>
        )}
      </div>

      {conflicts && (
        <div className="space-y-1">
          <ConflictTags conflicts={conflicts} />
          {conflicts.map((c, i) => (
            <p key={i} className="text-[10px] leading-snug text-red-900">
              {c.message}
            </p>
          ))}
        </div>
      )}

      {/* Time range — pinned to bottom */}
      <div className={cn(
        "font-mono text-muted-foreground border-t border-dashed mt-auto",
        large ? "text-[11px] pt-1.5" : "text-[9px] pt-1",
      )}>
        {fmtRange12(slot.start, slot.end)}
      </div>
    </div>
  );
}

function dayLong(d: string) {
  const map: Record<string, string> = {
    SUN: "Sunday",
    MON: "Monday",
    TUE: "Tuesday",
    WED: "Wednesday",
    THU: "Thursday",
    FRI: "Friday",
    SAT: "Saturday",
  };
  return map[d.toUpperCase()] ?? d;
}
