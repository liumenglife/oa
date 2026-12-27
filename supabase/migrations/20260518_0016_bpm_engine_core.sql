-- 0016: 企业级 BPM 流程引擎核心表结构、抄送与催办底座、RLS 权限与事务推进 RPC

alter table public.document_templates
  add column if not exists version integer not null default 1,
  add column if not exists workflow_graph jsonb;

create table if not exists public.workflow_instances (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  template_id uuid not null references public.document_templates(id) on delete restrict,
  template_version integer not null default 1,
  graph_snapshot jsonb not null,
  status text not null default 'running'
    check (status in ('running', 'completed', 'returned_to_draft', 'withdrawn', 'terminated')),
  started_by uuid references public.profiles(id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workflow_node_runs (
  id uuid primary key default gen_random_uuid(),
  instance_id uuid not null references public.workflow_instances(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  node_id text not null,
  node_type text not null
    check (node_type in ('start', 'approval', 'cc', 'condition', 'parallel_split', 'parallel_join', 'end')),
  node_name text not null,
  approval_mode text
    check (approval_mode is null or approval_mode in ('serial', 'parallel', 'countersign')),
  status text not null default 'active'
    check (status in ('active', 'completed', 'returned', 'cancelled')),
  metadata jsonb not null default '{}'::jsonb,
  entered_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.documents
  add column if not exists form_data jsonb not null default '{}'::jsonb,
  add column if not exists active_instance_id uuid references public.workflow_instances(id) on delete set null;

alter table public.documents
  drop constraint if exists documents_status_check;

alter table public.documents
  add constraint documents_status_check
  check (status in ('draft', 'in_department_review', 'in_final_review', 'in_review', 'approved', 'withdrawn', 'rejected'));

alter table public.approval_tasks
  add column if not exists node_run_id uuid references public.workflow_node_runs(id) on delete set null,
  add column if not exists sequence_no integer not null default 1,
  add column if not exists step_name text,
  add column if not exists delegated_from_id uuid references public.profiles(id) on delete set null,
  add column if not exists target_node_id text;

alter table public.approval_tasks
  drop constraint if exists approval_tasks_task_status_check;

alter table public.approval_tasks
  add constraint approval_tasks_task_status_check
  check (task_status in ('pending', 'waiting', 'approved', 'rejected', 'returned', 'transferred', 'withdrawn', 'skipped', 'cancelled'));

alter table public.approval_tasks
  drop constraint if exists approval_tasks_decision_check;

alter table public.approval_tasks
  add constraint approval_tasks_decision_check
  check (decision is null or decision in ('approved', 'rejected', 'returned', 'transferred', 'withdrawn', 'cancelled'));

create table if not exists public.document_cc_recipients (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  instance_id uuid references public.workflow_instances(id) on delete set null,
  node_run_id uuid references public.workflow_node_runs(id) on delete set null,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  source text not null default 'workflow' check (source in ('workflow', 'manual')),
  created_by uuid references public.profiles(id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.document_reminders (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  approval_task_id uuid not null references public.approval_tasks(id) on delete cascade,
  reminded_by uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  message text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists workflow_instances_document_id_idx on public.workflow_instances(document_id, created_at desc);
create index if not exists workflow_node_runs_instance_id_idx on public.workflow_node_runs(instance_id, entered_at asc);
create index if not exists workflow_node_runs_document_id_idx on public.workflow_node_runs(document_id, entered_at asc);
create index if not exists approval_tasks_node_run_id_idx on public.approval_tasks(node_run_id, sequence_no asc);
create index if not exists document_cc_recipients_recipient_idx on public.document_cc_recipients(recipient_id, read_at, created_at desc);
create index if not exists document_cc_recipients_document_idx on public.document_cc_recipients(document_id, created_at asc);
create index if not exists document_reminders_task_created_idx on public.document_reminders(approval_task_id, created_at desc);

-- 为默认 general_document 模板回填标准两级串行 BPM 有向图定义
update public.document_templates
set workflow_graph = '{
  "version": 1,
  "nodes": [
    {
      "id": "start",
      "type": "start",
      "name": "发起起草",
      "position": { "x": 60, "y": 140 }
    },
    {
      "id": "department_review",
      "type": "approval",
      "name": "部门主管审批",
      "position": { "x": 300, "y": 140 },
      "approvalMode": "serial",
      "assigneeRule": {
        "type": "current_department_leader"
      },
      "emptyAssigneeStrategy": "error",
      "allowSelfApprove": false
    },
    {
      "id": "final_review",
      "type": "approval",
      "name": "行政/管理员终审",
      "position": { "x": 580, "y": 140 },
      "approvalMode": "serial",
      "assigneeRule": {
        "type": "role_line",
        "roleKey": "admin",
        "selectionMode": "first"
      },
      "emptyAssigneeStrategy": "error",
      "allowSelfApprove": false
    },
    {
      "id": "end",
      "type": "end",
      "name": "流程结束",
      "position": { "x": 860, "y": 140 }
    }
  ],
  "edges": [
    {
      "id": "e_start_dept",
      "source": "start",
      "target": "department_review"
    },
    {
      "id": "e_dept_final",
      "source": "department_review",
      "target": "final_review"
    },
    {
      "id": "e_final_end",
      "source": "final_review",
      "target": "end"
    }
  ]
}'::jsonb
where key = 'general_document'
  and workflow_graph is null;

-- 升级文档访问权限校验：支持多并发待办、已处理节点、转办/退回历史及抄送只读访问，仍严禁草稿/已撤回泄露
create or replace function public.current_user_can_access_document(document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_is_admin()
    or exists (
      select 1 from public.documents d
      where d.id = document_id
        and d.creator_id = public.current_profile_id()
    )
    or exists (
      select 1
      from public.documents d
      join public.approval_tasks t on t.document_id = d.id
      where d.id = document_id
        and d.status not in ('draft', 'withdrawn')
        and t.assignee_id = public.current_profile_id()
        and t.task_status in ('pending', 'approved', 'rejected', 'returned', 'transferred')
    )
    or exists (
      select 1
      from public.documents d
      join public.document_cc_recipients cc on cc.document_id = d.id
      where d.id = document_id
        and d.status not in ('draft', 'withdrawn')
        and cc.recipient_id = public.current_profile_id()
    )
$$;

-- 扩展参与人 profile 可见范围（含抄送人与审计日志操作人）
drop policy if exists "participants read visible document profiles" on public.profiles;
create policy "participants read visible document profiles"
  on public.profiles for select
  to authenticated
  using (
    exists (
      select 1
      from public.departments d
      where d.id = profiles.department_id
        and d.manager_id = public.current_profile_id()
    )
    or exists (
      select 1
      from public.documents doc
      where doc.creator_id = profiles.id
        and public.current_user_can_access_document(doc.id)
    )
    or exists (
      select 1
      from public.approval_tasks t
      where (t.assignee_id = profiles.id or t.delegated_from_id = profiles.id)
        and public.current_user_can_access_document(t.document_id)
    )
    or exists (
      select 1
      from public.document_cc_recipients cc
      where (cc.recipient_id = profiles.id or cc.created_by = profiles.id)
        and public.current_user_can_access_document(cc.document_id)
    )
    or exists (
      select 1
      from public.audit_logs a
      where a.actor_id = profiles.id
        and a.document_id is not null
        and public.current_user_can_access_document(a.document_id)
    )
  );

alter table public.workflow_instances enable row level security;
alter table public.workflow_node_runs enable row level security;
alter table public.document_cc_recipients enable row level security;
alter table public.document_reminders enable row level security;

drop policy if exists "participants read workflow instances" on public.workflow_instances;
create policy "participants read workflow instances"
  on public.workflow_instances for select
  to authenticated
  using (public.current_user_can_access_document(document_id));

drop policy if exists "participants read workflow node runs" on public.workflow_node_runs;
create policy "participants read workflow node runs"
  on public.workflow_node_runs for select
  to authenticated
  using (public.current_user_can_access_document(document_id));

drop policy if exists "participants read document cc recipients" on public.document_cc_recipients;
create policy "participants read document cc recipients"
  on public.document_cc_recipients for select
  to authenticated
  using (
    recipient_id = public.current_profile_id()
    or public.current_user_can_access_document(document_id)
  );

drop policy if exists "cc recipients mark own records read" on public.document_cc_recipients;
create policy "cc recipients mark own records read"
  on public.document_cc_recipients for update
  to authenticated
  using (recipient_id = public.current_profile_id() or public.current_user_is_admin())
  with check (recipient_id = public.current_profile_id() or public.current_user_is_admin());

drop policy if exists "participants read document reminders" on public.document_reminders;
create policy "participants read document reminders"
  on public.document_reminders for select
  to authenticated
  using (public.current_user_can_access_document(document_id));

-- BPM 事务 RPC 1：启动流程实例并原子写入节点运行、工作项、抄送、通知与审计日志
create or replace function public.bpm_start_instance(
  actor_profile_id uuid,
  target_document_id uuid,
  template_version integer,
  graph_snapshot jsonb,
  transition_payload jsonb
)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  doc_record record;
  new_instance_id uuid;
  instance_status text;
  doc_status text;
  doc_current_step text;
  doc_current_task_id uuid;
  node_item jsonb;
  task_item jsonb;
  cc_item jsonb;
  notif_item jsonb;
  audit_item jsonb;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能提交当前登录用户的公文';
  end if;

  select d.id, d.template_id, d.creator_id, d.status, d.title
    into doc_record
  from public.documents d
  where d.id = bpm_start_instance.target_document_id
  for update;

  if doc_record.id is null or doc_record.creator_id is distinct from actor_profile_id then
    raise exception '只能提交本人草稿或已撤回公文';
  end if;

  if doc_record.status not in ('draft', 'withdrawn') then
    raise exception '只能提交本人草稿或已撤回公文';
  end if;

  new_instance_id := coalesce((transition_payload->>'instanceId')::uuid, gen_random_uuid());
  instance_status := coalesce(nullif(transition_payload->>'instanceStatus', ''), 'running');
  doc_status := coalesce(nullif(transition_payload->>'documentStatus', ''), 'in_review');
  doc_current_step := coalesce(nullif(transition_payload->>'currentStep', ''), '审批中');
  doc_current_task_id := nullif(transition_payload->>'currentTaskId', '')::uuid;

  -- 将残留的未完成旧任务标记跳过
  update public.approval_tasks
  set task_status = 'skipped',
      updated_at = now()
  where document_id = doc_record.id
    and task_status in ('pending', 'waiting');

  insert into public.workflow_instances (
    id,
    document_id,
    template_id,
    template_version,
    graph_snapshot,
    status,
    started_by,
    started_at,
    completed_at
  ) values (
    new_instance_id,
    doc_record.id,
    doc_record.template_id,
    coalesce(bpm_start_instance.template_version, 1),
    bpm_start_instance.graph_snapshot,
    instance_status,
    actor_profile_id,
    now(),
    case when instance_status = 'completed' then now() else null end
  );

  for node_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'insertNodeRuns', '[]'::jsonb))
  loop
    insert into public.workflow_node_runs (
      id,
      instance_id,
      document_id,
      node_id,
      node_type,
      node_name,
      approval_mode,
      status,
      metadata,
      entered_at,
      completed_at
    ) values (
      (node_item->>'id')::uuid,
      new_instance_id,
      doc_record.id,
      node_item->>'nodeId',
      node_item->>'nodeType',
      node_item->>'nodeName',
      nullif(node_item->>'approvalMode', ''),
      coalesce(nullif(node_item->>'status', ''), 'active'),
      coalesce(node_item->'metadata', '{}'::jsonb),
      now(),
      case when coalesce(node_item->>'status', 'active') in ('completed', 'returned', 'cancelled') then now() else null end
    );
  end loop;

  for task_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'insertTasks', '[]'::jsonb))
  loop
    insert into public.approval_tasks (
      id,
      document_id,
      node_run_id,
      assignee_id,
      step_key,
      step_name,
      sequence_no,
      task_status
    ) values (
      (task_item->>'id')::uuid,
      doc_record.id,
      nullif(task_item->>'nodeRunId', '')::uuid,
      (task_item->>'assigneeId')::uuid,
      task_item->>'stepKey',
      nullif(task_item->>'stepName', ''),
      coalesce((task_item->>'sequenceNo')::integer, 1),
      coalesce(nullif(task_item->>'taskStatus', ''), 'pending')
    );
  end loop;

  for cc_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'insertCcRecipients', '[]'::jsonb))
  loop
    if not exists (
      select 1
      from public.document_cc_recipients existing_cc
      where existing_cc.document_id = doc_record.id
        and existing_cc.instance_id = new_instance_id
        and existing_cc.recipient_id = (cc_item->>'recipientId')::uuid
        and existing_cc.node_run_id is not distinct from nullif(cc_item->>'nodeRunId', '')::uuid
    ) then
      insert into public.document_cc_recipients (
        document_id,
        instance_id,
        node_run_id,
        recipient_id,
        source,
        created_by
      ) values (
        doc_record.id,
        new_instance_id,
        nullif(cc_item->>'nodeRunId', '')::uuid,
        (cc_item->>'recipientId')::uuid,
        coalesce(nullif(cc_item->>'source', ''), 'workflow'),
        actor_profile_id
      );
    end if;
  end loop;

  update public.documents
  set status = doc_status,
      current_step = doc_current_step,
      current_task_id = doc_current_task_id,
      active_instance_id = new_instance_id,
      submitted_at = coalesce(submitted_at, now()),
      completed_at = case when doc_status = 'approved' then now() else null end,
      updated_at = now()
  where id = doc_record.id
  returning id into saved_document_id;

  for notif_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'notifications', '[]'::jsonb))
  loop
    perform public.create_notification(
      (notif_item->>'recipientId')::uuid,
      doc_record.id,
      nullif(notif_item->>'approvalTaskId', '')::uuid,
      notif_item->>'title',
      coalesce(notif_item->>'body', '')
    );
  end loop;

  for audit_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'auditLogs', '[]'::jsonb))
  loop
    perform public.append_audit_log(
      actor_profile_id,
      doc_record.id,
      audit_item->>'action',
      coalesce(audit_item->'details', '{}'::jsonb)
    );
  end loop;

  return next;
end
$$;

-- BPM 事务 RPC 2：审批通过并按图状态机原子推进（含行锁 + 活跃工作项并发冲突校验）
create or replace function public.bpm_advance_task(
  actor_profile_id uuid,
  target_task_id uuid,
  expected_open_task_ids uuid[],
  transition_payload jsonb
)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  task_doc_id uuid;
  doc_record record;
  task_record record;
  actual_open_task_ids uuid[];
  expected_sorted uuid[];
  instance_status text;
  doc_status text;
  doc_current_step text;
  doc_current_task_id uuid;
  update_task_item jsonb;
  update_node_item jsonb;
  node_item jsonb;
  task_item jsonb;
  cc_item jsonb;
  notif_item jsonb;
  audit_item jsonb;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能处理当前登录用户的审批任务';
  end if;

  select t.document_id
    into task_doc_id
  from public.approval_tasks t
  where t.id = bpm_advance_task.target_task_id;

  if task_doc_id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  -- 统一先锁 documents 行，防止并发审批竞态或死锁
  select d.id, d.status, d.creator_id, d.active_instance_id, d.title
    into doc_record
  from public.documents d
  where d.id = task_doc_id
  for update;

  if doc_record.id is null or doc_record.active_instance_id is null then
    raise exception '流程实例不存在或已结束';
  end if;

  if doc_record.status not in ('in_department_review', 'in_final_review', 'in_review') then
    raise exception '公文状态已变化';
  end if;

  select t.id, t.document_id, t.assignee_id, t.task_status, t.node_run_id
    into task_record
  from public.approval_tasks t
  join public.workflow_node_runs nr on nr.id = t.node_run_id
  where t.id = bpm_advance_task.target_task_id
    and t.document_id = doc_record.id
    and nr.instance_id = doc_record.active_instance_id
    and t.assignee_id = actor_profile_id
    and t.task_status = 'pending'
  for update of t;

  if task_record.id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  if doc_record.creator_id = actor_profile_id
    and coalesce((transition_payload->>'allowSelfApprove')::boolean, false) is not true then
    raise exception '发起人不能审批自己的公文';
  end if;

  -- 并发乐观检测：比对当前流程实例所有未关闭任务集合
  select coalesce(array_agg(t.id order by t.id), '{}'::uuid[])
    into actual_open_task_ids
  from public.approval_tasks t
  join public.workflow_node_runs nr on nr.id = t.node_run_id
  where nr.instance_id = doc_record.active_instance_id
    and t.task_status in ('pending', 'waiting');

  select coalesce(array_agg(tid order by tid), '{}'::uuid[])
    into expected_sorted
  from unnest(coalesce(bpm_advance_task.expected_open_task_ids, '{}'::uuid[])) as tid;

  if actual_open_task_ids is distinct from expected_sorted then
    raise exception 'BPM_CONFLICT_RETRY';
  end if;

  for update_task_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'updateTasks', '[]'::jsonb))
  loop
    update public.approval_tasks
    set task_status = coalesce(nullif(update_task_item->>'taskStatus', ''), task_status),
        decision = case
          when update_task_item ? 'decision' then nullif(update_task_item->>'decision', '')
          else decision
        end,
        comment = case
          when update_task_item ? 'comment' then coalesce(update_task_item->>'comment', '')
          else comment
        end,
        acted_at = case
          when coalesce((update_task_item->>'markActed')::boolean, false) then now()
          else acted_at
        end,
        updated_at = now()
    where id = (update_task_item->>'id')::uuid
      and document_id = doc_record.id;
  end loop;

  for update_node_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'updateNodeRuns', '[]'::jsonb))
  loop
    update public.workflow_node_runs
    set status = coalesce(nullif(update_node_item->>'status', ''), status),
        metadata = case
          when update_node_item ? 'metadata' then coalesce(update_node_item->'metadata', '{}'::jsonb)
          else metadata
        end,
        completed_at = case
          when coalesce(nullif(update_node_item->>'status', ''), status) in ('completed', 'returned', 'cancelled')
            then coalesce(completed_at, now())
          else completed_at
        end,
        updated_at = now()
    where id = (update_node_item->>'id')::uuid
      and instance_id = doc_record.active_instance_id;
  end loop;

  for node_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'insertNodeRuns', '[]'::jsonb))
  loop
    insert into public.workflow_node_runs (
      id,
      instance_id,
      document_id,
      node_id,
      node_type,
      node_name,
      approval_mode,
      status,
      metadata,
      entered_at,
      completed_at
    ) values (
      (node_item->>'id')::uuid,
      doc_record.active_instance_id,
      doc_record.id,
      node_item->>'nodeId',
      node_item->>'nodeType',
      node_item->>'nodeName',
      nullif(node_item->>'approvalMode', ''),
      coalesce(nullif(node_item->>'status', ''), 'active'),
      coalesce(node_item->'metadata', '{}'::jsonb),
      now(),
      case when coalesce(node_item->>'status', 'active') in ('completed', 'returned', 'cancelled') then now() else null end
    );
  end loop;

  for task_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'insertTasks', '[]'::jsonb))
  loop
    insert into public.approval_tasks (
      id,
      document_id,
      node_run_id,
      assignee_id,
      step_key,
      step_name,
      sequence_no,
      task_status
    ) values (
      (task_item->>'id')::uuid,
      doc_record.id,
      nullif(task_item->>'nodeRunId', '')::uuid,
      (task_item->>'assigneeId')::uuid,
      task_item->>'stepKey',
      nullif(task_item->>'stepName', ''),
      coalesce((task_item->>'sequenceNo')::integer, 1),
      coalesce(nullif(task_item->>'taskStatus', ''), 'pending')
    );
  end loop;

  for cc_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'insertCcRecipients', '[]'::jsonb))
  loop
    if not exists (
      select 1
      from public.document_cc_recipients existing_cc
      where existing_cc.document_id = doc_record.id
        and existing_cc.instance_id = doc_record.active_instance_id
        and existing_cc.recipient_id = (cc_item->>'recipientId')::uuid
        and existing_cc.node_run_id is not distinct from nullif(cc_item->>'nodeRunId', '')::uuid
    ) then
      insert into public.document_cc_recipients (
        document_id,
        instance_id,
        node_run_id,
        recipient_id,
        source,
        created_by
      ) values (
        doc_record.id,
        doc_record.active_instance_id,
        nullif(cc_item->>'nodeRunId', '')::uuid,
        (cc_item->>'recipientId')::uuid,
        coalesce(nullif(cc_item->>'source', ''), 'workflow'),
        actor_profile_id
      );
    end if;
  end loop;

  instance_status := coalesce(nullif(transition_payload->>'instanceStatus', ''), 'running');
  doc_status := coalesce(nullif(transition_payload->>'documentStatus', ''), 'in_review');
  doc_current_step := coalesce(nullif(transition_payload->>'currentStep', ''), '审批中');
  doc_current_task_id := nullif(transition_payload->>'currentTaskId', '')::uuid;

  update public.workflow_instances
  set status = instance_status,
      completed_at = case when instance_status in ('completed', 'returned_to_draft', 'withdrawn', 'terminated') then now() else completed_at end,
      updated_at = now()
  where id = doc_record.active_instance_id;

  update public.documents
  set status = doc_status,
      current_step = doc_current_step,
      current_task_id = doc_current_task_id,
      completed_at = case when doc_status = 'approved' then now() else null end,
      updated_at = now()
  where id = doc_record.id
  returning id into saved_document_id;

  for notif_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'notifications', '[]'::jsonb))
  loop
    perform public.create_notification(
      (notif_item->>'recipientId')::uuid,
      doc_record.id,
      nullif(notif_item->>'approvalTaskId', '')::uuid,
      notif_item->>'title',
      coalesce(notif_item->>'body', '')
    );
  end loop;

  for audit_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'auditLogs', '[]'::jsonb))
  loop
    perform public.append_audit_log(
      actor_profile_id,
      doc_record.id,
      audit_item->>'action',
      coalesce(audit_item->'details', '{}'::jsonb)
    );
  end loop;

  return next;
end
$$;

-- BPM 事务 RPC 3：退回起草节点（统一原「驳回到起草」）
create or replace function public.bpm_reject_task_to_draft(
  actor_profile_id uuid,
  target_task_id uuid,
  comment text,
  target_node_id text default 'start'
)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  task_doc_id uuid;
  doc_record record;
  task_record record;
  normalized_comment text := btrim(coalesce(bpm_reject_task_to_draft.comment, ''));
  normalized_target text := coalesce(nullif(btrim(bpm_reject_task_to_draft.target_node_id), ''), 'start');
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能处理当前登录用户的审批任务';
  end if;

  if normalized_comment = '' then
    raise exception '驳回意见不能为空';
  end if;

  select t.document_id into task_doc_id
  from public.approval_tasks t
  where t.id = bpm_reject_task_to_draft.target_task_id;

  if task_doc_id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  select d.id, d.status, d.creator_id, d.active_instance_id, d.title
    into doc_record
  from public.documents d
  where d.id = task_doc_id
  for update;

  if doc_record.id is null or doc_record.active_instance_id is null then
    raise exception '流程实例不存在或已结束';
  end if;

  if doc_record.status not in ('in_department_review', 'in_final_review', 'in_review') then
    raise exception '公文状态已变化';
  end if;

  select t.id, t.assignee_id, t.node_run_id, t.step_key, coalesce(t.step_name, t.step_key) as step_label
    into task_record
  from public.approval_tasks t
  join public.workflow_node_runs nr on nr.id = t.node_run_id
  where t.id = bpm_reject_task_to_draft.target_task_id
    and t.document_id = doc_record.id
    and nr.instance_id = doc_record.active_instance_id
    and t.assignee_id = actor_profile_id
    and t.task_status = 'pending'
  for update of t;

  if task_record.id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  if doc_record.creator_id = actor_profile_id then
    raise exception '发起人不能审批自己的公文';
  end if;

  update public.approval_tasks
  set task_status = 'rejected',
      decision = 'rejected',
      comment = normalized_comment,
      target_node_id = normalized_target,
      acted_at = now(),
      updated_at = now()
  where id = task_record.id;

  update public.approval_tasks t
  set task_status = 'cancelled',
      decision = 'cancelled',
      comment = coalesce(nullif(t.comment, ''), '同流程其他审批人已退回起草节点'),
      acted_at = now(),
      updated_at = now()
  from public.workflow_node_runs nr
  where t.node_run_id = nr.id
    and nr.instance_id = doc_record.active_instance_id
    and t.id <> task_record.id
    and t.task_status in ('pending', 'waiting');

  update public.workflow_node_runs
  set status = case when id = task_record.node_run_id then 'returned' else 'cancelled' end,
      completed_at = coalesce(completed_at, now()),
      updated_at = now()
  where instance_id = doc_record.active_instance_id
    and status = 'active';

  update public.workflow_instances
  set status = 'returned_to_draft',
      completed_at = now(),
      updated_at = now()
  where id = doc_record.active_instance_id;

  update public.documents
  set status = 'draft',
      current_step = '起草中',
      current_task_id = null,
      updated_at = now()
  where id = doc_record.id
  returning id into saved_document_id;

  perform public.create_notification(
    doc_record.creator_id,
    doc_record.id,
    null,
    '公文已退回起草',
    doc_record.title || ' 已被退回起草节点，请修改后重新提交。'
  );
  perform public.append_audit_log(
    actor_profile_id,
    doc_record.id,
    'approval.rejected',
    jsonb_build_object(
      'taskId', task_record.id,
      'nodeRunId', task_record.node_run_id,
      'stepName', task_record.step_label,
      'targetNodeId', normalized_target,
      'comment', normalized_comment
    )
  );

  return next;
end
$$;

-- BPM 事务 RPC 4：审批前撤回流程实例
create or replace function public.bpm_withdraw_document(
  actor_profile_id uuid,
  target_document_id uuid
)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  doc_record record;
  pending_record record;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能撤回当前登录用户的公文';
  end if;

  select d.id, d.creator_id, d.status, d.active_instance_id, d.title
    into doc_record
  from public.documents d
  where d.id = bpm_withdraw_document.target_document_id
  for update;

  if doc_record.id is null or doc_record.creator_id is distinct from actor_profile_id then
    raise exception '只能撤回本人发起且尚未进入审批处理的公文';
  end if;

  if doc_record.active_instance_id is null
    or doc_record.status not in ('in_department_review', 'in_final_review', 'in_review') then
    raise exception '当前公文状态不允许撤回';
  end if;

  if exists (
    select 1
    from public.approval_tasks t
    join public.workflow_node_runs nr on nr.id = t.node_run_id
    where nr.instance_id = doc_record.active_instance_id
      and t.task_status in ('approved', 'rejected', 'returned', 'transferred')
  ) then
    raise exception '已有审批人处理过该公文，无法撤回';
  end if;

  for pending_record in
    select t.id as task_id, t.assignee_id
    from public.approval_tasks t
    join public.workflow_node_runs nr on nr.id = t.node_run_id
    where nr.instance_id = doc_record.active_instance_id
      and t.task_status = 'pending'
  loop
    perform public.create_notification(
      pending_record.assignee_id,
      doc_record.id,
      pending_record.task_id,
      '公文已撤回',
      doc_record.title || ' 已由发起人撤回。'
    );
  end loop;

  update public.approval_tasks t
  set task_status = 'withdrawn',
      decision = 'withdrawn',
      comment = '发起人审批前撤回',
      acted_at = now(),
      updated_at = now()
  from public.workflow_node_runs nr
  where t.node_run_id = nr.id
    and nr.instance_id = doc_record.active_instance_id
    and t.task_status in ('pending', 'waiting');

  update public.workflow_node_runs
  set status = 'cancelled',
      completed_at = coalesce(completed_at, now()),
      updated_at = now()
  where instance_id = doc_record.active_instance_id
    and status = 'active';

  update public.workflow_instances
  set status = 'withdrawn',
      completed_at = now(),
      updated_at = now()
  where id = doc_record.active_instance_id;

  update public.documents
  set status = 'withdrawn',
      current_step = '已撤回',
      current_task_id = null,
      updated_at = now()
  where id = doc_record.id
  returning id into saved_document_id;

  perform public.append_audit_log(
    actor_profile_id,
    doc_record.id,
    'document.withdrawn',
    jsonb_build_object('instanceId', doc_record.active_instance_id)
  );

  return next;
end
$$;

grant execute on function public.bpm_start_instance(uuid, uuid, integer, jsonb, jsonb) to authenticated;
grant execute on function public.bpm_advance_task(uuid, uuid, uuid[], jsonb) to authenticated;
grant execute on function public.bpm_reject_task_to_draft(uuid, uuid, text, text) to authenticated;
grant execute on function public.bpm_withdraw_document(uuid, uuid) to authenticated;
