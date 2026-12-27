# OA MVP 第 2 批：流程能力增强设计方案与 PR 拆分计划

本方案依据 [OA MVP 设计规格](../specs/2026-05-03-oa-mvp-design.md) 第 3.2 节与第 14 节编写，遵循**增量演进、不重做第 1 批核心表结构**原则，覆盖全部 5 项流程增强能力：

- 转办 / 委派
- 抄送与「抄送我的」
- 退回任意历史节点
- 催办与防刷冷却
- 全生命周期流程轨迹增强

---

## 一、增量数据模型与权限设计

### 1. `approval_tasks` 增量字段与状态扩展
不改动原有表结构与历史数据，仅做兼容扩展：
- `task_status` 允许值扩展：`pending`、`approved`、`rejected`、`withdrawn`、`skipped` + 新增 **`transferred`（已转办）**、**`returned`（已退回）**
- `decision` 允许值扩展：`approved`、`rejected`、`withdrawn` + 新增 **`transferred`**、**`returned`**
- 新增追溯列：
  - `delegated_from_id uuid references public.profiles(id) on delete set null`：记录由哪位审批人转办而来
  - `target_step_key text`：记录退回操作的目标节点标识（如 `draft`、`department_review`）

### 2. 新增 `document_cc_recipients`（抄送表）
| 字段 | 类型 | 约束 / 说明 |
| --- | --- | --- |
| `id` | `uuid` | 主键 |
| `document_id` | `uuid` | 外键 `documents(id) on delete cascade` |
| `recipient_id` | `uuid` | 外键 `profiles(id) on delete cascade` |
| `added_by` | `uuid` | 外键 `profiles(id)`，记录谁添加了抄送 |
| `note` | `text` | 抄送附言，默认 `''` |
| `read_at` | `timestamptz` | 抄送人确认已阅时间 |
| `created_at` | `timestamptz` | 创建时间 |

- 唯一约束：`unique (document_id, recipient_id)`（重复抄送自动幂等去重）。
- **权限联动**：更新 `public.current_user_can_access_document(document_id)`，将 `document_cc_recipients.recipient_id = current_profile_id()` 纳入只读访问权限。被抄送人天然具备查看公文详情、完整轨迹及附件在线预览/下载权限，且受发起人校验与任务校验双重约束，**严格只读，不可编辑、撤回或审批**。

### 3. 新增 `document_reminders`（催办记录表）
| 字段 | 类型 | 约束 / 说明 |
| --- | --- | --- |
| `id` | `uuid` | 主键 |
| `document_id` | `uuid` | 外键 `documents(id) on delete cascade` |
| `approval_task_id` | `uuid` | 外键 `approval_tasks(id) on delete cascade` |
| `sender_id` | `uuid` | 催办人（发起人） |
| `recipient_id` | `uuid` | 被催办的当前待办处理人 |
| `message` | `text` | 催办附言 |
| `created_at` | `timestamptz` | 催办时间（用于服务端 30 分钟防抖冷却校验） |

### 4. 安全人员选择 RPC：`list_selectable_profiles()`
当前普通用户在 RLS 下无法读取全公司通讯录，新增 `security definer` 函数 `public.list_selectable_profiles()`：
- 仅面向已登录用户返回 `status = 'active'` 的最小字段：`id`、`name`、`department_name`、`role_name`。
- 用于转办对象下拉与抄送人员多选，不暴露敏感账号字段。

---

## 二、五大能力业务规则与交互设计

### 1. 转办 / 委派（`transfer_document_task`）
- **操作角色**：当前处于 `pending` 状态的待办任务处理人。
- **业务规则**：
  - 转办对象必须为启用状态用户，**不可转办给自己，也不可转办给公文发起人本人**（保持利益回避）。
  - 必须填写转办原因（非空校验）。
- **状态流转**：
  - 原任务更新为 `task_status = 'transferred', decision = 'transferred', comment = reason, acted_at = now()`。
  - 同 `step_key` 下新建一条 `pending` 任务指派给目标处理人，并写入 `delegated_from_id = actor_profile_id`，同步更新 `documents.current_task_id`。
- **通知与审计**：向新处理人发送「审批转办待办」，向发起人发送「审批任务已转办」，审计日志记 `approval.transferred`。

### 2. 退回任意历史节点（`return_document_task`）
- **操作角色**：当前待办任务处理人。
- **可选目标节点**（按当前节点动态提供）：
  - 部门审批节点（`department_review`）：可退回至 **起草人（`draft`）**。
  - 行政终审节点（`final_review`）：可退回至 **起草人（`draft`）** 或 **部门主管审批（`department_review`）**（自动回指此前执行该部门审批的历史处理人；若无则回退至发起人所在部门主管）。
- **业务规则**：
  - 退回原因必填。
  - 退回至 `draft`：公文状态置为 `draft`、`current_step = '起草中'`、`current_task_id = null`，发起人可修改正文/附件并重提。
  - 退回至 `department_review`：公文状态回退为 `in_department_review`、`current_step = '部门主管审批'`，为目标部门主管生成新 `pending` 待办任务并更新 `current_task_id`。
- **通知与审计**：退回起草通知发起人；退回部门审批时同步通知部门主管（`公文退回重审`）与发起人（`公文已退回上一节点`），审计日志记 `approval.returned`。
- **界面交互**：审批面板统一保留「通过」「退回（可选目标节点，默认退回到起草）」「转办给他人」清晰操作区，避免按钮堆砌。

### 3. 抄送与「抄送我的」（`add_document_cc_recipients` + `mark_cc_read`）
- **操作角色**：公文发起人（草稿/流转中/已完成均可）、当前审批人、或管理员。
- **交互入口**：
  - 公文详情页新增「抄送」区域：展示已抄送人员列表与「已阅 / 未阅」状态；有权限者可选择并追加抄送人员及附言。
  - 左侧导航「核心办公」新增 **「抄送我的」**（`/documents/cc`），工作台统计卡增加「抄送我的」入口卡片。
  - 抄送人在列表或详情页可一键「标记已阅」（打开详情页也提供便捷已阅按钮）。
- **通知与审计**：向新增抄送人发送「公文抄送通知」，审计日志记 `document.cc_added`。

### 4. 催办（`remind_document_task`）
- **操作角色**：公文发起人（仅在公文处于 `in_department_review` 或 `in_final_review` 且存在待办任务时可见）。
- **防刷机制**：服务端校验针对同一 `approval_task_id` **30 分钟内仅允许催办 1 次**，冷却期内返回剩余等待时间提示，杜绝高频刷屏。
- **交互入口**：公文详情页右上角与「我发起的」列表展示「催办」按钮（支持默认附言或自定义简短附言），同时展示「已催办 N 次 / 最近催办时间」。
- **通知与审计**：向当前待办审批人发送「审批催办」站内通知，写入 `document_reminders` 与 `audit_logs`（`document.reminded`）。

### 5. 流程轨迹增强
- 将公文详情页原「审批记录」升级为结构化 **「流程轨迹」时间线**：
  - 统一聚合草稿提交、审批通过、驳回/退回（含目标节点与原因）、转办（含原处理人 → 新处理人及原因）、撤回、抄送、催办等全生命周期关键事件。
  - 当前待办节点高亮展示「等待处理人」与已等待时长（如「已等待 2 小时」），时间列采用 `tabular-nums` 等宽对齐。
  - 保持浅色瑞士极简平面风格，纯简体中文，禁止 Emoji。

---

## 三、PR 拆分与交付计划

为确保每个变更小步可控、测试完整且可独立验收，第 2 批拆分为 **4 个 PR** 顺序交付：

```mermaid
flowchart LR
  PR1["PR 1: 数据底座 + 通讯录RPC + 流程轨迹增强"] --> PR2["PR 2: 转办/委派 + 退回任意历史节点"]
  PR2 --> PR3["PR 3: 抄送管理 + 抄送我的页面"]
  PR3 --> PR4["PR 4: 催办防抖 + 第2批全流程浏览器QA"]
```

| 阶段 | 分支名 | 核心交付内容 | 验收标准 |
| --- | --- | --- | --- |
| **PR 1** | `feat/batch2-foundation-timeline` | 增量数据库迁移（`approval_tasks` 扩展、`document_cc_recipients`、`document_reminders`、`list_selectable_profiles`、RLS 联动）+ 公文详情全生命周期时间线组件 + 单测 | 本地迁移应用成功、既有 207 用例全绿 + 新增轨迹与迁移测试通过 |
| **PR 2** | `feat/batch2-transfer-and-return` | `transfer_document_task` / `return_document_task` 原子 RPC + 通知标题提取兼容 + 审批面板支持转办与退回指定节点 + 已办/轨迹适配 | 浏览器实测「主管转办他人审批」与「终审退回部门主管重审」全链路通过 |
| **PR 3** | `feat/batch2-cc-recipients` | `add_document_cc_recipients` / `mark_cc_read` RPC + 详情页抄送面板 + `/documents/cc` 抄送我的页面 + 导航与工作台统计 | 浏览器实测抄送添加、被抄送人只读查看与附件预览下载、已阅标记全部通过 |
| **PR 4** | `feat/batch2-remind-and-qa` | `remind_document_task` RPC（含 30 分钟冷却防刷）+ 详情页与「我发起的」催办交互 + 第 2 批全流程回归验收 | 浏览器实测催办通知送达、30 分钟冷却拦截、轨迹展示与全量测试通过 |

---

## 四、待确认的设计细节

在开始实施 PR 1 之前，请确认以下两点默认决策是否符合预期：

1. **催办冷却时长**：默认设为 **30 分钟**（同一待办节点 30 分钟内不可重复催办）。
2. **退回交互整合**：审批面板中将原有的「驳回到起草」统一升级为「退回指定节点」（一审默认退回到起草，终审下拉选择「起草人」或「部门主管审批」），或拆分为两个独立按钮。
