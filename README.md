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
pnpm test
pnpm build
```

浏览器验证和 E2E 统一使用 gstack，不使用 Playwright：

```bash
docker compose up -d app
pnpm test:e2e
```

首次启动、依赖变更或 `Dockerfile` 变更后再执行 `docker compose up --build -d app` 重建镜像；日常开发使用 `docker compose up -d app`，源码变更会通过 bind mount 热更新。

`pnpm test:e2e` 会调用 `/Users/agent/.local/share/gstack-opencode/browse/dist/browse` 访问 `http://localhost:3000/`，检查 OA MVP 核心页面文字和浏览器控制台错误。

## Supabase 本地验证

Supabase 本地栈由项目内 `supabase` CLI 管理，不依赖全局安装。首次运行前确认 Docker 已启动，然后执行：

```bash
pnpm install
pnpm exec supabase --version
pnpm supabase:start:db
pnpm db:reset
```

常用命令：

- `pnpm supabase:start:db`：启动 Task 2 数据库基线，只保留本地 Postgres，排除当前任务不需要的 API、Auth、Realtime、Storage、Studio 和日志分析服务。
- `pnpm supabase:start`：启动完整 Supabase local stack，供后续登录、附件、接口和浏览器联调任务使用。
- `pnpm supabase:start:ignore-health`：当本机个别非数据库服务健康检查异常时，保留已启动的本地栈用于排查。
- `pnpm db:reset`：重跑 `supabase/migrations` 并加载 `supabase/seed.sql`。
- `pnpm supabase:stop`：停止本地 Supabase 服务。

默认本地数据库端口为 `54322`。`supabase/config.toml` 保留 Storage 配置，避免与后续附件上传下载目标冲突；但 Task 2 的数据库基线启动脚本会排除 Storage 服务，后续实现附件能力时再运行完整栈验证 Storage。

当前 `supabase/config.toml` 允许本地注册以便开发期验证。后续 Auth/RBAC 任务必须复核注册策略，明确生产环境是否关闭公开注册或改为管理员邀请。

## Docker Compose（推荐：带实时热部署）

`docker-compose.yml` 只用于运行 Next.js 应用容器，不承载 Supabase 数据库、Auth、Storage、REST API 或 Realtime。完整 Supabase local stack 必须通过 `pnpm supabase:start` 启动。

- **访问端口**：默认映射到宿主机 `http://localhost:3008`（避免占用 `3000`，可通过 `.env` 或环境变量 `APP_PORT` 自定义）。
- **代码热部署（HMR / Fast Refresh）**：通过源码目录 bind mount + `WATCHPACK_POLLING=true`（300ms 轮询）实现，在本地修改 `app/`、`components/`、`lib/` 下的代码保存后，容器内会自动热编译并实时同步到浏览器预览。
- **依赖/配置变更自动同步**：需要监听 `package.json`、`pnpm-lock.yaml` 或 `next.config.ts` 变更自动重建/重启时，可直接运行 `docker compose up --watch app`。
- 应用镜像在 build 阶段安装依赖，容器启动时只运行 `pnpm dev --hostname 0.0.0.0 --port 3000`。Compose 使用 named volumes 隔离容器内 `node_modules` 与 `.next`，避免把宿主机依赖目录或构建产物写入源码 bind mount。

## 环境变量

复制 `.env.example` 后按本地环境调整变量。示例值仅为本地占位，不包含真实密钥。
