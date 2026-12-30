-- 0026: 支持安全删除自定义业务角色线（禁止删除内置角色、仍绑定用户的角色及被流程模板引用的角色）

create or replace function public.admin_delete_role(
  target_role_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  role_row record;
  assigned_user_count integer;
  referencing_template_name text;
begin
  if not public.current_user_has_permission('admin:manage_roles') then
    raise exception '缺少角色权限管理权限';
  end if;

  select id, key, name
    into role_row
  from public.roles
  where id = target_role_id
  for update;

  if role_row.id is null then
    raise exception '角色不存在';
  end if;

  if role_row.key in ('employee', 'department_manager', 'admin') then
    raise exception '系统内置角色不可删除';
  end if;

  select count(*)
    into assigned_user_count
  from public.profile_roles
  where role_id = target_role_id;

  if assigned_user_count > 0 then
    raise exception '该角色下仍有 % 名关联用户，请先在「用户管理」中调整这些用户的角色后再删除', assigned_user_count;
  end if;

  select t.name
    into referencing_template_name
  from public.document_templates t
  where t.workflow_graph is not null
    and exists (
      select 1
      from jsonb_array_elements(coalesce(t.workflow_graph->'nodes', '[]'::jsonb)) as node
      where node->>'roleKey' = role_row.key
         or (
           jsonb_typeof(node->'assigneeRule') = 'object'
           and node->'assigneeRule'->>'roleKey' = role_row.key
         )
         or (
           jsonb_typeof(node->'ccRule') = 'object'
           and node->'ccRule'->>'roleKey' = role_row.key
         )
         or (
           jsonb_typeof(node->'data') = 'object'
           and (
             node->'data'->>'roleKey' = role_row.key
             or (
               jsonb_typeof(node->'data'->'assigneeRule') = 'object'
               and node->'data'->'assigneeRule'->>'roleKey' = role_row.key
             )
             or (
               jsonb_typeof(node->'data'->'ccRule') = 'object'
               and node->'data'->'ccRule'->>'roleKey' = role_row.key
             )
           )
         )
    )
  limit 1;

  if referencing_template_name is not null then
    raise exception '该角色正被流程模板「%」引用，请先调整对应审批节点后再删除', referencing_template_name;
  end if;

  delete from public.roles
  where id = target_role_id;

  perform public.append_audit_log(
    public.current_profile_id(),
    null,
    'admin.role_deleted',
    jsonb_build_object(
      'roleId', role_row.id,
      'key', role_row.key,
      'name', role_row.name
    )
  );
end
$$;

grant execute on function public.admin_delete_role(uuid) to authenticated;
