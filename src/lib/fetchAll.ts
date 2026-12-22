// Supabase returns at most 1,000 rows per request and says nothing when it
// cuts the rest. The 2026 picks table passed that in Week 9 and every later
// pick vanished from the page, so any table that grows all season reads here.
const PAGE = 1000;

interface Page {
  data: unknown;
  error: { message: string } | null;
}

/** Read every row. `page` must apply a stable order (by id) and `.range(from, to)`. */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<Page>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) return { data: all, error };
    const rows = (data as T[] | null) ?? [];
    all.push(...rows);
    if (rows.length < PAGE) return { data: all, error: null };
  }
}
