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
  { path: "/documents/new", texts: ["登录 OA MVP"] },
  { path: "/documents/doc-001", texts: ["登录 OA MVP"] },
  { path: "/documents/doc-001/approve", texts: ["登录 OA MVP"] },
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

    consoleError(`本机应用未在 60 秒内就绪：${lastError?.message ?? url}`);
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

    for (const page of pages) {
      run(["console", "--clear"]);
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

  consoleLog("gstack smoke 通过：首页与登录页可见，且无浏览器控制台错误。");
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await runGstackE2E());
}
