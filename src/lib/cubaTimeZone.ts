export const CUBA_TIME_ZONE = "America/Havana";

// Cuba suspended the 2026 autumn clock rollback and stays at UTC-4 until
// 2027-11-07. Some browser/Node tzdata releases still apply the old UTC-5 rule.
const EXTENDED_DST_START_UTC = Date.UTC(2026, 10, 1, 4, 0, 0);
const EXTENDED_DST_END_UTC = Date.UTC(2027, 10, 7, 5, 0, 0);
const EXTENDED_DST_START_DATE = "2026-11-01";
const EXTENDED_DST_END_DATE = "2027-11-07";

/** Selects a fixed UTC-4 zone during Cuba's exceptional 2026-27 DST extension. */
export function getCubaTimeZone(date: Date = new Date()): string {
  const instant = date.getTime();
  return instant >= EXTENDED_DST_START_UTC && instant < EXTENDED_DST_END_UTC
    ? "Etc/GMT+4"
    : CUBA_TIME_ZONE;
}

export function getCubaTimeZoneForLocalDate(dateISO: string, time = "00:00"): string {
  if (dateISO >= EXTENDED_DST_START_DATE && dateISO < EXTENDED_DST_END_DATE) {
    return "Etc/GMT+4";
  }
  if (dateISO === EXTENDED_DST_END_DATE && time < "01:00") {
    return "Etc/GMT+4";
  }
  return CUBA_TIME_ZONE;
}
