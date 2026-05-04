import { describe, expect, it, vi } from "vitest";
import { authSmokePages, runGstackE2E } from "./gstack-e2e.mjs";
import packageJson from "../package.json" with { type: "json" };

const commandOptions = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15_000 };
const visibleCoreText = [
  "通用公文闭环工作台",
  "进入工作台",
  "登录 OA MVP",
  "请先登录",
  "前往登录页",
].join(" ");

describe("runGstackE2E", () => {
  it("waits for the local app before opening the browser", async () => {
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
      ["goto", "http://localhost:3000/login"],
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

  it("默认 smoke 只导航到首页和登录页", async () => {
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
    expect(commands.filter((command) => command.startsWith("goto "))).toEqual([
      "goto http://localhost:3000/",
      "goto http://localhost:3000/login",
    ]);
    expect(commands).toContain("goto http://localhost:3000/login");
    expect(commands).not.toContain("goto http://localhost:3000/documents/new");
    expect(commands).not.toContain("goto http://localhost:3000/documents/doc-001");
    expect(commands).not.toContain("goto http://localhost:3000/documents/doc-001/approve");
    expect(commands.indexOf("console --clear", commands.indexOf("goto http://localhost:3000/"))).toBeLessThan(
      commands.indexOf("goto http://localhost:3000/login"),
    );
  });

  it("轻量 smoke 不依赖真实 Supabase Auth 也能通过本地页面可见性验证", async () => {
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
    expect(commands).not.toContainEqual(expect.stringContaining("oa_demo_role"));
    expect(commands).not.toContainEqual(expect.stringContaining("input[name=\"email\"]"));
  });

  it("真实 auth 验证命令从默认 smoke 中分离出来", async () => {
    expect(packageJson.scripts["test:e2e"]).toBe("node scripts/gstack-e2e.mjs");
    expect(packageJson.scripts["test:e2e:auth"]).toBe("node scripts/gstack-e2e-auth.mjs");
  });

  it("auth 入口显式使用受保护页面集合", async () => {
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
        pages: [
          { path: "/documents/new", texts: ["登录 OA MVP"] },
          { path: "/documents/doc-001", texts: ["登录 OA MVP"] },
        ],
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    expect(commands).toContain("goto http://localhost:3000/documents/new");
    expect(commands).toContain("goto http://localhost:3000/documents/doc-001");
  });

  it("does not depend on a single load event after navigation", async () => {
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
    expect(commands).not.toContain("wait --load");
  });

  it("polls snapshot and text until page content is visible after navigation", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "snapshot") {
        return execFileSync.mock.calls.filter((call) => call[1][0] === "snapshot").length === 1
          ? "登录入口"
          : visibleCoreText;
      }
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

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    expect(commands).toContain("snapshot");
    expect(commands.filter((command) => command === "text").length).toBeGreaterThan(1);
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
    expect(consoleLog).toHaveBeenCalledWith("gstack smoke 通过：首页与登录页可见，且无浏览器控制台错误。");
  });

  it("默认 smoke 不提交退出表单", async () => {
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
    expect(commands).not.toContain("js document.querySelector('form.logout-form').requestSubmit()");
  });

  it("默认 smoke 不依赖旧的业务数据恢复路径", async () => {
    vi.useFakeTimers();
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return "登录 OA MVP 通用公文闭环工作台 进入工作台";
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
      await expect(result).resolves.toBe(0);
    } finally {
      vi.useRealTimers();
    }
    expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining("关于新员工入职资料收集的请示"));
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

  it("retries transient snapshot and text navigation errors before reading visible content", async () => {
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "snapshot" || args[0] === "text") {
        const reads = execFileSync.mock.calls.filter((call) => ["snapshot", "text"].includes(call[1][0])).length;
        if (reads <= 2) {
          throw new Error("Execution context was destroyed, most likely because of a navigation");
        }
        return visibleCoreText;
      }
      if (args[0] === "console") {
        return "";
      }

      return "";
    });
    const consoleError = vi.fn();

    await expect(
      runGstackE2E({
        browse: "/tmp/fake-browse",
        existsSync: () => true,
        execFileSync,
        consoleError,
        fetch: vi.fn().mockResolvedValue({ ok: true }),
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);
    expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining("Execution context was destroyed"));
    expect(execFileSync.mock.calls.filter((call) => call[1][0] === "text").length).toBeGreaterThan(1);
  });

  it("auth smoke verifies protected pages with unauthenticated HTTP before browser assertions", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValue({ status: 307, headers: { get: () => "/login" }, text: () => Promise.resolve("") });
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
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
        fetch,
        pages: authSmokePages,
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    expect(fetch).toHaveBeenCalledWith("http://localhost:3000/documents/new", {
      cache: "no-store",
      redirect: "manual",
    });
  });

  it("auth smoke attempts browser logout before checking protected pages", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValue({ status: 307, headers: { get: () => "/login" }, text: () => Promise.resolve("") });
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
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
        fetch,
        pages: authSmokePages,
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    expect(commands).toContain("goto http://localhost:3000/workbench");
    expect(commands).toContain("js document.querySelector('form.logout-form')?.requestSubmit()");
    expect(commands.indexOf("js document.querySelector('form.logout-form')?.requestSubmit()")).toBeLessThan(
      commands.indexOf("goto http://localhost:3000/documents/new"),
    );
  });

  it("auth smoke clears browser storage before checking protected pages", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValue({ status: 307, headers: { get: () => "/login" }, text: () => Promise.resolve("") });
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text") {
        return visibleCoreText;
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
        fetch,
        pages: authSmokePages,
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);

    const commands = execFileSync.mock.calls.map((call) => call[1].join(" "));
    expect(commands).toContain("js localStorage.clear(); sessionStorage.clear();");
    expect(commands.indexOf("js localStorage.clear(); sessionStorage.clear();")).toBeLessThan(
      commands.indexOf("goto http://localhost:3000/documents/new"),
    );
  });

  it("auth smoke uses real protected pages and unauthenticated guard copy", () => {
    expect(authSmokePages).toEqual([
      {
        path: "/documents/new",
        texts: ["登录 OA MVP"],
        browserTexts: [["登录 OA MVP"]],
        unauthenticated: true,
      },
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
    ]);
  });

  it("auth smoke accepts the login page copy when a protected page redirects in the browser", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValue({ status: 307, headers: { get: () => "/login" }, text: () => Promise.resolve("") });
    const execFileSync = vi.fn((_, args) => {
      if (args[0] === "text" || args[0] === "snapshot") {
        return "登录 OA MVP";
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
        fetch,
        pages: authSmokePages,
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe(0);
  });

  it("prints unexpected top-level errors instead of returning a silent failure", async () => {
    const consoleError = vi.fn();

    const result = runGstackE2E({
      browse: "/tmp/fake-browse",
      existsSync: () => true,
      execFileSync: vi.fn(),
      consoleError,
      fetch: vi
        .fn()
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValue({
          status: 200,
          headers: { get: () => "" },
          text: () => Promise.reject(new Error("response body read failed")),
        }),
      pages: [{ path: "/documents/mine", texts: ["请先登录", "前往登录页"], unauthenticated: true }],
      sleep: () => Promise.resolve(),
    });

    await expect(result).resolves.toBe(1);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("response body read failed"));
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
