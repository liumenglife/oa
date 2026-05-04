# OA MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first working OA MVP release with a usable employee workflow, admin management, and two-step approval loop, while preserving expansion points for the remaining four batches.

**Architecture:** Use a three-layer structure: auth/permission, OA workflow, and UX/support. Keep the first batch focused on one canonical document type and one canonical approval route, with strict server-side authorization and reusable data models so later batches can add workflow enhancements, template configuration, external APIs, and governance without schema churn.

**Tech Stack:** `Next.js 15 App Router`, `React 19`, `TypeScript`, `Supabase PostgreSQL/Auth/Storage`, `Docker`, `pnpm`.

---

### Task 1: Establish project skeleton and runtime baseline

**Files:**
- Create: `package.json`
- Create: `pnpm-lock.yaml`
- Create: `next.config.ts`
- Create: `tsconfig.json`
- Create: `app/layout.tsx`
- Create: `app/page.tsx`
- Create: `app/globals.css`
- Create: `docker-compose.yml`
- Create: `.env.example`
- Create: `README.md`

- [ ] **Step 1: Write the failing test**

```bash
pnpm test
```

Expected: fail because no test script exists yet.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test`
Expected: `Command "test" not found` or equivalent failure.

- [ ] **Step 3: Write minimal implementation**

Create a minimal Next.js shell with a landing page, global styles, and a Docker compose file that defines app plus Supabase-local placeholders.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm build`
Expected: build succeeds for the scaffold.

- [ ] **Step 5: Commit**

```bash
git add package.json pnpm-lock.yaml next.config.ts tsconfig.json app/layout.tsx app/page.tsx app/globals.css docker-compose.yml .env.example README.md
git commit -m "chore: scaffold OA MVP foundation"
```

### Task 2: Add database schema and access policies

**Files:**
- Create: `supabase/migrations/20260503_0001_init.sql`
- Create: `supabase/seed.sql`
- Create: `supabase/config.toml`

- [ ] **Step 1: Write the failing test**

```sql
select * from public.profiles limit 1;
```

Expected: fail because tables do not yet exist.

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase db reset`
Expected: migration failure before schema exists.

- [ ] **Step 3: Write minimal implementation**

Create the first migration with `profiles`, `departments`, `roles`, `permissions`, `document_templates`, `documents`, `approval_tasks`, `attachments`, `notifications`, `audit_logs`, and the RLS policies needed for owner/assignee/admin access.

- [ ] **Step 4: Run test to verify it passes**

Run: `supabase db reset`
Expected: schema applies cleanly and seed data loads.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260503_0001_init.sql supabase/seed.sql supabase/config.toml
git commit -m "feat: add OA MVP schema foundation"
```

### Task 3: Implement authentication, RBAC, and role-aware navigation

**Files:**
- Create: `lib/auth.ts`
- Create: `lib/permissions.ts`
- Create: `components/sidebar.tsx`
- Modify: `app/layout.tsx`
- Modify: `app/page.tsx`
- Create: `app/(auth)/login/page.tsx`
- Create: `app/(app)/workbench/page.tsx`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { canAccessMenu } from "@/lib/permissions";

describe("canAccessMenu", () => {
  it("hides admin menus from ordinary employees", () => {
    expect(canAccessMenu("employee", "organization")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- lib/permissions.test.ts`
Expected: failure because the helper is missing.

- [ ] **Step 3: Write minimal implementation**

Implement session loading, role checks, and a sidebar that renders menus based on role.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- lib/permissions.test.ts`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add lib/auth.ts lib/permissions.ts components/sidebar.tsx app/layout.tsx app/page.tsx app/(auth)/login/page.tsx app/(app)/workbench/page.tsx
git commit -m "feat: add auth and role-aware navigation"
```

### Task 4: Build document drafting and approval workflow

**Files:**
- Create: `lib/documents.ts`
- Create: `lib/approval.ts`
- Create: `app/(app)/documents/new/page.tsx`
- Create: `app/(app)/documents/[id]/page.tsx`
- Create: `app/(app)/documents/[id]/approve/page.tsx`
- Create: `components/document-form.tsx`
- Create: `components/approval-panel.tsx`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { nextDocumentStatus } from "@/lib/approval";

describe("nextDocumentStatus", () => {
  it("moves draft to department review on submit", () => {
    expect(nextDocumentStatus("draft", "submit")).toBe("in_department_review");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- lib/approval.test.ts`
Expected: failure because the workflow helper is missing.

- [ ] **Step 3: Write minimal implementation**

Implement the canonical document state transitions and the document detail/approval UI.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- lib/approval.test.ts`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add lib/documents.ts lib/approval.ts app/(app)/documents/new/page.tsx app/(app)/documents/[id]/page.tsx app/(app)/documents/[id]/approve/page.tsx components/document-form.tsx components/approval-panel.tsx
git commit -m "feat: add OA document workflow"
```

### Task 5: Add workbench lists, notifications, and audit logging

**Files:**
- Create: `lib/workbench.ts`
- Create: `lib/notifications.ts`
- Create: `lib/audit.ts`
- Create: `app/(app)/workbench/page.tsx`
- Create: `app/(app)/tasks/todo/page.tsx`
- Create: `app/(app)/tasks/done/page.tsx`
- Create: `app/(app)/documents/mine/page.tsx`
- Create: `app/(app)/documents/drafts/page.tsx`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { workbenchCounts } from "@/lib/workbench";

describe("workbenchCounts", () => {
  it("summarizes todo, done, mine, and drafts counts", () => {
    expect(workbenchCounts([{ status: "todo" }, { status: "draft" }])).toEqual({ todo: 1, done: 0, mine: 0, drafts: 1 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- lib/workbench.test.ts`
Expected: failure because the helper is missing.

- [ ] **Step 3: Write minimal implementation**

Implement list aggregation and the four workbench list pages with role-aware filters.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- lib/workbench.test.ts`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add lib/workbench.ts lib/notifications.ts lib/audit.ts app/(app)/workbench/page.tsx app/(app)/tasks/todo/page.tsx app/(app)/tasks/done/page.tsx app/(app)/documents/mine/page.tsx app/(app)/documents/drafts/page.tsx
git commit -m "feat: add workbench and tracking views"
```

### Task 6: Add end-to-end verification and QA coverage

**Files:**
- Create: `tests/e2e/oa-mvp.spec.ts`
- Create: `tests/integration/workflow.spec.ts`
- Create: `vitest.config.ts`
- Create: `playwright.config.ts`
- Modify: `package.json`

- [ ] **Step 1: Write the failing test**

```ts
import { test, expect } from "@playwright/test";

test("employee can submit a document and see it in my items", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("工作台")).toBeVisible();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:e2e`
Expected: failure until the app and fixtures exist.

- [ ] **Step 3: Write minimal implementation**

Wire the test scripts, fixtures, and the main happy-path assertions.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test`, `pnpm test:e2e`, `pnpm build`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/oa-mvp.spec.ts tests/integration/workflow.spec.ts vitest.config.ts playwright.config.ts package.json
git commit -m "test: add OA MVP verification coverage"
```

## Self-Review

- Spec coverage: covered by Tasks 1-6.
- Placeholder scan: no TBD/TODO placeholders remain in task content.
- Type consistency: `nextDocumentStatus`, `canAccessMenu`, and `workbenchCounts` are defined consistently across tasks.
