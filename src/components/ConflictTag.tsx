import type { Conflict } from "@/lib/conflicts";
import { cn } from "@/lib/utils";

type ConflictType = Conflict["type"];

/** Name and color of every conflict type, shared by all screens that show conflicts. */
const CONFLICT_TYPES: Record<ConflictType, { label: string; className: string }> = {
  self_duplicate: { label: "Same Course Same Day", className: "border-fuchsia-300 bg-fuchsia-100 text-fuchsia-800" },
  section_double: { label: "Section Double-Booked", className: "border-red-300 bg-red-100 text-red-800" },
  teacher_double: { label: "Teacher Double-Booked", className: "border-blue-300 bg-blue-100 text-blue-800" },
  teacher_unavailable: { label: "Teacher Unavailable", className: "border-sky-300 bg-sky-100 text-sky-800" },
  teacher_credit: { label: "Teacher Credit Overload", className: "border-indigo-300 bg-indigo-100 text-indigo-800" },
  room_double: { label: "Room Double-Booked", className: "border-orange-300 bg-orange-100 text-orange-800" },
  room_unavailable: { label: "Room Unavailable", className: "border-amber-300 bg-amber-100 text-amber-800" },
  room_capacity: { label: "Room Too Small", className: "border-yellow-400 bg-yellow-100 text-yellow-800" },
  room_type: { label: "Wrong Room Type", className: "border-lime-400 bg-lime-100 text-lime-800" },
};

export const conflictTypeLabel = (type: ConflictType) => CONFLICT_TYPES[type].label;

export function ConflictTag({ type, count, className }: { type: ConflictType; count?: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none whitespace-nowrap",
        CONFLICT_TYPES[type].className,
        className,
      )}
    >
      {CONFLICT_TYPES[type].label}
      {count !== undefined && ` · ${count}`}
    </span>
  );
}

/** One tag for each type among `conflicts`. */
export function ConflictTags({
  conflicts,
  showCounts = false,
  className,
}: {
  conflicts: Conflict[];
  showCounts?: boolean;
  className?: string;
}) {
  const counts = new Map<ConflictType, number>();
  for (const { type } of conflicts) counts.set(type, (counts.get(type) ?? 0) + 1);
  if (counts.size === 0) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
      {[...counts].map(([type, n]) => (
        <ConflictTag key={type} type={type} count={showCounts ? n : undefined} />
      ))}
    </span>
  );
}
