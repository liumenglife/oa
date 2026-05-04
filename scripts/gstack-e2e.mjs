import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const defaultBrowse = "/Users/agent/.local/share/gstack-opencode/browse/dist/browse";
const defaultUrl = "http://localhost:3000/";
const homeText = "通用公文闭环工作台";
const commandTimeout = 15_000;
const smokePages = [
  { path: "/", texts: [homeText, "进入工作台"] },
  { path: "/login", texts: ["登录 OA MVP"] },
];
export const authSmokePages = [
  { path: "/documents/new", texts: ["登录 OA MVP"], browserTexts: [["登录 OA MVP"]], unauthenticated: true },
  {
    path: "/documents/mine",
    texts: ["请先登录", "前往登录页"],
    browserTexts: [
      ["请先登录", "前往登录页"],
      ["登录 OA MVP"],
    ],
    unauthenticated: true,
  },
  {
    path: "/tasks/todo",
    texts: ["请先登录", "前往登录页"],
    browserTexts: [
      ["请先登录", "前往登录页"],
      ["登录 OA MVP"],
    ],
    unauthenticated: true,
  },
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
  pages = smokePages,
} = {}) {
  if (!fileExists(browse)) {
    consoleError(`gstack browse 不存在：${browse}`);
    return 1;
  }

  function commandOutput(error) {
    return [error.stdout, error.stderr].filter(Boolean).join("\n").trim() || error.message;
  }

  function run(args, { silent = false } = {}) {
    try {
      return exec(browse, args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: commandTimeout,
      });
    } catch (error) {
      if (!silent) {
        consoleError(commandOutput(error));
      }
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

    consoleError(`本机应用未在 60 秒内就绪：${lastError?.message ?? url}`);
    return false;
  }

  async function waitForTextGroup(textGroups, currentUrl) {
    const deadline = Date.now() + 30_000;
    let lastError;
    let emptyReads = 0;

    while (Date.now() < deadline) {
      try {
        const snapshot = run(["snapshot"], { silent: true });
        const text = run(["text"], { silent: true });
        const pageText = `${snapshot}\n${text}`;
        if (textGroups.some((textGroup) => textGroup.every((expectedText) => pageText.includes(expectedText)))) {
          return true;
        }
        if (!pageText.trim() && currentUrl && ++emptyReads % 3 === 0) {
          run(["goto", currentUrl], { silent: true });
        }
      } catch (error) {
        lastError = error;
        if (currentUrl) {
          try {
            run(["goto", currentUrl], { silent: true });
          } catch (gotoError) {
            lastError = gotoError;
          }
        }
      }

      await wait(500);
    }

    if (lastError) {
      consoleError(`gstack E2E 页面读取在重试后仍失败：${commandOutput(lastError)}`);
    }
    consoleError(`gstack E2E 未找到页面关键文字组合：${textGroups.map((textGroup) => textGroup.join(" + ")).join(" 或 ")}`);
    return false;
  }

  async function verifyUnauthenticatedPage(page) {
    if (!page.unauthenticated) {
      return true;
    }

    const response = await fetchUrl(pageUrl(page.path), { cache: "no-store", redirect: "manual" });
    const location = response.headers?.get?.("location") ?? "";
    if ([301, 302, 303, 307, 308].includes(response.status) && location.includes("/login")) {
      return true;
    }

    const body = typeof response.text === "function" ? await response.text() : "";
    if (page.texts.every((text) => body.includes(text))) {
      return true;
    }

    consoleError(`未登录 HTTP 验证未命中保护页：${page.path}`);
    return false;
  }

  function pageUrl(path) {
    return new URL(path, url).toString();
  }

  function hasUnauthenticatedPages() {
    return pages.some((page) => page.unauthenticated);
  }

  async function clearBrowserAuthSession() {
    if (!hasUnauthenticatedPages()) {
      return;
    }

    try {
      run(["goto", pageUrl("/workbench")], { silent: true });
      run(["js", "localStorage.clear(); sessionStorage.clear();"], { silent: true });
      run(["js", "document.querySelector('form.logout-form')?.requestSubmit()"], { silent: true });
      await wait(500);
    } catch {
      // 无残留登录态时退出表单不存在，继续使用 HTTP 无 cookie 断言兜底。
    }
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

    await clearBrowserAuthSession();

    for (const page of pages) {
      if (!(await verifyUnauthenticatedPage(page))) {
        return 1;
      }
      const currentUrl = pageUrl(page.path);
      run(["console", "--clear"]);
      run(["goto", currentUrl]);
      const browserTextGroups = page.browserTexts ?? page.texts.map((text) => [text]);
      if (!(await waitForTextGroup(browserTextGroups, currentUrl))) {
        return 1;
      }
      if (!checkConsoleErrors()) {
        return 1;
      }
    }
  } catch (error) {
    consoleError(`gstack E2E 运行异常：${commandOutput(error)}`);
    return 1;
  }

  consoleLog("gstack smoke 通过：首页与登录页可见，且无浏览器控制台错误。");
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await runGstackE2E());
}
