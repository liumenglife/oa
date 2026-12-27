import { describe, expect, it } from "vitest";
import { getCurrentUserWorkbenchSummary } from "./workbench-queries";

function countClient(counts: Record<string, number>) {
  const calls: { table: string; filters: [string, unknown][]; inFilters: [string, unknown[]][] }[] = [];

  return {
    calls,
    from(table: string) {
      const call = { table, filters: [] as [string, unknown][], inFilters: [] as [string, unknown[]][] };
      calls.push(call);
      const query = {
        select() {
          return query;
        },
        eq(column: string, value: unknown) {
          call.filters.push([column, value]);
          return query;
        },
        in(column: string, values: unknown[]) {
          call.inFilters.push([column, values]);
          return query;
        },
        then(resolve: (value: { count: number | null; error: null }) => void) {
          const key = [
            call.table,
            ...call.filters.map(([column, value]) => `${column}:${value}`),
            ...call.inFilters.map(([column, values]) => `${column}:${values.join("|")}`),
          ].join("|");
          resolve({ count: counts[key] ?? 0, error: null });
        },
      };

      return query;
    },
  };
}

describe("getCurrentUserWorkbenchSummary", () => {
  it("counts current user's real todo, done, mine, and draft records from Supabase", async () => {
    const client = countClient({
      "approval_tasks|assignee_id:user-1|task_status:pending": 3,
      "approval_tasks|assignee_id:user-1|task_status:approved|rejected|returned|transferred": 5,
      "documents|creator_id:user-1": 8,
      "documents|creator_id:user-1|status:draft|withdrawn": 2,
    });

    await expect(getCurrentUserWorkbenchSummary(client, "user-1")).resolves.toEqual({
      todo: 3,
      done: 5,
      mine: 8,
      drafts: 2,
    });

    expect(client.calls.map((call) => call.table)).toEqual(["approval_tasks", "approval_tasks", "documents", "documents"]);
  });
});
