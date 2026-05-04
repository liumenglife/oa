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
const approvalWorkflowRpcsMigrationPath = new URL(
  "./migrations/20260506_0004_approval_workflow_rpcs.sql",
  import.meta.url,
);
const documentTemplateKeyFixMigrationPath = new URL(
  "./migrations/20260507_0005_document_template_key_fix.sql",
  import.meta.url,
);
const documentTemplateKeyDataFixMigrationPath = new URL(
  "./migrations/20260508_0006_document_template_key_data_fix.sql",
  import.meta.url,
);
const approvalTaskTriggerFixMigrationPath = new URL(
  "./migrations/20260509_0007_approval_task_trigger_fix.sql",
  import.meta.url,
);

function extractPreventAssigneeTaskIdentityChanges(sql: string) {
  const functionStart = sql.indexOf("create or replace function public.prevent_assignee_task_identity_changes");

  expect(functionStart).toBeGreaterThan(-1);

  const triggerStart = sql.indexOf("create trigger prevent_assignee_task_identity_changes", functionStart);

  return sql.slice(functionStart, triggerStart > -1 ? triggerStart : sql.length);
}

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
    const saveDraftSignature = documentPersistenceRpcsSql.slice(
      documentPersistenceRpcsSql.indexOf("create or replace function public.save_document_draft"),
      documentPersistenceRpcsSql.indexOf(")\nreturns table(saved_document_id uuid)"),
    );

    expect(documentPersistenceRpcsSql).toContain("target_document_id uuid");
    expect(documentPersistenceRpcsSql).toContain("template_key text");
    expect(documentPersistenceRpcsSql).toContain("returns table(saved_document_id uuid)");
    expect(documentPersistenceRpcsSql).not.toMatch(/\(\s*actor_profile_id uuid,\s*document_id uuid/);
    expect(saveDraftSignature).not.toContain("template_id uuid");
    expect(documentPersistenceRpcsSql).not.toContain("returns table(document_id uuid)");
  });

  it("looks up save_document_draft templates by business key instead of id text", async () => {
    const [documentPersistenceRpcsSql, documentTemplateKeyFixSql] = await Promise.all([
      readFile(documentPersistenceRpcsMigrationPath, "utf8"),
      readFile(documentTemplateKeyFixMigrationPath, "utf8"),
    ]);

    for (const sql of [documentPersistenceRpcsSql, documentTemplateKeyFixSql]) {
      const saveDraftSql = sql.slice(
        sql.indexOf("create or replace function public.save_document_draft"),
        sql.indexOf("create or replace function public.submit_document_draft") > -1
          ? sql.indexOf("create or replace function public.submit_document_draft")
          : sql.length,
      );

      expect(saveDraftSql).toContain("from public.document_templates");
      expect(saveDraftSql).toContain("where key = save_document_draft.template_key");
      expect(saveDraftSql).not.toMatch(/where\s+id::text\s*=\s*save_document_draft\.template_key/);
      expect(saveDraftSql).not.toMatch(/where\s+id\s*=\s*save_document_draft\.template_key/);
    }
  });

  it("ships document template business key fix as an incremental migration", async () => {
    const documentTemplateKeyFixSql = await readFile(documentTemplateKeyFixMigrationPath, "utf8");

    expect(documentTemplateKeyFixSql).toContain("create or replace function public.save_document_draft");
    expect(documentTemplateKeyFixSql).toContain("template_key text");
    expect(documentTemplateKeyFixSql).toContain("where key = save_document_draft.template_key");
    expect(documentTemplateKeyFixSql).not.toContain("id::text = save_document_draft.template_key");
  });

  it("ships document template key data fix as an incremental migration", async () => {
    const documentTemplateKeyDataFixSql = await readFile(documentTemplateKeyDataFixMigrationPath, "utf8");

    expect(documentTemplateKeyDataFixSql).toContain("update public.document_templates");
    expect(documentTemplateKeyDataFixSql).toContain("key = 'general_document'");
    expect(documentTemplateKeyDataFixSql).toContain("where key = 'general_oa_document'");
    expect(documentTemplateKeyDataFixSql).toContain("not exists");
  });

  it("upserts the default general_document template when data is missing", async () => {
    const documentTemplateKeyDataFixSql = await readFile(documentTemplateKeyDataFixMigrationPath, "utf8");

    expect(documentTemplateKeyDataFixSql).toContain("insert into public.document_templates");
    expect(documentTemplateKeyDataFixSql).toContain("'general_document'");
    expect(documentTemplateKeyDataFixSql).toContain("'通用 OA 公文'");
    expect(documentTemplateKeyDataFixSql).toContain("fields");
    expect(documentTemplateKeyDataFixSql).toContain("approval_steps");
    expect(documentTemplateKeyDataFixSql).toContain("on conflict (key) do update");
    expect(documentTemplateKeyDataFixSql).toContain("is_active = true");
  });

  it("clears stale approval authorization when withdrawn documents are saved as drafts", async () => {
    const documentPersistenceRpcsSql = await readFile(documentPersistenceRpcsMigrationPath, "utf8");

    expect(documentPersistenceRpcsSql).toContain("current_task_id = null");
    expect(documentPersistenceRpcsSql).toMatch(/update public\.approval_tasks[\s\S]*task_status = 'withdrawn'[\s\S]*where approval_tasks\.document_id = save_document_draft\.target_document_id[\s\S]*and task_status = 'pending'/);
  });

  it("does not let stale approvers read draft or withdrawn documents through the RLS helper", async () => {
    const approvalWorkflowRpcsSql = await readFile(approvalWorkflowRpcsMigrationPath, "utf8");

    expect(approvalWorkflowRpcsSql).toContain("create or replace function public.current_user_can_access_document(document_id uuid)");
    expect(approvalWorkflowRpcsSql).toContain("d.status not in ('draft', 'withdrawn')");
    expect(approvalWorkflowRpcsSql).toContain("and t.id = d.current_task_id");
    expect(approvalWorkflowRpcsSql).toContain("and t.task_status = 'pending'");
  });

  it("lets users read non-draft documents they have already handled without exposing draft or withdrawn documents", async () => {
    const approvalWorkflowRpcsSql = await readFile(approvalWorkflowRpcsMigrationPath, "utf8");
    const helperSql = approvalWorkflowRpcsSql.slice(
      approvalWorkflowRpcsSql.indexOf("create or replace function public.current_user_can_access_document"),
      approvalWorkflowRpcsSql.indexOf("create or replace function public.approve_document_task"),
    );

    expect(helperSql).toMatch(/d\.status not in \('draft', 'withdrawn'\)[\s\S]*t\.assignee_id = public\.current_profile_id\(\)[\s\S]*t\.task_status in \('approved', 'rejected'\)/);
    expect(helperSql).not.toMatch(/t\.id = d\.current_task_id[\s\S]{0,120}t\.task_status in \('approved', 'rejected'\)/);
  });

  it("checks for an admin final approver before completing a department approval task", async () => {
    const approvalWorkflowRpcsSql = await readFile(approvalWorkflowRpcsMigrationPath, "utf8");
    const finalApproverLookupIndex = approvalWorkflowRpcsSql.indexOf("select p.id into final_assignee_id");
    const taskCompletionIndex = approvalWorkflowRpcsSql.indexOf("set task_status = 'approved'");

    expect(finalApproverLookupIndex).toBeGreaterThan(-1);
    expect(taskCompletionIndex).toBeGreaterThan(-1);
    expect(finalApproverLookupIndex).toBeLessThan(taskCompletionIndex);
  });

  it("ships Task 10 approval workflow RPCs in a new incremental migration", async () => {
    const approvalWorkflowRpcsSql = await readFile(approvalWorkflowRpcsMigrationPath, "utf8");

    expect(approvalWorkflowRpcsSql).toContain("create or replace function public.current_user_can_access_document");
    expect(approvalWorkflowRpcsSql).toContain("approve_document_task");
    expect(approvalWorkflowRpcsSql).toContain("reject_document_task");
    expect(approvalWorkflowRpcsSql).toContain("t.assignee_id = actor_profile_id");
    expect(approvalWorkflowRpcsSql).toContain("t.task_status = 'pending'");
    expect(approvalWorkflowRpcsSql).toContain("task_record.document_status <> 'in_department_review'");
    expect(approvalWorkflowRpcsSql).toContain("step_key = 'final_review'");
    expect(approvalWorkflowRpcsSql).toContain("status = 'in_final_review'");
    expect(approvalWorkflowRpcsSql).toContain("status = 'approved'");
    expect(approvalWorkflowRpcsSql).toContain("status = 'draft'");
    expect(approvalWorkflowRpcsSql).toContain("current_task_id = null");
    expect(approvalWorkflowRpcsSql).toContain("未配置行政或管理员终审人");
  });

  it("ships the approval task trigger fix as a new incremental migration", async () => {
    const approvalTaskTriggerFixSql = await readFile(approvalTaskTriggerFixMigrationPath, "utf8");

    expect(approvalTaskTriggerFixSql).toContain(
      "create or replace function public.prevent_assignee_task_identity_changes",
    );
  });

  it("allows assignees to update approval task timestamps without changing identity fields", async () => {
    const [initialMigrationSql, approvalTaskTriggerFixSql] = await Promise.all([
      readFile(initialMigrationPath, "utf8"),
      readFile(approvalTaskTriggerFixMigrationPath, "utf8"),
    ]);

    for (const sql of [initialMigrationSql, approvalTaskTriggerFixSql]) {
      const triggerFunctionSql = extractPreventAssigneeTaskIdentityChanges(sql);

      expect(triggerFunctionSql).not.toContain("new.updated_at is distinct from old.updated_at");
      expect(triggerFunctionSql).toContain("new.id is distinct from old.id");
      expect(triggerFunctionSql).toContain("new.document_id is distinct from old.document_id");
      expect(triggerFunctionSql).toContain("new.assignee_id is distinct from old.assignee_id");
      expect(triggerFunctionSql).toContain("new.step_key is distinct from old.step_key");
      expect(triggerFunctionSql).toContain("new.created_at is distinct from old.created_at");
    }
  });
});
