import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import packageJson from "../package.json" with { type: "json" };
import { runLint } from "./lint.mjs";

describe("lint gate", () => {
  it("is exposed as pnpm run lint", () => {
    expect(packageJson.scripts.lint).toBe("node scripts/lint.mjs");
  });

  it("fails when forbidden Playwright usage is introduced", async () => {
    const root = await mkdtemp(join(tmpdir(), "oa-lint-"));
    await writeFile(join(root, "package.json"), JSON.stringify({ dependencies: { playwright: "latest" }, devDependencies: {} }));

    await expect(runLint({ root, consoleError: () => {} })).resolves.toBe(1);
  });
});
