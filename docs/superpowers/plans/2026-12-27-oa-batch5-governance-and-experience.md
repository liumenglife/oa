# 企业 OA 第 5 批：治理与体验补全实施计划

> 创建日期：2026-12-27  
> 对应路线图：OA MVP 第 5 批（收官批次）  
> 目标分支：`feat/batch5-governance-and-experience`

## 1. 本批目标

完成 OA 原型系统 MVP 5 批规划的收官工作，补齐系统治理、细粒度 RBAC 权限落地、全局检索筛选体验与规划文档归档：

1. **细粒度 RBAC 权限点全链路落地**
   - 补齐数据库 `permissions` 字典（共 10 项业务与管理权限点），自动授予 `admin` 角色兜底。
   - 新增数据库 `current_user_has_permission(permission_key)` 函数与配套 RLS 策略，实现数据库纵深防御。
   - 升级 `getCurrentSession()` 一次性查询并缓存当前用户权限集合；升级 `lib/permissions.ts`、`Sidebar`、`AdminShell`、管理后台各页面与关键 Server Actions 按细粒度权限点鉴权（支持将「审计日志」「信息发布」「流程设计」「开放接口」等模块独立授权给自定义业务角色或部门主管，同时 `document:create` 控制公文起草能力）。
2. **审计日志管理后台与登录退出审计**
   - 新增 `/admin/audit` 页面与 `GET /api/admin/audit/export` 导出接口，支持按关键词、事件类别/动作、操作人、时间范围服务端筛选、分页查阅详情与 UTF-8 BOM 安全 CSV 导出（防公式注入）。
   - 新增 `record_auth_audit_log` RPC，并在 `loginWithClient` / `logoutWithClient` 落库 `auth.login` 与 `auth.logout` 事件；同时在组织、用户、角色变更动作中补充审计落库。
3. **公文列表与门户发文全局检索与筛选增强**
   - 为「我发起的」「待办事项」「已办事项」「抄送我的」「草稿箱」增加实时多维检索筛选栏（关键词、状态/审批结果/阅览状态、紧急程度、流程模板、起止日期、一键重置与命中计数）。
   - 为门户首页 `/home` 信息发布区与管理端 `/admin/publish` 已发布列表增加关键词、栏目与状态筛选。
4. **规划文档与里程碑归档同步**
   - 全面更新 `docs/planning/current.md`、`docs/planning/history.md`、`docs/planning/decisions.md`、`docs/docs-overview.md`，完整归档第 1～5 批里程碑与架构决策。

## 2. 数据库迁移

- 增量迁移文件：`supabase/migrations/20260526_0024_audit_and_rbac_permissions.sql`
- 严禁对本地库执行 `db:reset`，增量执行并写入 `supabase_migrations.schema_migrations` 及执行 `notify pgrst, 'reload schema'`。

## 3. 验证与交付门禁

1. 单元测试：`lib/permissions.test.ts`、`lib/audit-queries.test.ts`、`lib/list-filters.test.ts`、`supabase/migrations.test.ts` 及全部既有测试套件全绿。
2. 静态质量：`pnpm run lint`、`pnpm run typecheck`、`pnpm run build` 全绿。
3. 本地运行态验收：通过 `pnpm run app:rebuild` 刷新 `http://localhost:3008`，实测：
   - 登录/退出写入 `auth.login` / `auth.logout` 并在 `/admin/audit` 可查、可筛、可导出 CSV；
   - 在 `/admin/roles` 将 `admin:view_audit` 授予 `department_manager` 后，`manager@example.com` 可看到「审计日志」菜单并进入 `/admin/audit` 查阅，而无法访问未授权的 `/admin/integrations`（回收权限后恢复原状）；
   - 公文列表（我发起的/待办/已办/抄送/草稿）及门户 `/home`、`/admin/publish` 检索筛选零报错且响应流畅。
