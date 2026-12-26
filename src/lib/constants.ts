/** Short name of the home/owning department (BAUST CSE).
 *  Used wherever "Departmental" defaults to this department, or where it must be
 *  excluded from a "Non-Departmental" picker (other departments only). */
export const HOME_DEPT_SHORT_NAME = "CSE";

/** Auto routine generation must not place theory classes after this period number. */
export const THEORY_AUTO_GENERATION_MAX_PERIOD_NUMBER = 6;

/** Minimum number of weeks between consecutive class tests of the same course.
 *  Keep in sync with `CT_MIN_WEEK_GAP` in shared/constants.ts and the backend copy
 *  in ct-schedule.service.ts. */
export const CT_MIN_WEEK_GAP = 3;

/** Minimum number of weeks between consecutive class tests of the same course
 *  after the CT reschedule re-places them into weeks 11–14. Keep in sync with
 *  `CT_RESCHEDULE_WEEK_GAP` in shared/constants.ts and the backend copy in
 *  ct-reschedule.service.ts. */
export const CT_RESCHEDULE_WEEK_GAP = 2;

/** Weekday a level-term's overflow ("Extra") class test uses. Keep in sync with
 *  `CT_RESCHEDULE_EXTRA_DAY` in shared/constants.ts and the backend copy in
 *  ct-reschedule.service.ts. */
export const CT_RESCHEDULE_EXTRA_DAY = "THU";

/** Password required to unlock an already-generated CT schedule for regeneration.
 *  A workflow guard against accidental regeneration, not a security control —
 *  it is checked in the browser and is visible to anyone reading the bundle. */
export const CT_UNLOCK_PASSWORD = "BAUST_FAMILY";

/** A section or teacher with more class hours than this in one day is flagged in
 *  Routine Insights. One theory period counts as one hour, a sessional as three. */
export const MAX_CLASS_HOURS_PER_DAY = 6;

/** While true, Generate Routine and Clean Routine are turned off for the active
 *  semester, so its routine cannot be replaced or removed. Keep in sync with the
 *  copy in the backend's routine-generator.service.ts. */
export const ACTIVE_ROUTINE_PROTECTED: boolean = true;

/** Sentence the user has to type before the routine is cleaned. Keep in sync with
 *  the copy in the backend's routine-generator.service.ts. */
export const CLEAN_ROUTINE_CONFIRMATION = "I confirm that I want to clean routine";
