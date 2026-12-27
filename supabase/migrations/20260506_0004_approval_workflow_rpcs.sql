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
        and t.id = d.current_task_id
        and t.assignee_id = public.current_profile_id()
        and t.task_status = 'pending'
    )
    or exists (
      select 1
      from public.documents d
      join public.approval_tasks t on t.document_id = d.id
      where d.id = document_id
        and d.status not in ('draft', 'withdrawn')
        and t.assignee_id = public.current_profile_id()
        and t.task_status in ('approved', 'rejected')
    )
$$;

create or replace function public.approve_document_task(actor_profile_id uuid, task_id uuid)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  task_record record;
  final_assignee_id uuid;
  next_task_id uuid;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能处理当前登录用户的审批任务';
  end if;

  select t.id,
         t.document_id,
         t.assignee_id,
         t.step_key,
         t.task_status,
         d.status as document_status,
         d.creator_id
    into task_record
  from public.approval_tasks t
  join public.documents d on d.id = t.document_id
  where t.id = approve_document_task.task_id
    and t.assignee_id = actor_profile_id
    and t.task_status = 'pending'
    and d.current_task_id = t.id
  for update of t, d;

  if task_record.id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  if task_record.creator_id = actor_profile_id then
    raise exception '发起人不能审批自己的公文';
  end if;

  if task_record.step_key = 'department_review' then
    if task_record.document_status <> 'in_department_review' then
      raise exception '公文状态已变化';
    end if;

    select p.id into final_assignee_id
    from public.profiles p
    where exists (
      select 1
      from public.profile_roles pr
      join public.roles r on r.id = pr.role_id
      where pr.profile_id = p.id
        and r.key = 'admin'
    )
      and p.id <> task_record.creator_id
    order by p.created_at asc
    limit 1;

    if final_assignee_id is null then
      raise exception '未配置行政或管理员终审人';
    end if;

    update public.approval_tasks
    set task_status = 'approved',
        decision = 'approved',
        comment = coalesce(comment, ''),
        acted_at = now(),
        updated_at = now()
    where id = task_record.id;

    insert into public.approval_tasks (document_id, assignee_id, step_key, task_status)
    values (task_record.document_id, final_assignee_id, 'final_review', 'pending')
    returning id into next_task_id;

    update public.documents
    set status = 'in_final_review',
        current_step = '行政/管理员终审',
        current_task_id = next_task_id,
        updated_at = now()
    where id = task_record.document_id
    returning id into saved_document_id;
  elsif task_record.step_key = 'final_review' then
    if task_record.document_status <> 'in_final_review' then
      raise exception '公文状态已变化';
    end if;

    update public.approval_tasks
    set task_status = 'approved',
        decision = 'approved',
        comment = coalesce(comment, ''),
        acted_at = now(),
        updated_at = now()
    where id = task_record.id;

    update public.documents
    set status = 'approved',
        current_step = '已完成',
        current_task_id = null,
        completed_at = now(),
        updated_at = now()
    where id = task_record.document_id
    returning id into saved_document_id;
  else
    raise exception '不支持的审批节点';
  end if;

  return next;
end
$$;

create or replace function public.reject_document_task(actor_profile_id uuid, task_id uuid, comment text)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  task_record record;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能处理当前登录用户的审批任务';
  end if;

  if nullif(trim(comment), '') is null then
    raise exception '驳回意见不能为空';
  end if;

  select t.id,
         t.document_id,
         t.assignee_id,
         t.step_key,
         t.task_status,
         d.status as document_status,
         d.creator_id
    into task_record
  from public.approval_tasks t
  join public.documents d on d.id = t.document_id
  where t.id = reject_document_task.task_id
    and t.assignee_id = actor_profile_id
    and t.task_status = 'pending'
    and d.current_task_id = t.id
  for update of t, d;

  if task_record.id is null then
    raise exception '只能处理分配给当前用户的待办任务';
  end if;

  if task_record.creator_id = actor_profile_id then
    raise exception '发起人不能审批自己的公文';
  end if;

  if not (
    (task_record.step_key = 'department_review' and task_record.document_status = 'in_department_review')
    or (task_record.step_key = 'final_review' and task_record.document_status = 'in_final_review')
  ) then
    raise exception '公文状态已变化';
  end if;

  update public.approval_tasks
  set task_status = 'rejected',
      decision = 'rejected',
      comment = trim(reject_document_task.comment),
      acted_at = now(),
      updated_at = now()
  where id = task_record.id;

  update public.documents
  set status = 'draft',
      current_step = '起草中',
      current_task_id = null,
      updated_at = now()
  where id = task_record.document_id
  returning id into saved_document_id;

  return next;
end
$$;
