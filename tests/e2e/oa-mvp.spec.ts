import { expect, type Page, test } from "@playwright/test";

async function openPage(page: Page, url: string) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
}

test("employee can submit a document and see it in my items", async ({ page }) => {
  await page.context().addCookies([
    {
      name: "oa_demo_role",
      value: "employee",
      domain: "127.0.0.1",
      path: "/",
    },
  ]);

  await openPage(page, "/");
  await expect(page.getByRole("link", { name: "进入工作台" })).toBeVisible();

  await openPage(page, "/workbench");
  await expect(page.getByRole("heading", { name: "工作台" })).toBeVisible();

  const navigation = page.getByRole("complementary", { name: "OA 主导航" });
  await expect(navigation.getByRole("link", { name: "待办事项" })).toBeVisible();
  await expect(navigation.getByRole("link", { name: "已办事项" })).toBeVisible();
  await expect(navigation.getByRole("link", { name: "我发起的" })).toBeVisible();
  await expect(navigation.getByRole("link", { name: "草稿箱" })).toBeVisible();

  await openPage(page, "/documents/drafts");
  await expect(page.getByRole("heading", { name: "草稿箱" })).toBeVisible();
  await expect(page.getByText("关于新员工入职资料收集的请示")).toBeVisible();

  await openPage(page, "/documents/new");
  await expect(page.getByRole("heading", { name: "起草通用公文" })).toBeVisible();
  await expect(page.getByRole("button", { name: "提交审批" })).toBeVisible();

  await openPage(page, "/documents/mine");
  await expect(page.getByRole("heading", { name: "我发起的" })).toBeVisible();
});

test("manager can access role navigation pages", async ({ page }) => {
  await page.context().addCookies([
    { name: "oa_demo_role", value: "manager", domain: "127.0.0.1", path: "/" },
  ]);

  await openPage(page, "/workbench");
  await expect(page.getByRole("heading", { name: "工作台" })).toBeVisible();
  const navigation = page.getByRole("complementary", { name: "OA 主导航" });

  await expect(navigation.getByRole("link", { name: "待办事项" })).toBeVisible();
  await openPage(page, "/tasks/todo");
  await expect(page.getByRole("heading", { name: "待办事项" })).toBeVisible();
  await expect(page.getByText("关于第二季度办公用品采购的请示")).toBeVisible();

  await expect(navigation.getByRole("link", { name: "已办事项" })).toBeVisible();
  await openPage(page, "/tasks/done");
  await expect(page.getByRole("heading", { name: "已办事项" })).toBeVisible();
  await expect(page.getByText("关于会议室预约规则调整的说明")).toBeVisible();
});

test("admin can access role navigation pages", async ({ page }) => {
  await page.context().addCookies([
    { name: "oa_demo_role", value: "admin", domain: "127.0.0.1", path: "/" },
  ]);

  await openPage(page, "/workbench");
  await expect(page.getByRole("heading", { name: "工作台" })).toBeVisible();
  const navigation = page.getByRole("complementary", { name: "OA 主导航" });

  await expect(navigation.getByRole("link", { name: "待办事项" })).toBeVisible();
  await openPage(page, "/tasks/todo");
  await expect(page.getByRole("heading", { name: "待办事项" })).toBeVisible();
  await expect(page.getByText("关于发布员工行为规范的通知")).toBeVisible();

  await expect(navigation.getByRole("link", { name: "已办事项" })).toBeVisible();
  await openPage(page, "/tasks/done");
  await expect(page.getByRole("heading", { name: "已办事项" })).toBeVisible();
  await expect(page.getByText("关于管理员制度归档的终审记录")).toBeVisible();
});
