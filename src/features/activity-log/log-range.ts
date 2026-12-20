/** A picked calendar day as exact instants in the user's own time zone. */
export const dayStart = (day: string) => new Date(`${day}T00:00:00`).toISOString();
export const dayEnd = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

export const versionLabel = (v: number) => (v === 0 ? "Before v1" : `v${v}`);
