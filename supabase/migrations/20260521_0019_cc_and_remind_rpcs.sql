-- 0019: 手动追加抄送、抄送已阅标记与 12 小时冷却强校验催办事务 RPC

create or replace function public.add_document_cc_recipients(
  actor_profile_id uuid,
  target_document_id uuid,
  recipient_ids uuid[]
)
returns table(added_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  doc_record record;
  can_add boolean := false;
  target_recipient_id uuid;
  actor_name text;
  inserted_total integer := 0;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录用户身份追加抄送';
  end if;

  select d.id, d.title, d.status, d.creator_id, d.active_instance_id
    into doc_record
  from public.documents d
  where d.id = add_document_cc_recipients.target_document_id
  for update;

  if doc_record.id is null then
    raise exception '公文不存在';
  end if;

  if doc_record.status in ('draft', 'withdrawn') then
    raise exception '草稿或已撤回的公文不能抄送';
  end if;

  -- 仅允许管理员、发起人或该公文审批参与人追加抄送，禁止纯只读抄送人二次外传
  can_add := public.current_user_is_admin()
    or doc_record.creator_id = actor_profile_id
    or exists (
      select 1
      from public.approval_tasks t
      where t.document_id = doc_record.id
        and t.assignee_id = actor_profile_id
        and t.task_status in ('pending', 'approved', 'rejected', 'returned', 'transferred')
    );

  if not can_add then
    raise exception '仅发起人、审批参与人或管理员可追加抄送';
  end if;

  if coalesce(array_length(recipient_ids, 1), 0) = 0 then
    raise exception '请至少选择一位抄送人';
  end if;

  select p.name into actor_name
  from public.profiles p
  where p.id = actor_profile_id;

  for target_recipient_id in
    select distinct p.id
    from unnest(add_document_cc_recipients.recipient_ids) as raw_id
    join public.profiles p on p.id = raw_id and p.status = 'active'
  loop
    if not exists (
      select 1
      from public.document_cc_recipients cc
      where cc.document_id = doc_record.id
        and cc.recipient_id = target_recipient_id
    ) then
      insert into public.document_cc_recipients (
        document_id,
        instance_id,
        recipient_id,
        source,
        created_by
      ) values (
        doc_record.id,
        doc_record.active_instance_id,
        target_recipient_id,
        'manual',
        actor_profile_id
      );

      inserted_total := inserted_total + 1;

      perform public.create_notification(
        target_recipient_id,
        doc_record.id,
        null,
        '公文抄送通知',
        doc_record.title || ' 已抄送给您，可前往查看详情。'
      );
    end if;
  end loop;

  if inserted_total = 0 then
    raise exception '所选人员均已在抄送列表中或账号已停用';
  end if;

  perform public.append_audit_log(
    actor_profile_id,
    doc_record.id,
    'document.cc_added',
    jsonb_build_object(
      'actorName', coalesce(actor_name, ''),
      'addedCount', inserted_total,
      'recipientIds', recipient_ids
    )
  );

  added_count := inserted_total;
  return next;
end
$$;

create or replace function public.mark_document_cc_read(
  actor_profile_id uuid,
  target_document_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能标记当前登录用户的抄送记录';
  end if;

  update public.document_cc_recipients
  set read_at = coalesce(read_at, now())
  where document_id = mark_document_cc_read.target_document_id
    and recipient_id = actor_profile_id
    and read_at is null;
end
$$;

create or replace function public.remind_document_approvers(
  actor_profile_id uuid,
  target_document_id uuid,
  custom_message text default null
)
returns table(reminded_count integer, next_available_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  doc_record record;
  task_record record;
  latest_remind_at timestamptz;
  earliest_next_at timestamptz := null;
  sent_total integer := 0;
  total_pending integer := 0;
  remaining_minutes integer;
  remaining_hours integer;
  remaining_mins integer;
  normalized_msg text := btrim(coalesce(remind_document_approvers.custom_message, ''));
  notif_body text;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录用户身份发起催办';
  end if;

  select d.id, d.title, d.status, d.creator_id, d.active_instance_id
    into doc_record
  from public.documents d
  where d.id = remind_document_approvers.target_document_id
  for update;

  if doc_record.id is null then
    raise exception '公文不存在';
  end if;

  if doc_record.creator_id is distinct from actor_profile_id and not public.current_user_is_admin() then
    raise exception '仅公文发起人或管理员可发起催办';
  end if;

  if doc_record.status not in ('in_department_review', 'in_final_review', 'in_review') then
    raise exception '当前公文不在审批中，无需催办';
  end if;

  for task_record in
    select t.id, t.assignee_id
    from public.approval_tasks t
    where t.document_id = doc_record.id
      and t.task_status = 'pending'
    order by t.created_at asc
  loop
    total_pending := total_pending + 1;

    select r.created_at into latest_remind_at
    from public.document_reminders r
    where r.approval_task_id = task_record.id
      and r.created_at > now() - interval '12 hours'
    order by r.created_at desc
    limit 1;

    if latest_remind_at is not null then
      if earliest_next_at is null or (latest_remind_at + interval '12 hours') < earliest_next_at then
        earliest_next_at := latest_remind_at + interval '12 hours';
      end if;
      continue;
    end if;

    insert into public.document_reminders (
      document_id,
      approval_task_id,
      reminded_by,
      recipient_id,
      message
    ) values (
      doc_record.id,
      task_record.id,
      actor_profile_id,
      task_record.assignee_id,
      normalized_msg
    );

    notif_body := doc_record.title || ' 已被发起人催办，请尽快处理。';
    if normalized_msg <> '' then
      notif_body := notif_body || ' 附言：' || normalized_msg;
    end if;

    perform public.create_notification(
      task_record.assignee_id,
      doc_record.id,
      task_record.id,
      '公文催办提醒',
      notif_body
    );

    sent_total := sent_total + 1;
  end loop;

  if total_pending = 0 then
    raise exception '当前没有可催办的审批待办';
  end if;

  if sent_total = 0 then
    remaining_minutes := greatest(
      1,
      ceil(extract(epoch from (earliest_next_at - now())) / 60.0)::integer
    );
    remaining_hours := remaining_minutes / 60;
    remaining_mins := remaining_minutes % 60;
    raise exception '同一待办 12 小时内仅允许催办 1 次，请于 % 小时 % 分钟后再试', remaining_hours, remaining_mins;
  end if;

  perform public.append_audit_log(
    actor_profile_id,
    doc_record.id,
    'document.reminded',
    jsonb_build_object(
      'remindedCount', sent_total,
      'message', normalized_msg
    )
  );

  reminded_count := sent_total;
  next_available_at := now() + interval '12 hours';
  return next;
end
$$;

grant execute on function public.add_document_cc_recipients(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.mark_document_cc_read(uuid, uuid) to authenticated;
grant execute on function public.remind_document_approvers(uuid, uuid, text) to authenticated;
