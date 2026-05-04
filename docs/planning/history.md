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
