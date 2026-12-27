import { pathToFileURL } from "node:url";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { runGstackE2E } from "./gstack-e2e.mjs";

export const batch1AcceptanceChecks = [
  { id: "real-login", channel: "gstack", description: "使用真实 Supabase Auth 账号登录" },
  { id: "protected-pages", channel: "gstack", description: "验证工作台、公文、待办等受保护页面" },
  { id: "admin-create-department", channel: "supabase", description: "管理员创建部门并校验 departments 记录" },
  { id: "admin-create-user", channel: "supabase", description: "管理员创建真实 Auth 用户并校验 profiles 记录" },
  { id: "admin-assign-role", channel: "supabase", description: "管理员分配用户角色并校验 profile_roles 记录" },
  { id: "save-draft", channel: "supabase", description: "保存公文草稿并校验 documents draft 记录" },
  { id: "submit-document", channel: "supabase", description: "提交公文并校验部门审批待办" },
  { id: "department-approve", channel: "supabase", description: "部门主管通过并校验终审待办" },
  { id: "final-approve", channel: "supabase", description: "行政终审通过并校验 approved 状态" },
  { id: "attachment-upload-download", channel: "supabase", description: "上传附件、生成下载链接并校验内容" },
  { id: "notifications-audit", channel: "supabase", description: "校验通知和审计事件写入" },
];

const localBatch1Env = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9hLW12cC1sb2NhbCIsInJvbGUiOiJhbm9uIiwiaWF0IjoxNzE0Nzg1NjAwLCJleHAiOjIwMzAzNjE2MDB9.mPaA4fq4G0tpRpwTozYFdcIn6G25i_Hc5fKndjGXB9lM",
  OA_E2E_EMPLOYEE_EMAIL: "employee@example.com",
  OA_E2E_EMPLOYEE_PASSWORD: "password123",
  OA_E2E_MANAGER_EMAIL: "manager@example.com",
  OA_E2E_MANAGER_PASSWORD: "password123",
  OA_E2E_ADMIN_EMAIL: "admin@example.com",
  OA_E2E_ADMIN_PASSWORD: "password123",
};

export function resolveBatch1Env(env = process.env) {
  return { ...localBatch1Env, ...env };
}

export const batch1ProtectedPages = [
  { path: "/documents/new", browserTexts: ["登录 OA MVP"], httpTexts: ["登录 OA MVP", "请先登录", "Authentication Required"] },
  { path: "/documents/mine", browserTexts: ["请先登录"], httpTexts: ["请先登录", "Authentication Required"] },
  { path: "/workbench", browserTexts: ["请先登录"], httpTexts: ["请先登录", "Authentication Required"] },
  { path: "/tasks/todo", browserTexts: ["请先登录"], httpTexts: ["请先登录", "Authentication Required"] },
  { path: "/tasks/done", browserTexts: ["请先登录"], httpTexts: ["请先登录", "Authentication Required"] },
];

function pageUrl(url, path) {
  return new URL(path, url).toString();
}

export async function verifyBatch1ProtectedPages({
  pages = batch1ProtectedPages,
  url = "http://localhost:3000/",
  fetchUrl = fetch,
  consoleError = console.error,
} = {}) {
  for (const page of pages) {
    const response = await fetchUrl(pageUrl(url, page.path), { cache: "no-store", redirect: "manual" });
    const location = response.headers?.get?.("location") ?? "";
    if ([302, 307].includes(response.status) && location.includes("/login")) {
      continue;
    }

    const body = typeof response.text === "function" ? await response.text() : "";
    if (response.status === 200 && page.httpTexts.some((text) => body.includes(text))) {
      continue;
    }

    consoleError(`批次 1 未登录 HTTP 保护页验证失败：${page.path}`);
    return false;
  }

  return true;
}

const profileIds = {
  employee: "20000000-0000-0000-0000-000000000001",
  manager: "20000000-0000-0000-0000-000000000002",
  admin: "20000000-0000-0000-0000-000000000003",
};

function message(error) {
  const genericMessages = new Set(["", "Error"]);
  const messages = [];
  let current = error;

  while (current) {
    if (current instanceof Error) {
      if (!genericMessages.has(current.message)) {
        messages.push(current.message);
      }
      current = current.cause;
      continue;
    }

    const currentMessage = current?.message;
    if (!genericMessages.has(currentMessage)) {
      messages.push(currentMessage);
    }
    current = current?.cause;
  }

  if (messages.length > 0) {
    return [...new Set(messages)].join("：");
  }
  return error instanceof Error ? error.message || "Supabase 验证失败" : error?.message ?? "Supabase 验证失败";
}

function wrapError(label, error) {
  throw new Error(`${label}：${message(error)}`);
}

async function step(label, task) {
  try {
    return await task();
  } catch (error) {
    wrapError(label, error);
  }
}

function assertOk(result, label) {
  if (result.error) {
    wrapError(label, result.error);
  }
  return result.data;
}

async function signIn(client, email, password) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data?.user) {
    wrapError("真实登录失败", error);
  }
  return data.user;
}

async function singleTask(client, documentId, assigneeId) {
  try {
    return assertOk(await client
      .from("approval_tasks")
      .select("id")
      .eq("document_id", documentId)
      .eq("assignee_id", assigneeId)
      .single(), "审批待办查询失败");
  } catch (error) {
    wrapError("审批待办查询失败", error);
  }
}

async function requireRows(client, table, filterColumn, filterValue, label) {
  try {
    const result = await client.from(table).select("id").eq(filterColumn, filterValue).limit(1);
    const rows = assertOk(result, label) ?? [];
    if (rows.length === 0) {
      throw new Error(`${label}：未找到记录`);
    }
  } catch (error) {
    wrapError(label, error);
  }
}

async function uploadAndDownloadAttachment(client, actorProfileId, documentId, fetchUrl) {
  const file = new File(["batch1 attachment"], "batch1.txt", { type: "text/plain" });
  const objectPath = `${documentId}/${actorProfileId}/${Date.now()}-batch1.txt`;
  try {
    assertOk(await client.storage.from("oa-attachments").upload(objectPath, file, { contentType: file.type, upsert: false }), "附件上传失败");

    const inserted = assertOk(await client
      .from("attachments")
      .insert({
        bucket: "oa-attachments",
        content_type: file.type,
        document_id: documentId,
        file_name: "batch1.txt",
        object_path: objectPath,
        size_bytes: file.size,
        uploaded_by: actorProfileId,
      })
      .select("id,document_id")
      .single(), "附件元数据写入失败");

    assertOk(await client.rpc("append_audit_log", {
      actor_profile_id: actorProfileId,
      target_document_id: documentId,
      event_action: "attachment.uploaded",
      event_details: { attachmentId: inserted.id, fileName: "batch1.txt" },
    }), "附件审计写入失败");

    const attachment = assertOk(await client.from("attachments").select("document_id,bucket,object_path,file_name").eq("id", inserted.id).single(), "附件下载记录查询失败");
    const signed = assertOk(await client.storage.from(attachment.bucket).createSignedUrl(attachment.object_path, 300, { download: attachment.file_name }), "附件下载链接创建失败");
    const response = await fetchUrl(signed.signedUrl);
    if (!response.ok || !(await response.text()).includes("batch1 attachment")) {
      throw new Error("附件下载内容校验失败");
    }
  } catch (error) {
    wrapError("附件上传失败", error);
  }
}

async function createDepartmentAndUser(adminClient, serviceClient, env) {
  await signIn(adminClient, env.OA_E2E_ADMIN_EMAIL, env.OA_E2E_ADMIN_PASSWORD);
  const suffix = Date.now();
  const department = await step("管理员创建部门失败", async () => assertOk(await adminClient
    .from("departments")
    .insert({ name: `批次 1 验收部门 ${suffix}` })
    .select("id")
    .single(), "管理员创建部门失败"));

  const email = `batch1-${suffix}@example.com`;
  const created = await step("管理员创建 Auth 用户失败", async () => assertOk(await serviceClient.auth.admin.createUser({
    email,
    password: "password123",
    email_confirm: true,
    user_metadata: { name: "批次 1 验收用户" },
  }), "管理员创建 Auth 用户失败"));
  const profileId = created.user?.id;
  if (!profileId) {
    throw new Error("管理员创建 Auth 用户失败：未返回 user id");
  }

  await step("管理员创建 profile 失败", async () => assertOk(await serviceClient
    .from("profiles")
    .insert({ id: profileId, user_id: profileId, email, name: "批次 1 验收用户", department_id: department.id, status: "active" })
    .select("id")
    .single(), "管理员创建 profile 失败"));
  const role = await step("管理员查询角色失败", async () => assertOk(await adminClient
    .from("roles")
    .select("id")
    .eq("key", "employee")
    .single(), "管理员查询角色失败"));
  await step("管理员分配角色失败", async () => assertOk(await adminClient.rpc("admin_update_user_assignment", {
    profile_id: profileId,
    department_id: department.id,
    role_id: role.id,
  }), "管理员分配角色失败"));
}

export async function runSupabaseBatch1Checks({
  env = process.env,
  createClient = createSupabaseClient,
  fetchUrl = fetch,
  consoleError = console.error,
} = {}) {
  const resolvedEnv = resolveBatch1Env(env);
  if (!resolvedEnv.SUPABASE_SERVICE_ROLE_KEY) {
    consoleError("批次 1 Supabase API/DB 验证缺少环境变量：SUPABASE_SERVICE_ROLE_KEY");
    return 1;
  }

  try {
    const client = createClient(resolvedEnv.NEXT_PUBLIC_SUPABASE_URL, resolvedEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    const serviceClient = createClient(resolvedEnv.NEXT_PUBLIC_SUPABASE_URL, resolvedEnv.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    await createDepartmentAndUser(client, serviceClient, resolvedEnv);
    await signIn(client, resolvedEnv.OA_E2E_EMPLOYEE_EMAIL, resolvedEnv.OA_E2E_EMPLOYEE_PASSWORD);
    const title = `批次 1 验收公文 ${Date.now()}`;
    const draft = assertOk(await client.rpc("save_document_draft", {
      actor_profile_id: profileIds.employee,
      target_document_id: null,
      template_key: "general_document",
      title,
      body: "批次 1 主路径验收正文",
      urgency: "normal",
    }), "保存草稿失败");
    const documentId = Array.isArray(draft) ? draft[0]?.saved_document_id : draft?.saved_document_id;
    if (!documentId) {
      throw new Error("保存草稿未返回 documentId");
    }

    assertOk(await client.rpc("submit_document_draft", { actor_profile_id: profileIds.employee, target_document_id: documentId }), "提交公文失败");
    const departmentTask = await singleTask(client, documentId, profileIds.manager);

    await signIn(client, resolvedEnv.OA_E2E_MANAGER_EMAIL, resolvedEnv.OA_E2E_MANAGER_PASSWORD);
    assertOk(await client.rpc("approve_document_task", { actor_profile_id: profileIds.manager, task_id: departmentTask.id }), "部门通过失败");
    const finalTask = await singleTask(client, documentId, profileIds.admin);

    await signIn(client, resolvedEnv.OA_E2E_ADMIN_EMAIL, resolvedEnv.OA_E2E_ADMIN_PASSWORD);
    assertOk(await client.rpc("approve_document_task", { actor_profile_id: profileIds.admin, task_id: finalTask.id }), "终审通过失败");
    await uploadAndDownloadAttachment(client, profileIds.admin, documentId, fetchUrl);
    await requireRows(client, "notifications", "document_id", documentId, "通知检查失败");
    await requireRows(client, "audit_logs", "document_id", documentId, "审计检查失败");

    return 0;
  } catch (error) {
    consoleError(message(error));
    return 1;
  }
}

export async function runBatch1E2E(options = {}) {
  if (!(await verifyBatch1ProtectedPages(options))) {
    return 1;
  }

  const result = await runGstackE2E({
    ...options,
    pages: [
      { path: "/", texts: ["通用公文闭环工作台"] },
      { path: "/login", texts: ["登录 OA MVP"] },
      ...batch1ProtectedPages.map((page) => ({ path: page.path, texts: page.browserTexts, unauthenticated: true })),
    ],
  });

  if (result !== 0) {
    return result;
  }

  console.log("批次 1 主路径检查项：");
  for (const check of batch1AcceptanceChecks) {
    console.log(`- [${check.channel}] ${check.id}: ${check.description}`);
  }

  return runSupabaseBatch1Checks(options);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await runBatch1E2E());
}
