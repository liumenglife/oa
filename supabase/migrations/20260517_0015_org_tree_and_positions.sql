alter table public.departments
  add column if not exists org_type text not null default 'department',
  add column if not exists sort_order integer not null default 0;

alter table public.departments
  drop constraint if exists departments_org_type_check;

alter table public.departments
  add constraint departments_org_type_check
  check (org_type in ('company', 'department'));

alter table public.profiles
  add column if not exists direct_manager_id uuid references public.profiles(id) on delete set null;

create index if not exists profiles_direct_manager_id_idx on public.profiles(direct_manager_id);

create table if not exists public.org_positions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  department_id uuid not null references public.departments(id) on delete cascade,
  parent_position_id uuid references public.org_positions(id) on delete set null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (department_id, name)
);

create table if not exists public.profile_positions (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  position_id uuid not null references public.org_positions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, position_id)
);

create index if not exists org_positions_department_id_idx on public.org_positions(department_id);
create index if not exists profile_positions_position_id_idx on public.profile_positions(position_id);

alter table public.org_positions enable row level security;
alter table public.profile_positions enable row level security;

drop policy if exists "authenticated users read org positions" on public.org_positions;
create policy "authenticated users read org positions"
  on public.org_positions for select
  to authenticated
  using (true);

drop policy if exists "admins manage org positions" on public.org_positions;
create policy "admins manage org positions"
  on public.org_positions for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

drop policy if exists "users read own position assignments or admins read all" on public.profile_positions;
create policy "users read own position assignments or admins read all"
  on public.profile_positions for select
  to authenticated
  using (profile_id = public.current_profile_id() or public.current_user_is_admin());

drop policy if exists "admins manage profile positions" on public.profile_positions;
create policy "admins manage profile positions"
  on public.profile_positions for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create or replace function public.admin_update_department(
  target_department_id uuid,
  new_name text,
  new_org_type text default 'department',
  new_parent_id uuid default null,
  new_manager_id uuid default null,
  new_sort_order integer default 0
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_name text;
  normalized_type text;
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  if not exists (select 1 from public.departments d where d.id = target_department_id) then
    raise exception '组织节点不存在';
  end if;

  normalized_name := trim(coalesce(new_name, ''));
  if normalized_name = '' then
    raise exception '组织名称不能为空';
  end if;

  normalized_type := coalesce(nullif(trim(new_org_type), ''), 'department');
  if normalized_type not in ('company', 'department') then
    raise exception '不支持的组织类型';
  end if;

  if new_parent_id is not null then
    if new_parent_id = target_department_id then
      raise exception '上级组织不能设置为当前组织自身';
    end if;

    if not exists (select 1 from public.departments d where d.id = new_parent_id) then
      raise exception '上级组织不存在';
    end if;

    if exists (
      with recursive descendants as (
        select id, parent_id
        from public.departments
        where parent_id = target_department_id
        union all
        select child.id, child.parent_id
        from public.departments child
        join descendants parent on child.parent_id = parent.id
      )
      select 1 from descendants where id = new_parent_id
    ) then
      raise exception '不能将当前组织的下级节点设为上级组织';
    end if;
  end if;

  if new_manager_id is not null
    and not exists (select 1 from public.profiles p where p.id = new_manager_id) then
    raise exception '指定的负责人不存在';
  end if;

  update public.departments
  set name = normalized_name,
      org_type = normalized_type,
      parent_id = new_parent_id,
      manager_id = new_manager_id,
      sort_order = coalesce(new_sort_order, 0),
      updated_at = now()
  where id = target_department_id;
end
$$;

create or replace function public.admin_delete_department(target_department_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  if not exists (select 1 from public.departments d where d.id = target_department_id) then
    raise exception '组织节点不存在';
  end if;

  if exists (select 1 from public.departments d where d.parent_id = target_department_id) then
    raise exception '该组织下仍存在下级组织，无法删除';
  end if;

  if exists (select 1 from public.profiles p where p.department_id = target_department_id) then
    raise exception '该组织下仍存在在编成员，请先调整成员归属';
  end if;

  delete from public.departments
  where id = target_department_id;
end
$$;

create or replace function public.admin_update_user_profile(
  target_profile_id uuid,
  new_name text,
  new_department_id uuid default null,
  new_direct_manager_id uuid default null,
  new_status text default 'active',
  new_role_id uuid default null,
  new_position_ids uuid[] default '{}'::uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_name text;
  normalized_status text;
  normalized_position_ids uuid[];
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  if not exists (select 1 from public.profiles p where p.id = target_profile_id) then
    raise exception '用户不存在';
  end if;

  normalized_name := trim(coalesce(new_name, ''));
  if normalized_name = '' then
    raise exception '用户姓名不能为空';
  end if;

  normalized_status := coalesce(nullif(trim(new_status), ''), 'active');
  if normalized_status not in ('active', 'disabled') then
    raise exception '不支持的用户状态';
  end if;

  if target_profile_id = public.current_profile_id() and normalized_status = 'disabled' then
    raise exception '不能停用当前登录的管理员账号';
  end if;

  if new_department_id is not null
    and not exists (select 1 from public.departments d where d.id = new_department_id) then
    raise exception '所属组织不存在';
  end if;

  if new_direct_manager_id is not null then
    if new_direct_manager_id = target_profile_id then
      raise exception '直属领导不能设置为本人';
    end if;

    if not exists (select 1 from public.profiles p where p.id = new_direct_manager_id) then
      raise exception '直属领导不存在';
    end if;
  end if;

  if new_role_id is null
    or not exists (select 1 from public.roles r where r.id = new_role_id) then
    raise exception '角色不存在';
  end if;

  select coalesce(array_agg(distinct pid), '{}'::uuid[])
  into normalized_position_ids
  from unnest(coalesce(new_position_ids, '{}'::uuid[])) as pid;

  if exists (
    select 1
    from unnest(normalized_position_ids) as pid
    where not exists (select 1 from public.org_positions op where op.id = pid)
  ) then
    raise exception '包含无效的岗位配置';
  end if;

  update public.profiles
  set name = normalized_name,
      department_id = new_department_id,
      direct_manager_id = new_direct_manager_id,
      status = normalized_status,
      updated_at = now()
  where id = target_profile_id;

  delete from public.profile_roles
  where profile_id = target_profile_id;

  insert into public.profile_roles (profile_id, role_id)
  values (target_profile_id, new_role_id);

  delete from public.profile_positions
  where profile_id = target_profile_id;

  insert into public.profile_positions (profile_id, position_id)
  select target_profile_id, pid
  from unnest(normalized_position_ids) as pid;
end
$$;

create or replace function public.admin_create_role(
  role_key text,
  role_name text,
  role_description text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_key text;
  normalized_name text;
  created_role_id uuid;
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  normalized_key := lower(trim(coalesce(role_key, '')));
  normalized_name := trim(coalesce(role_name, ''));

  if normalized_key = '' or normalized_key !~ '^[a-z][a-z0-9_]{1,40}$' then
    raise exception '角色标识必须以小写字母开头，仅含小写字母、数字和下划线（2-41位）';
  end if;

  if normalized_name = '' then
    raise exception '角色名称不能为空';
  end if;

  if exists (select 1 from public.roles r where r.key = normalized_key) then
    raise exception '该角色标识已存在';
  end if;

  insert into public.roles (key, name, description)
  values (normalized_key, normalized_name, nullif(trim(coalesce(role_description, '')), ''))
  returning id into created_role_id;

  return created_role_id;
end
$$;

create or replace function public.get_org_directory()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_profile_id() is null then
    raise exception '必须登录后才能读取组织目录';
  end if;

  return jsonb_build_object(
    'departments', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', d.id,
          'name', d.name,
          'orgType', d.org_type,
          'parentId', d.parent_id,
          'managerId', d.manager_id,
          'sortOrder', d.sort_order
        )
        order by d.sort_order asc, d.name asc
      )
      from public.departments d
    ), '[]'::jsonb),
    'positions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', op.id,
          'name', op.name,
          'departmentId', op.department_id,
          'parentPositionId', op.parent_position_id,
          'description', op.description
        )
        order by op.name asc
      )
      from public.org_positions op
    ), '[]'::jsonb),
    'profiles', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'departmentId', p.department_id,
          'directManagerId', p.direct_manager_id,
          'roleKeys', coalesce((
            select jsonb_agg(r.key order by r.key)
            from public.profile_roles pr
            join public.roles r on r.id = pr.role_id
            where pr.profile_id = p.id
          ), '[]'::jsonb),
          'positionIds', coalesce((
            select jsonb_agg(pp.position_id)
            from public.profile_positions pp
            where pp.profile_id = p.id
          ), '[]'::jsonb)
        )
        order by p.name asc
      )
      from public.profiles p
      where p.status = 'active'
    ), '[]'::jsonb),
    'roles', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'key', r.key,
          'name', r.name,
          'description', r.description
        )
        order by r.name asc
      )
      from public.roles r
    ), '[]'::jsonb)
  );
end
$$;
