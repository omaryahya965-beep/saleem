// One meaning of «overdue» for the review queue, the home's lists and counters and the advertisement's header. The
// server counts with the same rule (public.review_overdue, 20261225100000): change both together.
export interface OverdueRow {
  review_status: string;
  deadline_at: string | null;
  submitted_at: string | null;
}
/** The organisation's review period (org_settings); the defaults are the table's. */
export interface ReviewSla {
  review_sla_business_days?: number | null;
  weekend_days?: number[] | null;
}

const OPEN = new Set(["pending_review", "in_review", "escalated"]);
const CLOSED = new Set(["approved", "rejected", "archived", "withdrawn"]);

const DAY = 86_400_000;
/** The date in Riyadh (UTC+3 all year), as a day number: the count does not depend on the reader's computer. */
const riyadhDay = (d: Date) => Math.floor((d.getTime() + 3 * 3_600_000) / DAY);

/** Working days (Sun–Thu by default) after `from` up to and including `to`. */
export function businessDaysBetween(from: Date, to: Date, weekend: number[] = [5, 6]): number {
  let n = 0;
  for (let d = riyadhDay(from) + 1, end = riyadhDay(to); d <= end; d++)
    if (!weekend.includes(new Date(d * DAY).getUTCDay())) n++;
  return n;
}

export const deadlinePassed = (p: Pick<OverdueRow, "deadline_at">, now = new Date()): boolean =>
  Boolean(p.deadline_at && new Date(p.deadline_at) < now);

/** An open review whose deadline has passed, or that has waited longer than the organisation's review period. */
export function isOverdue(
  p: OverdueRow,
  sla: ReviewSla | null | undefined,
  now = new Date(),
): boolean {
  if (!OPEN.has(p.review_status)) return false;
  if (deadlinePassed(p, now)) return true;
  return Boolean(
    p.submitted_at &&
    businessDaysBetween(new Date(p.submitted_at), now, sla?.weekend_days ?? undefined) >
      (sla?.review_sla_business_days ?? 3),
  );
}

/** The advertisement's own page also warns its maker: a deadline that passed before the ad was sent or resent. */
export const adOverdue = (
  p: OverdueRow,
  sla: ReviewSla | null | undefined,
  now = new Date(),
): boolean => isOverdue(p, sla, now) || (!CLOSED.has(p.review_status) && deadlinePassed(p, now));
