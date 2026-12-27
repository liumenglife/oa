create or replace function public.admin_update_user_assignment(profile_id uuid, department_id uuid, role_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  if not exists (select 1 from public.profiles p where p.id = admin_update_user_assignment.profile_id) then
    raise exception '用户不存在';
  end if;

  if admin_update_user_assignment.department_id is not null
    and not exists (select 1 from public.departments d where d.id = admin_update_user_assignment.department_id) then
    raise exception '部门不存在';
  end if;

  if not exists (select 1 from public.roles r where r.id = admin_update_user_assignment.role_id) then
    raise exception '角色不存在';
  end if;

  update public.profiles
  set department_id = admin_update_user_assignment.department_id,
      updated_at = now()
  where id = admin_update_user_assignment.profile_id;

  delete from public.profile_roles
  where profile_roles.profile_id = admin_update_user_assignment.profile_id;

  insert into public.profile_roles (profile_id, role_id)
  values (admin_update_user_assignment.profile_id, admin_update_user_assignment.role_id);
end
$$;

create or replace function public.admin_replace_role_permissions(role_id uuid, permission_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_permission_ids uuid[];
begin
  if not public.current_user_is_admin() then
    raise exception '无管理员权限';
  end if;

  if not exists (select 1 from public.roles r where r.id = admin_replace_role_permissions.role_id) then
    raise exception '角色不存在';
  end if;

  select coalesce(array_agg(distinct permission_id), '{}'::uuid[])
  into normalized_permission_ids
  from unnest(coalesce(admin_replace_role_permissions.permission_ids, '{}'::uuid[])) as permission_id;

  if exists (
    select 1
    from unnest(normalized_permission_ids) as permission_id
    where not exists (select 1 from public.permissions p where p.id = permission_id)
  ) then
    raise exception '权限不存在';
  end if;

  delete from public.role_permissions
  where role_permissions.role_id = admin_replace_role_permissions.role_id;

  insert into public.role_permissions (role_id, permission_id)
  select admin_replace_role_permissions.role_id, permission_id
  from unnest(normalized_permission_ids) as permission_id;
end
$$;
