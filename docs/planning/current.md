# 当前任务状态 (Current Planning)

## 1. 主目标
- [•] 根据 `docs/specifications/oa-mvp-user-requirements.md` 推进 OA 原型系统 MVP 项目开发，先完成可确认的设计规格，再进入实施计划与编码阶段。

## 2. 成功定义
- [✓] 用户需求被拆解为边界清晰、可实施、可验证的 MVP 设计规格。
- [✓] 用户确认设计规格后，形成正式实施计划并按批次推进开发。
- [ ] 项目技术底座、核心 OA 流程闭环、基础权限、组织架构、模板、附件与外部接口达到需求文件定义的 MVP 范围。
- [✓] 第 1 批已通过对应测试、类型检查、lint 与 QA 审查后收口。
- [ ] 后续开发批次均通过对应测试、类型检查、lint 与 QA 审查后收口。

## 3. 非目标
- 不实现复杂统计报表与数据大屏。
- 不实现企微/钉钉/飞书深度免登与消息推送集成。
- 不实现复杂电子签章、水印能力。
- 首批不完整实现并行审批、会签审批、复杂自定义模板、外部系统 API 发起流程与终审回调；这些进入后续批次设计。
- 首批不实现转办/委派、抄送、退回任意历史节点。
- 首批流程模板只内置通用公文模板，不实现可视化模板编辑。
- 未经用户确认前，不直接进入编码实现。

## 4. 当前阶段
- [✓] 需求分析与架构设计 (Spec & Plan)
- [✓] 第 1 批核心代码开发
- [✓] 第 1 批测试与验证
- [•] 收尾 / PR 创建

## 5. 编码阶段任务清单
- [✓] Task 1: 建立项目骨架与运行基线。
- [✓] Task 2: 添加数据库 schema 与访问策略。
- [✓] Task 3: 实现认证、RBAC 与角色导航。
- [✓] Task 4: 实现公文起草与审批流。
- [✓] Task 5: 添加工作台列表、通知与审计。
- [✓] Task 6: 添加端到端验证与 QA 覆盖。
- [✓] Task 7: 实现真实登录与退出流程。
- [✓] Task 8: 实现组织架构、用户管理、角色与权限管理。
- [✓] Task 9: 实现公文草稿保存、提交与审批前撤回的持久化闭环。
- [✓] Task 10: 实现两级审批通过、驳回到起草与权限校验的持久化闭环。
- [✓] Task 11: 实现附件上传与下载。
- [✓] Task 12: 实现站内通知和基础审计事件的持久化验收。
- [✓] Task 13: 完成第 1 批规格级端到端验收与 QA 复审。

## 6. 子 Agent 执行协议
- 遇到可以独立完成的编码任务，优先采用 Subagent-Driven Development。
- 主 Agent 负责拆解、派发、回收结果和更新全局真相，子 Agent 只处理局部任务。
- 子 Agent 返回后，主 Agent 再更新 `current.md` 和 `decisions.md`。

## 7. 历史任务归档
- `history.md` 保存所有已迁移批次的任务列表，保留每个 Task 的状态和结论。
- current.md 只保留当前批次，历史批次一律移走。
- 迁移时保持 Superpowers Todo 风格：`[✓]` 完成，`[ ]` 未开始，`[•]` 进行中。

## 8. Todo 状态说明
- `[✓]` 代表完成
- `[ ]` 代表未开始
- `[•]` 代表正在执行

## 9. 当前正在做
- 正在收尾第 1 批，下一步创建面向 `main` 的 PR。

## 10. 已完成里程碑
- [✓] 已初始化 `docs/planning/current.md`、`docs/planning/history.md`、`docs/planning/decisions.md`。
- [✓] 已读取 OA MVP 用户需求并确认当前仓库尚未初始化为应用代码仓库。
- [✓] 已确认首批开发采用“闭环优先”策略。
- [✓] 已确认首批验收主路径采用“通用 OA 公文”。
- [✓] 已确认首批默认串行审批链为“两级审批”。
- [✓] 已确认首批审批动作采用“基础闭环”。
- [✓] 已确认首批管理员后台聚焦组织、用户、角色与授权管理。
- [✓] 已确认首批主界面采用“A. 左侧导航 + 工作台聚合”。
- [✓] 已确认完整 OA MVP 按 5 批路线推进。
- [✓] 已确认设计第一部分：范围与批次。
- [✓] 已确认设计第二部分：第 1 批系统架构与核心模块边界。
- [✓] 已确认设计第三部分：核心数据模型与流程状态机。
- [✓] 已确认设计第四部分：页面信息架构与用户主路径。
- [✓] 已确认设计第五部分：权限、安全、错误处理与验证策略。
- [✓] 已写入 OA MVP 设计规格初稿。
- [✓] 已获得用户对设计规格的最终确认。
- [✓] 已写入 OA MVP 实施计划。
- [✓] 已初始化 git 仓库、创建 main 基线提交，并创建 `.worktrees/oa-mvp-core` worktree。
- [✓] Task 1 已完成实现、规格审查和代码质量审查。
- [✓] Task 2 已完成实现、基线风险返工、规格审查和代码质量审查。
- [✓] Task 3 已完成实现、默认放权风险返工、规格审查和代码质量审查。
- [✓] Task 4 已完成实现、规格审查和代码质量审查。
- [✓] Task 5 已完成实现、权限过滤测试返工、构建缓存修复、规格审查和代码质量审查。
- [✓] Task 6 已完成 TDD 实现、规格审查、代码质量审查、质量返工与最终复审。
- [✓] Docker `http://localhost:3000/` 页面可用，E2E 与浏览器 QA 已统一切换为 gstack。
- [✓] 主会话已验证 `pnpm test` 通过 5 个测试文件 / 33 个测试，`pnpm run test:e2e` 通过 gstack 3000 核心页面与控制台错误检查。
- [✓] Task 7 已完成 TDD 修复、规格审查、代码质量审查、质量返工与复审；主会话验证 `pnpm run typecheck`、`pnpm test`、`pnpm run test:e2e` 通过，并已完成 gstack 真实登录/退出验证。
- [✓] Task 8 已完成管理端组织架构、用户管理、角色权限页面规格复审和代码质量复审；已修复用户分配和角色权限替换的原子性问题，新增并应用增量 migration `supabase/migrations/20260504_0002_admin_management_rpcs.sql` 到常驻 Supabase；数据库查询确认 RPC 存在；`pnpm run typecheck` 通过，`pnpm test` 通过 14 个测试文件 / 86 个测试；gstack 验证 `/admin/organization`、`/admin/users`、`/admin/roles` 可访问，用户分配保存和角色权限保存均无控制台业务错误。
- [✓] Task 9 已完成公文草稿保存、提交与审批前撤回持久化闭环；已提交 commit `e12b809 feat: persist auth admin and document draft flow`；规格 QA 和代码质量 QA 通过；migration `supabase/migrations/20260505_0003_document_persistence_rpcs.sql` 已应用；数据库确认 RPC `save_document_draft`、`submit_document_draft`、`withdraw_submitted_document` 存在；`pnpm run typecheck` 通过，`pnpm test` 通过 23 个测试文件 / 112 个测试；gstack + DB 验证保存草稿为 `draft`、提交为 `in_department_review` 且生成 `pending department_review` task、撤回为 `withdrawn` 且 task `withdrawn`。
- [✓] Task 10 已完成两级审批通过、驳回到起草与权限校验的持久化闭环；已提交 commit `d62230f feat: persist document approval workflow`；规格 QA 通过，代码质量 QA 多轮修复后通过；migration `supabase/migrations/20260506_0004_approval_workflow_rpcs.sql`、`supabase/migrations/20260507_0005_document_template_key_fix.sql`、`supabase/migrations/20260508_0006_document_template_key_data_fix.sql`、`supabase/migrations/20260509_0007_approval_task_trigger_fix.sql` 已应用到常驻 Supabase；数据库确认 RPC `approve_document_task(uuid, uuid)` 和 `reject_document_task(uuid, uuid, text)` 存在；主会话真实 API/DB 验证员工提交后进入 `in_department_review` 并生成部门审批 `pending` task，部门主管通过后进入 `in_final_review` 并生成 admin `final_review` pending task，管理员终审通过后文档为 `approved` 且 `current_task_id` 清空，部门主管驳回后文档回 `draft` 且 task 为 `rejected`；`pnpm run typecheck` 通过，`pnpm test` 通过 27 个测试文件 / 137 个测试。
- [✓] Task 11 已完成附件上传与下载；已提交 commit `9008652 feat: add document attachment storage`；规格 QA 通过，代码质量 QA 修复后通过；migration `supabase/migrations/20260510_0008_attachment_storage.sql` 已应用到常驻 Supabase；Storage bucket `oa-attachments` 已确认私有、10MB、MIME 白名单；真实 Storage 验证员工 token 上传 `text/plain` 附件对象成功，写入 `attachments` 记录成功，生成 signed URL 成功，下载 signed URL 返回原内容 `Task 11 attachment verification`；`pnpm run typecheck` 通过，`pnpm test` 通过 28 个测试文件 / 154 个测试。
- [✓] Task 12 已完成站内通知和基础审计事件的持久化验收；已提交 commit `ebb7180 feat: persist notifications and audit events`；规格 QA 通过，代码质量 QA 修复后通过；migration `supabase/migrations/20260511_0009_notification_audit_events.sql` 已应用到常驻 Supabase；真实 DB 验证提交后写 `document.draft_saved`、`document.submitted` 审计和“部门主管审批待办”通知，部门主管通过后写 `approval.department_approved` 审计和“行政终审待办”通知，管理员终审通过后写 `approval.final_approved` 审计和“公文已通过”通知；`pnpm run typecheck` 通过，`pnpm test` 通过 31 个测试文件 / 170 个测试。
- [✓] Task 13 已完成第 1 批规格级端到端验收与 QA 复审；已提交 commit `0e9dd8b test: verify batch one workflow`；最终独立 QA 通过。
- [✓] 批次 1 Task 7-13 已全部完成；最终门禁已串行通过：`pnpm run lint`、`pnpm run typecheck`、`pnpm test` 34 files / 192 tests、`pnpm run test:e2e`、`pnpm run test:e2e:auth`、带本地 Supabase env 的 `pnpm run test:e2e:batch1`。

## 11. 当前阻塞
- 无。

## 12. 活跃支线
- 无。

## 12.1 后续风险
- 后续批次尚未开始；本次收口不声称后续批次完成。

## 13. 下一步唯一动作
- 创建面向 `main` 的 PR，不合并，返回 PR 链接和 CI 状态。

## 14. 恢复提示
- Session 恢复时，请检查此文件的状态，并沿着“当前阶段”与“下一步唯一动作”继续推进。
