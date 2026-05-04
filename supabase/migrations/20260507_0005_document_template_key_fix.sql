create or replace function public.save_document_draft(
  actor_profile_id uuid,
  target_document_id uuid,
  template_key text,
  title text,
  body text,
  urgency text
)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  template_id uuid;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能保存当前登录用户的草稿';
  end if;

  if nullif(trim(title), '') is null then
    raise exception '公文标题不能为空';
  end if;

  select id into template_id
  from public.document_templates
  where key = save_document_draft.template_key
    and is_active
  limit 1;

  if template_id is null then
    raise exception '通用 OA 公文模板不存在';
  end if;

  if save_document_draft.target_document_id is null then
    insert into public.documents (template_id, title, body, urgency, status, creator_id, current_step)
    values (template_id, trim(title), coalesce(body, ''), coalesce(nullif(urgency, ''), 'normal'), 'draft', actor_profile_id, '起草中')
    returning id into saved_document_id;
  else
    update public.documents
    set title = trim(save_document_draft.title),
        body = coalesce(save_document_draft.body, ''),
        urgency = coalesce(nullif(save_document_draft.urgency, ''), 'normal'),
        status = 'draft',
        current_step = '起草中',
        current_task_id = null,
        updated_at = now()
    where id = save_document_draft.target_document_id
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
    where approval_tasks.document_id = save_document_draft.target_document_id
      and task_status = 'pending';
  end if;

  return next;
end
$$;
