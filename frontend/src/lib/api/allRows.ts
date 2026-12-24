// PostgREST answers with at most 1,000 rows. Counters and exports made from one answer were therefore silently too low
// for a large organisation: this reads every page. One request, as before, up to 1,000 rows.
import { ApiError } from "./errors";

type PageError = { message: string; code?: string };
const PAGE = 1000;
const TOGETHER = 4;

export async function allRows<T extends { id: string | number }>(
  /**
   * Rows `from`–`to` (inclusive), ordered by something that does not change while the pages are read (the id, or an
   * append-only date and the id): a row that moved to an earlier page would be missed.
   */
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PageError | null }>,
): Promise<T[]> {
  // By id: a row added meanwhile pushes others onto the next page, where they arrive again.
  const rows = new Map<string | number, T>();
  for (let start = 0, n = 1; ; start += n * PAGE, n = TOGETHER) {
    const pages = await Promise.all(
      Array.from({ length: n }, (_, i) => page(start + i * PAGE, start + (i + 1) * PAGE - 1)),
    );
    let full = true;
    for (const { data, error } of pages) {
      if (error) throw Object.assign(ApiError.from(error), { sqlCode: error.code });
      for (const row of data ?? []) rows.set(row.id, row);
      if ((data ?? []).length < PAGE) full = false;
    }
    if (!full) return [...rows.values()];
  }
}
