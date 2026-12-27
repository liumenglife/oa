import { describe, expect, it } from "vitest";
import packageJson from "../package.json" with { type: "json" };
import { batch1AcceptanceChecks, batch1ProtectedPages, resolveBatch1Env, runSupabaseBatch1Checks, verifyBatch1ProtectedPages } from "./batch1-e2e.mjs";

describe("batch 1 acceptance e2e script", () => {
  function makeBaseClient(overrides = {}) {
    const base = {
      auth: {
        signInWithPassword: async ({ email }) => ({ data: { user: { id: email.includes("admin") ? "user-admin" : email.includes("manager") ? "user-manager" : "user-employee" } }, error: null }),
        admin: {
          createUser: async () => ({ data: { user: { id: "profile-created" } }, error: null }),
          deleteUser: async () => ({ data: null, error: null }),
        },
      },
      rpc: async (fn) => {
        if (fn === "save_document_draft") return { data: { saved_document_id: "doc-1" }, error: null };
        if (fn === "submit_document_draft") return { data: { saved_document_id: "doc-1" }, error: null };
        if (fn === "approve_document_task") return { data: { saved_document_id: "doc-1" }, error: null };
        if (fn === "admin_update_user_assignment") return { data: null, error: null };
        if (fn === "append_audit_log") return { data: null, error: null };
        return { data: null, error: { message: `Unexpected RPC ${fn}` } };
      },
      from(table) {
        if (table === "departments") {
          return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "dept-created" }, error: null }) }) }) };
        }
        if (table === "profiles") {
          return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "profile-created" }, error: null }) }) }) };
        }
        if (table === "roles") {
          return { select: () => ({ eq: () => ({ single: async () => ({ data: { id: "role-employee" }, error: null }) }) }) };
        }
        if (table === "approval_tasks") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({ single: async () => ({ data: { id: table === "approval_tasks" ? "task-1" : `${table}-1` }, error: null }) }),
              }),
            }),
          };
        }
        if (table === "departments") {
          return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "dept-created" }, error: null }) }) }) };
        }
        if (table === "profiles") {
          return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "profile-created" }, error: null }) }) }) };
        }
        if (table === "roles") {
          return { select: () => ({ eq: () => ({ single: async () => ({ data: { id: "role-employee" }, error: null }) }) }) };
        }
        if (table === "attachments") {
          return {
            insert: () => ({ select: () => ({ single: async () => ({ data: { id: "att-1", document_id: "doc-1" }, error: null }) }) }),
            select: () => ({ eq: () => ({ single: async () => ({ data: { document_id: "doc-1", bucket: "oa-attachments", object_path: "doc-1/file.txt", file_name: "file.txt" }, error: null }) }) }),
          };
        }
        return { select: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: `${table}-1` }], error: null }) }) }) };
      },
      storage: {
        from: () => ({
          upload: async () => ({ data: { path: "doc-1/file.txt" }, error: null }),
          createSignedUrl: async () => ({ data: { signedUrl: "https://signed.example/file.txt" }, error: null }),
        }),
      },
    };

    return {
      ...base,
      ...overrides,
      auth: {
        ...base.auth,
        ...overrides.auth,
        admin: {
          ...base.auth.admin,
          ...overrides.auth?.admin,
        },
      },
      rpc: overrides.rpc ?? base.rpc,
      from: overrides.from ?? base.from,
      storage: {
        ...base.storage,
        ...overrides.storage,
      },
    };
  }

  it("is exposed as a package script without Playwright", () => {
    expect(packageJson.scripts["test:e2e:batch1"]).toBe("node scripts/batch1-e2e.mjs");
    expect(JSON.stringify(packageJson)).not.toContain("playwright");
  });

  it("covers the full batch 1 main path with browser and Supabase checks", () => {
    expect(batch1AcceptanceChecks.map((check) => check.id)).toEqual([
      "real-login",
      "protected-pages",
      "admin-create-department",
      "admin-create-user",
      "admin-assign-role",
      "save-draft",
      "submit-document",
      "department-approve",
      "final-approve",
      "attachment-upload-download",
      "notifications-audit",
    ]);
    expect(new Set(batch1AcceptanceChecks.map((check) => check.channel))).toEqual(new Set(["gstack", "supabase"]));
  });

  it("provides local default credentials for independent QA reruns", () => {
    expect(resolveBatch1Env({})).toMatchObject({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      OA_E2E_EMPLOYEE_EMAIL: "employee@example.com",
      OA_E2E_MANAGER_EMAIL: "manager@example.com",
      OA_E2E_ADMIN_EMAIL: "admin@example.com",
    });
  });

  it("checks protected pages through HTTP while keeping browser assertions stable", async () => {
    const fetched = [];
    const pages = [
      { path: "/workbench", browserTexts: ["请先登录"], httpTexts: ["请先登录", "前往登录页"] },
      { path: "/tasks/todo", browserTexts: ["Authentication Required"], httpTexts: ["Authentication Required"] },
    ];

    await expect(verifyBatch1ProtectedPages({
      pages,
      url: "http://localhost:3000/",
      fetchUrl: async (target, init) => {
        fetched.push([target, init]);
        if (target.endsWith("/workbench")) {
          return { status: 307, headers: { get: () => "/login" }, text: async () => "" };
        }
        return { status: 200, headers: { get: () => "" }, text: async () => "Authentication Required" };
      },
      consoleError: () => {},
    })).resolves.toBe(true);

    expect(fetched).toEqual([
      ["http://localhost:3000/workbench", { cache: "no-store", redirect: "manual" }],
      ["http://localhost:3000/tasks/todo", { cache: "no-store", redirect: "manual" }],
    ]);
    expect(batch1ProtectedPages.every((page) => !page.browserTexts.includes("前往登录页"))).toBe(true);
  });

  it("fails before Supabase mutation when service role key is missing", async () => {
    const errors = [];

    await expect(runSupabaseBatch1Checks({ env: { SUPABASE_SERVICE_ROLE_KEY: "" }, consoleError: (message) => errors.push(message) })).resolves.toBe(1);
    expect(errors).toEqual(["批次 1 Supabase API/DB 验证缺少环境变量：SUPABASE_SERVICE_ROLE_KEY"]);
  });

  it("reports a labeled Auth user creation failure when createUser throws an exception chain", async () => {
    const errors = [];
    const env = { ...resolveBatch1Env({}), SUPABASE_SERVICE_ROLE_KEY: "service-role-key" };
    const client = makeBaseClient({
      auth: {
        signInWithPassword: async ({ email }) => ({ data: { user: { id: email.includes("admin") ? "user-admin" : "user-employee" } }, error: null }),
        admin: {
          createUser: async () => {
            throw new Error("Supabase 验证失败", { cause: new Error("auth createUser timeout") });
          },
          deleteUser: async () => ({ data: null, error: null }),
        },
      },
    });

    await expect(runSupabaseBatch1Checks({ env, createClient: () => client, fetchUrl: async () => ({ ok: true, text: async () => "batch1 attachment" }), consoleError: (message) => errors.push(message) })).resolves.toBe(1);
    expect(errors[0]).toContain("管理员创建 Auth 用户失败：Supabase 验证失败");
    expect(errors[0]).toContain("auth createUser timeout");
  });

  it("reports a labeled draft save failure when RPC returns a wrapped Supabase error", async () => {
    const errors = [];
    const env = { ...resolveBatch1Env({}), SUPABASE_SERVICE_ROLE_KEY: "service-role-key" };
    const client = makeBaseClient({
      rpc: async (fn, args) => {
        if (fn === "save_document_draft") {
          return { data: null, error: new Error("Supabase 验证失败", { cause: new Error("save_document_draft rpc returned error") }) };
        }
        return makeBaseClient().rpc(fn, args);
      },
    });

    await expect(runSupabaseBatch1Checks({ env, createClient: () => client, fetchUrl: async () => ({ ok: true, text: async () => "batch1 attachment" }), consoleError: (message) => errors.push(message) })).resolves.toBe(1);
    expect(errors[0]).toContain("保存草稿失败：Supabase 验证失败");
    expect(errors[0]).toContain("save_document_draft rpc returned error");
  });

  it("reports a labeled attachment upload failure when upload throws an exception chain", async () => {
    const errors = [];
    const env = { ...resolveBatch1Env({}), SUPABASE_SERVICE_ROLE_KEY: "service-role-key" };
    const client = makeBaseClient({
      storage: {
        from: () => ({
          upload: async () => {
            throw new Error("Supabase 验证失败", { cause: new Error("storage upload failed") });
          },
          createSignedUrl: async () => ({ data: { signedUrl: "https://signed.example/file.txt" }, error: null }),
        }),
      },
    });

    await expect(runSupabaseBatch1Checks({ env, createClient: () => client, fetchUrl: async () => ({ ok: true, text: async () => "batch1 attachment" }), consoleError: (message) => errors.push(message) })).resolves.toBe(1);
    expect(errors[0]).toContain("附件上传失败：Supabase 验证失败");
    expect(errors[0]).toContain("storage upload failed");
  });

  it("performs draft, submit, approvals, attachment, notification and audit checks through Supabase", async () => {
    const calls = [];
    const env = { ...resolveBatch1Env({}), SUPABASE_SERVICE_ROLE_KEY: "service-role-key" };
    const client = makeBaseClient({
      rpc: async (fn, args) => {
        calls.push(["rpc", fn, args]);
        if (fn === "save_document_draft") return { data: { saved_document_id: "doc-1" }, error: null };
        if (fn === "submit_document_draft") return { data: { saved_document_id: "doc-1" }, error: null };
        if (fn === "approve_document_task") return { data: { saved_document_id: "doc-1" }, error: null };
        if (fn === "admin_update_user_assignment") return { data: null, error: null };
        if (fn === "can_profile_access_document") return { data: true, error: null };
        if (fn === "append_audit_log") return { data: null, error: null };
        return { data: null, error: { message: `Unexpected RPC ${fn}` } };
      },
      from(table) {
        calls.push(["from", table]);
        const fallback = makeBaseClient().from(table);
        if (table === "approval_tasks") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({ single: async () => ({ data: { id: calls.filter((call) => call[0] === "from" && call[1] === "approval_tasks").length === 1 ? "task-dept" : "task-final" }, error: null }) }),
              }),
            }),
          };
        }
        if (table === "attachments") {
          return {
            insert: () => ({ select: () => ({ single: async () => ({ data: { id: "att-1", document_id: "doc-1" }, error: null }) }) }),
            select: () => ({ eq: () => ({ single: async () => ({ data: { document_id: "doc-1", bucket: "oa-attachments", object_path: "doc-1/file.txt", file_name: "file.txt" }, error: null }) }) }),
          };
        }
        return fallback;
      },
      storage: {
        from() {
          return {
            upload: async () => ({ data: { path: "doc-1/file.txt" }, error: null }),
            remove: async () => ({ data: null, error: null }),
            createSignedUrl: async () => ({ data: { signedUrl: "https://signed.example/file.txt" }, error: null }),
          };
        },
      },
    });

    await expect(runSupabaseBatch1Checks({ env, createClient: () => client, fetchUrl: async () => ({ ok: true, text: async () => "batch1 attachment" }) })).resolves.toBe(0);
    expect(calls).toEqual(expect.arrayContaining([
      ["from", "departments"],
      ["from", "profiles"],
      ["rpc", "admin_update_user_assignment", expect.any(Object)],
      ["rpc", "save_document_draft", expect.any(Object)],
      ["rpc", "submit_document_draft", expect.any(Object)],
      ["rpc", "approve_document_task", expect.any(Object)],
      ["from", "attachments"],
      ["from", "notifications"],
      ["from", "audit_logs"],
    ]));
  });

  it("uses the signed-in admin user for assignment RPCs instead of the service role", async () => {
    const calls = [];
    const env = { ...resolveBatch1Env({}), SUPABASE_SERVICE_ROLE_KEY: "service-role-key" };
    const createClient = (_url, key) => {
      const clientName = key === "service-role-key" ? "service" : "user";
      return {
        auth: {
          signInWithPassword: async ({ email }) => {
            calls.push([clientName, "signInWithPassword", email]);
            return { data: { user: { id: email.includes("admin") ? "user-admin" : "user-employee" } }, error: null };
          },
          admin: {
            createUser: async () => {
              calls.push([clientName, "admin.createUser"]);
              return { data: { user: { id: "profile-created" } }, error: null };
            },
            deleteUser: async () => ({ data: null, error: null }),
          },
        },
        rpc: async (fn, args) => {
          calls.push([clientName, "rpc", fn, args]);
          if (fn === "admin_update_user_assignment" && clientName === "service") {
            return { data: null, error: { message: "无管理员权限" } };
          }
          if (fn === "save_document_draft") return { data: { saved_document_id: "doc-1" }, error: null };
          if (fn === "submit_document_draft") return { data: { saved_document_id: "doc-1" }, error: null };
          if (fn === "approve_document_task") return { data: null, error: null };
          if (fn === "admin_update_user_assignment") return { data: null, error: null };
          if (fn === "append_audit_log") return { data: null, error: null };
          return { data: null, error: { message: `Unexpected RPC ${fn}` } };
        },
        from(table) {
          calls.push([clientName, "from", table]);
          if (table === "departments") {
            return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "dept-created" }, error: null }) }) }) };
          }
          if (table === "profiles") {
            return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "profile-created" }, error: null }) }) }) };
          }
          if (table === "roles") {
            return { select: () => ({ eq: () => ({ single: async () => ({ data: { id: "role-employee" }, error: null }) }) }) };
          }
          if (table === "approval_tasks") {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({ single: async () => ({ data: { id: calls.filter((call) => call[1] === "from" && call[2] === "approval_tasks").length === 1 ? "task-dept" : "task-final" }, error: null }) }),
                }),
              }),
            };
          }
          if (table === "attachments") {
            return {
              insert: () => ({ select: () => ({ single: async () => ({ data: { id: "att-1", document_id: "doc-1" }, error: null }) }) }),
              select: () => ({ eq: () => ({ single: async () => ({ data: { document_id: "doc-1", bucket: "oa-attachments", object_path: "doc-1/file.txt", file_name: "file.txt" }, error: null }) }) }),
            };
          }
          return { select: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: `${table}-1` }], error: null }) }) }) };
        },
        storage: {
          from: () => ({
            upload: async () => ({ data: { path: "doc-1/file.txt" }, error: null }),
            createSignedUrl: async () => ({ data: { signedUrl: "https://signed.example/file.txt" }, error: null }),
          }),
        },
      };
    };

    await expect(runSupabaseBatch1Checks({ env, createClient, fetchUrl: async () => ({ ok: true, text: async () => "batch1 attachment" }) })).resolves.toBe(0);
    expect(calls).toEqual(expect.arrayContaining([
      ["service", "admin.createUser"],
      ["user", "signInWithPassword", env.OA_E2E_ADMIN_EMAIL],
      ["user", "rpc", "admin_update_user_assignment", expect.any(Object)],
    ]));
    expect(calls).not.toEqual(expect.arrayContaining([
      ["service", "rpc", "admin_update_user_assignment", expect.any(Object)],
    ]));
  });

  it("looks up the real role id before assigning a role", async () => {
    const calls = [];
    const env = { ...resolveBatch1Env({}), SUPABASE_SERVICE_ROLE_KEY: "service-role-key" };
    const client = makeBaseClient({
      auth: {
        signInWithPassword: async ({ email }) => {
          calls.push(["auth", "signInWithPassword", email]);
          return { data: { user: { id: email.includes("admin") ? "user-admin" : "user-employee" } }, error: null };
        },
        admin: {
          createUser: async () => ({ data: { user: { id: "profile-created" } }, error: null }),
          deleteUser: async () => ({ data: null, error: null }),
        },
      },
      rpc: async (fn, args) => {
        calls.push(["rpc", fn, args]);
        if (fn === "admin_update_user_assignment") return { data: null, error: null };
        if (fn === "save_document_draft") return { data: { saved_document_id: "doc-1" }, error: null };
        if (fn === "submit_document_draft") return { data: null, error: null };
        if (fn === "approve_document_task") return { data: null, error: null };
        if (fn === "append_audit_log") return { data: null, error: null };
        return { data: null, error: { message: `Unexpected RPC ${fn}` } };
      },
      from(table) {
        calls.push(["from", table]);
        if (table === "departments") {
          return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "dept-created" }, error: null }) }) }) };
        }
        if (table === "profiles") {
          return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "profile-created" }, error: null }) }) }) };
        }
        if (table === "roles") {
          return {
            select: () => ({
              eq: (_column, value) => {
                calls.push(["roles.eq", value]);
                return { single: async () => ({ data: { id: "role-real-id" }, error: null }) };
              },
            }),
          };
        }
        if (table === "approval_tasks") {
          return { select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({ data: { id: "task-1" }, error: null }) }) }) }) };
        }
        if (table === "attachments") {
          return {
            insert: () => ({ select: () => ({ single: async () => ({ data: { id: "att-1", document_id: "doc-1" }, error: null }) }) }),
            select: () => ({ eq: () => ({ single: async () => ({ data: { document_id: "doc-1", bucket: "oa-attachments", object_path: "doc-1/file.txt", file_name: "file.txt" }, error: null }) }) }),
          };
        }
        return { select: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: `${table}-1` }], error: null }) }) }) };
      },
      storage: {
        from: () => ({
          upload: async () => ({ data: { path: "doc-1/file.txt" }, error: null }),
          createSignedUrl: async () => ({ data: { signedUrl: "https://signed.example/file.txt" }, error: null }),
        }),
      },
    });

    await expect(runSupabaseBatch1Checks({ env, createClient: () => client, fetchUrl: async () => ({ ok: true, text: async () => "batch1 attachment" }) })).resolves.toBe(0);

    const assignment = calls.find((call) => call[0] === "rpc" && call[1] === "admin_update_user_assignment");
    expect(calls).toEqual(expect.arrayContaining([
      ["from", "roles"],
      ["roles.eq", "employee"],
    ]));
    expect(assignment?.[2]).toMatchObject({
      department_id: "dept-created",
      role_id: "role-real-id",
    });
  });
});
