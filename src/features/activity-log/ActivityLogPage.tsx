import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import api from "@/lib/api";
import { useStore } from "@/lib/store";
import type { ActivityAction, ActivityLog, ActivityLogFacets } from "@/lib/types";
import { cn } from "@/lib/utils";
import { RemoveLogsDialog } from "./RemoveLogsDialog";
import { dayEnd, dayStart, versionLabel } from "./log-range";

const PAGE_SIZE = 50;
const ALL = "ALL";

const ACTION_STYLE: Record<ActivityAction, { label: string; className: string }> = {
  CREATE: { label: "Added", className: "bg-emerald-50 border-emerald-200 text-emerald-700" },
  UPDATE: { label: "Updated", className: "bg-blue-50 border-blue-200 text-blue-700" },
  MOVE: { label: "Moved", className: "bg-sky-50 border-sky-200 text-sky-700" },
  SWAP: { label: "Swapped", className: "bg-teal-50 border-teal-200 text-teal-700" },
  COUPLE: { label: "Coupled", className: "bg-fuchsia-50 border-fuchsia-200 text-fuchsia-700" },
  DELETE: { label: "Deleted", className: "bg-rose-50 border-rose-200 text-rose-700" },
  COPY: { label: "Copied", className: "bg-amber-50 border-amber-200 text-amber-800" },
  CLEAN: { label: "Cleaned", className: "bg-rose-50 border-rose-200 text-rose-700" },
  GENERATE: { label: "Generated", className: "bg-violet-50 border-violet-200 text-violet-700" },
};

const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
  };
};

/** Values that already have a column of their own in the row. */
const COLUMN_FIELDS: Record<string, keyof ActivityLog> = {
  Day: "schedule",
  Days: "schedule",
  Time: "schedule",
  Times: "schedule",
  Date: "schedule",
  Room: "room",
  Rooms: "room",
  Teacher: "teacher",
  Section: "section",
  Sections: "section",
  Courses: "course",
};

function Changes({ log }: { log: ActivityLog }) {
  if (log.action === "CREATE" || log.action === "DELETE") {
    const values = log.changes
      .filter((c) => !(COLUMN_FIELDS[c.field] && log[COLUMN_FIELDS[c.field]]))
      .map((c) => ({ field: c.field, value: c.to ?? c.from }))
      .filter((c) => c.value && c.value !== "—");
    return (
      <div className="text-muted-foreground">
        {values.map((v) => `${v.field}: ${v.value}`).join(" · ")}
        {log.summary && <div>{log.summary}</div>}
      </div>
    );
  }
  return (
    <div className="space-y-1">
      {log.changes.map((c) => (
        <div key={c.field} className="flex flex-wrap items-center gap-x-1.5">
          <span className="font-medium text-muted-foreground">{c.field}:</span>
          <span className="text-rose-600 line-through">{c.from ?? "—"}</span>
          <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="changed to" />
          <span className="font-semibold text-emerald-700">{c.to ?? "—"}</span>
        </div>
      ))}
      {log.summary && <div>{log.summary}</div>}
    </div>
  );
}

export function ActivityLogPage() {
  const semesterId = useStore((s) => s.active_semester_id);
  const semesterName = useStore(
    (s) => s.semesters.find((x) => x.id === s.active_semester_id)?.name,
  );

  const [items, setItems] = useState<ActivityLog[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<ActivityLogFacets>({ versions: [], entities: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [removing, setRemoving] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [entity, setEntity] = useState(ALL);
  const [action, setAction] = useState(ALL);
  const [version, setVersion] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Versions belong to one semester, so a version filter cannot carry over.
  useEffect(() => {
    setVersion(ALL);
    setPage(1);
  }, [semesterId]);

  useEffect(() => {
    if (!semesterId) return;
    let stale = false;
    const params = new URLSearchParams({
      semester_id: semesterId,
      page: String(page),
      limit: String(PAGE_SIZE),
    });
    if (search.trim()) params.set("search", search.trim());
    if (entity !== ALL) params.set("entity", entity);
    if (action !== ALL) params.set("action", action);
    if (version !== ALL) params.set("version", version);
    if (from) params.set("from", dayStart(from));
    if (to) params.set("to", dayEnd(to));

    setLoading(true);
    Promise.all([
      api.get<{ items: ActivityLog[]; total: number }>(`/activity-logs?${params}`),
      api.get<ActivityLogFacets>(`/activity-logs/facets/${semesterId}`),
    ])
      .then(([res, f]) => {
        if (stale) return;
        setItems(res.items);
        setTotal(res.total);
        setFacets(f);
        setError(null);
      })
      .catch((e: Error) => !stale && setError(e.message))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [semesterId, page, search, entity, action, version, from, to, reloadKey]);

  const reload = useCallback(() => {
    setPage(1);
    setReloadKey((k) => k + 1);
  }, []);

  /** Wrap a filter setter so that changing a filter returns to the first page. */
  const filterBy = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };

  const hasFilters =
    !!searchInput || entity !== ALL || action !== ALL || version !== ALL || !!from || !!to;
  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setEntity(ALL);
    setAction(ALL);
    setVersion(ALL);
    setFrom("");
    setTo("");
    setPage(1);
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <PageHeader
        title="Activity Log"
        subtitle={`Every change made in ${semesterName ?? "this semester"}. A generated routine is one line with its version.`}
        rightSlot={
          <>
            <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4 mr-1.5", loading && "animate-spin")} /> Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              onClick={() => setRemoving(true)}
              disabled={!semesterId}
            >
              <Trash2 className="h-4 w-4 mr-1.5" /> Remove logs
            </Button>
          </>
        }
      />

      <div className="p-4 sm:p-6 space-y-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="space-y-1.5 col-span-2 md:col-span-3 xl:col-span-1">
              <Label htmlFor="log-search" className="text-xs">
                Search
              </Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="log-search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Course, teacher, room…"
                  className="pl-8"
                />
              </div>
            </div>
            <FilterSelect
              label="Type"
              value={entity}
              onChange={filterBy(setEntity)}
              options={[
                { value: ALL, label: "All types" },
                ...facets.entities.map((e) => ({ value: e, label: e })),
              ]}
            />
            <FilterSelect
              label="Action"
              value={action}
              onChange={filterBy(setAction)}
              options={[
                { value: ALL, label: "All actions" },
                ...Object.entries(ACTION_STYLE).map(([value, a]) => ({ value, label: a.label })),
              ]}
            />
            <FilterSelect
              label="Routine version"
              value={version}
              onChange={filterBy(setVersion)}
              options={[
                { value: ALL, label: "All versions" },
                ...facets.versions.map((v) => ({
                  value: String(v.version),
                  label: versionLabel(v.version),
                })),
              ]}
            />
            <div className="space-y-1.5">
              <Label htmlFor="log-from" className="text-xs">
                From
              </Label>
              <Input
                id="log-from"
                type="date"
                value={from}
                max={to || undefined}
                onChange={(e) => filterBy(setFrom)(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="log-to" className="text-xs">
                To
              </Label>
              <Input
                id="log-to"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => filterBy(setTo)(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground min-h-8">
          <span>
            {total} {total === 1 ? "entry" : "entries"}
          </span>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            The activity log could not be loaded: {error}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card py-16 text-center">
            {loading ? (
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            ) : (
              <>
                <History className="h-10 w-10 text-muted-foreground opacity-50 mb-3" />
                <p className="font-medium text-muted-foreground">
                  {hasFilters ? "No entries match these filters" : "Nothing logged yet"}
                </p>
                {!hasFilters && (
                  <p className="text-sm text-muted-foreground mt-1">
                    Changes will appear here as soon as they are made.
                  </p>
                )}
              </>
            )}
          </div>
        ) : (
          <div
            className={cn(
              "rounded-xl border bg-card shadow-sm overflow-hidden transition-opacity",
              loading && "opacity-60",
            )}
          >
            <Table className="min-w-[1430px] text-xs">
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="w-[110px]">When</TableHead>
                  <TableHead className="w-[110px]">Changed by</TableHead>
                  <TableHead className="w-[90px]">Action</TableHead>
                  <TableHead className="w-[150px]">Type</TableHead>
                  <TableHead className="w-[230px]">What changed</TableHead>
                  <TableHead className="w-[180px]">Course</TableHead>
                  <TableHead className="w-[110px]">Section</TableHead>
                  <TableHead className="w-[90px]">Teacher</TableHead>
                  <TableHead className="w-[80px]">Room</TableHead>
                  <TableHead className="w-[160px]">Day & time</TableHead>
                  <TableHead className="w-[80px]">Version</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((log) => {
                  const when = fmtWhen(log.created_at);
                  const style = ACTION_STYLE[log.action];
                  // A class or its teacher is fully described by the columns that follow.
                  const showTitle = log.entity !== "Class" && log.entity !== "Teacher assignment";
                  return (
                    <TableRow
                      key={log.id}
                      className={cn(
                        "align-top [&>td]:py-2.5",
                        log.action === "GENERATE" && "bg-violet-50/60 hover:bg-violet-50",
                      )}
                    >
                      <TableCell className="whitespace-nowrap">
                        <div className="font-medium">{when.date}</div>
                        <div className="text-muted-foreground">{when.time}</div>
                      </TableCell>
                      <TableCell className="font-medium">{log.actor}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn("text-[11px]", style.className)}>
                          {style.label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold">{log.entity}</div>
                        {showTitle && <div className="text-muted-foreground">{log.title}</div>}
                      </TableCell>
                      <TableCell>
                        <Changes log={log} />
                      </TableCell>
                      <TableCell>{log.course ?? "—"}</TableCell>
                      <TableCell>{log.section ?? "—"}</TableCell>
                      <TableCell>{log.teacher ?? "—"}</TableCell>
                      <TableCell>{log.room ?? "—"}</TableCell>
                      <TableCell>{log.schedule ?? "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {log.version === null ? "All semesters" : versionLabel(log.version)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {pages > 1 && !error && (
          <div className="flex items-center justify-end gap-2 text-sm">
            <span className="text-muted-foreground">
              Page {page} of {pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Previous page"
              disabled={page <= 1 || loading}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Next page"
              disabled={page >= pages || loading}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {removing && (
        <RemoveLogsDialog
          semesterId={semesterId}
          versions={facets.versions}
          onClose={() => setRemoving(false)}
          onRemoved={reload}
        />
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
