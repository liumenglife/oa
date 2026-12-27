-- 0021: 标准红头文件套红要素字段（文头机关、主送机关、落款署名、成文日期、版记印发机关）

alter table public.published_articles
  add column if not exists header_org_name text not null default '',
  add column if not exists recipient_org text not null default '',
  add column if not exists sign_org_name text not null default '',
  add column if not exists issue_date text not null default '',
  add column if not exists print_org_name text not null default '';

-- 升级确认发布 RPC：自动补齐默认文头（组织树顶层公司）与落款要素，并支持管理员核定覆盖
drop function if exists public.admin_upsert_published_article_for_document(uuid, uuid, text, text, text, uuid[], boolean, text, text);

create or replace function public.admin_upsert_published_article_for_document(
  actor_profile_id uuid,
  target_document_id uuid,
  article_category text,
  article_doc_number text default '',
  article_scope_type text default 'all',
  article_scope_department_ids uuid[] default '{}'::uuid[],
  article_is_pinned boolean default false,
  article_cover_image_url text default '',
  article_summary text default '',
  article_header_org_name text default '',
  article_recipient_org text default '',
  article_sign_org_name text default '',
  article_issue_date text default '',
  article_print_org_name text default ''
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
  root_company_name text;
  normalized_category text := coalesce(nullif(trim(article_category), ''), 'notice');
  normalized_scope_type text := coalesce(nullif(trim(article_scope_type), ''), 'all');
  normalized_scope_ids uuid[] := coalesce(article_scope_department_ids, '{}'::uuid[]);
  normalized_doc_no text := btrim(coalesce(article_doc_number, ''));
  normalized_cover text := btrim(coalesce(article_cover_image_url, ''));
  normalized_summary text := btrim(coalesce(article_summary, ''));
  plain_body text;
  resolved_header_org text;
  resolved_sign_org text;
  resolved_issue_date text;
  resolved_print_org text;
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

  select d.name into root_company_name
  from public.departments d
  where d.org_type = 'company'
  order by d.parent_id is not null asc, d.sort_order asc, d.created_at asc
  limit 1;

  plain_body := regexp_replace(coalesce(doc_record.body, ''), '<[^>]+>', ' ', 'g');
  if normalized_summary = '' then
    normalized_summary := left(btrim(regexp_replace(plain_body, '\s+', ' ', 'g')), 140);
  end if;

  resolved_header_org := coalesce(
    nullif(btrim(article_header_org_name), ''),
    nullif(root_company_name, ''),
    nullif(creator_dept_name, ''),
    '企业文件'
  );
  resolved_sign_org := coalesce(
    nullif(btrim(article_sign_org_name), ''),
    case
      when nullif(root_company_name, '') is not null and nullif(creator_dept_name, '') is not null and root_company_name <> creator_dept_name
        then root_company_name || creator_dept_name
      else coalesce(nullif(creator_dept_name, ''), resolved_header_org)
    end
  );
  resolved_issue_date := coalesce(
    nullif(btrim(article_issue_date), ''),
    to_char(now() at time zone 'Asia/Shanghai', 'YYYY"年"FMMM"月"FMDD"日"')
  );
  resolved_print_org := coalesce(
    nullif(btrim(article_print_org_name), ''),
    resolved_sign_org || '办公室'
  );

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
    header_org_name,
    recipient_org,
    sign_org_name,
    issue_date,
    print_org_name,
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
    resolved_header_org,
    btrim(coalesce(article_recipient_org, '')),
    resolved_sign_org,
    resolved_issue_date,
    resolved_print_org,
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
      header_org_name = excluded.header_org_name,
      recipient_org = excluded.recipient_org,
      sign_org_name = excluded.sign_org_name,
      issue_date = excluded.issue_date,
      print_org_name = excluded.print_org_name,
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
        'coverImageUrl', normalized_cover,
        'headerOrgName', resolved_header_org,
        'recipientOrg', btrim(coalesce(article_recipient_org, '')),
        'signOrgName', resolved_sign_org,
        'issueDate', resolved_issue_date,
        'printOrgName', resolved_print_org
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

-- 升级快速发布 RPC：同步支持标准红头文件要素
drop function if exists public.admin_quick_publish_article(uuid, text, text, text, text, text, uuid[], boolean, text, text);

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
  article_summary text default '',
  article_header_org_name text default '',
  article_recipient_org text default '',
  article_sign_org_name text default '',
  article_issue_date text default '',
  article_print_org_name text default ''
)
returns table(published_article_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_name text;
  actor_dept_name text;
  root_company_name text;
  normalized_title text := btrim(coalesce(article_title, ''));
  normalized_body text := coalesce(article_body, '');
  normalized_category text := coalesce(nullif(trim(article_category), ''), 'notice');
  normalized_scope_type text := coalesce(nullif(trim(article_scope_type), ''), 'all');
  normalized_scope_ids uuid[] := coalesce(article_scope_department_ids, '{}'::uuid[]);
  normalized_summary text := btrim(coalesce(article_summary, ''));
  plain_body text;
  resolved_header_org text;
  resolved_sign_org text;
  resolved_issue_date text;
  resolved_print_org text;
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

  plain_body := btrim(regexp_replace(regexp_replace(normalized_body, '<[^>]+>', ' ', 'g'), '\s+', ' ', 'g'));
  if plain_body = '' then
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

  select d.name into root_company_name
  from public.departments d
  where d.org_type = 'company'
  order by d.parent_id is not null asc, d.sort_order asc, d.created_at asc
  limit 1;

  if normalized_summary = '' then
    normalized_summary := left(plain_body, 140);
  end if;

  resolved_header_org := coalesce(
    nullif(btrim(article_header_org_name), ''),
    nullif(root_company_name, ''),
    nullif(actor_dept_name, ''),
    '企业文件'
  );
  resolved_sign_org := coalesce(
    nullif(btrim(article_sign_org_name), ''),
    case
      when nullif(root_company_name, '') is not null and nullif(actor_dept_name, '') is not null and root_company_name <> actor_dept_name
        then root_company_name || actor_dept_name
      else coalesce(nullif(actor_dept_name, ''), resolved_header_org)
    end
  );
  resolved_issue_date := coalesce(
    nullif(btrim(article_issue_date), ''),
    to_char(now() at time zone 'Asia/Shanghai', 'YYYY"年"FMMM"月"FMDD"日"')
  );
  resolved_print_org := coalesce(
    nullif(btrim(article_print_org_name), ''),
    resolved_sign_org || '办公室'
  );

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
    header_org_name,
    recipient_org,
    sign_org_name,
    issue_date,
    print_org_name,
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
    resolved_header_org,
    btrim(coalesce(article_recipient_org, '')),
    resolved_sign_org,
    resolved_issue_date,
    resolved_print_org,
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

grant execute on function public.admin_upsert_published_article_for_document(uuid, uuid, text, text, text, uuid[], boolean, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.admin_quick_publish_article(uuid, text, text, text, text, text, uuid[], boolean, text, text, text, text, text, text, text) to authenticated;
