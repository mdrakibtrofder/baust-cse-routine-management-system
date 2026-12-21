import type { LevelTerm } from "@/lib/priority-groups";

export function LevelTermCell({
  lt,
  span,
  onAdd,
}: {
  lt: LevelTerm;
  span: number;
  onAdd?: () => void;
}) {
  return (
    <td rowSpan={span} className="border-r bg-muted/20 px-3 py-3 align-top">
      <div className="font-semibold">
        Level {lt.level} Term {lt.term}
      </div>
      <div className="text-xs text-muted-foreground">{lt.deptName}</div>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="mt-1 text-xs font-medium text-primary hover:underline"
        >
          + Add
        </button>
      )}
    </td>
  );
}
