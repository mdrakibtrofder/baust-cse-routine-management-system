import { useEffect, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  LayoutGrid,
  Users,
  DoorOpen,
  Boxes,
  BookOpen,
  Settings,
  GraduationCap,
  CalendarDays,
  UserSearch,
  BarChart3,
  Loader2,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Building2,
  Lock,
  AlertTriangle,
  ShieldCheck,
  History,
  ScrollText,
  ChartNoAxesColumn,
  SkipForward,
  Layers,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import { RoutineLinkProvider } from "@/components/RoutineLink";
import { SemesterSelector } from "@/components/SemesterSelector";
import { useStore } from "@/lib/store";

const nav = [
  { to: "/", label: "Course Load", icon: LayoutGrid },
  { to: "/locked-classes", label: "Locked Classes", icon: Lock },
  { to: "/skipped-classes", label: "Skipped Classes", icon: SkipForward },
  { to: "/conflicted-classes", label: "Conflicted Classes", icon: AlertTriangle },
  {
    label: "Priority Classes",
    icon: ShieldCheck,
    sub: [
      { to: "/priority-classes", label: "Time & Day Rules" },
      { to: "/lab-course-mapping", label: "Lab Course with Class Mapping" },
    ],
  },
  { to: "/routine", label: "Routine View", icon: CalendarDays },
  {
    label: "Combined Routine",
    icon: Layers,
    sub: [
      { to: "/combined-routine/time-day", label: "Time & Day" },
      { to: "/combined-routine/level-term", label: "Level-Term" },
    ],
  },
  {
    label: "CT Schedule",
    icon: CalendarDays,
    sub: [
      { to: "/ct-schedule/config", label: "Configuration" },
      { to: "/ct-schedule/table", label: "Calendar View" },
      { to: "/ct-schedule/view", label: "Course View" },
      { to: "/ct-schedule/rooms", label: "Room View" },
      { to: "/ct-schedule/same-day-rooms", label: "Same-Day Room CT" },
      { to: "/ct-schedule/teachers", label: "Teacher View" },
      { to: "/ct-schedule/reschedule", label: "Reschedule CT" },
    ],
  },
  {
    label: "Routine Insights",
    icon: ChartNoAxesColumn,
    sub: [
      { to: "/insights/sections", label: "Section Gaps & Load" },
      { to: "/insights/teachers", label: "Teacher Gaps & Load" },
      { to: "/insights/rooms", label: "Empty Rooms" },
    ],
  },
  { to: "/mapping", label: "Room & Time Mapping", icon: Boxes },
  { to: "/availability", label: "Teacher Availability", icon: UserSearch },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/generation-log", label: "Last Generation Log", icon: ScrollText },
  { to: "/activity-log", label: "Activity Log", icon: History },
  { to: "/teachers", label: "Teachers", icon: Users },
  { to: "/courses", label: "Courses", icon: BookOpen },
  { to: "/sections", label: "Sections", icon: Boxes },
  { to: "/rooms", label: "Rooms", icon: DoorOpen },
  { to: "/departments", label: "Departments", icon: Building2 },
  { to: "/settings", label: "Periods & Days", icon: Settings },
  { to: "/semester-settings", label: "Semester Settings", icon: CalendarDays },
] as const;

export function AppLayout({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const init = useStore((s) => s.init);
  const [openSub, setOpenSub] = useState<string | null>(
    // The layout remounts on navigation, so open the group holding the current page.
    () => nav.find((n) => "sub" in n && n.sub.some((x) => loc.pathname.startsWith(x.to)))?.label ?? "CT Schedule",
  );
  const [collapsed, setCollapsed] = useState(false);

  const isLoading = useStore((s) => s.isLoading);
  const activeSemester = useStore((s) =>
    s.semesters.find((x) => x.id === s.active_semester_id),
  );

  useEffect(() => {
    init();
  }, [init]);

  return (
    <ConfirmProvider>
    <RoutineLinkProvider>
    <div className="h-screen bg-background flex overflow-hidden">
      <aside className={cn(
        "hidden md:flex shrink-0 border-r bg-card flex-col sticky top-0 h-full overflow-y-auto transition-all duration-300",
        collapsed ? "w-16" : "w-64",
      )}>
        {/* Header with collapse toggle */}
        <div className="py-4 px-4 border-b flex items-center justify-between">
          {/* Logo + title (or just icon when collapsed) */}
          {collapsed ? (
            <div className="flex flex-col items-center gap-2 mx-auto">
              <Link to="/" title="Routine Manager">
                <div
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-primary-foreground shadow-md"
                  style={{ background: "var(--gradient-primary)" }}
                >
                  <GraduationCap className="h-5 w-5" />
                </div>
              </Link>
              <button
                onClick={() => setCollapsed(false)}
                title="Expand sidebar"
                className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <>
              <Link to="/" className="flex items-center gap-2.5 min-w-0">
                <div
                  className="h-9 w-9 shrink-0 rounded-lg flex items-center justify-center text-primary-foreground shadow-md"
                  style={{ background: "var(--gradient-primary)" }}
                >
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm leading-tight truncate">Routine Manager</div>
                  <div className="text-[11px] text-muted-foreground truncate">Dept. of CSE</div>
                </div>
              </Link>
              {/* Collapse toggle — right side of title */}
              <button
                onClick={() => setCollapsed(true)}
                title="Collapse sidebar"
                className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {/* Semester selector — hidden when collapsed */}
        {!collapsed && (
          <div className="px-3 pt-3">
            <SemesterSelector />
          </div>
        )}

        <nav className={cn("flex-1 py-4 space-y-1", collapsed ? "px-2" : "px-3")}>
          {nav.map((item) => {
            if ("sub" in item) {
              const isOpen = openSub === item.label && !collapsed;
              const Icon = item.icon;
              return (
                <div key={item.label} className="space-y-1">
                  <button
                    onClick={() => {
                      if (collapsed) return;
                      setOpenSub(isOpen ? null : item.label);
                    }}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "w-full flex items-center gap-3 rounded-md text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors",
                      collapsed ? "px-0 py-2 justify-center" : "px-3 py-2 justify-between",
                    )}
                  >
                    <div className={cn("flex items-center gap-3", collapsed && "justify-center w-full")}>
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && item.label}
                    </div>
                    {!collapsed && (isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
                  </button>
                  {isOpen && !collapsed && (
                    <div className="pl-9 space-y-1">
                      {item.sub.map((sub) => {
                        const active = loc.pathname.startsWith(sub.to);
                        return (
                          <Link
                            key={sub.to}
                            to={sub.to}
                            className={cn(
                              "block px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                              active
                                ? "bg-accent text-primary font-semibold"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                          >
                            {sub.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            const active =
              item.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md text-sm font-medium transition-colors",
                  collapsed ? "px-0 py-2 justify-center" : "px-3 py-2",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
                style={active ? { background: "var(--gradient-soft)", color: "var(--primary)" } : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="md:hidden border-b bg-card px-4 py-3 flex items-center gap-3">
          <div
            className="h-8 w-8 rounded-md flex items-center justify-center text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <GraduationCap className="h-4 w-4" />
          </div>
          <div className="font-semibold flex-1 truncate">Routine Manager</div>
          <SemesterSelector compact />
        </header>
        <nav className="md:hidden border-b bg-card px-2 py-1 flex gap-1 overflow-x-auto">
          {nav.map((item) => {
            if ("sub" in item) {
               return item.sub.map(sub => {
                  const active = loc.pathname.startsWith(sub.to);
                  return (
                    <Link
                      key={sub.to}
                      to={sub.to}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs whitespace-nowrap",
                        active
                          ? "bg-accent text-foreground font-medium"
                          : "text-muted-foreground",
                      )}
                    >
                      {sub.label}
                    </Link>
                  )
               })
            }
            const active =
              item.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "px-3 py-1.5 rounded-md text-xs whitespace-nowrap",
                  active
                    ? "bg-accent text-foreground font-medium"
                    : "text-muted-foreground",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <main className="flex-1 min-w-0 overflow-y-auto">{children}</main>
      </div>
    </div>
    </RoutineLinkProvider>
    </ConfirmProvider>
  );
}

