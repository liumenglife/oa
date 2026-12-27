# 当前任务状态 (Current Planning)

## 1. 主目标
- [✓] 根据 `docs/specifications/oa-mvp-user-requirements.md` 与 `docs/superpowers/specs/2026-05-03-oa-mvp-design.md` 完成企业 OA 原型系统 MVP 全部 5 批规划交付，并通过完整单测、构建与真机全链路 QA 验收。

## 2. 成功定义
- [✓] 用户需求被拆解为边界清晰、可实施、可验证的 MVP 设计规格与分批实施计划。
- [✓] 第 1 批（最小可运行 OA 闭环）：已交付并合并至 `main`（PR #1～#18）。
- [✓] 第 2 批（可配置无限层级组织树 + BPM 引擎底座 + 转办/退回任意历史节点/抄送/12 小时催办）：已交付并合并至 `main`（PR #19～#27）。
- [✓] 第 3 批（图形化 `@xyflow/react` BPM 流程设计器 + 多业务表单模板 + 通用 OA 公文自由流 + 精简企业门户首页 + GB/T 9704 国标红头文件套红排版 + Word 所见即所得编辑与下架编辑重发 + 生产模式减负提速）：已交付并合并至 `main`（PR #28～#35）。
- [✓] 第 4 批（开放接口与外部系统集成：API Key 鉴权、幂等防重试、附件接入、状态查询、终审 HMAC Webhook 签名回调与 `/admin/integrations` 管理后台）：已交付并合并至 `main`（PR #36）。
- [✓] 第 5 批（治理与体验补全：细粒度 RBAC 权限点全链路落地、审计日志中心 `/admin/audit` 与 CSV 导出、登录退出审计落库、公文与门户全局检索筛选、规划文档归档）：已收官。

## 3. 非目标（MVP 之外）
- 复杂统计报表与 BI 数据大屏。
- 企微 / 钉钉 / 飞书深度免登与第三方推送集成。
- 国家密码管理局合规 CA 数字证书签章（当前已提供 GB/T 9704 标准套红排版与打印）。

## 4. 当前阶段
- [✓] 第 1 批：最小可运行 OA 闭环
- [✓] 第 2 批：企业级 BPM 流程底座与组织架构
- [✓] 第 3 批：图形化流程设计器、自由流、企业门户与国标红头文件
- [✓] 第 4 批：开放接口与外部系统集成
- [✓] 第 5 批：治理与体验补全（收官批次）

## 5. 第 5 批任务清单
- [✓] Task 5.1：新增 0024 增量迁移，补齐 10 项细粒度 RBAC 权限点、`current_user_has_permission` 函数、配套 RLS 策略、`record_auth_audit_log` RPC 与审计索引。
- [✓] Task 5.2：升级会话查询 `getCurrentSession()`、`lib/permissions.ts`、`Sidebar`、`AdminShell`、全部管理页面与 Server Actions 真正落地细粒度 RBAC 权限点校验（含 `document:create` 与管理模块按权限独立授权）。
- [✓] Task 5.3：实现审计日志中心 `/admin/audit` 与导出接口 `GET /api/admin/audit/export`（UTF-8 BOM 防公式注入 CSV），补齐登录/退出与组织/用户/角色管理审计事件落库。
- [✓] Task 5.4：为「我发起的」「待办事项」「已办事项」「抄送我的」「草稿箱」及门户首页 `/home`、信息发布 `/admin/publish` 增强多维检索与筛选。
- [✓] Task 5.5：同步归档规划文档、通过 lint/typecheck/test/build 门禁、重构建 `oa-app` 完成本地真机端到端 QA 并合并 PR。

## 6. 历史任务归档
- 第 1～4 批全部任务记录与关键里程碑已完整归档至 [history.md](history.md)。

## 7. 当前阻塞
- 无。OA MVP 5 批规划已全部完成交付，后续如有增值需求（如统计报表、电子印章视觉效果、移动端优化等）可另起迭代批次推进。
