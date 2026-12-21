import { create } from "zustand";
import api from "./api";
import type {
  AppData,
  Teacher,
  Room,
  Department,
  Section,
  Course,
  Period,
  Day,
  ClassSlot,
  CourseSectionTeacher,
  CourseLabSection,
  Semester,
  Year,
  SemesterType,
  TeacherUnavailability,
  RoomUnavailability,
  AppSettings,
  PriorityClass,
  SemesterCopyRequest,
  SemesterCopySummary,
} from "./types";

interface AuthState {
  user: { id: string; username: string } | null;
  token: string | null;
}

interface StoreState extends AppData {
  isLoading: boolean;
  error: string | null;
  auth: AuthState;

  login: (username: string, password: string) => Promise<void>;
  logout: () => void;

  // initialization
  init: () => Promise<void>;
  
  // years
  addYear: (value: number) => Promise<void>;
  updateYear: (id: string, value: number) => Promise<Year>;
  deleteYear: (id: string) => Promise<void>;

  // semester types
  addSemesterType: (name: string) => Promise<void>;
  updateSemesterType: (id: string, name: string) => Promise<SemesterType>;
  deleteSemesterType: (id: string) => Promise<void>;

  // semesters
  setActiveSemester: (id: string) => void;
  addSemester: (s: Omit<Semester, "id">, copy?: SemesterCopyRequest) => Promise<SemesterCopySummary | null>;
  /** Copy semester-scoped data from another semester into an existing one. */
  copySemesterData: (target_id: string, copy: SemesterCopyRequest) => Promise<SemesterCopySummary>;
  updateSemester: (id: string, s: Partial<Semester>) => Promise<Semester>;
  deleteSemester: (id: string) => Promise<void>;
  
  // teachers
  addTeacher: (t: Omit<Teacher, "id">) => Promise<Teacher>;
  updateTeacher: (id: string, t: Partial<Teacher>) => Promise<Teacher>;
  deleteTeacher: (id: string) => Promise<void>;
  replaceTeachers: (teachers: Teacher[]) => Promise<void>;
  moveTeacherAssignments: (fromId: string, toId: string) => Promise<void>;
  
  // rooms
  addRoom: (r: Omit<Room, "id">) => Promise<void>;
  updateRoom: (id: string, r: Partial<Room>) => Promise<Room>;
  deleteRoom: (id: string) => Promise<void>;
  replaceRooms: (rooms: Room[]) => Promise<void>;
  
  // departments
  addDepartment: (d: Omit<Department, "id">) => Promise<void>;
  updateDepartment: (id: string, d: Partial<Department>) => Promise<Department>;
  deleteDepartment: (id: string) => Promise<void>;
  
  // sections
  addSection: (s: Omit<Section, "id">) => Promise<void>;
  updateSection: (id: string, s: Partial<Section>) => Promise<Section>;
  deleteSection: (id: string) => Promise<void>;
  replaceSections: (sections: Section[]) => Promise<void>;
  
  // courses
  addCourse: (c: Omit<Course, "id">) => Promise<Course>;
  updateCourse: (id: string, c: Partial<Course>) => Promise<Course>;
  deleteCourse: (id: string) => Promise<void>;
  
  // periods / days
  addPeriod: (p: Omit<Period, "id">) => Promise<void>;
  updatePeriod: (id: string, p: Partial<Period>) => Promise<Period>;
  deletePeriod: (id: string) => Promise<void>;
  addDay: (name: string) => Promise<void>;
  deleteDay: (id: string) => Promise<void>;

  // app-wide settings
  updateAppSettings: (patch: Partial<Omit<AppSettings, "id">>) => Promise<void>;

  // assignments
  setCourseSectionTeachers: (course_id: string, section_id: string, teacher_ids: string[], slot_teacher_ids?: string[][] | null, combined_section_ids?: string[] | null) => Promise<void>;

  // lab sections
  saveLabSections: (course_id: string, sections: Array<{ label: string; section_ids: string[]; teacher_ids: string[] }>) => Promise<CourseLabSection[]>;
  deleteLabSection: (id: string) => Promise<void>;
  batchReplaceLabSectionSlots: (lab_section_id: string, slots: Array<{ day: string; start: string; end: string; room_id: string; week?: string; locked?: boolean }>) => Promise<void>;
  updateLabSection: (id: string, patch: { teacher_ids?: string[]; skipped?: boolean }) => Promise<void>;
  /** Marks a course-section skipped (no room, day or time; generation passes it over) or not. */
  setClassSkipped: (course_id: string, section_id: string, skipped: boolean) => Promise<void>;
  
  // class slots
  upsertClassSlot: (slot: Partial<ClassSlot> & { id?: string; semester_id?: string }) => Promise<string>;
  deleteClassSlot: (id: string) => Promise<void>;
  deleteClassSlotsForCourseSection: (course_id: string, section_id: string) => Promise<void>;
  batchReplaceClassSlots: (course_id: string, section_id: string, slots: Array<{ day: string; start: string; end: string; room_id: string; week: string }>, force?: boolean) => Promise<void>;
  /** Put one class at another day/time, and optionally another room or week pattern. */
  moveClassSlot: (
    id: string,
    to: { day: string; start: string; end: string; room_id?: string; week?: ClassSlot["week"] },
    force?: boolean,
  ) => Promise<ClassSlot>;
  /** Bring a 0.75 credit lab to the anchor's day and time in the opposite week. */
  coupleClassSlots: (anchor_id: string, partner_id: string, opts?: { keep_room?: boolean; force?: boolean }) => Promise<void>;
  /** Exchange the day/time of two class slots atomically (each keeps its own
   *  course, room, teachers and week pattern). `force` writes through conflicts. */
  swapClassSlots: (slot_a_id: string, slot_b_id: string, force?: boolean) => Promise<ClassSlot[]>;
  
  // unavailability
  addTeacherUnavailability: (u: Omit<TeacherUnavailability, "id">) => Promise<void>;
  updateTeacherUnavailability: (id: string, u: Partial<TeacherUnavailability>) => Promise<TeacherUnavailability>;
  deleteTeacherUnavailability: (id: string) => Promise<void>;
  addRoomUnavailability: (u: Omit<RoomUnavailability, "id">) => Promise<void>;
  updateRoomUnavailability: (id: string, u: Partial<RoomUnavailability>) => Promise<RoomUnavailability>;
  deleteRoomUnavailability: (id: string) => Promise<void>;

  // priority classes
  /** Saves the same rule once for each of `section_ids`. */
  addPriorityClasses: (p: Omit<PriorityClass, "id" | "section_id">, section_ids: string[]) => Promise<void>;
  updatePriorityClass: (id: string, p: Partial<PriorityClass>) => Promise<PriorityClass>;
  deletePriorityClass: (id: string) => Promise<void>;
  /** Sets the room of the listed courses for every one of `section_ids`. */
  saveCourseRooms: (p: {
    department_id: string;
    level: number;
    term: string;
    section_ids: string[];
    mappings: { course_id: string; room_id: string | null }[];
  }) => Promise<void>;

  // bulk
  resetToSeed: () => Promise<void>;

  // routine generator
  startRoutineGeneration: (resolveConflicts?: boolean) => Promise<void>;
  pauseRoutineGeneration: () => Promise<void>;
  resumeRoutineGeneration: () => Promise<void>;
  stopRoutineGeneration: () => Promise<void>;
  getRoutineGenerationStatus: () => Promise<any>;
  /** Remove every class of the active semester's routine. */
  cleanRoutine: (confirmation: string, includeLocked: boolean) => Promise<{ removed: number; kept: number }>;
}

/** Store update after classes changed place. The assignment is sent back only when
 *  its per-class teacher order had to follow the move. */
const withMovedSlots = (s: AppData, slots: ClassSlot[], assignment: CourseSectionTeacher | null): Partial<AppData> => ({
  class_slots: s.class_slots.map((x) => slots.find((u) => u.id === x.id) ?? x),
  ...(assignment && {
    course_section_teachers: s.course_section_teachers.map((x) => (x.id === assignment.id ? { ...x, ...assignment } : x)),
  }),
});

/** Only one semester is active: when `saved` is, the others no longer are. */
const withActive = (semesters: Semester[], saved: Semester): Semester[] =>
  saved.is_active ? semesters.map((x) => ({ ...x, is_active: x.id === saved.id })) : semesters;

const safeNum = (v: any) => {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
};

/** Everything that belongs to one semester: its teachers, rooms, sections
 *  (and their unavailability rules), routine, assignments, labs and priority
 *  classes. Loaded whenever the active semester changes. */
async function loadSemesterData(semesterId: string) {
  const q = `semester_id=${encodeURIComponent(semesterId)}`;
  const [teachers, rooms, sections, teacher_unavailability, room_unavailability, class_slots, course_section_teachers, course_lab_sections, priority_classes] =
    await Promise.all([
      api.get<Teacher[]>(`/teachers?${q}`),
      api.get<Room[]>(`/rooms?${q}`),
      api.get<Section[]>(`/sections?${q}`),
      api.get<TeacherUnavailability[]>(`/teacher-unavailability?${q}`).catch(() => [] as TeacherUnavailability[]),
      api.get<RoomUnavailability[]>(`/room-unavailability?${q}`).catch(() => [] as RoomUnavailability[]),
      api.get<ClassSlot[]>(`/class-slots?${q}`),
      api.get<CourseSectionTeacher[]>(`/assignments?${q}`),
      api.get<CourseLabSection[]>(`/lab-sections?${q}`).catch(() => [] as CourseLabSection[]),
      api.get<PriorityClass[]>(`/priority-classes?${q}`).catch(() => [] as PriorityClass[]),
    ]);
  return {
    teachers, rooms, sections, teacher_unavailability, room_unavailability,
    class_slots, course_section_teachers, course_lab_sections, priority_classes,
  };
}

const EMPTY_SEMESTER_DATA = {
  teachers: [] as Teacher[],
  rooms: [] as Room[],
  sections: [] as Section[],
  teacher_unavailability: [] as TeacherUnavailability[],
  room_unavailability: [] as RoomUnavailability[],
  class_slots: [] as ClassSlot[],
  course_section_teachers: [] as CourseSectionTeacher[],
  course_lab_sections: [] as CourseLabSection[],
  priority_classes: [] as PriorityClass[],
};

/** A class given a room, day and time is no longer skipped (the server clears it too). */
function unskipped(s: AppData, slot: ClassSlot): Partial<AppData> {
  if (slot.lab_section_id) {
    if (!s.course_lab_sections.some((g) => g.id === slot.lab_section_id && g.skipped)) return {};
    return {
      course_lab_sections: s.course_lab_sections.map((g) =>
        g.id === slot.lab_section_id ? { ...g, skipped: false } : g,
      ),
    };
  }
  const hit = (x: CourseSectionTeacher) =>
    x.semester_id === slot.semester_id && x.course_id === slot.course_id && x.section_id === slot.section_id && x.skipped;
  if (!s.course_section_teachers.some(hit)) return {};
  return {
    course_section_teachers: s.course_section_teachers.map((x) => (hit(x) ? { ...x, skipped: false } : x)),
  };
}

export const useStore = create<StoreState>((set, get) => ({
  teachers: [],
  rooms: [],
  departments: [],
  sections: [],
  courses: [],
  periods: [],
  days: [],
  class_slots: [],
  course_section_teachers: [],
  course_lab_sections: [],
  semesters: [],
  active_semester_id: "",
  years: [],
  semester_types: [],
  teacher_unavailability: [],
  room_unavailability: [],
  priority_classes: [],
  app_settings: { id: "", show_break_column: true },
  isLoading: false,
  error: null,
  auth: {
    user: typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('user') || 'null') : null,
    token: typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null,
  },

  init: async () => {
    set({ isLoading: true, error: null });
    try {
      const [departments, courses, periods, days, semesters, years, types, appSettings] = await Promise.all([
        api.get<Department[]>('/departments'),
        api.get<Course[]>('/courses'),
        api.get<Period[]>('/periods'),
        api.get<Day[]>('/days'),
        api.get<Semester[]>('/semesters'),
        api.get<Year[]>('/years'),
        api.get<SemesterType[]>('/semester-types'),
        api.get<AppSettings>('/settings').catch(() => ({ id: "", show_break_column: true })),
      ]);

      // Preserve the semester the user is currently viewing. The layout remounts
      // on every menu navigation and re-runs init(), so always defaulting to the
      // DB-active semester here would undo the user's selection. Only fall back
      // to the active semester when nothing is selected yet (or it was deleted).
      const current_id = get().active_semester_id;
      const active_semester_entity =
        (current_id && semesters.find(s => s.id === current_id)) ||
        semesters.find(s => s.is_active) ||
        semesters[0];
      const active_semester = active_semester_entity ? active_semester_entity.id : "";

      // Teachers, rooms and sections are per semester — load the active one's.
      const semesterData = active_semester ? await loadSemesterData(active_semester) : EMPTY_SEMESTER_DATA;

      set({
        ...semesterData,
        departments,
        courses,
        periods,
        days,
        semesters,
        years,
        semester_types: types,
        app_settings: appSettings,
        active_semester_id: active_semester,
        isLoading: false
      });
    } catch (err: any) {
      set({ error: err.message, isLoading: false });
    }
  },

  addYear: async (value) => {
    try {
      const res = await api.post<Year>('/years', { value });
      set((s) => ({ years: [...s.years, res].sort((a, b) => a.value - b.value) }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  updateYear: async (id, value) => {
    try {
      const res = await api.patch<Year>(`/years/${id}`, { value });
      set((s) => ({ years: s.years.map((x) => (x.id === id ? res : x)).sort((a, b) => a.value - b.value) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteYear: async (id) => {
    try {
      await api.delete(`/years/${id}`);
      set((s) => ({ years: s.years.filter((x) => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  addSemesterType: async (name) => {
    try {
      const res = await api.post<SemesterType>('/semester-types', { name });
      set((s) => ({ semester_types: [...s.semester_types, res].sort((a, b) => a.name.localeCompare(b.name)) }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  updateSemesterType: async (id, name) => {
    try {
      const res = await api.patch<SemesterType>(`/semester-types/${id}`, { name });
      set((s) => ({ semester_types: s.semester_types.map((x) => (x.id === id ? res : x)).sort((a, b) => a.name.localeCompare(b.name)) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteSemesterType: async (id) => {
    try {
      await api.delete(`/semester-types/${id}`);
      set((s) => ({ semester_types: s.semester_types.filter((x) => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  addSemester: async (s, copy) => {
    try {
      const payload = copy
        ? { ...s, copy_from_semester_id: copy.source_semester_id, copy_options: copy.options }
        : s;
      const { copy_summary, ...res } = await api.post<Semester & { copy_summary?: SemesterCopySummary | null }>('/semesters', payload);
      set((state) => ({ semesters: [...withActive(state.semesters, res), res] }));
      if (res.is_active) await get().setActiveSemester(res.id);
      return copy_summary ?? null;
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  copySemesterData: async (target_id, copy) => {
    try {
      const res = await api.post<{ semester_id: string; copy_summary: SemesterCopySummary }>(
        `/semesters/${target_id}/copy-from`,
        { source_semester_id: copy.source_semester_id, options: copy.options },
      );
      // Reload the semester-scoped data if the semester being viewed was the target.
      if (get().active_semester_id === target_id) await get().setActiveSemester(target_id);
      return res.copy_summary;
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  updateSemester: async (id, s) => {
    try {
      const res = await api.patch<Semester>(`/semesters/${id}`, s);
      set((state) => ({ semesters: withActive(state.semesters, res).map((x) => (x.id === id ? res : x)) }));
      if (res.is_active) await get().setActiveSemester(res.id);
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteSemester: async (id) => {
    try {
      await api.delete(`/semesters/${id}`);
      set((state) => ({ semesters: state.semesters.filter((x) => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  login: async (username: string, password: string) => {
    set({ isLoading: true, error: null });
    try {
      const res = await api.post<{ access_token: string, user: any }>('/auth/login', { username, password });
      if (typeof window !== 'undefined') {
        localStorage.setItem('auth_token', res.access_token);
        localStorage.setItem('user', JSON.stringify(res.user));
      }
      set({ auth: { token: res.access_token, user: res.user }, isLoading: false });
      await get().init();
    } catch (err: any) {
      set({ error: err.message, isLoading: false });
      throw err;
    }
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user');
    }
    set({ auth: { token: null, user: null }, teachers: [], rooms: [], sections: [], courses: [], class_slots: [], course_section_teachers: [] });
  },

  setActiveSemester: async (id) => {
    set({ active_semester_id: id, isLoading: true });
    try {
      const semesterData = await loadSemesterData(id);
      // Only what is being viewed changes. Which semester is active (`is_active`)
      // is set in Semester Settings and must keep showing the saved value.
      set({ ...semesterData, isLoading: false });
    } catch (err: any) {
      set({ error: err.message, isLoading: false });
    }
  },

  addTeacher: async (t) => {
    try {
      const payload = {
        ...t,
        semester_id: get().active_semester_id || undefined,
        assigned_credit_hours: safeNum(t.assigned_credit_hours)
      };
      const res = await api.post<Teacher>('/teachers', payload);
      set((s) => ({ teachers: [...s.teachers, res] }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  updateTeacher: async (id, t) => {
    try {
      // Clean payload: only send fields that are allowed in CreateTeacherDto
      const payload = {
        short_name: t.short_name,
        name: t.name,
        designation: t.designation,
        department: t.department,
        status: t.status,
        email: t.email,
        phone: t.phone,
        assigned_credit_hours: t.assigned_credit_hours !== undefined ? safeNum(t.assigned_credit_hours) : undefined,
      };

      // Remove undefined fields so they aren't sent in PATCH
      Object.keys(payload).forEach(key => 
        (payload as any)[key] === undefined && delete (payload as any)[key]
      );

      const res = await api.patch<Teacher>(`/teachers/${id}`, payload);
      set((s) => ({ teachers: s.teachers.map((x) => (x.id === id ? res : x)) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteTeacher: async (id) => {
    try {
      await api.delete(`/teachers/${id}`);
      set((s) => ({ teachers: s.teachers.filter((x) => x.id !== id) }));
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  replaceTeachers: async (teachers: Teacher[]) => {
    try {
      const semester_id = get().active_semester_id || undefined;
      await api.post('/teachers', teachers.map((t) => ({ ...t, semester_id })));
      await get().init();
    } catch (err: any) { set({ error: err.message }); }
  },
  moveTeacherAssignments: async (fromId, toId) => {
    try {
      await api.post(`/teachers/${fromId}/move-assignments`, { toTeacherId: toId });
      await get().init();
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },

  addRoom: async (r) => {
    try {
      // Clean payload for backend
      const payload = {
        name: r.name,
        room_type: r.room_type,
        capacity: r.capacity !== undefined ? safeNum(r.capacity) : undefined,
        departmental_type: r.departmental_type,
        department_id: r.department_id,
        semester_id: get().active_semester_id || undefined,
      };

      // Remove undefined fields
      Object.keys(payload).forEach(key => 
        (payload as any)[key] === undefined && delete (payload as any)[key]
      );
      
      const res = await api.post<Room>('/rooms', payload);
      set((s) => ({ rooms: [...s.rooms, res] }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  updateRoom: async (id, r) => {
    try {
      // Clean payload for backend
      const payload = {
        name: r.name,
        room_type: r.room_type,
        capacity: r.capacity !== undefined ? safeNum(r.capacity) : undefined,
        departmental_type: r.departmental_type,
        department_id: r.department_id,
      };

      // Remove undefined fields
      Object.keys(payload).forEach(key => 
        (payload as any)[key] === undefined && delete (payload as any)[key]
      );

      const res = await api.patch<Room>(`/rooms/${id}`, payload);
      set((s) => ({ rooms: s.rooms.map((x) => (x.id === id ? res : x)) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteRoom: async (id) => {
    try {
      await api.delete(`/rooms/${id}`);
      set((s) => ({ rooms: s.rooms.filter((x) => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },
  replaceRooms: async (rooms: Room[]) => {
    try {
      const semester_id = get().active_semester_id || undefined;
      await api.post('/rooms', rooms.map((r) => ({ ...r, semester_id })));
      await get().init();
    } catch (err: any) { set({ error: err.message }); }
  },

  addDepartment: async (d) => {
    try {
      const res = await api.post<Department>('/departments', d);
      set((s) => ({ departments: [...s.departments, res].sort((a, b) => a.short_name.localeCompare(b.short_name)) }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  updateDepartment: async (id, d) => {
    try {
      // Clean payload for backend
      const payload = {
        short_name: d.short_name,
        full_name: d.full_name,
        faculty_name: d.faculty_name,
      };

      // Remove undefined fields
      Object.keys(payload).forEach(key => 
        (payload as any)[key] === undefined && delete (payload as any)[key]
      );

      const res = await api.patch<Department>(`/departments/${id}`, payload);
      set((s) => ({ departments: s.departments.map((x) => (x.id === id ? res : x)).sort((a, b) => a.short_name.localeCompare(b.short_name)) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteDepartment: async (id) => {
    try {
      await api.delete(`/departments/${id}`);
      set((s) => ({ departments: s.departments.filter((x) => x.id !== id) }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },

  addSection: async (sec) => {
    try {
      const res = await api.post<Section>('/sections', { ...sec, semester_id: get().active_semester_id || undefined });
      set((s) => ({ sections: [...s.sections, res] }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  updateSection: async (id, sec) => {
    try {
      // Clean payload for backend
      const payload = {
        level: sec.level !== undefined ? safeNum(sec.level) : undefined,
        term: sec.term,
        name: sec.name,
        total_students: sec.total_students !== undefined ? safeNum(sec.total_students) : undefined,
        departmental_type: sec.departmental_type,
        department_id: sec.department_id,
      };

      // Remove undefined fields
      Object.keys(payload).forEach(key => 
        (payload as any)[key] === undefined && delete (payload as any)[key]
      );

      const res = await api.patch<Section>(`/sections/${id}`, payload);
      set((s) => ({ sections: s.sections.map((x) => (x.id === id ? res : x)) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteSection: async (id) => {
    try {
      await api.delete(`/sections/${id}`);
      set((s) => ({ sections: s.sections.filter((x) => x.id !== id) }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  replaceSections: async (sections: Section[]) => {
    try {
      const semester_id = get().active_semester_id || undefined;
      await api.post('/sections', sections.map((x) => ({ ...x, semester_id })));
      await get().init();
    } catch (err: any) { set({ error: err.message }); }
  },

  addCourse: async (c) => {
    try {
      const payload = {
        ...c,
        credit: safeNum(c.credit),
        theory: safeNum(c.theory),
        sessional: safeNum(c.sessional),
        level: safeNum(c.level),
      };
      const res = await api.post<Course>('/courses', payload);
      set((s) => ({ courses: [...s.courses, res] }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  updateCourse: async (id, c) => {
    try {
      // Clean payload for backend
      const payload = {
        code: c.code,
        name: c.name,
        credit: c.credit !== undefined ? safeNum(c.credit) : undefined,
        course_type: c.course_type,
        departmental_type: c.departmental_type,
        department_id: c.department_id,
        level: c.level !== undefined ? safeNum(c.level) : undefined,
        term: c.term,
        theory: c.theory !== undefined ? safeNum(c.theory) : undefined,
        sessional: c.sessional !== undefined ? safeNum(c.sessional) : undefined,
      };

      // Remove undefined fields
      Object.keys(payload).forEach(key => 
        (payload as any)[key] === undefined && delete (payload as any)[key]
      );

      const res = await api.patch<Course>(`/courses/${id}`, payload);
      set((s) => ({ courses: s.courses.map((x) => (x.id === id ? res : x)) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteCourse: async (id) => {
    try {
      await api.delete(`/courses/${id}`);
      set((s) => ({ courses: s.courses.filter((x) => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  addPeriod: async (p) => {
    try {
      const res = await api.post<Period>('/periods', p);
      set((s) => ({ periods: [...s.periods, res] }));
    } catch (err: any) { set({ error: err.message }); }
  },
  updatePeriod: async (id, patch) => {
    try {
      const { id: _id, ...payload } = patch as any;
      const res = await api.patch<Period>(`/periods/${id}`, payload);
      // Re-fetch all slots as times might have changed
      const slots = await api.get<ClassSlot[]>(`/class-slots?semester_id=${get().active_semester_id}`);
      set((s) => ({
        periods: s.periods.map((p) => (p.id === id ? res : p)),
        class_slots: slots,
      }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deletePeriod: async (id) => {
    try {
      await api.delete(`/periods/${id}`);
      set((s) => ({ periods: s.periods.filter((x) => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  addDay: async (name) => {
    try {
      const res = await api.post<Day>('/days', { name });
      set((s) => ({ days: [...s.days, res] }));
    } catch (err: any) { set({ error: err.message }); }
  },
  deleteDay: async (id) => {
    try {
      await api.delete(`/days/${id}`);
      set((s) => ({ days: s.days.filter((d) => d.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  updateAppSettings: async (patch) => {
    try {
      const res = await api.patch<AppSettings>('/settings', patch);
      set({ app_settings: res });
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },

  setCourseSectionTeachers: async (course_id, section_id, teacher_ids, slot_teacher_ids, combined_section_ids) => {
    try {
      const res = await api.post<CourseSectionTeacher>('/assignments', {
        semester_id: get().active_semester_id,
        course_id,
        section_id,
        teacher_ids,
        slot_teacher_ids: slot_teacher_ids ?? null,
        combined_section_ids: combined_section_ids ?? null,
      });
      set((s) => {
        const idx = s.course_section_teachers.findIndex(x => x.id === res.id);
        if (idx === -1) return { course_section_teachers: [...s.course_section_teachers, res] };
        const next = [...s.course_section_teachers];
        next[idx] = res;
        return { course_section_teachers: next };
      });
    } catch (err: any) { set({ error: err.message }); }
  },

  upsertClassSlot: async (slot) => {
    try {
      const { id, ...rest } = slot;
      const payload = {
        ...rest,
        semester_id: slot.semester_id || get().active_semester_id
      };
      const res = slot.id 
        ? await api.patch<ClassSlot>(`/class-slots/${slot.id}`, payload)
        : await api.post<ClassSlot>('/class-slots', payload);
      
      set((s) => {
        const idx = s.class_slots.findIndex(x => x.id === res.id);
        if (idx === -1) return { class_slots: [...s.class_slots, res], ...unskipped(s, res) };
        const next = [...s.class_slots];
        next[idx] = res;
        return { class_slots: next };
      });
      return res.id;
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  swapClassSlots: async (slot_a_id, slot_b_id, force = false) => {
    const res = await api.post<{ slots: ClassSlot[] }>('/class-slots/swap', {
      slot_a_id,
      slot_b_id,
      force,
    });
    set((s) => {
      const next = [...s.class_slots];
      for (const updated of res.slots) {
        const idx = next.findIndex((x) => x.id === updated.id);
        if (idx === -1) next.push(updated);
        else next[idx] = updated;
      }
      return { class_slots: next };
    });
    return res.slots;
  },
  moveClassSlot: async (id, to, force = false) => {
    const { slot, assignment } = await api.post<{ slot: ClassSlot; assignment: CourseSectionTeacher | null }>(
      `/class-slots/${id}/move`,
      { ...to, force },
    );
    set((s) => withMovedSlots(s, [slot], assignment));
    return slot;
  },
  coupleClassSlots: async (anchor_id, partner_id, opts = {}) => {
    const { slots, assignment } = await api.post<{ slots: ClassSlot[]; assignment: CourseSectionTeacher | null }>(
      '/class-slots/couple',
      { anchor_id, partner_id, ...opts },
    );
    set((s) => withMovedSlots(s, slots, assignment));
  },
  deleteClassSlot: async (id) => {
    try {
      await api.delete(`/class-slots/${id}`);
      set((s) => ({ class_slots: s.class_slots.filter((x) => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },
  deleteClassSlotsForCourseSection: async (course_id, section_id) => {
    try {
      await api.delete(`/class-slots/course/${course_id}/section/${section_id}?semester_id=${get().active_semester_id}`);
      set((s) => ({
        class_slots: s.class_slots.filter(x => !(x.course_id === course_id && x.section_id === section_id))
      }));
    } catch (err: any) { set({ error: err.message }); }
  },
  batchReplaceClassSlots: async (course_id, section_id, slots, force = false) => {
    const semester_id = get().active_semester_id;
    const res = await api.post<ClassSlot[]>('/class-slots/batch-replace', {
      semester_id,
      course_id,
      section_id,
      slots,
      force,
    });
    set((s) => ({
      class_slots: [
        // Keep lab section slots; only replace non-lab-section slots for this course+section
        ...s.class_slots.filter((x) => !(x.course_id === course_id && x.section_id === section_id && !x.lab_section_id)),
        ...res,
      ],
      ...(res.length ? unskipped(s, res[0]) : {}),
    }));
  },

  saveLabSections: async (course_id, sections) => {
    const semester_id = get().active_semester_id;
    const res = await api.post<CourseLabSection[]>('/lab-sections/batch', {
      semester_id,
      course_id,
      lab_sections: sections,
    });
    set((s) => ({
      course_lab_sections: [
        ...s.course_lab_sections.filter((g) => !(g.course_id === course_id && g.semester_id === semester_id)),
        ...res,
      ],
    }));
    return res;
  },

  deleteLabSection: async (id) => {
    await api.delete(`/lab-sections/${id}`);
    set((s) => ({
      course_lab_sections: s.course_lab_sections.filter((g) => g.id !== id),
      class_slots: s.class_slots.filter((x) => x.lab_section_id !== id),
    }));
  },

  batchReplaceLabSectionSlots: async (lab_section_id, slots) => {
    const res = await api.post<ClassSlot[]>(`/lab-sections/${lab_section_id}/slots/batch-replace`, { slots });
    set((s) => ({
      class_slots: [
        ...s.class_slots.filter((x) => x.lab_section_id !== lab_section_id),
        ...res,
      ],
      ...(res.length ? unskipped(s, res[0]) : {}),
    }));
  },

  updateLabSection: async (id, patch) => {
    const res = await api.patch<CourseLabSection>(`/lab-sections/${id}`, patch);
    set((s) => ({
      course_lab_sections: s.course_lab_sections.map((g) => (g.id === id ? res : g)),
    }));
  },

  setClassSkipped: async (course_id, section_id, skipped) => {
    const res = await api.put<CourseSectionTeacher>('/assignments/skip', {
      semester_id: get().active_semester_id,
      course_id,
      section_id,
      skipped,
    });
    set((s) => ({
      course_section_teachers: s.course_section_teachers.some((x) => x.id === res.id)
        ? s.course_section_teachers.map((x) => (x.id === res.id ? { ...x, skipped: res.skipped } : x))
        : [...s.course_section_teachers, res],
    }));
  },

  resetToSeed: async () => {
    set({ isLoading: true });
    try {
      await api.post('/bulk/reset', {});
      await get().init();
    } catch (err: any) { set({ error: err.message, isLoading: false }); }
  },

  startRoutineGeneration: async (resolveConflicts = true) => {
    try {
      await api.post('/routine-generator/start', {
        semester_id: get().active_semester_id,
        resolve_conflicts: resolveConflicts,
      });
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  cleanRoutine: async (confirmation, includeLocked) => {
    const semester_id = get().active_semester_id;
    const res = await api.post<{ removed: number; kept: number }>('/routine-generator/clean', {
      semester_id,
      confirmation,
      include_locked: includeLocked,
    });
    const slots = await api.get<ClassSlot[]>(`/class-slots?semester_id=${semester_id}`);
    if (get().active_semester_id === semester_id) set({ class_slots: slots });
    return res;
  },
  pauseRoutineGeneration: async () => {
    try {
      await api.post('/routine-generator/pause', {});
    } catch (err: any) { set({ error: err.message }); }
  },
  resumeRoutineGeneration: async () => {
    try {
      await api.post('/routine-generator/resume', {});
    } catch (err: any) { set({ error: err.message }); }
  },
  stopRoutineGeneration: async () => {
    try {
      await api.post('/routine-generator/stop', {});
    } catch (err: any) { set({ error: err.message }); }
  },
  getRoutineGenerationStatus: async () => {
    try {
      return await api.get('/routine-generator/status');
    } catch (err: any) { 
      set({ error: err.message });
      return null;
    }
  },

  addTeacherUnavailability: async (u) => {
    try {
      const res = await api.post<TeacherUnavailability>('/teacher-unavailability', u);
      set((s) => ({ teacher_unavailability: [...s.teacher_unavailability, res] }));
    } catch (err: any) { set({ error: err.message }); }
  },
  updateTeacherUnavailability: async (id, u) => {
    try {
      const { id: _id, ...payload } = u as any;
      const res = await api.patch<TeacherUnavailability>(`/teacher-unavailability/${id}`, payload);
      set((s) => ({ teacher_unavailability: s.teacher_unavailability.map(x => x.id === id ? res : x) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteTeacherUnavailability: async (id) => {
    try {
      await api.delete(`/teacher-unavailability/${id}`);
      set((s) => ({ teacher_unavailability: s.teacher_unavailability.filter(x => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  addRoomUnavailability: async (u) => {
    try {
      const res = await api.post<RoomUnavailability>('/room-unavailability', u);
      set((s) => ({ room_unavailability: [...s.room_unavailability, res] }));
    } catch (err: any) { set({ error: err.message }); }
  },
  updateRoomUnavailability: async (id, u) => {
    try {
      const { id: _id, ...payload } = u as any;
      const res = await api.patch<RoomUnavailability>(`/room-unavailability/${id}`, payload);
      set((s) => ({ room_unavailability: s.room_unavailability.map(x => x.id === id ? res : x) }));
      return res;
    } catch (err: any) { 
      set({ error: err.message });
      throw err;
    }
  },
  deleteRoomUnavailability: async (id) => {
    try {
      await api.delete(`/room-unavailability/${id}`);
      set((s) => ({ room_unavailability: s.room_unavailability.filter(x => x.id !== id) }));
    } catch (err: any) { set({ error: err.message }); }
  },

  addPriorityClasses: async (p, section_ids) => {
    try {
      const res = await api.post<PriorityClass[]>('/priority-classes/batch', { ...p, section_ids });
      set((s) => ({ priority_classes: [...s.priority_classes, ...res] }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  updatePriorityClass: async (id, p) => {
    try {
      const res = await api.patch<PriorityClass>(`/priority-classes/${id}`, p);
      set((s) => ({ priority_classes: s.priority_classes.map(x => x.id === id ? res : x) }));
      return res;
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
  saveCourseRooms: async (p) => {
    const semester_id = get().active_semester_id;
    const res = await api.put<PriorityClass[]>('/priority-classes/room-mappings', { ...p, semester_id });
    set((s) => ({
      priority_classes: [
        ...s.priority_classes.filter((x) => !(x.semester_id === semester_id && x.kind === 'ROOM')),
        ...res,
      ],
    }));
  },
  deletePriorityClass: async (id) => {
    try {
      await api.delete(`/priority-classes/${id}`);
      set((s) => ({ priority_classes: s.priority_classes.filter(x => x.id !== id) }));
    } catch (err: any) {
      set({ error: err.message });
      throw err;
    }
  },
}));

/** Get class_slots for the active semester */
export function activeClassSlots(s: AppData): ClassSlot[] {
  return s.class_slots.filter((x) => x.semester_id === s.active_semester_id);
}
/** Get course_section_teachers for the active semester */
export function activeCST(s: AppData): CourseSectionTeacher[] {
  return s.course_section_teachers.filter((x) => x.semester_id === s.active_semester_id);
}
