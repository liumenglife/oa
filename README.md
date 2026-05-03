# OA MVP

这是企业 OA MVP 的最小运行骨架，目标技术栈为 `Next.js 15 App Router`、`React 19`、`TypeScript`、`Supabase` 与 `Docker`。当前版本包含应用运行基线、首页、Supabase 本地 CLI 入口、首批数据库 schema、RLS 策略和验收种子数据。

## 本地运行

```bash
pnpm install
pnpm dev
```

默认访问地址为 `http://localhost:3000`。

## 构建验证

```bash
pnpm build
```

当前 Task 1 尚未配置测试框架，`pnpm test` 预期会失败；后续任务会补齐测试脚本与覆盖范围。

## Supabase 本地验证

Supabase 本地栈由项目内 `supabase` CLI 管理，不依赖全局安装。首次运行前确认 Docker 已启动，然后执行：

```bash
pnpm install
pnpm exec supabase --version
pnpm supabase:start
pnpm db:reset
```

常用命令：

- `pnpm supabase:start`：启动 Supabase local stack。
- `pnpm supabase:start:ignore-health`：当本机个别非数据库服务健康检查异常时，保留已启动的本地栈用于排查。
- `pnpm db:reset`：重跑 `supabase/migrations` 并加载 `supabase/seed.sql`。
- `pnpm supabase:stop`：停止本地 Supabase 服务。

默认本地 Supabase API 地址为 `http://127.0.0.1:54321`，数据库端口为 `54322`。当前任务只验证数据库 schema、RLS 和 seed，`supabase/config.toml` 暂不启动 Storage 服务；后续实现附件上传下载时再开启 Storage 并单独验证。

## Docker Compose

`docker-compose.yml` 只用于运行 Next.js 应用容器，不承载 Supabase 数据库、Auth、Storage、REST API 或 Realtime。完整 Supabase local stack 必须通过 `pnpm supabase:start` 启动。

## 环境变量

复制 `.env.example` 后按本地环境调整变量。示例值仅为本地占位，不包含真实密钥。
