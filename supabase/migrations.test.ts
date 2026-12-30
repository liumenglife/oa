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
const attachmentStorageMigrationPath = new URL(
  "./migrations/20260510_0008_attachment_storage.sql",
  import.meta.url,
);
const notificationAuditMigrationPath = new URL(
  "./migrations/20260511_0009_notification_audit_events.sql",
  import.meta.url,
);
const allowedAttachmentMimeTypes = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
  "text/plain",
];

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

  it("ships attachment storage bucket and access helper in a new incremental migration", async () => {
    const attachmentStorageSql = await readFile(attachmentStorageMigrationPath, "utf8");

    expect(attachmentStorageSql).toContain("insert into storage.buckets");
    expect(attachmentStorageSql).toContain("oa-attachments");
    expect(attachmentStorageSql).toContain("file_size_limit = 10485760");
    expect(attachmentStorageSql).toContain("create or replace function public.can_profile_access_document");
    expect(attachmentStorageSql).toContain("create or replace function public.attachment_document_id_from_path");
    expect(attachmentStorageSql).toContain("create policy \"document participants upload attachment objects\"");
    expect(attachmentStorageSql).toContain("create policy \"document participants read attachment objects\"");
    expect(attachmentStorageSql).toContain("public.current_user_can_access_document");
  });

  it("limits attachment storage uploads to the service allowed mime types at the bucket boundary", async () => {
    const attachmentStorageSql = await readFile(attachmentStorageMigrationPath, "utf8");

    expect(attachmentStorageSql).toContain("allowed_mime_types");
    expect(attachmentStorageSql).toContain("file_size_limit = 10485760");
    for (const mimeType of allowedAttachmentMimeTypes) {
      expect(attachmentStorageSql).toContain(`'${mimeType}'`);
    }
  });

  it("extracts attachment document ids from storage paths without unsafe uuid casts", async () => {
    const attachmentStorageSql = await readFile(attachmentStorageMigrationPath, "utf8");
    const helperStart = attachmentStorageSql.indexOf("create or replace function public.attachment_document_id_from_path");

    expect(helperStart).toBeGreaterThan(-1);
    const helperSql = attachmentStorageSql.slice(helperStart, attachmentStorageSql.indexOf("create policy", helperStart));

    expect(helperSql).toContain("returns uuid");
    expect(helperSql).toContain("then (storage.foldername(name))[1]::uuid");
    expect(helperSql).toContain("else null");
    expect(helperSql).toMatch(/\(storage\.foldername\(name\)\)\[1\]\s*~\*\s*'\^\[0-9a-f\]/);
    expect(attachmentStorageSql).toContain("public.current_user_can_access_document(public.attachment_document_id_from_path(name))");
    expect(attachmentStorageSql).not.toContain("public.current_user_can_access_document((storage.foldername(name))[1]::uuid)");
  });

  it("persists document draft submit and withdraw audit events inside their RPC success paths", async () => {
    const sql = await readFile(notificationAuditMigrationPath, "utf8");

    expect(sql).toContain("create or replace function public.append_audit_log");
    expect(sql).toContain("create or replace function public.save_document_draft");
    expect(sql).toContain("create or replace function public.submit_document_draft");
    expect(sql).toContain("create or replace function public.withdraw_submitted_document");
    expect(sql).toContain("public.append_audit_log(actor_profile_id, saved_document_id, 'document.draft_saved'");
    expect(sql).toContain("public.append_audit_log(actor_profile_id, saved_document_id, 'document.submitted'");
    expect(sql).toContain("public.append_audit_log(actor_profile_id, saved_document_id, 'document.withdrawn'");
  });

  it("creates assignee notifications transactionally when submit and department approval create pending tasks", async () => {
    const sql = await readFile(notificationAuditMigrationPath, "utf8");

    expect(sql).toContain("create or replace function public.create_notification");
    expect(sql).toContain("public.create_notification(department_manager_id, saved_document_id, task_id");
    expect(sql).toContain("'部门主管审批待办'");
    expect(sql).toContain("public.create_notification(final_assignee_id, task_record.document_id, next_task_id");
    expect(sql).toContain("'行政终审待办'");
  });

  it("persists approval success, rejection and requester outcome notifications in approval RPCs", async () => {
    const sql = await readFile(notificationAuditMigrationPath, "utf8");

    expect(sql).toContain("public.append_audit_log(actor_profile_id, task_record.document_id, 'approval.department_approved'");
    expect(sql).toContain("public.append_audit_log(actor_profile_id, task_record.document_id, 'approval.final_approved'");
    expect(sql).toContain("public.append_audit_log(actor_profile_id, task_record.document_id, 'approval.rejected'");
    expect(sql).toContain("public.create_notification(task_record.creator_id, task_record.document_id, null");
    expect(sql).toContain("'公文已通过'");
    expect(sql).toContain("'公文已驳回'");
  });

  it("does not allow authenticated users to insert notifications directly", async () => {
    const sql = await readFile(notificationAuditMigrationPath, "utf8");

    expect(sql).toContain("drop policy if exists \"authenticated create notifications through RPC helpers\" on public.notifications");
    expect(sql).not.toContain("on public.notifications for insert\n  to authenticated");
    expect(sql).not.toContain("recipient_id = public.current_profile_id() or public.current_user_is_admin()");
  });

  it("keeps the notification helper internal to trusted security definer RPCs", async () => {
    const sql = await readFile(notificationAuditMigrationPath, "utf8");
    const helperStart = sql.indexOf("create or replace function public.create_notification");
    const auditStart = sql.indexOf("create or replace function public.append_audit_log");

    expect(helperStart).toBeGreaterThan(-1);
    const helperSql = sql.slice(helperStart, auditStart);

    expect(sql).toContain("revoke execute on function public.create_notification(uuid, uuid, uuid, text, text) from public");
    expect(sql).toContain("revoke execute on function public.create_notification(uuid, uuid, uuid, text, text) from authenticated");
    expect(helperSql).toContain("if public.current_profile_id() is null then");
    expect(helperSql).toContain("raise exception '必须登录后才能创建通知'");
  });

  it("relaxes audit insert policy through trusted RPC helpers only", async () => {
    const sql = await readFile(notificationAuditMigrationPath, "utf8");

    expect(sql).toContain("create policy \"authenticated append own audit logs\"");
    expect(sql).toContain("actor_id = public.current_profile_id() or public.current_user_is_admin()");
  });

  it("ships configurable org tree, positions, direct manager and custom role RPCs in 0015 migration", async () => {
    const sql = await readFile(new URL("./migrations/20260517_0015_org_tree_and_positions.sql", import.meta.url), "utf8");

    expect(sql).toContain("add column if not exists org_type");
    expect(sql).toContain("add column if not exists direct_manager_id");
    expect(sql).toContain("create table if not exists public.org_positions");
    expect(sql).toContain("create table if not exists public.profile_positions");
    expect(sql).toContain("with recursive descendants as");
    expect(sql).toContain("admin_update_department");
    expect(sql).toContain("admin_delete_department");
    expect(sql).toContain("admin_update_user_profile");
    expect(sql).toContain("admin_create_role");
    expect(sql).toContain("get_org_directory");
    expect(sql).toContain("不能停用当前登录的管理员账号");
  });

  it("ships BPM core tables, multi-task RLS, CC/reminder schema and transactional RPCs in 0016 migration", async () => {
    const sql = await readFile(new URL("./migrations/20260518_0016_bpm_engine_core.sql", import.meta.url), "utf8");

    expect(sql).toContain("create table if not exists public.workflow_instances");
    expect(sql).toContain("create table if not exists public.workflow_node_runs");
    expect(sql).toContain("create table if not exists public.document_cc_recipients");
    expect(sql).toContain("create table if not exists public.document_reminders");
    expect(sql).toContain("add column if not exists workflow_graph jsonb");
    expect(sql).toContain("add column if not exists form_data jsonb");
    expect(sql).toContain("add column if not exists active_instance_id uuid");
    expect(sql).toContain("add column if not exists node_run_id uuid");
    expect(sql).toContain("bpm_start_instance");
    expect(sql).toContain("bpm_advance_task");
    expect(sql).toContain("bpm_reject_task_to_draft");
    expect(sql).toContain("bpm_withdraw_document");
    expect(sql).toContain("BPM_CONFLICT_RETRY");
    expect(sql).toContain("from public.document_cc_recipients cc");
  });

  it("ships workflow template management RPCs, form_data draft RPC and 3 demo BPM templates in 0017 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260519_0017_workflow_templates_and_form_data.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("save_document_draft_with_form");
    expect(sql).toContain("admin_save_workflow_template");
    expect(sql).toContain("admin_toggle_workflow_template");
    expect(sql).toContain("'purchase_request'");
    expect(sql).toContain("'leave_request'");
    expect(sql).toContain("'finance_audit'");
    expect(sql).toContain("countersign");
  });

  it("ships task transfer and arbitrary history node return RPCs in 0018 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260520_0018_transfer_and_return_rpcs.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("bpm_transfer_task");
    expect(sql).toContain("bpm_return_task_to_node");
    expect(sql).toContain("delegated_from_id");
    expect(sql).toContain("task_status = 'transferred'");
    expect(sql).toContain("task_status = 'returned'");
    expect(sql).toContain("只能退回至此前已完成的历史审批节点或起草节点");
  });

  it("ships manual CC, CC read marking and strict 12-hour remind cooldown RPCs in 0019 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260521_0019_cc_and_remind_rpcs.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("add_document_cc_recipients");
    expect(sql).toContain("mark_document_cc_read");
    expect(sql).toContain("remind_document_approvers");
    expect(sql).toContain("interval '12 hours'");
    expect(sql).toContain("同一待办 12 小时内仅允许催办 1 次");
  });

  it("ships free_flow mode, custom_workflow_graph, published_articles and org-tree visibility RLS in 0020 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260522_0020_free_flow_and_portal_publish.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("add column if not exists flow_mode");
    expect(sql).toContain("set flow_mode = 'free_flow'");
    expect(sql).toContain("add column if not exists custom_workflow_graph jsonb");
    expect(sql).toContain("add column if not exists publish_config jsonb");
    expect(sql).toContain("create table if not exists public.published_articles");
    expect(sql).toContain("create table if not exists public.published_article_reads");
    expect(sql).toContain("current_user_can_read_article");
    expect(sql).toContain("with recursive user_ancestors as");
    expect(sql).toContain("admin_upsert_published_article_for_document");
    expect(sql).toContain("admin_quick_publish_article");
    expect(sql).toContain("admin_unpublish_article");
    expect(sql).toContain("record_article_view");
  });

  it("ships GB/T 9704 red-header fields and upgraded publish RPCs in 0021 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260523_0021_red_header_doc_fields.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("add column if not exists header_org_name");
    expect(sql).toContain("add column if not exists recipient_org");
    expect(sql).toContain("add column if not exists sign_org_name");
    expect(sql).toContain("add column if not exists issue_date");
    expect(sql).toContain("add column if not exists print_org_name");
    expect(sql).toContain("article_header_org_name text default ''");
    expect(sql).toContain("article_print_org_name text default ''");
    expect(sql).toContain("admin_upsert_published_article_for_document");
    expect(sql).toContain("admin_quick_publish_article");
  });

  it("ships admin_update_and_republish_article RPC in 0022 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260524_0022_republish_and_edit_article.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("admin_update_and_republish_article");
    expect(sql).toContain("should_republish boolean default true");
    expect(sql).toContain("portal.article_republished");
    expect(sql).toContain("portal.article_updated");
  });

  it("ships external api clients, idempotency keys, webhook deliveries and service_role RPC in 0023 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260525_0023_open_api_and_webhooks.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("create table if not exists public.external_api_clients");
    expect(sql).toContain("create table if not exists public.external_idempotency_keys");
    expect(sql).toContain("create table if not exists public.external_webhook_deliveries");
    expect(sql).toContain("add column if not exists external_client_id");
    expect(sql).toContain("service_create_and_start_external_document");
    expect(sql).toContain("from public, authenticated, anon");
    expect(sql).toContain("to service_role");
  });

  it("ships fine-grained RBAC permissions, RLS helpers and auth audit RPC in 0024 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260526_0024_audit_and_rbac_permissions.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("'admin:view_audit'");
    expect(sql).toContain("'portal:publish'");
    expect(sql).toContain("'admin:manage_workflows'");
    expect(sql).toContain("'admin:manage_integrations'");
    expect(sql).toContain("create or replace function public.current_user_has_permission");
    expect(sql).toContain("create or replace function public.record_auth_audit_log");
    expect(sql).toContain("audit viewers read all audit logs");
    expect(sql).toContain("audit_logs_created_at_idx");
  });

  it("ships org_seals, seal_usages, RBAC permissions and seal RPCs in 0025 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260527_0025_seal_management.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("'admin:manage_seals'");
    expect(sql).toContain("'seal:apply'");
    expect(sql).toContain("create table if not exists public.org_seals");
    expect(sql).toContain("create table if not exists public.seal_usages");
    expect(sql).toContain("add column if not exists seal_snapshot jsonb");
    expect(sql).toContain("create or replace function public.apply_seal_to_document");
    expect(sql).toContain("create or replace function public.apply_seal_to_article");
    expect(sql).toContain("create or replace function public.revoke_seal_usage");
  });

  it("renames legacy admin demo role and placeholder seed names in 0026 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260528_0026_rename_system_admin_and_seed_names.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("set name = '系统管理员'");
    expect(sql).toContain("where key = 'admin'");
    expect(sql).toContain("where key = 'document:approve_final'");
    expect(sql).toContain("set name = '终审审批'");
    expect(sql).toContain("set name = '李明'");
    expect(sql).toContain("set name = '张伟'");
  });

  it("ships safe admin_delete_role RPC in 0027 migration", async () => {
    const sql = await readFile(
      new URL("./migrations/20260529_0027_delete_custom_role_rpc.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("create or replace function public.admin_delete_role");
    expect(sql).toContain("current_user_has_permission('admin:manage_roles')");
    expect(sql).toContain("系统内置角色不可删除");
    expect(sql).toContain("admin.role_deleted");
  });
});
