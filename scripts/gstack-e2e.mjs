import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const defaultBrowse = "/Users/agent/.local/share/gstack-opencode/browse/dist/browse";
const defaultUrl = "http://localhost:3000/";
const homeText = "通用公文闭环工作台";
const commandTimeout = 15_000;
const corePages = [
  { path: "/", texts: [homeText, "进入工作台"] },
  { path: "/workbench", texts: ["工作台", "待办事项", "已办事项", "我发起的", "草稿箱"], role: "employee" },
  { path: "/documents/drafts", texts: ["草稿箱", "关于新员工入职资料收集的请示"], role: "employee" },
  { path: "/documents/new", texts: ["起草通用公文", "提交审批"], role: "employee" },
  { path: "/documents/mine", texts: ["我发起的"], role: "employee" },
  { path: "/tasks/todo", texts: ["待办事项", "关于第二季度办公用品采购的请示"], role: "manager" },
  { path: "/tasks/done", texts: ["已办事项", "关于会议室预约规则调整的说明"], role: "manager" },
  { path: "/tasks/todo", texts: ["待办事项", "关于发布员工行为规范的通知"], role: "admin" },
  { path: "/tasks/done", texts: ["已办事项", "关于管理员制度归档的终审记录"], role: "admin" },
];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runGstackE2E({
  browse = defaultBrowse,
  url = defaultUrl,
  existsSync: fileExists = existsSync,
  execFileSync: exec = execFileSync,
  fetch: fetchUrl = fetch,
  sleep: wait = sleep,
  consoleError = console.error,
  consoleLog = console.log,
} = {}) {
  if (!fileExists(browse)) {
    consoleError(`gstack browse 不存在：${browse}`);
    return 1;
  }

  function run(args) {
    try {
      return exec(browse, args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: commandTimeout,
      });
    } catch (error) {
      const output = [error.stdout, error.stderr].filter(Boolean).join("\n").trim();
      consoleError(output || error.message);
      throw error;
    }
  }

  async function waitForApp() {
    const deadline = Date.now() + 60_000;
    let lastError;

    while (Date.now() < deadline) {
      try {
        const response = await fetchUrl(url, { cache: "no-store" });
        if (response.ok) {
          return true;
        }
        lastError = new Error(`HTTP ${response.status}`);
      } catch (error) {
        lastError = error;
      }

      await wait(1_000);
    }

    consoleError(`Docker app 未在 60 秒内就绪：${lastError?.message ?? url}`);
    return false;
  }

  async function waitForText(expectedText) {
    const deadline = Date.now() + 30_000;

    while (Date.now() < deadline) {
      const text = run(["text"]);
      if (text.includes(expectedText)) {
        return true;
      }

      await wait(500);
    }

    consoleError(`gstack E2E 未找到页面关键文字：${expectedText}`);
    return false;
  }

  function pageUrl(path) {
    return new URL(path, url).toString();
  }

  function checkConsoleErrors() {
    const consoleErrors = run(["console", "--errors"]).trim();
    if (consoleErrors && consoleErrors !== "(no console errors)") {
      consoleError(consoleErrors);
      return false;
    }

    return true;
  }

  try {
    if (!(await waitForApp())) {
      return 1;
    }

    for (const page of corePages) {
      run(["console", "--clear"]);
      if (page.role) {
        run(["js", `document.cookie = 'oa_demo_role=${page.role}; path=/'`]);
      }
      run(["goto", pageUrl(page.path)]);
      run(["wait", "--load"]);
      for (const text of page.texts) {
        if (!(await waitForText(text))) {
          return 1;
        }
      }
      if (!checkConsoleErrors()) {
        return 1;
      }
    }
  } catch {
    return 1;
  }

  consoleLog("gstack E2E 通过：http://localhost:3000/ 核心页面可见且无浏览器控制台错误。");
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await runGstackE2E());
}
