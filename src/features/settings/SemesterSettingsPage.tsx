import { useState } from "react";
import { useStore } from "@/lib/store";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalendarDays, Plus, Trash2, Edit2, Search, CheckCircle2, Copy } from "lucide-react";
import type { SemesterCopyOptions, SemesterCopySummary } from "@/lib/types";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";

const NO_COPY = "__none__";

const DEFAULT_COPY_OPTIONS: SemesterCopyOptions = {
  teachers: true,
  sections: true,
  rooms: true,
  assignments: true,
  lab_sections: true,
  class_slots: true,
  ct_mappings: true,
};

const COPY_OPTION_LABELS: Array<{ key: keyof SemesterCopyOptions; label: string; hint: string }> = [
  { key: "teachers", label: "Teachers", hint: "All teachers with their unavailability times" },
  { key: "sections", label: "Sections", hint: "All sections of every level-term" },
  { key: "rooms", label: "Rooms & labs", hint: "All rooms and labs with their unavailability times" },
  { key: "assignments", label: "Teacher assignments", hint: "Which teacher takes which course for which section (incl. combined sections)" },
  { key: "lab_sections", label: "Lab sections", hint: "Lab sub-sections with their sections and teachers" },
  { key: "class_slots", label: "Routine class slots", hint: "The timetable: every class with its day, time, room and week" },
  { key: "ct_mappings", label: "CT day & room mappings", hint: "Level-term CT days and rooms (CT dates and CT assignments are not copied)" },
];

/** What each item needs copied along with it: assignments point at teachers
 *  and sections, the routine at sections, rooms and lab sections, and so on. */
const COPY_REQUIRES: Partial<Record<keyof SemesterCopyOptions, Array<keyof SemesterCopyOptions>>> = {
  assignments: ["teachers", "sections"],
  lab_sections: ["teachers", "sections"],
  class_slots: ["sections", "rooms", "lab_sections"],
  ct_mappings: ["rooms"],
};

/** Ticking an item also ticks what it needs; unticking an item also unticks
 *  everything that needs it. */
function applyCopyToggle(value: SemesterCopyOptions, key: keyof SemesterCopyOptions, on: boolean): SemesterCopyOptions {
  const next = { ...value, [key]: on };
  if (on) {
    const stack = [key];
    while (stack.length) {
      for (const dep of COPY_REQUIRES[stack.pop()!] ?? []) {
        if (!next[dep]) { next[dep] = true; stack.push(dep); }
      }
    }
  } else {
    let changed = true;
    while (changed) {
      changed = false;
      for (const [k, deps] of Object.entries(COPY_REQUIRES) as Array<[keyof SemesterCopyOptions, Array<keyof SemesterCopyOptions>]>) {
        if (next[k] && deps.some((d) => !next[d])) { next[k] = false; changed = true; }
      }
    }
  }
  return next;
}

function CopyOptionsFields({ value, onChange }: { value: SemesterCopyOptions; onChange: (v: SemesterCopyOptions) => void }) {
  const allOn = Object.values(value).every(Boolean);
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 cursor-pointer text-sm font-medium">
        <Checkbox
          checked={allOn}
          onCheckedChange={(c) =>
            onChange(Object.fromEntries(Object.keys(value).map((k) => [k, c === true])) as unknown as SemesterCopyOptions)
          }
        />
        Select all
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {COPY_OPTION_LABELS.map(({ key, label, hint }) => {
          const needs = COPY_REQUIRES[key];
          return (
            <label key={key} className="flex items-start gap-2 cursor-pointer">
              <Checkbox
                checked={value[key]}
                onCheckedChange={(c) => onChange(applyCopyToggle(value, key, c === true))}
                className="mt-0.5"
              />
              <span>
                <span className="text-sm font-medium">{label}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {hint}
                  {needs && (
                    <> · needs {needs.map((d) => COPY_OPTION_LABELS.find((o) => o.key === d)?.label.toLowerCase()).join(", ")}</>
                  )}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

function describeCopy(summary: SemesterCopySummary) {
  const parts = [
    summary.teachers && `${summary.teachers} teachers`,
    summary.sections && `${summary.sections} sections`,
    summary.rooms && `${summary.rooms} rooms`,
    summary.assignments && `${summary.assignments} assignments`,
    summary.lab_sections && `${summary.lab_sections} lab sections`,
    summary.class_slots && `${summary.class_slots} class slots`,
    (summary.ct_day_mappings || summary.ct_room_mappings) &&
      `${summary.ct_day_mappings + summary.ct_room_mappings} CT mappings`,
  ].filter(Boolean);
  const text = parts.length ? parts.join(", ") : "nothing new (the source had no matching data, or it already existed)";
  return summary.skipped ? `${text} · ${summary.skipped} item(s) skipped because a section/lab they use is missing` : text;
}

export function SemesterSettingsPage() {
  const {
    years, addYear, updateYear, deleteYear,
    semester_types, addSemesterType, updateSemesterType, deleteSemesterType,
    semesters, addSemester, updateSemester, deleteSemester, copySemesterData
  } = useStore();
  const confirm = useConfirm();

  const [yearSearch, setYearSearch] = useState("");
  const [typeSearch, setTypeSearch] = useState("");
  const [semesterSearch, setSemesterSearch] = useState("");

  const [newYear, setNewYear] = useState("");
  const [newTypeName, setNewTypeName] = useState("");
  
  const [selectedYearId, setSelectedYearId] = useState("");
  const [selectedTypeId, setSelectedTypeId] = useState("");
  const [copySourceId, setCopySourceId] = useState(NO_COPY);
  const [copyOptions, setCopyOptions] = useState<SemesterCopyOptions>(DEFAULT_COPY_OPTIONS);
  const [makeActive, setMakeActive] = useState(true);
  const [creating, setCreating] = useState(false);

  // "Copy data into an existing semester" dialog
  const [copyTargetId, setCopyTargetId] = useState<string | null>(null);
  const [dialogSourceId, setDialogSourceId] = useState("");
  const [dialogOptions, setDialogOptions] = useState<SemesterCopyOptions>(DEFAULT_COPY_OPTIONS);
  const [copying, setCopying] = useState(false);
  const copyTarget = semesters.find(s => s.id === copyTargetId) || null;

  const filteredYears = years.filter(y => y.value.toString().includes(yearSearch));
  const filteredTypes = semester_types.filter(t => t.name.toLowerCase().includes(typeSearch.toLowerCase()));
  const filteredSemesters = semesters.filter(s => s.name.toLowerCase().includes(semesterSearch.toLowerCase()));

  /** A year is identified by its numeric value — only one entry per year. */
  const yearDup = (value: number, ignoreId?: string) =>
    years.some(y => y.id !== ignoreId && y.value === value);

  /** A semester type is identified by its name (case-insensitive). */
  const typeDup = (name: string, ignoreId?: string) =>
    semester_types.some(t => t.id !== ignoreId && t.name.trim().toLowerCase() === name.trim().toLowerCase());

  /** A semester is identified by its year + type combination — you can't have two
   *  "Spring 2026" semesters, for example. */
  const semesterDup = (yearId: string, typeId: string, ignoreId?: string) =>
    semesters.some(s => s.id !== ignoreId && s.year_id === yearId && s.type_id === typeId);

  const handleAddYear = async () => {
    const val = parseInt(newYear);
    if (isNaN(val) || val < 2026 || val > 2100) {
      toast.error("Please enter a valid year between 2026 and 2100");
      return;
    }
    if (yearDup(val)) {
      toast.error(`Year ${val} already exists — duplicate years aren't allowed.`);
      return;
    }
    try {
      await addYear(val);
      setNewYear("");
      toast.success(`Year ${val} added`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to add year");
    }
  };

  const handleAddType = async () => {
    const name = newTypeName.trim();
    if (!name) return;
    if (typeDup(name)) {
      toast.error(`Semester type "${name}" already exists — duplicate types aren't allowed.`);
      return;
    }
    try {
      await addSemesterType(name);
      setNewTypeName("");
      toast.success(`Semester type "${name}" added`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to add semester type");
    }
  };

  const handleCreateSemester = async () => {
    if (!selectedYearId || !selectedTypeId) {
      toast.error("Please select both a year and a type");
      return;
    }
    const year = years.find(y => y.id === selectedYearId);
    const type = semester_types.find(t => t.id === selectedTypeId);
    if (!year || !type) return;

    const name = `${type.name} ${year.value}`;
    if (semesterDup(selectedYearId, selectedTypeId)) {
      toast.error(`"${name}" already exists — this year and type combination is already a semester.`);
      return;
    }
    const copying = copySourceId !== NO_COPY;
    if (copying && !Object.values(copyOptions).some(Boolean)) {
      toast.error("Tick at least one thing to copy, or choose \"Start empty\"");
      return;
    }
    const source = semesters.find(s => s.id === copySourceId);
    setCreating(true);
    try {
      const summary = await addSemester(
        {
          name,
          year_id: selectedYearId,
          type_id: selectedTypeId,
          is_active: semesters.length === 0 || makeActive,
        },
        copying ? { source_semester_id: copySourceId, options: copyOptions } : undefined,
      );
      toast.success(
        summary && source
          ? `Semester "${name}" created — copied from ${source.name}: ${describeCopy(summary)}`
          : `Semester "${name}" created`,
      );
      setSelectedYearId("");
      setSelectedTypeId("");
      setCopySourceId(NO_COPY);
      setCopyOptions(DEFAULT_COPY_OPTIONS);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to create semester");
    } finally {
      setCreating(false);
    }
  };

  const openCopyDialog = (targetId: string) => {
    setCopyTargetId(targetId);
    setDialogSourceId("");
    setDialogOptions(DEFAULT_COPY_OPTIONS);
  };

  const handleCopyIntoExisting = async () => {
    if (!copyTarget || !dialogSourceId) {
      toast.error("Choose a semester to copy from");
      return;
    }
    if (!Object.values(dialogOptions).some(Boolean)) {
      toast.error("Tick at least one thing to copy");
      return;
    }
    const source = semesters.find(s => s.id === dialogSourceId);
    setCopying(true);
    try {
      const summary = await copySemesterData(copyTarget.id, { source_semester_id: dialogSourceId, options: dialogOptions });
      toast.success(`Copied into ${copyTarget.name} from ${source?.name ?? "source"}: ${describeCopy(summary)}`);
      setCopyTargetId(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to copy semester data");
    } finally {
      setCopying(false);
    }
  };

  const toggleActive = async (id: string) => {
    await updateSemester(id, { is_active: true });
    toast.success("Active semester updated");
  };

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Semester Settings"
        subtitle="Manage academic years, semester types, and active sessions"
      />

      <Tabs defaultValue="semesters" className="w-full">
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="semesters">Semesters</TabsTrigger>
          <TabsTrigger value="years">Years</TabsTrigger>
          <TabsTrigger value="types">Types</TabsTrigger>
        </TabsList>

        {/* Semesters Tab */}
        <TabsContent value="semesters" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Create New Semester</CardTitle>
              <CardDescription>Combine a year and a type to create a specific semester session.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-end gap-4">
              <div className="grid gap-2 flex-1 min-w-[160px]">
                <Label>Year</Label>
                <Select value={selectedYearId} onValueChange={setSelectedYearId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select Year" />
                  </SelectTrigger>
                  <SelectContent>
                    {years.map(y => (
                      <SelectItem key={y.id} value={y.id}>{y.value}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2 flex-1">
                <Label>Semester Type</Label>
                <Select value={selectedTypeId} onValueChange={setSelectedTypeId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select Type" />
                  </SelectTrigger>
                  <SelectContent>
                    {semester_types.map(t => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2 flex-1">
                <Label>Copy data from</Label>
                <Select value={copySourceId} onValueChange={setCopySourceId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Start empty" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_COPY}>Start empty (don't copy)</SelectItem>
                    {semesters.map(s => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}{s.is_active ? " (active)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleCreateSemester} disabled={creating}>
                <Plus className="h-4 w-4 mr-2" />
                {creating ? "Creating…" : "Create Semester"}
              </Button>
            </CardContent>
            {copySourceId !== NO_COPY && (
              <div className="px-6 pb-4 space-y-3">
                <p className="text-xs text-muted-foreground">
                  Each semester has its own teachers, sections and rooms. Courses, period times and departments are
                  shared by all semesters. Choose what to copy from{" "}
                  <span className="font-medium text-foreground">{semesters.find(s => s.id === copySourceId)?.name}</span>:
                </p>
                <CopyOptionsFields value={copyOptions} onChange={setCopyOptions} />
              </div>
            )}
            {semesters.length > 0 && (
              <label className="flex items-center gap-2 px-6 pb-4 cursor-pointer text-sm">
                <Checkbox checked={makeActive} onCheckedChange={(c) => setMakeActive(c === true)} />
                Make the new semester active after creating it
              </label>
            )}
            {selectedYearId && selectedTypeId && semesterDup(selectedYearId, selectedTypeId) && (
              <p className="text-[11px] text-destructive px-6 pb-3 -mt-2">
                This year and type combination is already a semester.
              </p>
            )}
          </Card>

          <div className="flex items-center gap-2 max-w-sm mb-4">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search semesters..."
              value={semesterSearch}
              onChange={(e) => setSemesterSearch(e.target.value)}
            />
          </div>

          <div className="border rounded-md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Semester Name</TableHead>
                  <TableHead>Year</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSemesters.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell>{s.year_ref?.value}</TableCell>
                    <TableCell>{s.type_ref?.name}</TableCell>
                    <TableCell>
                      {s.is_active ? (
                        <Badge className="bg-green-500 hover:bg-green-600">Active</Badge>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => toggleActive(s.id)}>
                          Set Active
                        </Button>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {semesters.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Copy data from another semester"
                          onClick={() => openCopyDialog(s.id)}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}
                      <Button 
                        variant="ghost" 
                        size="icon"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={async () => {
                          if (await confirm({ title: "Delete Semester", description: `Are you sure you want to delete ${s.name}? This cannot be undone.`, destructive: true })) {
                            await deleteSemester(s.id);
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <Dialog open={!!copyTarget} onOpenChange={(open) => { if (!open) setCopyTargetId(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Copy data into {copyTarget?.name}</DialogTitle>
              <DialogDescription>
                Bring over setup from another semester. Teachers, sections and rooms that {copyTarget?.name} already has
                (same short name / name) are reused, not duplicated. Assignments, lab sections, routine and CT mappings
                can only be copied if {copyTarget?.name} doesn't have them yet.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid gap-2">
                <Label>Copy from</Label>
                <Select value={dialogSourceId} onValueChange={setDialogSourceId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a semester" />
                  </SelectTrigger>
                  <SelectContent>
                    {semesters.filter(s => s.id !== copyTargetId).map(s => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <CopyOptionsFields value={dialogOptions} onChange={setDialogOptions} />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCopyTargetId(null)}>Cancel</Button>
              <Button onClick={handleCopyIntoExisting} disabled={copying || !dialogSourceId}>
                <Copy className="h-4 w-4 mr-2" />
                {copying ? "Copying…" : "Copy data"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Years Tab */}
        <TabsContent value="years" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Add Academic Year</CardTitle>
            </CardHeader>
            <CardContent className="flex items-end gap-4">
              <div className="grid gap-2 flex-1 max-w-xs">
                <Label>Year</Label>
                <Input
                  type="number"
                  placeholder="2026"
                  value={newYear}
                  onChange={(e) => setNewYear(e.target.value)}
                />
                {newYear && !isNaN(parseInt(newYear)) && yearDup(parseInt(newYear)) && (
                  <p className="text-[11px] text-destructive">Year {parseInt(newYear)} already exists</p>
                )}
              </div>
              <Button onClick={handleAddYear}>Add Year</Button>
            </CardContent>
          </Card>

          <div className="flex items-center gap-2 max-w-sm mb-4">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search years..." 
              value={yearSearch}
              onChange={(e) => setYearSearch(e.target.value)}
            />
          </div>

          <div className="border rounded-md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Year Value</TableHead>
                  <TableHead>Used In</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredYears.map((y) => (
                  <TableRow key={y.id}>
                    <TableCell className="font-medium">{y.value}</TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {semesters.filter(s => s.year_id === y.id).length} semesters
                    </TableCell>
                    <TableCell className="text-right">
                      <Button 
                        variant="ghost" 
                        size="icon"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={async () => {
                          if (await confirm({ title: "Delete Year", description: `Delete year ${y.value}?`, destructive: true })) {
                            await deleteYear(y.id);
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* Types Tab */}
        <TabsContent value="types" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Add Semester Type</CardTitle>
            </CardHeader>
            <CardContent className="flex items-end gap-4">
              <div className="grid gap-2 flex-1 max-w-xs">
                <Label>Type Name</Label>
                <Input
                  placeholder="e.g. Winter, Summer, Special"
                  value={newTypeName}
                  onChange={(e) => setNewTypeName(e.target.value)}
                />
                {newTypeName.trim() && typeDup(newTypeName.trim()) && (
                  <p className="text-[11px] text-destructive">"{newTypeName.trim()}" already exists</p>
                )}
              </div>
              <Button onClick={handleAddType}>Add Type</Button>
            </CardContent>
          </Card>

          <div className="flex items-center gap-2 max-w-sm mb-4">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search types..." 
              value={typeSearch}
              onChange={(e) => setTypeSearch(e.target.value)}
            />
          </div>

          <div className="border rounded-md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type Name</TableHead>
                  <TableHead>Used In</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTypes.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">{t.name}</TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {semesters.filter(s => s.type_id === t.id).length} semesters
                    </TableCell>
                    <TableCell className="text-right">
                      <Button 
                        variant="ghost" 
                        size="icon"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={async () => {
                          if (await confirm({ title: "Delete Type", description: `Delete semester type "${t.name}"?`, destructive: true })) {
                            await deleteSemesterType(t.id);
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
