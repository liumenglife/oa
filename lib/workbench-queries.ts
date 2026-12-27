export type WorkbenchSummary = {
  todo: number;
  done: number;
  mine: number;
  drafts: number;
};

type CountQuery = {
  select: (columns: string, options?: { count?: "exact"; head?: boolean }) => CountQuery;
  eq: (column: string, value: string) => CountQuery;
  in: (column: string, values: string[]) => CountQuery;
} & PromiseLike<{ count: number | null; error: unknown }>;

export type WorkbenchQueryClient = {
  from: (table: string) => unknown;
};

function query(value: unknown) {
  return value as CountQuery;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "工作台统计查询失败";
}

async function countRows(request: CountQuery) {
  const { count, error } = await request;
  if (error) {
    throw new Error(errorMessage(error));
  }

  return count ?? 0;
}

export async function getCurrentUserWorkbenchSummary(
  client: WorkbenchQueryClient,
  profileId: string,
): Promise<WorkbenchSummary> {
  if (!profileId) {
    return { todo: 0, done: 0, mine: 0, drafts: 0 };
  }

  const [todo, done, mine, drafts] = await Promise.all([
    countRows(query(client.from("approval_tasks")).select("id", { count: "exact", head: true }).eq("assignee_id", profileId).eq("task_status", "pending")),
    countRows(query(client.from("approval_tasks")).select("id", { count: "exact", head: true }).eq("assignee_id", profileId).in("task_status", ["approved", "rejected", "returned", "transferred"])),
    countRows(query(client.from("documents")).select("id", { count: "exact", head: true }).eq("creator_id", profileId)),
    countRows(query(client.from("documents")).select("id", { count: "exact", head: true }).eq("creator_id", profileId).in("status", ["draft", "withdrawn"])),
  ]);

  return { todo, done, mine, drafts };
}
