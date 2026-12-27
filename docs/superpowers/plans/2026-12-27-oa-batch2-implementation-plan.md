# OA MVP 第 2 批：企业级 BPM 底座、可配置组织树与图形化流程设计器实施计划

本方案参考蓝凌 EKP / LBPM 企业级 OA 架构，确立 **「可配置组织树体系 + BPM 流程引擎底座 + 图形化流程画布设计器 + OA 协同动作」** 的分层演进架构，彻底替代第 1 批写死两级串行的原型实现。

---

## 一、核心架构原则（参考蓝凌 EKP / LBPM）

1. **BPM 是底座，OA 是上层业务应用**：
   - 流程定义采用标准 **BPM 有向图（Nodes + Edges + 节点坐标布局）**，原生支持：
     - **节点类型**：开始节点（`start`）、人工审批节点（`approval`）、抄送节点（`cc`）、条件分支网关（`condition`）、并行分支网关（`parallel_split`）、并行汇聚网关（`parallel_join`）、结束节点（`end`）。
     - **多人审批模式（蓝凌标准）**：
       - **串行（`serial`）**：多个审批人按顺序依次排队审批，前一人通过后才流转给下一人。
       - **并行（`parallel`）**：多个审批人同时收到待办，任意一人审批通过即完成当前节点，其余未处理待办自动取消。
       - **会签 / 会审（`countersign`）**：多个审批人同时收到待办，必须全部通过节点才算通过；任一人退回即触发退回。
2. **后台可配置的任意层级组织树（非硬编码固定字段）**：
   - 参考蓝凌组织架构模型，在后台通过可视化树形管理自由配置整棵组织树：
     - **机构 / 部门树（`departments`）**：支持区分节点类型（`org_type`：`company` 机构/公司、`department` 部门）、无限层级父子挂接（动态计算在组织树中的深度，无需写死 3 级），每个节点可配置负责人（`leader_id` / `manager_id`）与上级领导。
     - **岗位体系（`org_positions`）**：可挂接在组织树任意部门节点下，支持配置岗位名称、所属部门、上级岗位与岗位成员（一人可任多岗，一岗可配多人）。
     - **人员（`profiles`）**：挂接在组织树节点下，可配置所属部门、关联岗位、直属领导（`direct_manager_id`）、启停状态与密码重置。
     - **角色线（`roles` + `profile_roles`）**：管理员可在后台自由新建维护跨部门业务角色线（如财务审核线、法务审批线、行政终审线），支持按组织范围/成员寻人。
3. **真正的图形化可视化 BPM 流程图画布（非传统下拉选择框）**：
   - 基于 `@xyflow/react` 构建类蓝凌 LBPM 风格的**交互式图形流程图画布**：
     - 左侧组件面板：拖入/添加开始、审批、抄送、条件分支、并行分支、并行汇聚、结束等图形节点。
     - 中间交互画布：支持节点自由拖拽排版、鼠标拉线连接（Drag & Connect）、缩放平移、网格背景、迷你导航图、条件连线标签与自动布局。
     - 右侧属性抽屉（Inspector）：选中任意节点或连线后，通过**组织树选择器**配置处理人规则（直属领导 / 组织树第 N 级部门负责人 / 本部门负责人 / 逐级向上汇报链 / 指定岗位 / 业务角色线 / 指定人员）、审批模式（串行 / 并行 / 会签）、空处理人策略及条件分支表达式。
   - **公文详情页同步内嵌只读实时流程图**：直接在单据详情页渲染该单据的 BPM 流程图，按节点状态实时高亮「已完成」「当前活跃处理中（展示当前处理人）」「未流转」，配合下方全生命周期轨迹时间线。
4. **已对齐的 OA 业务规则**：
   - **催办冷却**：同一待办工作项 **12 小时内** 仅允许催办 1 次（服务端强校验）。
   - **退回统一**：「驳回到起草」即「退回起草节点」；后续节点可下拉退回至「起草节点」或此前任意已完成的历史审批节点。

---

## 二、数据模型与 BPM 运行态设计

### 1. 可配置组织树体系
- **`departments` 增量列**：
  - `org_type text not null default 'department' check (org_type in ('company', 'department'))`：区分机构/公司与部门节点。
  - `sort_order integer not null default 0`：同级节点排序。
  - 节点深度由组织树父子关系（`parent_id`）递归动态计算，不限制层数。
- **新增 `org_positions`（岗位表）与 `profile_positions`（人员岗位关联表）**：
  - `org_positions`：`id`、`name`、`department_id`、`parent_position_id`、`description`、`created_at`。
  - `profile_positions`：`profile_id`、`position_id`（支持一岗多人、一人多岗）。
- **`profiles` 增量列**：
  - `direct_manager_id uuid references public.profiles(id) on delete set null`：人员直属领导（汇报线）。
- **受控组织树读取 RPC：`get_org_directory()`**：
  - 面向已登录用户返回启用中的组织树节点（公司/部门）、岗位、在职人员与角色线最小展示结构，供流程设计器组织树选择器、转办与抄送选人复用。

### 2. 7 种基于组织树的 BPM 动态寻人规则（`assigneeRule`）
| 策略类型 | 含义 | 动态解析逻辑 |
| --- | --- | --- |
| `direct_manager` | 发起人直属领导 | 读取 `profiles.direct_manager_id`（可配未配置时回退至本部门负责人） |
| `department_leader_by_depth` | 组织树第 N 级部门负责人 | 沿发起人所在组织树节点向上递归计算根公司下的层级深度，定位第 N 级部门并取其负责人（如一级部门长、二级部门长） |
| `current_department_leader` | 发起人本部门负责人 | 取发起人所在直属部门节点的负责人 |
| `reporting_chain` | 逐级向上汇报链 | 从直属领导或本部门负责人向上追溯至指定深度部门负责人，按序生成多人列表 |
| `position` | 指定岗位 | 解析组织树下指定岗位（`positionId`）的全部在职成员 |
| `role_line` | 业务角色线 | 解析指定业务角色（`roleKey`）下的全部在职成员 |
| `specific_users` | 指定固定人员 | 从组织树中勾选 1~N 名在职人员 |

### 3. BPM 流程定义与三层运行态表结构
1. **流程定义层（`document_templates` 扩展）**：
   - `version integer not null default 1`：发布版本号。
   - `fields jsonb`：业务表单字段定义（`text`、`textarea`、`number`、`date`、`select`，含标签、必填、选项与排序）。
   - `workflow_graph jsonb`：完整 BPM 有向图（含 `nodes` 坐标/类型/寻人规则/串行并行会签配置，以及 `edges` 连线/条件表达式/默认分支标记）。
2. **流程实例层（`workflow_instances`）**：
   - `id`、`document_id`、`template_id`、`template_version`、`graph_snapshot jsonb`（提交瞬间固化图定义，隔离模板修改）、`status`（`running` / `completed` / `returned_to_draft` / `withdrawn` / `terminated`）、`started_at`、`completed_at`。
3. **节点执行层（`workflow_node_runs`）**：
   - `id`、`instance_id`、`document_id`、`node_id`、`node_type`、`node_name`、`approval_mode`（`serial` / `parallel` / `countersign`）、`status`（`active` / `completed` / `returned` / `cancelled`）、`entered_at`、`completed_at`。
4. **人工工作项层（`approval_tasks` 扩展）**：
   - 新增列：`node_run_id`、`sequence_no`（串行序号）、`step_name`、`delegated_from_id`（转办来源）、`target_node_id`（退回目标节点）。
   - `task_status` 扩展：`pending`（待处理）、`waiting`（串行排队中）、`approved`、`rejected`、`returned`、`transferred`、`withdrawn`、`skipped`、`cancelled`（并行/退回自动失效）。
5. **`documents`、`document_cc_recipients`、`document_reminders`**：
   - `documents` 增量列：`form_data jsonb`、`active_instance_id uuid`，`status` 扩展 `in_review`（兼容第 1 批历史数据）。
   - `document_cc_recipients`：纳入 `current_user_can_access_document` 只读访问权限。
   - `document_reminders`：服务端强校验同待办 **12 小时冷却**。

---

## 三、PR 拆分与渐进交付计划（5 个 PR）

```mermaid
flowchart LR
  PR1["PR 1: 可配置组织树与岗位/人员/角色线管理后台"] --> PR2["PR 2: BPM引擎核心 + 组织树寻人 + 流程轨迹"]
  PR2 --> PR3["PR 3: 图形化BPM流程画布(@xyflow/react) + 多业务发起中心"]
  PR3 --> PR4["PR 4: 转办/委派 + 退回任意历史节点"]
  PR4 --> PR5["PR 5: 抄送与抄送我的 + 12h催办 + 全链路QA"]
```

| 阶段 | 分支名 | 核心交付内容 | 验收标准 |
| --- | --- | --- | --- |
| **PR 1** | `feat/batch2-org-tree-and-admin` | 数据库迁移：`departments.org_type/sort_order`、`org_positions`、`profile_positions`、`profiles.direct_manager_id`、`get_org_directory()`；后台升级：`/admin/organization` 左侧可展开交互式组织树 + 右侧部门/岗位管理面板（新建/编辑/调父防环/配负责人/删除空节点/挂接岗位）、`/admin/users`（创建/编辑所属部门、岗位、直属领导与角色、启停登录拦截、重置密码、筛选）、`/admin/roles`（新建与维护业务角色线） | 浏览器实测在后台可视化搭建任意多级公司/部门树、挂接岗位、配置人员直属领导与业务角色线、验证停用账号拦截登录 |
| **PR 2** | `feat/batch2-bpm-engine-core` | 数据库迁移：`workflow_instances`、`workflow_node_runs`、`document_cc_recipients`、`document_reminders`、`document_templates.workflow_graph/version`、`documents.form_data/active_instance_id`、`approval_tasks` 扩展；实现 `lib/bpm/`（组织树动态寻人引擎 + 条件求值器 + BPM 图引擎：串行 / 并行 / 会签 / 条件分支 / 并行 Split-Join / 自动抄送节点）+ 事务并发推进；升级公文详情全生命周期流程轨迹 | BPM 引擎全场景单测（串行、并行、会签、条件分支、并行汇合、组织树第 N 级部门负责人/直属领导/岗位/角色线寻人）+ 第 1 批既有 207 用例全绿 |
| **PR 3** | `feat/batch2-visual-bpm-canvas` | 引入 `@xyflow/react` 构建**图形化拖拽连线 BPM 流程画布设计器**（`/admin/workflows` 列表 + `/admin/workflows/new` & `[id]` 画布：节点拖拽、鼠标连线、缩放平移、组织树选择器、右侧属性抽屉配审批模式与条件表达式、业务表单设计器）；内置「通用 OA 公文」「采购申请审批」「请假/外出审批」3 套带 BPM 流程图示范模板；升级 `/documents/new` 多业务发起中心与详情页内嵌**只读实时状态 BPM 流程图** | 浏览器实测在画布上拖拽连线搭建含条件分支与财务会签的采购流程图 → 员工发起采购单实时预览组织树解析出的审批人 → 详情页图形流程图高亮流转 |
| **PR 4** | `feat/batch2-transfer-and-return` | BPM 引擎与审批面板支持 **转办/委派**（通过组织树选人，保留串行/并行/会签语义）与 **退回任意历史节点**（统一「退回起草节点」与前置已完成节点，自动清理当前同层并发未完成工作项并重新激活目标节点）；同步更新已办列表与通知标题提取 | 浏览器实测审批转办、终审退回中间审批节点重审、首节点退回起草节点修改重提全部通过 |
| **PR 5** | `feat/batch2-cc-remind-and-qa` | 流程自动抄送节点 + 详情页组织树手动追加抄送 + 左侧导航「抄送我的」（`/documents/cc`）与工作台统计 + 已阅标记与只读保护；催办功能（**12 小时冷却强校验**）与「我发起的」催办交互；第 2 批全场景企业级浏览器 QA | 浏览器全链路跑通：配置组织树与岗位/角色线 → 画布拖拉配置采购 BPM 流程 → 发起动态寻人 → 条件/并行/会签/转办/退回/抄送只读/12h 催办冷却，全量 lint/typecheck/test 通过 |
