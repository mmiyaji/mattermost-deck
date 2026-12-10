/** Format the offset at one instant; a zone can have different offsets over the year. */
export function formatTimeZoneOptionLabel(timeZone: string, instant: Date): string {
  const name = timeZone.replace(/_/g, " ");
  try {
    const offset = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(instant).find(part => part.type === "timeZoneName")?.value;
    if (offset === "GMT") return "(UTC+00:00) " + name;
    if (offset && /^GMT[+-]\d{2}:\d{2}$/.test(offset)) return "(UTC" + offset.slice(3) + ") " + name;
  } catch {
    // Keep the zone selectable if this browser has no offset data for it.
  }
  return name;
}
