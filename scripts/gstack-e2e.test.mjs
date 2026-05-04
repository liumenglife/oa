import { describe, expect, it, vi } from "vitest";
import { runGstackE2E } from "./gstack-e2e.mjs";
import packageJson from "../package.json" with { type: "json" };

const commandOptions = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15_000 };
const visibleCoreText = [
  "通用公文闭环工作台",
  "进入工作台",
  "工作台",
  "待办事项",
  "已办事项",
  "我发起的",
  "草稿箱",
  "起草通用公文",
  "提交审批",
  "关于新员工入职资料收集的请示",
  "关于第二季度办公用品采购的请示",
  "关于会议室预约规则调整的说明",
  "关于发布员工行为规范的通知",
  "关于管理员制度归档的终审记录",
].join(" ");

describe("runGstackE2E", () => {
  it("waits for the Docker app before opening the browser", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
      }

      return "";
    });

    const result = runGstackE2E({
      browse: "/tmp/fake-browse",
      existsSync: () => true,
      execFileSync,
      fetch,
      sleep: () => Promise.resolve(),
    });

    await expect(result).resolves.toBe(0);
    expect(fetch).toHaveBeenCalledWith("http://localhost:3000/", { cache: "no-store" });
    expect(execFileSync).toHaveBeenCalledWith(
      "/tmp/fake-browse",
      ["goto", "http://localhost:3000/"],
      commandOptions,
    );
  });

  it("applies a timeout to every gstack browser command", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
      }

      return "";
    });

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    expect(execFileSync.mock.calls.length).toBeGreaterThan(0);
    for (const call of execFileSync.mock.calls) {
      expect(call[2]).toMatchObject({ timeout: 15_000 });
    }
  });

  it("clears stale browser console output before navigation and key interactions", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
      }

      return "";
    });

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    expect(commands.indexOf("console --clear")).toBeLessThan(commands.indexOf("goto http://localhost:3000/"));
    expect(commands).toContain("console --clear");
    expect(commands).toContain("goto http://localhost:3000/workbench");
    expect(commands.indexOf("console --clear", commands.indexOf("goto http://localhost:3000/"))).toBeLessThan(
      commands.indexOf("goto http://localhost:3000/workbench"),
    );
  });

  it("covers OA MVP core navigation pages for employee, manager, and admin flows", async () => {
    const pageText = new Map([
      ["http://localhost:3000/", "通用公文闭环工作台 进入工作台"],
      ["http://localhost:3000/workbench", "工作台 待办事项 已办事项 我发起的 草稿箱"],
      ["http://localhost:3000/tasks/todo", "待办事项 部门主管审批 关于第二季度办公用品采购的请示 关于发布员工行为规范的通知"],
      ["http://localhost:3000/tasks/done", "已办事项 行政终审 关于会议室预约规则调整的说明 关于管理员制度归档的终审记录"],
      ["http://localhost:3000/documents/mine", "我发起的"],
      ["http://localhost:3000/documents/drafts", "草稿箱 关于新员工入职资料收集的请示"],
      ["http://localhost:3000/documents/new", "起草通用公文 提交审批"],
    ]);
    let currentUrl = "http://localhost:3000/";
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "goto") {
        currentUrl = args[1];
        return "";
      }
      if (args[0] === "text") {
        return pageText.get(currentUrl) ?? "";
      }

      return "";
    });

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const visitedUrls = execFileSync.mock.calls
      .filter((call) => call[1][0] === "goto")
      .map((call) => call[1][1]);
    expect(visitedUrls).toEqual([
      "http://localhost:3000/",
      "http://localhost:3000/workbench",
      "http://localhost:3000/documents/drafts",
      "http://localhost:3000/documents/new",
      "http://localhost:3000/documents/mine",
      "http://localhost:3000/tasks/todo",
      "http://localhost:3000/tasks/done",
      "http://localhost:3000/tasks/todo",
      "http://localhost:3000/tasks/done",
    ]);
  });

  it("sets demo role cookies before role-scoped navigation pages", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
      }

      return "";
    });

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    expect(commands).toContain("js document.cookie = 'oa_demo_role=employee; path=/'");
    expect(commands).toContain("js document.cookie = 'oa_demo_role=manager; path=/'");
    expect(commands).toContain("js document.cookie = 'oa_demo_role=admin; path=/'");
    expect(commands.indexOf("goto http://localhost:3000/")).toBeLessThan(
      commands.indexOf("js document.cookie = 'oa_demo_role=employee; path=/'"),
    );
    expect(commands.indexOf("js document.cookie = 'oa_demo_role=employee; path=/'")).toBeLessThan(
      commands.indexOf("goto http://localhost:3000/workbench"),
    );
    expect(commands.indexOf("js document.cookie = 'oa_demo_role=manager; path=/'")).toBeLessThan(
      commands.indexOf("goto http://localhost:3000/tasks/todo"),
    );
    expect(commands.indexOf("js document.cookie = 'oa_demo_role=admin; path=/'")).toBeLessThan(
      commands.lastIndexOf("goto http://localhost:3000/tasks/done"),
    );
  });

  it("waits for page load after each navigation before reading text", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
      }

      return "";
    });

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    for (const [index, command] of commands.entries()) {
      if (command.startsWith("goto ")) {
        expect(commands[index + 1]).toBe("wait --load");
      }
    }
  });

  it("accepts gstack's no console errors message", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
      }
      if (args[0] === "console") {
        return "(no console errors)\n";
      }

      return "";
    });
    const consoleError = vi.fn();
    const consoleLog = vi.fn();

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        consoleError,
        consoleLog,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleLog).toHaveBeenCalledWith(
      "gstack E2E 通过：http://localhost:3000/ 核心页面可见且无浏览器控制台错误。",
    );
  });

  it("fails when restored OA business data from the old E2E path is missing", async () => {
    vi.useFakeTimers();
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return "通用公文闭环工作台 进入工作台 工作台 待办事项 已办事项 我发起的 草稿箱 起草通用公文 提交审批";
      }
      if (args[0] === "console") {
        return "(no console errors)\n";
      }

      return "";
    });
    const consoleError = vi.fn();

    const result = runGstackE2E({
      browse: "/tmp/fake-browse",
      existsSync: () => true,
      execFileSync,
      consoleError,
      fetch: vi.fn().mockResolvedValue({ ok: true }),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });

    await vi.advanceTimersByTimeAsync(30_500);
    try {
      await expect(result).resolves.toBe(1);
    } finally {
      vi.useRealTimers();
    }
    expect(consoleError).toHaveBeenCalledWith(
      "gstack E2E 未找到页面关键文字：关于新员工入职资料收集的请示",
    );
  });

  it("checks browser console errors immediately after every navigation", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
      }
      if (args[0] === "console") {
        return "(no console errors)\n";
      }

      return "";
    });

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    const navigationCount = commands.filter((command) => command.startsWith("goto ")).length;
    const consoleErrorChecks = commands.filter((command) => command === "console --errors");
    expect(consoleErrorChecks).toHaveLength(navigationCount);

    for (const [index, command] of commands.entries()) {
      if (command.startsWith("goto ")) {
        const nextClear = commands.findIndex((nextCommand, nextIndex) => nextIndex > index && nextCommand === "console --clear");
        const nextConsoleCheck = commands.findIndex(
          (nextCommand, nextIndex) => nextIndex > index && nextCommand === "console --errors",
        );
        expect(nextConsoleCheck).toBeGreaterThan(index);
        if (nextClear !== -1) {
          expect(nextConsoleCheck).toBeLessThan(nextClear);
        }
      }
    }
  });

  it("polls page text until the homepage content is visible", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return execFileSync.mock.calls.filter((call) => call[1][0] === "text").length === 1
          ? "登录入口"
          : visibleCoreText;
      }
      if (args[0] === "console") {
        return "";
      }

      return "";
    });

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);
    expect(execFileSync.mock.calls.filter((call) => call[1][0] === "text").length).toBeGreaterThan(1);
  });

  it("prints gstack command output when a browser step fails", async () => {
    const error = new Error("Command failed");
    error.stdout = "";
    error.stderr = "net::ERR_CONNECTION_REFUSED at http://localhost:3000/";

    const execFileSync = vi.fn(() => {
      throw error;
    });
    const consoleError = vi.fn();

    const result = runGstackE2E({
      browse: "/tmp/fake-browse",
      existsSync: () => true,
      execFileSync,
      consoleError,
      fetch: vi.fn().mockResolvedValue({ ok: true }),
      sleep: () => Promise.resolve(),
    });

    await expect(result).resolves.toBe(1);
    expect(consoleError).toHaveBeenCalledWith(
      "net::ERR_CONNECTION_REFUSED at http://localhost:3000/",
    );
  });
});

describe("package manager metadata", () => {
  it("pins pnpm for Docker corepack installs", () => {
    expect(packageJson.packageManager).toMatch(/^pnpm@10\.33\.0$/);
  });
});
