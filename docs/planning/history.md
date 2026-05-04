# 历史任务归档 (Task History)

## 1. 归档规则
- 这里保存所有已经从 current.md 迁移出来的任务批次。
- 每个批次都要保留原始状态，至少包含 `[✓]`、`[•]` 和 `[ ]` 标记。
- 不要把历史批次继续留在 current.md。

## 2. 历史批次

### Task 9 收口快照
- [✓] Task 9: 实现公文草稿保存、提交与审批前撤回的持久化闭环。
- **commit**: `e12b809 feat: persist auth admin and document draft flow`
- **完成状态**: 规格 QA 通过，代码质量 QA 通过；已按用户要求在 Task 全绿后完成自动 commit。
- **验证证据摘要**: migration `supabase/migrations/20260505_0003_document_persistence_rpcs.sql` 已应用；数据库确认 RPC `save_document_draft`、`submit_document_draft`、`withdraw_submitted_document` 存在；`pnpm run typecheck` 通过；`pnpm test` 通过 23 个测试文件 / 112 个测试；gstack + DB 验证保存草稿为 `draft`、提交为 `in_department_review` 且生成 `pending department_review` task、撤回为 `withdrawn` 且 task `withdrawn`。
- **归档说明**: 本条仅为 Task 9 收口快照；当前批次仍在 `current.md` 中继续推进 Task 10-13，未迁移整个批次。

### Task 10 收口快照
- [✓] Task 10: 实现两级审批通过、驳回到起草与权限校验的持久化闭环。
- **commit**: `d62230f feat: persist document approval workflow`
- **完成状态**: 规格 QA 通过，代码质量 QA 多轮修复后通过；已按用户要求在 Task 全绿后完成自动 commit。
- **验证证据摘要**: migration `supabase/migrations/20260506_0004_approval_workflow_rpcs.sql`、`supabase/migrations/20260507_0005_document_template_key_fix.sql`、`supabase/migrations/20260508_0006_document_template_key_data_fix.sql`、`supabase/migrations/20260509_0007_approval_task_trigger_fix.sql` 已应用到常驻 Supabase；数据库确认 RPC `approve_document_task(uuid, uuid)` 和 `reject_document_task(uuid, uuid, text)` 存在；主会话真实 API/DB 验证员工提交后进入 `in_department_review` 并生成部门审批 `pending` task，部门主管通过后进入 `in_final_review` 并生成 admin `final_review` pending task，管理员终审通过后文档为 `approved` 且 `current_task_id` 清空，部门主管驳回后文档回 `draft` 且 task 为 `rejected`；`pnpm run typecheck` 通过；`pnpm test` 通过 27 个测试文件 / 137 个测试。
- **归档说明**: 本条仅为 Task 10 收口快照；当前批次仍在 `current.md` 中继续推进 Task 11-13，未迁移整个批次。

### Task 11 收口快照
- [✓] Task 11: 实现附件上传与下载。
- **commit**: `9008652 feat: add document attachment storage`
- **完成状态**: 规格 QA 通过，代码质量 QA 修复后通过；已按用户要求在 Task 全绿后完成自动 commit。
- **验证证据摘要**: migration `supabase/migrations/20260510_0008_attachment_storage.sql` 已应用到常驻 Supabase；Storage bucket `oa-attachments` 已确认私有、10MB、MIME 白名单；真实 Storage 验证员工 token 上传 `text/plain` 附件对象成功，写入 `attachments` 记录成功，生成 signed URL 成功，下载 signed URL 返回原内容 `Task 11 attachment verification`；`pnpm run typecheck` 通过；`pnpm test` 通过 28 个测试文件 / 154 个测试。
- **归档说明**: 本条仅为 Task 11 收口快照；当前批次仍在 `current.md` 中继续推进 Task 12-13，未迁移整个批次。

### Task 12 收口快照
- [✓] Task 12: 实现站内通知和基础审计事件的持久化验收。
- **commit**: `ebb7180 feat: persist notifications and audit events`
- **完成状态**: 规格 QA 通过，代码质量 QA 修复后通过；已按用户要求在 Task 全绿后完成自动 commit。
- **验证证据摘要**: migration `supabase/migrations/20260511_0009_notification_audit_events.sql` 已应用到常驻 Supabase；`pnpm run typecheck` 通过；`pnpm test` 通过 31 个测试文件 / 170 个测试；真实 DB 验证提交后写 `document.draft_saved`、`document.submitted` 审计和“部门主管审批待办”通知，部门主管通过后写 `approval.department_approved` 审计和“行政终审待办”通知，管理员终审通过后写 `approval.final_approved` 审计和“公文已通过”通知。
- **归档说明**: 本条仅为 Task 12 收口快照；当前批次仍在 `current.md` 中继续推进 Task 13，未迁移整个批次。

### Task 13 / 批次 1 收口快照
- [✓] Task 13: 完成第 1 批规格级端到端验收与 QA 复审。
- **commit**: `0e9dd8b test: verify batch one workflow`
- **完成状态**: Task 13 已完成，最终独立 QA 通过；批次 1 Task 7-13 已全部完成。
- **最终门禁**: 已串行通过 `pnpm run lint`、`pnpm run typecheck`、`pnpm test` 34 files / 192 tests、`pnpm run test:e2e`、`pnpm run test:e2e:auth`、带本地 Supabase env 的 `pnpm run test:e2e:batch1`。
- **QA 结论**: 第 1 批规格级端到端验收与 QA 复审通过。
- **下一步**: 创建面向 `main` 的 PR，不合并，返回 PR 链接和 CI 状态。
- **归档说明**: 本条仅追加 Task 13 / 批次 1 收口快照；未迁移整个 current 批次，以保留恢复上下文。
