export const SEARCH_TIMEZONE = "Europe/Paris";
export const SEARCH_HOURS = [8, 12, 16, 20] as const;
export const SEARCH_CRON = "0 8,12,16,20 * * *";

function parisParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SEARCH_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (name: string) =>
    parts.find((item) => item.type === name)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    hour: Number(part("hour")),
    minute: Number(part("minute")),
  };
}

/** Only calls within a configured slot hour claim that slot; retries share the same key. */
export function scheduledSlot(date: Date): string | null {
  const paris = parisParts(date);
  if (!SEARCH_HOURS.some((hour) => hour === paris.hour)) return null;
  return `${paris.date}T${String(paris.hour).padStart(2, "0")}:00[${SEARCH_TIMEZONE}]`;
}

export function nextSearchAt(now: Date = new Date()): Date {
  // Increment UTC minutes so DST changes are handled without hand-coded offsets.
  const candidate = new Date(now);
  candidate.setUTCSeconds(0, 0);
  candidate.setUTCMinutes(candidate.getUTCMinutes() + 1);
  for (let i = 0; i <= 24 * 60; i++) {
    const paris = parisParts(candidate);
    if (paris.minute === 0 && SEARCH_HOURS.some((hour) => hour === paris.hour))
      return candidate;
    candidate.setUTCMinutes(candidate.getUTCMinutes() + 1);
  }
  throw new Error("Could not calculate the next scheduled search.");
}
