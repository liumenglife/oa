-- 0017: 多业务流程模板管理 RPC、支持 form_data 的草稿保存 RPC 与 3 套示范 BPM 流程图模板

-- 1. 幂等初始化「财务审核线」演示角色（供采购申请会签示例使用）
insert into public.roles (key, name, description)
values ('finance_audit', '财务审核线', '负责采购与预算单据的财务审核与会签')
on conflict (key) do nothing;

-- 2. 支持保存自定义业务模板与 form_data 的草稿持久化 RPC（保留原 6 参数 save_document_draft 向后兼容）
create or replace function public.save_document_draft_with_form(
  actor_profile_id uuid,
  target_document_id uuid,
  template_key text,
  title text,
  body text,
  urgency text,
  form_data jsonb default '{}'::jsonb
)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  resolved_template_id uuid;
  normalized_template_key text := coalesce(nullif(trim(save_document_draft_with_form.template_key), ''), 'general_document');
  normalized_form_data jsonb := coalesce(save_document_draft_with_form.form_data, '{}'::jsonb);
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能保存当前登录用户的草稿';
  end if;

  if nullif(trim(title), '') is null then
    raise exception '公文标题不能为空';
  end if;

  if jsonb_typeof(normalized_form_data) <> 'object' then
    raise exception '业务表单数据格式无效';
  end if;

  select id into resolved_template_id
  from public.document_templates
  where key = normalized_template_key
    and is_active
  limit 1;

  if resolved_template_id is null then
    raise exception '所选业务流程模板不存在或已停用';
  end if;

  if save_document_draft_with_form.target_document_id is null then
    insert into public.documents (
      template_id,
      title,
      body,
      urgency,
      form_data,
      status,
      creator_id,
      current_step
    )
    values (
      resolved_template_id,
      trim(title),
      coalesce(body, ''),
      coalesce(nullif(urgency, ''), 'normal'),
      normalized_form_data,
      'draft',
      actor_profile_id,
      '起草中'
    )
    returning id into saved_document_id;
  else
    update public.documents
    set template_id = resolved_template_id,
        title = trim(save_document_draft_with_form.title),
        body = coalesce(save_document_draft_with_form.body, ''),
        urgency = coalesce(nullif(save_document_draft_with_form.urgency, ''), 'normal'),
        form_data = normalized_form_data,
        status = 'draft',
        current_step = '起草中',
        current_task_id = null,
        updated_at = now()
    where id = save_document_draft_with_form.target_document_id
      and creator_id = actor_profile_id
      and status in ('draft', 'withdrawn')
    returning id into saved_document_id;

    if saved_document_id is null then
      raise exception '只能保存本人可编辑的草稿';
    end if;

    update public.approval_tasks
    set task_status = 'withdrawn',
        decision = 'withdrawn',
        comment = coalesce(comment, '发起人重新编辑为草稿'),
        acted_at = coalesce(acted_at, now()),
        updated_at = now()
    where approval_tasks.document_id = save_document_draft_with_form.target_document_id
      and task_status in ('pending', 'waiting');
  end if;

  perform public.append_audit_log(
    actor_profile_id,
    saved_document_id,
    'document.draft_saved',
    jsonb_build_object('title', trim(title), 'templateKey', normalized_template_key)
  );
  return next;
end
$$;

-- 3. 管理员保存/发布 BPM 流程模板 RPC
create or replace function public.admin_save_workflow_template(
  target_template_id uuid default null,
  template_key text default '',
  template_name text default '',
  template_description text default '',
  template_fields jsonb default '[]'::jsonb,
  template_graph jsonb default '{}'::jsonb,
  template_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_key text := lower(trim(coalesce(template_key, '')));
  normalized_name text := trim(coalesce(template_name, ''));
  normalized_desc text := trim(coalesce(template_description, ''));
  saved_id uuid;
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  if normalized_name = '' then
    raise exception '流程名称不能为空';
  end if;

  if jsonb_typeof(coalesce(template_fields, '[]'::jsonb)) <> 'array' then
    raise exception '业务表单字段定义必须为数组';
  end if;

  if jsonb_typeof(coalesce(template_graph, '{}'::jsonb)) <> 'object'
    or jsonb_typeof(template_graph->'nodes') <> 'array'
    or jsonb_typeof(template_graph->'edges') <> 'array' then
    raise exception '流程图定义缺少有效的 nodes 或 edges';
  end if;

  if target_template_id is null then
    if normalized_key = '' or normalized_key !~ '^[a-z][a-z0-9_]{1,48}$' then
      raise exception '流程标识必须以小写字母开头，仅含小写字母、数字和下划线（2-49位）';
    end if;

    if exists (select 1 from public.document_templates t where t.key = normalized_key) then
      raise exception '该流程标识已存在，请更换标识';
    end if;

    insert into public.document_templates (
      key,
      name,
      description,
      fields,
      approval_steps,
      workflow_graph,
      version,
      is_active,
      created_by
    ) values (
      normalized_key,
      normalized_name,
      normalized_desc,
      coalesce(template_fields, '[]'::jsonb),
      '[]'::jsonb,
      template_graph,
      1,
      coalesce(template_is_active, true),
      public.current_profile_id()
    )
    returning id into saved_id;
  else
    if not exists (select 1 from public.document_templates t where t.id = target_template_id) then
      raise exception '流程模板不存在';
    end if;

    update public.document_templates
    set name = normalized_name,
        description = normalized_desc,
        fields = coalesce(template_fields, '[]'::jsonb),
        workflow_graph = template_graph,
        version = version + 1,
        is_active = coalesce(template_is_active, is_active),
        updated_at = now()
    where id = target_template_id
    returning id into saved_id;
  end if;

  return saved_id;
end
$$;

-- 4. 管理员启停流程模板 RPC
create or replace function public.admin_toggle_workflow_template(
  target_template_id uuid,
  next_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_key text;
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  select key into target_key
  from public.document_templates
  where id = target_template_id;

  if target_key is null then
    raise exception '流程模板不存在';
  end if;

  if target_key = 'general_document' and next_is_active is not true then
    raise exception '系统默认「通用 OA 公文」模板不可停用';
  end if;

  update public.document_templates
  set is_active = coalesce(next_is_active, true),
      updated_at = now()
  where id = target_template_id;
end
$$;

grant execute on function public.save_document_draft_with_form(uuid, uuid, text, text, text, text, jsonb) to authenticated;
grant execute on function public.admin_save_workflow_template(uuid, text, text, text, jsonb, jsonb, boolean) to authenticated;
grant execute on function public.admin_toggle_workflow_template(uuid, boolean) to authenticated;

-- 5. 预置 3 套标准 BPM 示范模板（幂等写入，不覆盖管理员已自定义的修改）
-- 5.1 规范化默认通用 OA 公文描述
update public.document_templates
set description = '标准企业公文与日常请示流程：部门主管审批 -> 行政/管理员终审'
where key = 'general_document'
  and (description is null or description like '%首批验收%');

-- 5.2 采购申请审批（含金额条件分支 + 财务会签 + 行政终审 + 自动抄送直属领导）
insert into public.document_templates (
  key,
  name,
  description,
  fields,
  approval_steps,
  workflow_graph,
  version,
  is_active
) values (
  'purchase_request',
  '采购申请审批',
  '支持按采购金额自动条件分流：≥ 10,000 元自动触发财务会签，完成后经行政终审并抄送直属领导',
  '[
    {"key":"amount","label":"采购金额（元）","type":"number","required":true,"placeholder":"例如：15000"},
    {"key":"category","label":"采购类别","type":"select","required":true,"options":["办公用品","IT设备","软件服务","行政物资"]},
    {"key":"vendor","label":"拟选供应商","type":"text","required":false,"placeholder":"可填写拟合作供应商名称"},
    {"key":"expected_date","label":"期望交付日期","type":"date","required":false}
  ]'::jsonb,
  '[]'::jsonb,
  '{
    "version": 1,
    "nodes": [
      {
        "id": "start",
        "type": "start",
        "name": "发起采购申请",
        "position": { "x": 40, "y": 160 }
      },
      {
        "id": "dept_review",
        "type": "approval",
        "name": "部门主管审批",
        "position": { "x": 260, "y": 160 },
        "approvalMode": "serial",
        "assigneeRule": { "type": "current_department_leader" },
        "emptyAssigneeStrategy": "fallback_admin",
        "allowSelfApprove": false
      },
      {
        "id": "amount_gate",
        "type": "condition",
        "name": "采购金额判断",
        "position": { "x": 500, "y": 160 }
      },
      {
        "id": "finance_countersign",
        "type": "approval",
        "name": "财务会签审核",
        "position": { "x": 740, "y": 70 },
        "approvalMode": "countersign",
        "assigneeRule": { "type": "role_line", "roleKey": "finance_audit", "selectionMode": "all" },
        "emptyAssigneeStrategy": "fallback_admin",
        "allowSelfApprove": false
      },
      {
        "id": "admin_final",
        "type": "approval",
        "name": "行政终审归档",
        "position": { "x": 980, "y": 160 },
        "approvalMode": "serial",
        "assigneeRule": { "type": "role_line", "roleKey": "admin", "selectionMode": "first" },
        "emptyAssigneeStrategy": "error",
        "allowSelfApprove": false
      },
      {
        "id": "cc_manager",
        "type": "cc",
        "name": "抄送直属领导",
        "position": { "x": 1220, "y": 160 },
        "assigneeRule": { "type": "direct_manager", "fallbackToCurrentDepartmentLeader": true }
      },
      {
        "id": "end",
        "type": "end",
        "name": "流程结束",
        "position": { "x": 1440, "y": 160 }
      }
    ],
    "edges": [
      { "id": "e_p_1", "source": "start", "target": "dept_review" },
      { "id": "e_p_2", "source": "dept_review", "target": "amount_gate" },
      {
        "id": "e_p_high",
        "source": "amount_gate",
        "target": "finance_countersign",
        "label": "金额 ≥ 10000 元",
        "priority": 1,
        "condition": {
          "logic": "and",
          "clauses": [{ "field": "form.amount", "operator": "gte", "value": 10000 }]
        }
      },
      {
        "id": "e_p_low",
        "source": "amount_gate",
        "target": "admin_final",
        "label": "金额 < 10000 元（默认）",
        "isDefault": true,
        "priority": 2
      },
      { "id": "e_p_3", "source": "finance_countersign", "target": "admin_final" },
      { "id": "e_p_4", "source": "admin_final", "target": "cc_manager" },
      { "id": "e_p_5", "source": "cc_manager", "target": "end" }
    ]
  }'::jsonb,
  1,
  true
)
on conflict (key) do nothing;

-- 5.3 请假/外出审批（直属领导审批 -> 天数条件判断 -> 一级部门负责人审批 -> 结束）
insert into public.document_templates (
  key,
  name,
  description,
  fields,
  approval_steps,
  workflow_graph,
  version,
  is_active
) values (
  'leave_request',
  '请假/外出审批',
  '直属领导初审，请假或外出天数 ≥ 3 天自动流转至组织树一级部门负责人复审',
  '[
    {"key":"leave_type","label":"申请类型","type":"select","required":true,"options":["事假","病假","年假","因公外出"]},
    {"key":"days","label":"天数","type":"number","required":true,"placeholder":"例如：2"},
    {"key":"start_date","label":"开始日期","type":"date","required":true},
    {"key":"end_date","label":"结束日期","type":"date","required":true}
  ]'::jsonb,
  '[]'::jsonb,
  '{
    "version": 1,
    "nodes": [
      {
        "id": "start",
        "type": "start",
        "name": "发起请假/外出",
        "position": { "x": 40, "y": 150 }
      },
      {
        "id": "direct_mgr",
        "type": "approval",
        "name": "直属领导审批",
        "position": { "x": 280, "y": 150 },
        "approvalMode": "serial",
        "assigneeRule": { "type": "direct_manager", "fallbackToCurrentDepartmentLeader": true },
        "emptyAssigneeStrategy": "fallback_admin",
        "allowSelfApprove": false
      },
      {
        "id": "days_gate",
        "type": "condition",
        "name": "天数条件分支",
        "position": { "x": 540, "y": 150 }
      },
      {
        "id": "dept_l1_leader",
        "type": "approval",
        "name": "一级部门负责人复审",
        "position": { "x": 800, "y": 70 },
        "approvalMode": "serial",
        "assigneeRule": { "type": "department_leader_by_depth", "targetDepth": 1 },
        "emptyAssigneeStrategy": "fallback_admin",
        "allowSelfApprove": false
      },
      {
        "id": "end",
        "type": "end",
        "name": "审批完成",
        "position": { "x": 1060, "y": 150 }
      }
    ],
    "edges": [
      { "id": "e_l_1", "source": "start", "target": "direct_mgr" },
      { "id": "e_l_2", "source": "direct_mgr", "target": "days_gate" },
      {
        "id": "e_l_long",
        "source": "days_gate",
        "target": "dept_l1_leader",
        "label": "天数 ≥ 3 天",
        "priority": 1,
        "condition": {
          "logic": "and",
          "clauses": [{ "field": "form.days", "operator": "gte", "value": 3 }]
        }
      },
      {
        "id": "e_l_short",
        "source": "days_gate",
        "target": "end",
        "label": "天数 < 3 天（默认）",
        "isDefault": true,
        "priority": 2
      },
      { "id": "e_l_3", "source": "dept_l1_leader", "target": "end" }
    ]
  }'::jsonb,
  1,
  true
)
on conflict (key) do nothing;
