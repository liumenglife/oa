-- 0022: 支持 OA 管理员对已发布或已下架门户文章进行在线勘误编辑并重新发布（下架绝不丢内容）

create or replace function public.admin_update_and_republish_article(
  actor_profile_id uuid,
  target_article_id uuid,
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
  article_print_org_name text default '',
  should_republish boolean default true
)
returns table(published_article_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_article record;
  actor_name text;
  root_company_name text;
  normalized_title text := btrim(coalesce(article_title, ''));
  normalized_body text := coalesce(article_body, '');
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
  next_status text;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录管理员身份修改发布内容';
  end if;

  if not public.current_user_is_admin() then
    raise exception '仅 OA 管理员可执行门户内容修订与重新发布操作';
  end if;

  select *
    into existing_article
  from public.published_articles
  where id = target_article_id
  for update;

  if existing_article.id is null then
    raise exception '目标门户文章不存在';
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

  select p.name into actor_name from public.profiles p where p.id = actor_profile_id;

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
    nullif(existing_article.header_org_name, ''),
    nullif(root_company_name, ''),
    '企业文件'
  );
  resolved_sign_org := coalesce(
    nullif(btrim(article_sign_org_name), ''),
    nullif(existing_article.sign_org_name, ''),
    nullif(existing_article.source_department_name, ''),
    resolved_header_org
  );
  resolved_issue_date := coalesce(
    nullif(btrim(article_issue_date), ''),
    nullif(existing_article.issue_date, ''),
    to_char(now() at time zone 'Asia/Shanghai', 'YYYY"年"FMMM"月"FMDD"日"')
  );
  resolved_print_org := coalesce(
    nullif(btrim(article_print_org_name), ''),
    nullif(existing_article.print_org_name, ''),
    resolved_sign_org || '办公室'
  );

  next_status := case when coalesce(should_republish, true) then 'published' else existing_article.status end;

  update public.published_articles
  set title = normalized_title,
      body = normalized_body,
      category = normalized_category,
      doc_number = normalized_doc_no,
      scope_type = normalized_scope_type,
      scope_department_ids = case when normalized_scope_type = 'all' then '{}'::uuid[] else normalized_scope_ids end,
      is_pinned = coalesce(article_is_pinned, false),
      cover_image_url = normalized_cover,
      summary = normalized_summary,
      header_org_name = resolved_header_org,
      recipient_org = btrim(coalesce(article_recipient_org, '')),
      sign_org_name = resolved_sign_org,
      issue_date = resolved_issue_date,
      print_org_name = resolved_print_org,
      status = next_status,
      published_by = actor_profile_id,
      published_by_name = coalesce(actor_name, existing_article.published_by_name, 'OA 管理员'),
      published_at = case
        when next_status = 'published' and existing_article.status <> 'published' then now()
        else existing_article.published_at
      end,
      unpublished_at = case when next_status = 'published' then null else existing_article.unpublished_at end,
      updated_at = now()
  where id = existing_article.id
  returning id into published_article_id;

  -- 若关联了源审批公文，同步更新其 publish_config 元数据，便于审计对照
  if existing_article.document_id is not null then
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
    where id = existing_article.document_id;
  end if;

  perform public.append_audit_log(
    actor_profile_id,
    existing_article.document_id,
    case when existing_article.status = 'unpublished' and next_status = 'published'
      then 'portal.article_republished'
      else 'portal.article_updated'
    end,
    jsonb_build_object(
      'articleId', existing_article.id,
      'title', normalized_title,
      'category', normalized_category,
      'status', next_status
    )
  );

  return next;
end
$$;

grant execute on function public.admin_update_and_republish_article(uuid, uuid, text, text, text, text, text, uuid[], boolean, text, text, text, text, text, text, text, boolean) to authenticated;
