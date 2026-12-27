-- 0025: 印章管理模块（部门印章生成、印章台账、授权控制、公文与红头文件加盖印章快照）

-- 1. 新增细粒度 RBAC 权限点（自动授予内置 admin 角色）
insert into public.permissions (key, name, description)
values
  ('admin:manage_seals', '印章管理', '创建、按部门批量生成、编辑、启停与授权电子印章'),
  ('seal:apply', '加盖印章', '对已终审或发布中的公文加盖已授权的部门电子印章')
on conflict (key) do update
set name = excluded.name,
    description = excluded.description;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.key = 'admin'
  and p.key in ('admin:manage_seals', 'seal:apply')
on conflict (role_id, permission_id) do nothing;

-- 2. 印章主表（部门公章 / 专用章 / 个人审核章）
create table if not exists public.org_seals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  department_id uuid references public.departments(id) on delete set null,
  seal_type text not null default 'official' check (seal_type in ('official', 'dedicated', 'personal')),
  top_text text not null,
  center_text text not null default '',
  bottom_code text not null default '',
  color text not null default '#d91c1c',
  size_mm integer not null default 42 check (size_mm between 20 and 60),
  authorized_profile_ids uuid[] not null default '{}'::uuid[],
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists org_seals_department_id_idx on public.org_seals(department_id);
create index if not exists org_seals_active_idx on public.org_seals(is_active, created_at desc);

-- 3. 用印台账表（保存加盖瞬间的防篡改印章快照）
create table if not exists public.seal_usages (
  id uuid primary key default gen_random_uuid(),
  seal_id uuid not null references public.org_seals(id) on delete restrict,
  document_id uuid references public.documents(id) on delete cascade,
  article_id uuid references public.published_articles(id) on delete cascade,
  seal_snapshot jsonb not null,
  applied_by uuid not null references public.profiles(id) on delete restrict,
  applied_by_name text not null,
  reason text not null default '',
  status text not null default 'applied' check (status in ('applied', 'revoked')),
  applied_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  check (document_id is not null or article_id is not null)
);

create index if not exists seal_usages_seal_id_idx on public.seal_usages(seal_id, applied_at desc);
create index if not exists seal_usages_document_id_idx on public.seal_usages(document_id, applied_at desc);
create index if not exists seal_usages_article_id_idx on public.seal_usages(article_id, applied_at desc);

-- 4. 门户正式发文表增加电子印章字段（可选，向后兼容）
alter table public.published_articles
  add column if not exists seal_id uuid references public.org_seals(id) on delete set null,
  add column if not exists seal_snapshot jsonb,
  add column if not exists sealed_at timestamptz,
  add column if not exists sealed_by_name text;

-- 5. 辅助函数：判断当前用户是否有权使用某枚印章盖章
create or replace function public.current_user_can_use_seal(target_seal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.org_seals s
    where s.id = target_seal_id
      and s.is_active = true
      and (
        public.current_user_is_admin()
        or public.current_user_has_permission('admin:manage_seals')
        or (
          cardinality(s.authorized_profile_ids) = 0
          and public.current_user_has_permission('seal:apply')
        )
        or (public.current_profile_id() = any(s.authorized_profile_ids))
      )
  )
$$;

grant execute on function public.current_user_can_use_seal(uuid) to authenticated;

-- 6. 启用 RLS 并配置纵深策略
alter table public.org_seals enable row level security;
alter table public.seal_usages enable row level security;

drop policy if exists "authenticated users read active seals or seal managers read all" on public.org_seals;
create policy "authenticated users read active seals or seal managers read all"
  on public.org_seals for select
  to authenticated
  using (
    is_active = true
    or public.current_user_has_permission('admin:manage_seals')
  );

drop policy if exists "seal managers manage org seals" on public.org_seals;
create policy "seal managers manage org seals"
  on public.org_seals for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_seals'))
  with check (public.current_user_has_permission('admin:manage_seals'));

drop policy if exists "authorized users read seal usages" on public.seal_usages;
create policy "authorized users read seal usages"
  on public.seal_usages for select
  to authenticated
  using (
    public.current_user_has_permission('admin:manage_seals')
    or public.current_user_has_permission('admin:view_audit')
    or applied_by = public.current_profile_id()
    or (document_id is not null and public.current_user_can_access_document(document_id))
    or (article_id is not null and public.current_user_can_read_article(article_id))
  );

drop policy if exists "delegated seal managers read profiles" on public.profiles;
create policy "delegated seal managers read profiles"
  on public.profiles for select
  to authenticated
  using (public.current_user_has_permission('admin:manage_seals'));

-- 7. 事务 RPC：对内部审批公文加盖印章
create or replace function public.apply_seal_to_document(
  actor_profile_id uuid,
  target_document_id uuid,
  target_seal_id uuid,
  usage_reason text default ''
)
returns table(usage_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  doc_row record;
  seal_row record;
  actor_name text;
  snapshot jsonb;
  inserted_id uuid;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录用户身份执行加盖印章操作';
  end if;

  if not public.current_user_can_access_document(target_document_id) then
    raise exception '无权访问该公文';
  end if;

  select id, title, status into doc_row
  from public.documents
  where id = target_document_id;

  if doc_row.id is null then
    raise exception '目标公文不存在';
  end if;

  if doc_row.status in ('draft', 'withdrawn', 'rejected') then
    raise exception '草稿、已撤回或已驳回状态的公文不可加盖正式印章';
  end if;

  if not public.current_user_can_use_seal(target_seal_id) then
    raise exception '印章已停用或当前账号无权使用该印章';
  end if;

  select * into seal_row
  from public.org_seals
  where id = target_seal_id;

  select coalesce(p.name, '系统用户') into actor_name
  from public.profiles p
  where p.id = actor_profile_id;

  snapshot := jsonb_build_object(
    'id', seal_row.id,
    'name', seal_row.name,
    'sealType', seal_row.seal_type,
    'topText', seal_row.top_text,
    'centerText', seal_row.center_text,
    'bottomCode', seal_row.bottom_code,
    'color', seal_row.color,
    'sizeMm', seal_row.size_mm
  );

  insert into public.seal_usages (
    seal_id,
    document_id,
    seal_snapshot,
    applied_by,
    applied_by_name,
    reason,
    status
  ) values (
    seal_row.id,
    target_document_id,
    snapshot,
    actor_profile_id,
    actor_name,
    btrim(coalesce(usage_reason, '')),
    'applied'
  )
  returning id into inserted_id;

  perform public.append_audit_log(
    actor_profile_id,
    target_document_id,
    'seal.applied',
    jsonb_build_object(
      'usageId', inserted_id,
      'sealId', seal_row.id,
      'name', seal_row.name,
      'reason', btrim(coalesce(usage_reason, ''))
    )
  );

  usage_id := inserted_id;
  return next;
end
$$;

-- 8. 事务 RPC：为已发布的门户红头文件 / 正式发文加盖或清除印章
create or replace function public.apply_seal_to_article(
  actor_profile_id uuid,
  target_article_id uuid,
  target_seal_id uuid,
  usage_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  article_row record;
  seal_row record;
  actor_name text;
  snapshot jsonb;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录用户身份执行门户发文盖章';
  end if;

  if not (
    public.current_user_has_permission('portal:publish')
    or public.current_user_has_permission('admin:manage_seals')
  ) then
    raise exception '缺少门户发布或印章管理权限';
  end if;

  select id, document_id, title into article_row
  from public.published_articles
  where id = target_article_id
  for update;

  if article_row.id is null then
    raise exception '目标门户发文不存在';
  end if;

  if target_seal_id is null then
    update public.published_articles
    set seal_id = null,
        seal_snapshot = null,
        sealed_at = null,
        sealed_by_name = null,
        updated_at = now()
    where id = target_article_id;
    return;
  end if;

  if not public.current_user_can_use_seal(target_seal_id) then
    raise exception '所选印章已停用或无权使用';
  end if;

  select * into seal_row
  from public.org_seals
  where id = target_seal_id;

  select coalesce(p.name, 'OA 管理员') into actor_name
  from public.profiles p
  where p.id = actor_profile_id;

  snapshot := jsonb_build_object(
    'id', seal_row.id,
    'name', seal_row.name,
    'sealType', seal_row.seal_type,
    'topText', seal_row.top_text,
    'centerText', seal_row.center_text,
    'bottomCode', seal_row.bottom_code,
    'color', seal_row.color,
    'sizeMm', seal_row.size_mm
  );

  update public.published_articles
  set seal_id = seal_row.id,
      seal_snapshot = snapshot,
      sealed_at = now(),
      sealed_by_name = actor_name,
      updated_at = now()
  where id = target_article_id;

  insert into public.seal_usages (
    seal_id,
    document_id,
    article_id,
    seal_snapshot,
    applied_by,
    applied_by_name,
    reason,
    status
  ) values (
    seal_row.id,
    article_row.document_id,
    target_article_id,
    snapshot,
    actor_profile_id,
    actor_name,
    coalesce(nullif(btrim(usage_reason), ''), '门户正式发文加盖印章'),
    'applied'
  );

  perform public.append_audit_log(
    actor_profile_id,
    article_row.document_id,
    'seal.applied',
    jsonb_build_object(
      'articleId', target_article_id,
      'sealId', seal_row.id,
      'name', seal_row.name,
      'title', article_row.title
    )
  );
end
$$;

-- 9. 事务 RPC：撤销单条公文用印记录
create or replace function public.revoke_seal_usage(
  actor_profile_id uuid,
  target_usage_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  usage_row record;
begin
  if actor_profile_id is distinct from public.current_profile_id() then
    raise exception '只能以当前登录用户身份执行撤章';
  end if;

  select * into usage_row
  from public.seal_usages
  where id = target_usage_id
  for update;

  if usage_row.id is null then
    raise exception '用印记录不存在';
  end if;

  if usage_row.status = 'revoked' then
    return;
  end if;

  if not (
    public.current_user_has_permission('admin:manage_seals')
    or usage_row.applied_by = actor_profile_id
  ) then
    raise exception '仅印章管理员或原用印人可撤销该用印记录';
  end if;

  update public.seal_usages
  set status = 'revoked',
      revoked_at = now(),
      revoked_by = actor_profile_id
  where id = target_usage_id;

  perform public.append_audit_log(
    actor_profile_id,
    usage_row.document_id,
    'seal.revoked',
    jsonb_build_object(
      'usageId', target_usage_id,
      'sealId', usage_row.seal_id,
      'name', coalesce(usage_row.seal_snapshot->>'name', '')
    )
  );
end
$$;

grant execute on function public.apply_seal_to_document(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.apply_seal_to_article(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.revoke_seal_usage(uuid, uuid) to authenticated;
