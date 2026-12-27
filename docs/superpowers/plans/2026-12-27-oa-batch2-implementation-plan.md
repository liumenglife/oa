# OA MVP 第 2 批：企业级 BPM 流程底座、HR 组织寻人与可视化配置实施计划

本方案参考主流企业 OA（蓝凌 EKP / LBPM 范式）架构重构第 2 批蓝图，确立 **「HR 组织体系 + BPM 流程引擎底座 + 可视化多业务流程配置 + 审批协同动作」** 的分层架构，替代第 1 批写死两级串行的原型实现。

---

## 一、架构理念纠正与核心设计原则

1. **OA 是运行在 BPM 底座之上的业务应用**：
   - 流程定义不再是“写死的 N 级数组”，而是基于 **有向图（Nodes + Edges）** 的 BPM 模型，原生支持：
     - **节点类型**：发起节点（`start`）、人工审批节点（`approval`）、自动抄送节点（`cc`）、条件分支网关（`condition`）、并行分支/汇聚网关（`parallel_split` / `parallel_join`）、结束节点（`end`）。
     - **节点内多人协同模式**：**串行（`serial` 排队审）**、**并行或签（`any` 抢着审，一人通过即过）**、**会审/会签（`all` 全员通过才过）**。
2. **流程寻人必须与真实 HR 组织树和汇报线深度挂钩**：
   - 组织部门具备明确层级 `org_level`（`0` 公司/集团 → `1` 一级部门/中心 → `2` 二级部门 → `3` 三级团队/小组）与部门负责人 `manager_id`。
   - 员工个人具备独立的 **直属主管汇报线（`direct_manager_id`）** 与 **岗位/职衔（`job_title`）**。
   - **动态寻人示例**：
     - 节点配置「直属主管」→ 引擎沿员工 `direct_manager_id` 路由到张三；
     - 节点配置「一级部门长」→ 引擎沿发起人所在部门的父级树向上回溯至 `org_level = 1` 的部门，自动路由到该一级部门总监李四；
     - 节点配置「财务角色线 + 会审」→ 引擎解析出角色线下的全部在职财务人员，并按会审模式同时下发工作项。
3. **运行态并发安全与实例快照隔离**：
   - 提交审批时，流程实例固化当前版本的 `graph_snapshot`，管理员后续修改模板不影响在途与已归档单据。
   - 会审、并行或签、并行分支均可能同时存在多个活跃待办工作项（Workitems），运行态以 `workflow_instances` → `workflow_node_runs` → `approval_tasks` 三层建模，而非依赖单值 `current_task_id`。
4. **已对齐的业务规则**：
   - **催办冷却**：同一待办工作项 **12 小时内** 仅允许催办 1 次（服务端强校验）。
   - **退回统一**：「驳回到起草」即「退回起草节点」；后续节点可下拉退回至「起草节点」或此前任意已完成的历史审批节点。

---

## 二、HR 组织体系与 BPM 数据模型

### 1. HR 组织与人员增强
- **`departments` 增量列**：
  - `org_level integer not null default 1`：`0` 公司/集团、`1` 一级部门、`2` 二级部门、`3` 三级部门/小组（支持按父级自动推算并允许管理员调整）。
- **`profiles` 增量列**：
  - `direct_manager_id uuid references public.profiles(id) on delete set null`：员工在 HR 汇报线中的直属主管（独立于部门负责人）。
  - `job_title text not null default ''`：岗位/职衔（如「前端工程师」「研发总监」「财务经理」）。
- **受控通讯录 RPC：`list_selectable_profiles()`**：
  - 面向已登录用户返回启用状态（`status = 'active'`）人员的最小展示字段：`id`、`name`、`job_title`、`department_id`、`department_name`、`org_level`、`role_keys`、`role_names`。

### 2. BPM 流程定义层（`document_templates` 升级）
在保留 `document_templates` 兼容第 1 批的前提下增量扩展：
- `version integer not null default 1`：模板发布版本号。
- `fields jsonb`：自定义业务表单字段定义（`text`、`textarea`、`number`、`date`、`select`，含标签、必填、选项与排序）。
- `workflow_graph jsonb`：BPM 流程图定义，结构如下：

```json
{
  "nodes": [
    { "id": "start", "type": "start", "name": "发起申请" },
    {
      "id": "node_direct_mgr",
      "type": "approval",
      "name": "直属主管审批",
      "approvalMode": "serial",
      "emptyAssigneeStrategy": "skip",
      "assigneeRule": { "type": "direct_manager", "fallbackToDeptManager": true },
      "allowTransfer": true,
      "allowReturn": true
    },
    {
      "id": "node_cond_amount",
      "type": "condition",
      "name": "采购金额判断"
    },
    {
      "id": "node_level1_mgr",
      "type": "approval",
      "name": "一级部门长审批",
      "approvalMode": "serial",
      "assigneeRule": { "type": "department_manager_by_level", "orgLevel": 1 },
      "allowTransfer": true,
      "allowReturn": true
    },
    {
      "id": "node_parallel_split",
      "type": "parallel_split",
      "name": "财务法务并行审核"
    },
    {
      "id": "node_finance",
      "type": "approval",
      "name": "财务会审",
      "approvalMode": "all",
      "assigneeRule": { "type": "role_line", "roleKey": "finance" },
      "allowTransfer": true,
      "allowReturn": true
    },
    {
      "id": "node_legal",
      "type": "approval",
      "name": "法务审批",
      "approvalMode": "any",
      "assigneeRule": { "type": "role_line", "roleKey": "legal" },
      "allowTransfer": true,
      "allowReturn": true
    },
    {
      "id": "node_parallel_join",
      "type": "parallel_join",
      "name": "并行汇合"
    },
    {
      "id": "node_cc_admin",
      "type": "cc",
      "name": "抄送行政备案",
      "assigneeRule": { "type": "role_line", "roleKey": "admin" }
    },
    { "id": "end", "type": "end", "name": "流程结束" }
  ],
  "edges": [
    { "id": "e1", "source": "start", "target": "node_direct_mgr" },
    { "id": "e2", "source": "node_direct_mgr", "target": "node_cond_amount" },
    {
      "id": "e3",
      "source": "node_cond_amount",
      "target": "node_level1_mgr",
      "label": "金额 > 10000 元",
      "condition": { "field": "estimated_amount", "operator": "gt", "value": 10000 }
    },
    {
      "id": "e4",
      "source": "node_cond_amount",
      "target": "node_cc_admin",
      "label": "默认分支（≤ 10000 元）",
      "isDefault": true
    },
    { "id": "e5", "source": "node_level1_mgr", "target": "node_parallel_split" },
    { "id": "e6", "source": "node_parallel_split", "target": "node_finance" },
    { "id": "e7", "source": "node_parallel_split", "target": "node_legal" },
    { "id": "e8", "source": "node_finance", "target": "node_parallel_join" },
    { "id": "e9", "source": "node_legal", "target": "node_parallel_join" },
    { "id": "e10", "source": "node_parallel_join", "target": "node_cc_admin" },
    { "id": "e11", "source": "node_cc_admin", "target": "end" }
  ]
}
```

### 3. 7 种 HR 组织动态寻人规则（`assigneeRule`）
| 策略类型 | 含义 | 动态解析逻辑 |
| --- | --- | --- |
| `direct_manager` | 发起人直属主管 | 取 `profiles.direct_manager_id`（可配置为空时回退至所属部门负责人） |
| `department_manager_by_level` | 指定层级部门长 | 沿发起人所属部门父链向上回溯至 `org_level = N` 的部门并取其 `manager_id`（如 `org_level = 1` 即一级部门长） |
| `current_department_manager` | 发起人本部门负责人 | 取发起人所在直属部门的 `manager_id` |
| `multi_level_managers` | 逐级向上汇报链 | 从直属主管向上递归收集直至指定 `org_level` 部门长，配合串行模式逐级审批 |
| `role_line` | 组织角色线 | 解析指定业务角色（如财务/法务/行政/总经理）下全部在职成员，可限定同组织或全公司 |
| `specific_users` | 指定固定人员 | 指定 1~N 名在职人员，配合串行/并行或签/会审模式 |
| `initiator_self` | 发起人本人 | 用于回执确认或归档确认节点 |

- **空处理人/利益回避策略**：自动过滤停用账号与发起人本人（`initiator_self` 除外）；解析为空时按节点配置执行「自动跳过进入下一节点」「回退管理员兜底」或「阻断提交并给出清晰提示」。

### 4. BPM 运行态三层表结构
1. **`workflow_instances`（流程实例表）**：
   - `id`、`document_id`（关联公文/业务单据）、`template_id`、`template_version`、`graph_snapshot jsonb`、`status`（`running` / `completed` / `returned_to_draft` / `withdrawn` / `terminated`）、`started_at`、`completed_at`。
2. **`workflow_node_runs`（节点执行实例表）**：
   - `id`、`instance_id`、`document_id`、`node_id`、`node_type`、`node_name`、`approval_mode`（`serial` / `any` / `all`）、`branch_key`、`status`（`active` / `completed` / `returned` / `cancelled`）、`entered_at`、`completed_at`。
3. **`approval_tasks`（人工工作项表，平滑扩展）**：
   - 新增列：`node_run_id uuid references public.workflow_node_runs(id) on delete cascade`、`sequence_no integer not null default 0`、`step_name text`、`delegated_from_id uuid references public.profiles(id)`、`target_node_id text`。
   - `task_status` 扩展：`pending`（待处理）、`waiting`（串行排队中）、`approved`、`rejected`、`returned`、`transferred`、`withdrawn`、`skipped`、`cancelled`（或签/退回/并行取消）。
4. **`documents` 增量列**：
   - `form_data jsonb not null default '{}'::jsonb`：自定义业务表单数据。
   - `active_instance_id uuid references public.workflow_instances(id) on delete set null`：当前最新流程实例。
   - `status` 扩展支持 `in_review`（通用 BPM 审批中），同时完整兼容旧数据 `in_department_review` / `in_final_review`。
5. **`document_cc_recipients`（抄送表）** 与 **`document_reminders`（催办表）**：
   - `current_user_can_access_document(document_id)` 纳入抄送人只读访问。
   - 催办表服务端强制校验同 `approval_task_id` 距上次催办必须 ≥ **12 小时**。

---

## 三、PR 拆分与渐进交付计划（5 个 PR）

```mermaid
flowchart LR
  PR1["PR 1: HR组织体系底座 + 后台组织/用户/角色增强"] --> PR2["PR 2: BPM引擎核心 + 组织寻人 + 流程轨迹增强"]
  PR2 --> PR3["PR 3: 可视化BPM流程图与表单设计器 + 多业务发起中心"]
  PR3 --> PR4["PR 4: 转办/委派 + 退回任意历史节点"]
  PR4 --> PR5["PR 5: 自动/手动抄送 + 12h催办 + 第2批全链路QA"]
```

| 阶段 | 分支名 | 核心交付内容 | 验收标准 |
| --- | --- | --- | --- |
| **PR 1** | `feat/batch2-hr-org-and-admin` | 数据库迁移：`departments.org_level`、`profiles.direct_manager_id`、`profiles.job_title`、`list_selectable_profiles()`；升级后台 `/admin/organization`（树形层级缩进、编辑层级/上级防环/部门负责人、删除空部门）、`/admin/users`（创建/编辑姓名岗位直属主管部门角色/启停登录拦截/重置密码/筛选）、`/admin/roles`（新建自定义业务角色线如财务/法务/总经理） | 浏览器实测搭建多级部门树（公司→一级部门→二级部门）与直属主管汇报线、新建业务角色、停用账号拦截登录 |
| **PR 2** | `feat/batch2-bpm-engine-core` | 数据库迁移：`workflow_instances`、`workflow_node_runs`、`document_cc_recipients`、`document_reminders`、`document_templates.workflow_graph/version`、`documents.form_data/active_instance_id`、`approval_tasks` 工作项扩展；实现 `lib/bpm/`（HR 组织寻人引擎 + 条件求值器 + BPM 图状态机：串行/并行或签/会审/条件分支/并行 Split-Join/自动抄送节点）+ 并发事务持久化；公文详情页升级为「BPM 流程进度图 + 全生命周期轨迹时间线」 | 纯引擎全覆盖单测（串行、并行或签、会审、条件分支、并行汇合、直属主管与一级部门长寻人）+ 第 1 批既有 207 用例全绿 |
| **PR 3** | `feat/batch2-visual-bpm-designer` | 后台新增 `/admin/workflows` 列表与可视化 BPM 流程图 + 表单设计器（结构化可视化节点画布：插入审批/抄送/条件分支/并行分支节点、配置 7 种 HR 组织寻人策略与串行/并行/会审模式、配置条件表达式与自定义表单字段）；内置「通用 OA 公文」「采购申请审批」「请假/外出审批」模板；升级 `/documents/new` 多业务发起中心与**提交前动态寻人结果预览**（实时展示直属主管张三 → 一级部门长李四等解析结果） | 浏览器实测可视化新建多分支采购流程 → 员工发起采购单实时看到解析后的审批人链路 → 按条件分支/并行/会审真实流转完成 |
| **PR 4** | `feat/batch2-transfer-and-return` | BPM 引擎与审批面板支持 **转办/委派**（保留所在节点串行/或签/会审语义）与 **退回任意历史节点**（统一「退回起草节点」与「退回历史审批节点」，自动取消同层并行/会审其余活跃工作项并重新激活目标节点）；更新已办列表与通知标题提取 | 浏览器实测多级审批中转办、终审退回历史节点重审、首节点退回起草节点修改重提全部通过 |
| **PR 5** | `feat/batch2-cc-remind-and-qa` | 流程自动抄送节点 + 详情页手动追加抄送 + 左侧导航「抄送我的」（`/documents/cc`）与工作台统计 + 已阅标记与只读保护；催办功能（**12 小时冷却强校验**）与「我发起的」催办交互；第 2 批全场景企业级浏览器端到端 QA 回归 | 浏览器全链路跑通 HR 组织树 + 多业务可视化流程 + 条件/并行/会审 + 转办 + 退回 + 抄送只读 + 12 小时催办冷却，全量 lint/typecheck/test 通过 |
