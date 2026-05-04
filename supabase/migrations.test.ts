import { readdir, readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const initialMigrationPath = new URL("./migrations/20260503_0001_init.sql", import.meta.url);
const adminManagementRpcsMigrationPath = new URL(
  "./migrations/20260504_0002_admin_management_rpcs.sql",
  import.meta.url,
);
const documentPersistenceRpcsMigrationPath = new URL(
  "./migrations/20260505_0003_document_persistence_rpcs.sql",
  import.meta.url,
);

describe("supabase migrations", () => {
  it("keeps Supabase migration version prefixes unique", async () => {
    const migrationFiles = await readdir(new URL("./migrations/", import.meta.url));
    const versions = migrationFiles
      .filter((fileName) => fileName.endsWith(".sql"))
      .map((fileName) => fileName.split("_", 1)[0]);

    expect(new Set(versions).size).toBe(versions.length);
  });

  it("ships admin management RPCs in an incremental migration only", async () => {
    const [initialMigrationSql, adminManagementRpcsSql] = await Promise.all([
      readFile(initialMigrationPath, "utf8"),
      readFile(adminManagementRpcsMigrationPath, "utf8"),
    ]);

    expect(adminManagementRpcsSql).toContain("admin_update_user_assignment");
    expect(adminManagementRpcsSql).toContain("admin_replace_role_permissions");
    expect(initialMigrationSql).not.toContain("admin_update_user_assignment");
    expect(initialMigrationSql).not.toContain("admin_replace_role_permissions");
  });

  it("keeps admin management RPC invariants in SQL", async () => {
    const adminManagementRpcsSql = await readFile(adminManagementRpcsMigrationPath, "utf8");

    expect(adminManagementRpcsSql).toContain("if not public.current_user_is_admin() then");
    expect(adminManagementRpcsSql).toContain("department_id is not null");
    expect(adminManagementRpcsSql).toContain("array_agg(distinct permission_id)");
    expect(adminManagementRpcsSql).toContain("where not exists (select 1 from public.permissions");
  });

  it("ships transactional document draft submit and withdraw RPCs", async () => {
    const documentPersistenceRpcsSql = await readFile(documentPersistenceRpcsMigrationPath, "utf8");

    expect(documentPersistenceRpcsSql).toContain("save_document_draft");
    expect(documentPersistenceRpcsSql).toContain("submit_document_draft");
    expect(documentPersistenceRpcsSql).toContain("withdraw_submitted_document");
    expect(documentPersistenceRpcsSql).toContain("actor_profile_id is distinct from public.current_profile_id()");
    expect(documentPersistenceRpcsSql).toContain("status in ('draft', 'withdrawn')");
    expect(documentPersistenceRpcsSql).toContain("task_status = 'pending'");
    expect(documentPersistenceRpcsSql).toContain("task_status = 'withdrawn'");
    expect(documentPersistenceRpcsSql).toContain("drop constraint if exists documents_urgency_check");
    expect(documentPersistenceRpcsSql).toContain("'critical'");
  });

  it("keeps document persistence RPC input names distinct from returned columns", async () => {
    const documentPersistenceRpcsSql = await readFile(documentPersistenceRpcsMigrationPath, "utf8");

    expect(documentPersistenceRpcsSql).toContain("target_document_id uuid");
    expect(documentPersistenceRpcsSql).toContain("returns table(saved_document_id uuid)");
    expect(documentPersistenceRpcsSql).not.toMatch(/\(\s*actor_profile_id uuid,\s*document_id uuid/);
    expect(documentPersistenceRpcsSql).not.toContain("returns table(document_id uuid)");
  });

  it("clears stale approval authorization when withdrawn documents are saved as drafts", async () => {
    const documentPersistenceRpcsSql = await readFile(documentPersistenceRpcsMigrationPath, "utf8");

    expect(documentPersistenceRpcsSql).toContain("current_task_id = null");
    expect(documentPersistenceRpcsSql).toMatch(/update public\.approval_tasks[\s\S]*task_status = 'withdrawn'[\s\S]*where approval_tasks\.document_id = save_document_draft\.target_document_id[\s\S]*and task_status = 'pending'/);
  });

  it("does not let stale approvers read draft or withdrawn documents through the RLS helper", async () => {
    const documentPersistenceRpcsSql = await readFile(documentPersistenceRpcsMigrationPath, "utf8");

    expect(documentPersistenceRpcsSql).toContain("create or replace function public.current_user_can_access_document(document_id uuid)");
    expect(documentPersistenceRpcsSql).toContain("d.status not in ('draft', 'withdrawn')");
    expect(documentPersistenceRpcsSql).toContain("and t.id = d.current_task_id");
    expect(documentPersistenceRpcsSql).toContain("and t.task_status in ('pending', 'approved', 'rejected')");
  });
});
