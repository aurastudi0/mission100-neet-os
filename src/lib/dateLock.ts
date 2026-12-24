export function getTodayIST(): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date()); // YYYY-MM-DD
}

export function isDatePastIST(dateISO: string): boolean {
  return dateISO < getTodayIST();
}

export function isDateFutureIST(dateISO: string): boolean {
  return dateISO > getTodayIST();
}

/**
 * STRICT TODAY-ONLY DISCIPLINE RULE:
 * Only today's IST date is editable. Both past AND future dates are locked.
 */
export function isDateEditableIST(dateISO: string): boolean {
  return dateISO === getTodayIST();
}

export function isDateClosedIST(dateISO: string): boolean {
  return dateISO !== getTodayIST();
}

export function getDateLockReasonIST(dateISO: string): "past" | "future" | null {
  const today = getTodayIST();
  if (dateISO < today) return "past";
  if (dateISO > today) return "future";
  return null;
}

export function getCurrentISTMinutes(): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}
