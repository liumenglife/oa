-- 0018: BPM 转办/委派与退回任意历史节点事务 RPC

create or replace function public.bpm_transfer_task(
  actor_profile_id uuid,
  target_task_id uuid,
  new_assignee_id uuid,
  comment text default null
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
  new_assignee_name text;
  actor_name text;
  new_task_id uuid;
  normalized_comment text := btrim(coalesce(bpm_transfer_task.comment, ''));
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能转办当前登录用户的待办任务';
  end if;

  if new_assignee_id is null then
    raise exception '请选择转办接收人';
  end if;

  if new_assignee_id = actor_profile_id then
    raise exception '不能将审批任务转办给本人';
  end if;

  select p.name into new_assignee_name
  from public.profiles p
  where p.id = bpm_transfer_task.new_assignee_id
    and p.status = 'active';

  if new_assignee_name is null then
    raise exception '转办接收人不存在或已被停用';
  end if;

  select p.name into actor_name
  from public.profiles p
  where p.id = actor_profile_id;

  select t.document_id into task_doc_id
  from public.approval_tasks t
  where t.id = bpm_transfer_task.target_task_id;

  if task_doc_id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  -- 先锁 documents 行防止并发竞态
  select d.id, d.status, d.creator_id, d.active_instance_id, d.current_task_id, d.title
    into doc_record
  from public.documents d
  where d.id = task_doc_id
  for update;

  if doc_record.id is null then
    raise exception '公文不存在';
  end if;

  if doc_record.status not in ('in_department_review', 'in_final_review', 'in_review') then
    raise exception '当前公文状态不允许转办';
  end if;

  if doc_record.creator_id = bpm_transfer_task.new_assignee_id then
    raise exception '不能将审批任务转办给公文发起人本人';
  end if;

  select t.id,
         t.document_id,
         t.node_run_id,
         t.assignee_id,
         t.step_key,
         t.step_name,
         t.sequence_no,
         t.task_status
    into task_record
  from public.approval_tasks t
  where t.id = bpm_transfer_task.target_task_id
    and t.document_id = doc_record.id
    and t.assignee_id = actor_profile_id
    and t.task_status = 'pending'
  for update;

  if task_record.id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  if task_record.node_run_id is not null and exists (
    select 1
    from public.approval_tasks sibling
    where sibling.node_run_id = task_record.node_run_id
      and sibling.assignee_id = bpm_transfer_task.new_assignee_id
      and sibling.task_status in ('pending', 'waiting')
  ) then
    raise exception '该接收人已在当前审批节点待办列表中，无需重复转办';
  end if;

  update public.approval_tasks
  set task_status = 'transferred',
      decision = 'transferred',
      comment = case
        when normalized_comment <> '' then normalized_comment || '（已转办给 ' || new_assignee_name || '）'
        else '已转办给 ' || new_assignee_name
      end,
      acted_at = now(),
      updated_at = now()
  where id = task_record.id;

  insert into public.approval_tasks (
    document_id,
    node_run_id,
    assignee_id,
    step_key,
    step_name,
    sequence_no,
    delegated_from_id,
    task_status
  ) values (
    doc_record.id,
    task_record.node_run_id,
    bpm_transfer_task.new_assignee_id,
    task_record.step_key,
    coalesce(task_record.step_name, task_record.step_key),
    coalesce(task_record.sequence_no, 1),
    actor_profile_id,
    'pending'
  )
  returning id into new_task_id;

  if doc_record.current_task_id = task_record.id or doc_record.current_task_id is null then
    update public.documents
    set current_task_id = new_task_id,
        updated_at = now()
    where id = doc_record.id;
  else
    update public.documents
    set updated_at = now()
    where id = doc_record.id;
  end if;

  saved_document_id := doc_record.id;

  perform public.create_notification(
    bpm_transfer_task.new_assignee_id,
    doc_record.id,
    new_task_id,
    '审批转办待办',
    doc_record.title || ' 已由 ' || coalesce(actor_name, '审批人') || ' 转办给您处理。'
  );

  if doc_record.creator_id is distinct from actor_profile_id then
    perform public.create_notification(
      doc_record.creator_id,
      doc_record.id,
      null,
      '审批已转办',
      doc_record.title || ' 已转办给 ' || new_assignee_name || ' 处理。'
    );
  end if;

  perform public.append_audit_log(
    actor_profile_id,
    doc_record.id,
    'approval.transferred',
    jsonb_build_object(
      'fromTaskId', task_record.id,
      'toTaskId', new_task_id,
      'toAssigneeId', bpm_transfer_task.new_assignee_id,
      'toAssigneeName', new_assignee_name,
      'comment', normalized_comment
    )
  );

  return next;
end
$$;

create or replace function public.bpm_return_task_to_node(
  actor_profile_id uuid,
  target_task_id uuid,
  target_node_id text,
  comment text,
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
  normalized_target text := btrim(coalesce(bpm_return_task_to_node.target_node_id, ''));
  normalized_comment text := btrim(coalesce(bpm_return_task_to_node.comment, ''));
  doc_status text;
  doc_current_step text;
  doc_current_task_id uuid;
  node_item jsonb;
  task_item jsonb;
  notif_item jsonb;
  audit_item jsonb;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能处理当前登录用户的审批任务';
  end if;

  if normalized_comment = '' then
    raise exception '退回意见不能为空';
  end if;

  if normalized_target = '' then
    raise exception '请选择退回目标节点';
  end if;

  if normalized_target = 'start' then
    return query
      select * from public.bpm_reject_task_to_draft(
        actor_profile_id,
        target_task_id,
        normalized_comment,
        'start'
      );
    return;
  end if;

  select t.document_id into task_doc_id
  from public.approval_tasks t
  where t.id = bpm_return_task_to_node.target_task_id;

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

  select t.id, t.node_run_id, t.step_key, coalesce(t.step_name, t.step_key) as step_label
    into task_record
  from public.approval_tasks t
  join public.workflow_node_runs nr on nr.id = t.node_run_id
  where t.id = bpm_return_task_to_node.target_task_id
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

  if not exists (
    select 1
    from public.workflow_node_runs hist
    where hist.instance_id = doc_record.active_instance_id
      and hist.node_id = normalized_target
      and hist.node_type = 'approval'
      and hist.status = 'completed'
  ) then
    raise exception '只能退回至此前已完成的历史审批节点或起草节点';
  end if;

  -- 1. 标记当前任务为已退回
  update public.approval_tasks
  set task_status = 'returned',
      decision = 'returned',
      comment = normalized_comment,
      target_node_id = normalized_target,
      acted_at = now(),
      updated_at = now()
  where id = task_record.id;

  -- 2. 自动清理当前同层及并发分支其余所有未完成工作项
  update public.approval_tasks t
  set task_status = 'cancelled',
      decision = 'cancelled',
      comment = coalesce(nullif(t.comment, ''), '同流程其他审批人已退回至前置节点'),
      acted_at = now(),
      updated_at = now()
  from public.workflow_node_runs nr
  where t.node_run_id = nr.id
    and nr.instance_id = doc_record.active_instance_id
    and t.id <> task_record.id
    and t.task_status in ('pending', 'waiting');

  -- 3. 结束所有当前活跃节点（触发退回的节点标记 returned，其余并发活跃节点标记 cancelled）
  update public.workflow_node_runs
  set status = case when id = task_record.node_run_id then 'returned' else 'cancelled' end,
      completed_at = coalesce(completed_at, now()),
      updated_at = now()
  where instance_id = doc_record.active_instance_id
    and status = 'active';

  -- 4. 插入重新激活的历史目标节点执行记录与新待办工作项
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
      entered_at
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
      now()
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

  doc_status := coalesce(nullif(transition_payload->>'documentStatus', ''), 'in_review');
  doc_current_step := coalesce(nullif(transition_payload->>'currentStep', ''), '退回重审中');
  doc_current_task_id := nullif(transition_payload->>'currentTaskId', '')::uuid;

  update public.documents
  set status = doc_status,
      current_step = doc_current_step,
      current_task_id = doc_current_task_id,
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

grant execute on function public.bpm_transfer_task(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.bpm_return_task_to_node(uuid, uuid, text, text, jsonb) to authenticated;
