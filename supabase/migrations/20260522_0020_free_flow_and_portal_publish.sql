-- 0020: 自由流模板模式、公文自定义流程与发布配置、企业门户正式发文表与组织树可见性 RLS

-- 1. document_templates 扩展 flow_mode（fixed 固定画布 / free_flow 自由编排）
alter table public.document_templates
  add column if not exists flow_mode text not null default 'fixed';

alter table public.document_templates
  drop constraint if exists document_templates_flow_mode_check;

alter table public.document_templates
  add constraint document_templates_flow_mode_check
  check (flow_mode in ('fixed', 'free_flow'));

-- 将默认「通用 OA 公文」设为自由流模式
update public.document_templates
set flow_mode = 'free_flow',
    description = '自由编排公文审批与签报流程：起草人自选审批节点（串行/并行/会签）、可选末尾抄送与 OA 管理员确认发布至门户首页'
where key = 'general_document';

-- 2. documents 扩展 custom_workflow_graph（自由编排图）与 publish_config（发布预配置）
alter table public.documents
  add column if not exists custom_workflow_graph jsonb,
  add column if not exists publish_config jsonb not null default '{}'::jsonb;

-- 3. 升级 save_document_draft_with_form 支持可选 custom_workflow_graph 与 publish_config（先 drop 避免重载歧义）
drop function if exists public.save_document_draft_with_form(uuid, uuid, text, text, text, text, jsonb);

create or replace function public.save_document_draft_with_form(
  actor_profile_id uuid,
  target_document_id uuid,
  template_key text,
  title text,
  body text,
  urgency text,
  form_data jsonb default '{}'::jsonb,
  custom_workflow_graph jsonb default null,
  publish_config jsonb default '{}'::jsonb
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
  normalized_publish_config jsonb := coalesce(save_document_draft_with_form.publish_config, '{}'::jsonb);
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

  if jsonb_typeof(normalized_publish_config) <> 'object' then
    raise exception '发布配置格式无效';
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
      custom_workflow_graph,
      publish_config,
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
      save_document_draft_with_form.custom_workflow_graph,
      normalized_publish_config,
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
        custom_workflow_graph = case
          when save_document_draft_with_form.custom_workflow_graph is not null
            then save_document_draft_with_form.custom_workflow_graph
          else custom_workflow_graph
        end,
        publish_config = case
          when normalized_publish_config <> '{}'::jsonb
            then normalized_publish_config
          else publish_config
        end,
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
    jsonb_build_object(
      'title', trim(title),
      'templateKey', normalized_template_key,
      'hasCustomGraph', save_document_draft_with_form.custom_workflow_graph is not null
    )
  );
  return next;
end
$$;

-- 4. 升级 admin_save_workflow_template 支持保存 flow_mode（先 drop 避免重载歧义）
drop function if exists public.admin_save_workflow_template(uuid, text, text, text, jsonb, jsonb, boolean);

create or replace function public.admin_save_workflow_template(
  target_template_id uuid default null,
  template_key text default '',
  template_name text default '',
  template_description text default '',
  template_fields jsonb default '[]'::jsonb,
  template_graph jsonb default '{}'::jsonb,
  template_is_active boolean default true,
  template_flow_mode text default 'fixed'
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
  normalized_mode text := coalesce(nullif(trim(template_flow_mode), ''), 'fixed');
  saved_id uuid;
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  if normalized_name = '' then
    raise exception '流程名称不能为空';
  end if;

  if normalized_mode not in ('fixed', 'free_flow') then
    raise exception '不支持的流程运行模式';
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
      flow_mode,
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
      normalized_mode,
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
        flow_mode = normalized_mode,
        version = version + 1,
        is_active = coalesce(template_is_active, is_active),
        updated_at = now()
    where id = target_template_id
    returning id into saved_id;
  end if;

  return saved_id;
end
$$;

-- 5. 企业门户正式发文表与阅读记录表
create table if not exists public.published_articles (
  id uuid primary key default gen_random_uuid(),
  document_id uuid unique references public.documents(id) on delete set null,
  title text not null,
  doc_number text not null default '',
  category text not null default 'notice'
    check (category in ('red_header', 'notice', 'news', 'policy')),
  summary text not null default '',
  body text not null default '',
  cover_image_url text not null default '',
  scope_type text not null default 'all'
    check (scope_type in ('all', 'departments')),
  scope_department_ids uuid[] not null default '{}'::uuid[],
  is_pinned boolean not null default false,
  status text not null default 'published'
    check (status in ('published', 'unpublished')),
  published_by uuid references public.profiles(id) on delete set null,
  published_by_name text not null default '',
  source_department_name text not null default '',
  view_count integer not null default 0,
  published_at timestamptz not null default now(),
  unpublished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.published_article_reads (
  article_id uuid not null references public.published_articles(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (article_id, profile_id)
);

create index if not exists published_articles_feed_idx
  on public.published_articles(status, is_pinned desc, published_at desc);
create index if not exists published_articles_category_idx
  on public.published_articles(category, status, published_at desc);
create index if not exists published_article_reads_profile_idx
  on public.published_article_reads(profile_id, read_at desc);

-- 6. 基于多级组织树递归判定当前登录用户是否可阅读指定已发布文章
create or replace function public.current_user_can_read_article(target_article_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.published_articles pa
    where pa.id = target_article_id
      and (
        public.current_user_is_admin()
        or pa.published_by = public.current_profile_id()
        or (
          pa.status = 'published'
          and (
            pa.scope_type = 'all'
            or exists (
              with recursive user_ancestors as (
                select d.id, d.parent_id
                from public.profiles p
                join public.departments d on d.id = p.department_id
                where p.id = public.current_profile_id()
                union all
                select parent.id, parent.parent_id
                from public.departments parent
                join user_ancestors child on child.parent_id = parent.id
              )
              select 1
              from user_ancestors ua
              where ua.id = any(pa.scope_department_ids)
            )
          )
        )
      )
  )
$$;

alter table public.published_articles enable row level security;
alter table public.published_article_reads enable row level security;

drop policy if exists "authorized users read published articles" on public.published_articles;
create policy "authorized users read published articles"
  on public.published_articles for select
  to authenticated
  using (public.current_user_can_read_article(id));

drop policy if exists "admins manage published articles" on public.published_articles;
create policy "admins manage published articles"
  on public.published_articles for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

drop policy if exists "users read own article read receipts or admins read all" on public.published_article_reads;
create policy "users read own article read receipts or admins read all"
  on public.published_article_reads for select
  to authenticated
  using (profile_id = public.current_profile_id() or public.current_user_is_admin());

-- 7. 允许发布范围内的读者只读查看/下载关联已发布公文的附件（绝不放开 documents/approval_tasks/workflow_node_runs）
create or replace function public.current_user_can_read_document_attachments(target_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_can_access_document(target_document_id)
    or exists (
      select 1
      from public.published_articles pa
      where pa.document_id = target_document_id
        and public.current_user_can_read_article(pa.id)
    )
$$;

drop policy if exists "document participants read attachments" on public.attachments;
create policy "document participants read attachments"
  on public.attachments for select
  to authenticated
  using (public.current_user_can_read_document_attachments(document_id));

drop policy if exists "document participants read attachment objects" on storage.objects;
create policy "document participants read attachment objects"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'oa-attachments'
    and public.current_user_can_read_document_attachments(public.attachment_document_id_from_path(name))
  );

-- 8. 事务 RPC：OA 管理员在确认发布节点核定并发布公文（配套先推进 BPM 任务后原子落盘正式发文）
create or replace function public.admin_upsert_published_article_for_document(
  actor_profile_id uuid,
  target_document_id uuid,
  article_category text,
  article_doc_number text default '',
  article_scope_type text default 'all',
  article_scope_department_ids uuid[] default '{}'::uuid[],
  article_is_pinned boolean default false,
  article_cover_image_url text default '',
  article_summary text default ''
)
returns table(published_article_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  doc_record record;
  actor_name text;
  creator_dept_name text;
  normalized_category text := coalesce(nullif(trim(article_category), ''), 'notice');
  normalized_scope_type text := coalesce(nullif(trim(article_scope_type), ''), 'all');
  normalized_scope_ids uuid[] := coalesce(article_scope_department_ids, '{}'::uuid[]);
  normalized_doc_no text := btrim(coalesce(article_doc_number, ''));
  normalized_cover text := btrim(coalesce(article_cover_image_url, ''));
  normalized_summary text := btrim(coalesce(article_summary, ''));
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录管理员身份确认发布';
  end if;

  if not public.current_user_is_admin() then
    raise exception '仅 OA 管理员可执行公文发布操作';
  end if;

  if normalized_category not in ('red_header', 'notice', 'news', 'policy') then
    raise exception '不支持的发布栏目分类';
  end if;

  if normalized_scope_type not in ('all', 'departments') then
    raise exception '不支持的发布可见范围类型';
  end if;

  if normalized_scope_type = 'departments' and coalesce(array_length(normalized_scope_ids, 1), 0) = 0 then
    raise exception '指定组织范围发布时，请至少选择一个机构或部门';
  end if;

  select d.id, d.title, d.body, d.creator_id
    into doc_record
  from public.documents d
  where d.id = admin_upsert_published_article_for_document.target_document_id
  for update;

  if doc_record.id is null then
    raise exception '目标公文不存在';
  end if;

  select p.name into actor_name from public.profiles p where p.id = actor_profile_id;
  select dept.name into creator_dept_name
  from public.profiles p
  left join public.departments dept on dept.id = p.department_id
  where p.id = doc_record.creator_id;

  if normalized_summary = '' then
    normalized_summary := left(regexp_replace(coalesce(doc_record.body, ''), '\s+', ' ', 'g'), 140);
  end if;

  insert into public.published_articles (
    document_id,
    title,
    doc_number,
    category,
    summary,
    body,
    cover_image_url,
    scope_type,
    scope_department_ids,
    is_pinned,
    status,
    published_by,
    published_by_name,
    source_department_name,
    published_at,
    unpublished_at,
    updated_at
  ) values (
    doc_record.id,
    doc_record.title,
    normalized_doc_no,
    normalized_category,
    normalized_summary,
    doc_record.body,
    normalized_cover,
    normalized_scope_type,
    case when normalized_scope_type = 'all' then '{}'::uuid[] else normalized_scope_ids end,
    coalesce(article_is_pinned, false),
    'published',
    actor_profile_id,
    coalesce(actor_name, 'OA 管理员'),
    coalesce(creator_dept_name, ''),
    now(),
    null,
    now()
  )
  on conflict (document_id) do update
  set title = excluded.title,
      doc_number = excluded.doc_number,
      category = excluded.category,
      summary = excluded.summary,
      body = excluded.body,
      cover_image_url = excluded.cover_image_url,
      scope_type = excluded.scope_type,
      scope_department_ids = excluded.scope_department_ids,
      is_pinned = excluded.is_pinned,
      status = 'published',
      published_by = excluded.published_by,
      published_by_name = excluded.published_by_name,
      source_department_name = excluded.source_department_name,
      published_at = now(),
      unpublished_at = null,
      updated_at = now()
  returning id into published_article_id;

  update public.documents
  set publish_config = jsonb_build_object(
        'shouldPublish', true,
        'category', normalized_category,
        'docNumber', normalized_doc_no,
        'scopeType', normalized_scope_type,
        'scopeDepartmentIds', to_jsonb(case when normalized_scope_type = 'all' then '{}'::uuid[] else normalized_scope_ids end),
        'isPinned', coalesce(article_is_pinned, false),
        'coverImageUrl', normalized_cover
      ),
      updated_at = now()
  where id = doc_record.id;

  perform public.append_audit_log(
    actor_profile_id,
    doc_record.id,
    'portal.article_published',
    jsonb_build_object(
      'articleId', published_article_id,
      'category', normalized_category,
      'docNumber', normalized_doc_no,
      'scopeType', normalized_scope_type
    )
  );

  return next;
end
$$;

-- 9. 事务 RPC：OA 管理员免前置审批快速发布文章到首页
create or replace function public.admin_quick_publish_article(
  actor_profile_id uuid,
  article_title text,
  article_body text,
  article_category text,
  article_doc_number text default '',
  article_scope_type text default 'all',
  article_scope_department_ids uuid[] default '{}'::uuid[],
  article_is_pinned boolean default false,
  article_cover_image_url text default '',
  article_summary text default ''
)
returns table(published_article_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_name text;
  actor_dept_name text;
  normalized_title text := btrim(coalesce(article_title, ''));
  normalized_body text := coalesce(article_body, '');
  normalized_category text := coalesce(nullif(trim(article_category), ''), 'notice');
  normalized_scope_type text := coalesce(nullif(trim(article_scope_type), ''), 'all');
  normalized_scope_ids uuid[] := coalesce(article_scope_department_ids, '{}'::uuid[]);
  normalized_summary text := btrim(coalesce(article_summary, ''));
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录管理员身份快速发布';
  end if;

  if not public.current_user_is_admin() then
    raise exception '仅 OA 管理员可执行快速发布操作';
  end if;

  if normalized_title = '' then
    raise exception '发布标题不能为空';
  end if;

  if btrim(normalized_body) = '' then
    raise exception '发布正文不能为空';
  end if;

  if normalized_category not in ('red_header', 'notice', 'news', 'policy') then
    raise exception '不支持的发布栏目分类';
  end if;

  if normalized_scope_type not in ('all', 'departments') then
    raise exception '不支持的发布可见范围类型';
  end if;

  if normalized_scope_type = 'departments' and coalesce(array_length(normalized_scope_ids, 1), 0) = 0 then
    raise exception '指定组织范围发布时，请至少选择一个机构或部门';
  end if;

  select p.name, d.name into actor_name, actor_dept_name
  from public.profiles p
  left join public.departments d on d.id = p.department_id
  where p.id = actor_profile_id;

  if normalized_summary = '' then
    normalized_summary := left(regexp_replace(normalized_body, '\s+', ' ', 'g'), 140);
  end if;

  insert into public.published_articles (
    document_id,
    title,
    doc_number,
    category,
    summary,
    body,
    cover_image_url,
    scope_type,
    scope_department_ids,
    is_pinned,
    status,
    published_by,
    published_by_name,
    source_department_name,
    published_at
  ) values (
    null,
    normalized_title,
    btrim(coalesce(article_doc_number, '')),
    normalized_category,
    normalized_summary,
    normalized_body,
    btrim(coalesce(article_cover_image_url, '')),
    normalized_scope_type,
    case when normalized_scope_type = 'all' then '{}'::uuid[] else normalized_scope_ids end,
    coalesce(article_is_pinned, false),
    'published',
    actor_profile_id,
    coalesce(actor_name, 'OA 管理员'),
    coalesce(actor_dept_name, ''),
    now()
  )
  returning id into published_article_id;

  perform public.append_audit_log(
    actor_profile_id,
    null,
    'portal.article_quick_published',
    jsonb_build_object(
      'articleId', published_article_id,
      'title', normalized_title,
      'category', normalized_category
    )
  );

  return next;
end
$$;

-- 10. 事务 RPC：OA 管理员下架已发布文章
create or replace function public.admin_unpublish_article(
  actor_profile_id uuid,
  target_article_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  article_doc_id uuid;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录管理员身份执行下架';
  end if;

  if not public.current_user_is_admin() then
    raise exception '仅 OA 管理员可执行下架操作';
  end if;

  update public.published_articles
  set status = 'unpublished',
      unpublished_at = now(),
      updated_at = now()
  where id = target_article_id
  returning document_id into article_doc_id;

  if not found then
    raise exception '目标发布内容不存在';
  end if;

  perform public.append_audit_log(
    actor_profile_id,
    article_doc_id,
    'portal.article_unpublished',
    jsonb_build_object('articleId', target_article_id)
  );
end
$$;

-- 11. 幂等记录文章阅读与递增阅读量
create or replace function public.record_article_view(
  actor_profile_id uuid,
  target_article_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    return;
  end if;

  if not public.current_user_can_read_article(target_article_id) then
    return;
  end if;

  insert into public.published_article_reads (article_id, profile_id)
  values (target_article_id, actor_profile_id)
  on conflict (article_id, profile_id) do nothing;

  if found then
    update public.published_articles
    set view_count = view_count + 1
    where id = target_article_id;
  end if;
end
$$;

grant execute on function public.save_document_draft_with_form(uuid, uuid, text, text, text, text, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.admin_save_workflow_template(uuid, text, text, text, jsonb, jsonb, boolean, text) to authenticated;
grant execute on function public.admin_upsert_published_article_for_document(uuid, uuid, text, text, text, uuid[], boolean, text, text) to authenticated;
grant execute on function public.admin_quick_publish_article(uuid, text, text, text, text, text, uuid[], boolean, text, text) to authenticated;
grant execute on function public.admin_unpublish_article(uuid, uuid) to authenticated;
grant execute on function public.record_article_view(uuid, uuid) to authenticated;
