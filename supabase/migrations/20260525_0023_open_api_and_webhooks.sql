-- 0023: 第 4 批开放接口与外部系统集成（外部应用密钥、幂等防重试、Webhook 回调投递与服务端原子启动 RPC）

create table if not exists public.external_api_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  client_key text not null unique,
  api_key_prefix text not null,
  api_key_hash text not null unique,
  webhook_url text not null default '',
  webhook_secret text not null,
  allowed_templates text[] not null default '{}'::text[],
  is_active boolean not null default true,
  last_used_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists external_api_clients_active_idx
  on public.external_api_clients (is_active, created_at desc);

create table if not exists public.external_idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.external_api_clients(id) on delete cascade,
  idempotency_key text not null,
  request_hash text not null,
  document_id uuid references public.documents(id) on delete set null,
  response_status integer not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  unique (client_id, idempotency_key)
);

create index if not exists external_idempotency_keys_created_idx
  on public.external_idempotency_keys (client_id, created_at desc);

create table if not exists public.external_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.external_api_clients(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  event_type text not null,
  target_url text not null,
  payload jsonb not null,
  signature text not null default '',
  status text not null check (status in ('pending', 'success', 'failed')),
  attempt_count integer not null default 0,
  response_status integer,
  response_body text not null default '',
  error_message text not null default '',
  duration_ms integer,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists external_webhook_deliveries_client_idx
  on public.external_webhook_deliveries (client_id, created_at desc);

create index if not exists external_webhook_deliveries_doc_idx
  on public.external_webhook_deliveries (document_id, created_at desc);

-- 为 documents 补充外部系统来源溯源列
alter table public.documents
  add column if not exists external_client_id uuid references public.external_api_clients(id) on delete set null,
  add column if not exists external_biz_id text not null default '',
  add column if not exists external_callback_url text not null default '';

create index if not exists documents_external_client_idx
  on public.documents (external_client_id, created_at desc)
  where external_client_id is not null;

-- RLS：三张外部集成表仅 OA 管理员可在管理端查看/管理，外部 API 由服务端 service_role 鉴权执行
alter table public.external_api_clients enable row level security;
alter table public.external_idempotency_keys enable row level security;
alter table public.external_webhook_deliveries enable row level security;

drop policy if exists "admins manage external api clients" on public.external_api_clients;
create policy "admins manage external api clients"
  on public.external_api_clients for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

drop policy if exists "admins read external idempotency keys" on public.external_idempotency_keys;
create policy "admins read external idempotency keys"
  on public.external_idempotency_keys for select
  to authenticated
  using (public.current_user_is_admin());

drop policy if exists "admins manage external webhook deliveries" on public.external_webhook_deliveries;
create policy "admins manage external webhook deliveries"
  on public.external_webhook_deliveries for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

-- 专供服务端开放 API（service_role）调用的原子建单并启动 BPM 实例 RPC
create or replace function public.service_create_and_start_external_document(
  target_document_id uuid,
  target_client_id uuid,
  creator_profile_id uuid,
  target_template_id uuid,
  template_version integer,
  doc_title text,
  doc_body text,
  doc_urgency text,
  doc_form_data jsonb,
  doc_custom_workflow_graph jsonb,
  graph_snapshot jsonb,
  transition_payload jsonb,
  doc_external_biz_id text default '',
  doc_external_callback_url text default ''
)
returns table(saved_document_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  new_doc_id uuid := coalesce(target_document_id, gen_random_uuid());
  new_instance_id uuid;
  instance_status text;
  doc_status text;
  doc_current_step text;
  doc_current_task_id uuid;
  normalized_urgency text := case
    when doc_urgency in ('normal', 'urgent', 'critical') then doc_urgency
    else 'normal'
  end;
  node_item jsonb;
  task_item jsonb;
  cc_item jsonb;
  notif_item jsonb;
  audit_item jsonb;
begin
  if btrim(coalesce(doc_title, '')) = '' then
    raise exception '公文标题不能为空';
  end if;

  new_instance_id := coalesce((transition_payload->>'instanceId')::uuid, gen_random_uuid());
  instance_status := coalesce(nullif(transition_payload->>'instanceStatus', ''), 'running');
  doc_status := coalesce(nullif(transition_payload->>'documentStatus', ''), 'in_review');
  doc_current_step := coalesce(nullif(transition_payload->>'currentStep', ''), '审批中');
  doc_current_task_id := nullif(transition_payload->>'currentTaskId', '')::uuid;

  insert into public.documents (
    id,
    template_id,
    creator_id,
    title,
    body,
    urgency,
    form_data,
    custom_workflow_graph,
    status,
    current_step,
    external_client_id,
    external_biz_id,
    external_callback_url,
    submitted_at,
    completed_at
  ) values (
    new_doc_id,
    target_template_id,
    creator_profile_id,
    btrim(doc_title),
    coalesce(doc_body, ''),
    normalized_urgency,
    coalesce(doc_form_data, '{}'::jsonb),
    doc_custom_workflow_graph,
    doc_status,
    doc_current_step,
    target_client_id,
    btrim(coalesce(doc_external_biz_id, '')),
    btrim(coalesce(doc_external_callback_url, '')),
    now(),
    case when doc_status = 'approved' then now() else null end
  );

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
    new_doc_id,
    target_template_id,
    coalesce(service_create_and_start_external_document.template_version, 1),
    graph_snapshot,
    instance_status,
    creator_profile_id,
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
      new_doc_id,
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
      new_doc_id,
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
      where existing_cc.document_id = new_doc_id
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
        new_doc_id,
        new_instance_id,
        nullif(cc_item->>'nodeRunId', '')::uuid,
        (cc_item->>'recipientId')::uuid,
        coalesce(nullif(cc_item->>'source', ''), 'workflow'),
        creator_profile_id
      );
    end if;
  end loop;

  update public.documents
  set current_task_id = doc_current_task_id,
      active_instance_id = new_instance_id,
      updated_at = now()
  where id = new_doc_id
  returning id into saved_document_id;

  for notif_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'notifications', '[]'::jsonb))
  loop
    insert into public.notifications (
      recipient_id,
      document_id,
      approval_task_id,
      title,
      body
    ) values (
      (notif_item->>'recipientId')::uuid,
      new_doc_id,
      nullif(notif_item->>'approvalTaskId', '')::uuid,
      notif_item->>'title',
      coalesce(notif_item->>'body', '')
    );
  end loop;

  for audit_item in
    select value from jsonb_array_elements(coalesce(transition_payload->'auditLogs', '[]'::jsonb))
  loop
    insert into public.audit_logs (
      actor_id,
      document_id,
      action,
      details
    ) values (
      creator_profile_id,
      new_doc_id,
      audit_item->>'action',
      coalesce(audit_item->'details', '{}'::jsonb)
    );
  end loop;

  insert into public.audit_logs (
    actor_id,
    document_id,
    action,
    details
  ) values (
    creator_profile_id,
    new_doc_id,
    'external.workflow_started',
    jsonb_build_object(
      'clientId', target_client_id,
      'externalBizId', btrim(coalesce(doc_external_biz_id, '')),
      'hasCallbackUrl', btrim(coalesce(doc_external_callback_url, '')) <> ''
    )
  );

  return next;
end
$$;

revoke all on function public.service_create_and_start_external_document(
  uuid, uuid, uuid, uuid, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, text, text
) from public, authenticated, anon;

grant execute on function public.service_create_and_start_external_document(
  uuid, uuid, uuid, uuid, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, text, text
) to service_role;
