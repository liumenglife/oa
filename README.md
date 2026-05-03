# OA MVP

这是企业 OA MVP 的最小运行骨架，目标技术栈为 `Next.js 15 App Router`、`React 19`、`TypeScript`、`Supabase` 与 `Docker`。当前版本只建立运行基线和首页，不包含登录、审批、数据模型等后续业务功能。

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

## Docker 与 Supabase 占位

`docker-compose.yml` 先提供可扩展的本地服务结构：

- `app`：Next.js 应用容器。
- `supabase-db`：后续 Supabase 本地数据库占位。
- `supabase-kong`：后续 Supabase API 网关占位，当前没有挂载 Kong 声明式配置，不能作为可用的 Supabase endpoint。

这些服务只作为后续迁移、鉴权和存储任务的扩展基线，不代表完整 Supabase 本地栈已经接入。后续需要 Supabase Auth、Storage、REST API 或 Realtime 时，应替换为正式的 Supabase local stack 编排。

## 环境变量

复制 `.env.example` 后按本地环境调整变量。示例值仅为本地占位，不包含真实密钥。
