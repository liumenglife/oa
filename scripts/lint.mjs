import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const ignoredDirectories = new Set([".git", ".next", "coverage", "node_modules"]);
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".ts", ".tsx", ".json", ".sql"]);

function extension(path) {
  const index = path.lastIndexOf(".");
  return index === -1 ? "" : path.slice(index);
}

async function* walk(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) {
        yield* walk(path);
      }
    } else if (entry.isFile() && sourceExtensions.has(extension(entry.name))) {
      yield path;
    }
  }
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

async function checkNoPlaywright(root, failures) {
  const packageJson = await readJson(join(root, "package.json"));
  const serialized = JSON.stringify({
    scripts: packageJson.scripts ?? {},
    dependencies: packageJson.dependencies ?? {},
    devDependencies: packageJson.devDependencies ?? {},
  });

  if (/playwright/i.test(serialized)) {
    failures.push("禁止引入 Playwright；浏览器验收统一使用 gstack。");
  }
}

async function checkNoSampleApprovalEntry(root, failures) {
  const sampleWord = String.fromCharCode(100, 101, 109, 111);
  const approvalWord = String.fromCharCode(97, 112, 112, 114, 111, 118, 101);
  const forbiddenPattern = new RegExp(`${sampleWord}[^\\n]{0,80}${approvalWord}|${approvalWord}[^\\n]{0,80}${sampleWord}`, "i");

  for await (const file of walk(root)) {
    const content = await readFile(file, "utf8");
    if (forbiddenPattern.test(content)) {
      failures.push(`禁止保留演示审批入口：${relative(root, file)}`);
    }
  }
}

async function checkMigrationVersions(root, failures) {
  const migrationDir = join(root, "supabase", "migrations");
  try {
    if (!(await stat(migrationDir)).isDirectory()) {
      return;
    }
  } catch {
    return;
  }

  const versions = new Map();
  for (const entry of await readdir(migrationDir)) {
    const match = entry.match(/^(\d{8}_\d{4})_.+\.sql$/);
    if (!match) {
      failures.push(`migration 文件名必须包含唯一版本前缀：${entry}`);
      continue;
    }
    const existing = versions.get(match[1]);
    if (existing) {
      failures.push(`migration version 重复：${match[1]} (${existing}, ${entry})`);
    }
    versions.set(match[1], entry);
  }
}

export async function runLint({ root = process.cwd(), consoleError = console.error } = {}) {
  const failures = [];

  await checkNoPlaywright(root, failures);
  await checkNoSampleApprovalEntry(root, failures);
  await checkMigrationVersions(root, failures);

  if (failures.length > 0) {
    for (const failure of failures) {
      consoleError(`lint: ${failure}`);
    }
    return 1;
  }

  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await runLint());
}
