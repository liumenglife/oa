-- 0024: 第 5 批治理与体验补全 —— 细粒度 RBAC 权限点、RLS 纵深防御与审计日志增强

-- 1. 补齐系统细粒度权限点字典（幂等写入）
insert into public.permissions (key, name, description)
values
  ('document:create', '创建公文', '起草、保存草稿和提交公文与业务流程'),
  ('document:approve_department', '部门审批', '处理部门主管审批节点'),
  ('document:approve_final', '行政终审', '处理行政/管理员终审节点'),
  ('admin:manage_org', '组织架构管理', '维护企业组织树、公司/部门节点与岗位'),
  ('admin:manage_users', '用户账号管理', '新增与维护用户档案、部门岗位角色分配、启停与重置密码'),
  ('admin:manage_roles', '角色权限管理', '新建自定义业务角色线并维护角色权限矩阵'),
  ('admin:manage_workflows', '流程模板设计', '在 BPM 画布设计、发布与启停审批流程模板'),
  ('portal:publish', '门户信息发布', '确认发布公文、快速发布、修订与下架门户红头文件与通知'),
  ('admin:manage_integrations', '开放接口管理', '管理外部系统 API Key、模板白名单与 Webhook 回调'),
  ('admin:view_audit', '审计日志查阅', '查阅、筛选与导出系统全量操作审计日志')
on conflict (key) do update
set name = excluded.name,
    description = excluded.description;

-- 自动将全部权限点授予内置 admin 角色（不覆盖其他角色已有配置）
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.key = 'admin'
on conflict (role_id, permission_id) do nothing;

-- 2. 细粒度权限判断辅助函数（admin 角色默认兜底拥有全权限，防止误操作自锁）
create or replace function public.current_user_has_permission(permission_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_is_admin()
    or exists (
      select 1
      from public.profile_roles pr
      join public.role_permissions rp on rp.role_id = pr.role_id
      join public.permissions p on p.id = rp.permission_id
      where pr.profile_id = public.current_profile_id()
        and p.key = permission_key
    )
$$;

grant execute on function public.current_user_has_permission(text) to authenticated;

-- 3. 审计日志高频查询索引
create index if not exists audit_logs_created_at_idx
  on public.audit_logs (created_at desc);

create index if not exists audit_logs_action_created_at_idx
  on public.audit_logs (action, created_at desc);

create index if not exists audit_logs_actor_created_at_idx
  on public.audit_logs (actor_id, created_at desc);

-- 4. 认证会话审计 RPC（仅允许记录 auth.login / auth.logout，强制绑定当前登录人）
create or replace function public.record_auth_audit_log(
  event_action text,
  event_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid;
begin
  actor_id := public.current_profile_id();
  if actor_id is null then
    return;
  end if;

  if event_action not in ('auth.login', 'auth.logout') then
    raise exception '不支持的认证审计动作类型';
  end if;

  insert into public.audit_logs (actor_id, document_id, action, details)
  values (actor_id, null, event_action, coalesce(event_details, '{}'::jsonb));
end
$$;

revoke execute on function public.record_auth_audit_log(text, jsonb) from public;
grant execute on function public.record_auth_audit_log(text, jsonb) to authenticated;

-- 5. 细粒度 RLS 策略扩展（让拥有对应权限点的角色可真实读写对应管理模块）
-- 5.1 审计日志与关联基础信息读取
drop policy if exists "audit viewers read all audit logs" on public.audit_logs;
create policy "audit viewers read all audit logs"
  on public.audit_logs for select
  to authenticated
  using (public.current_user_has_permission('admin:view_audit'));

drop policy if exists "delegated managers read profiles" on public.profiles;
create policy "delegated managers read profiles"
  on public.profiles for select
  to authenticated
  using (
    public.current_user_has_permission('admin:manage_org')
    or public.current_user_has_permission('admin:manage_users')
    or public.current_user_has_permission('admin:manage_roles')
    or public.current_user_has_permission('admin:view_audit')
  );

drop policy if exists "delegated managers read profile roles" on public.profile_roles;
create policy "delegated managers read profile roles"
  on public.profile_roles for select
  to authenticated
  using (
    public.current_user_has_permission('admin:manage_org')
    or public.current_user_has_permission('admin:manage_users')
    or public.current_user_has_permission('admin:manage_roles')
  );

drop policy if exists "delegated managers read profile positions" on public.profile_positions;
create policy "delegated managers read profile positions"
  on public.profile_positions for select
  to authenticated
  using (
    public.current_user_has_permission('admin:manage_org')
    or public.current_user_has_permission('admin:manage_users')
  );

drop policy if exists "audit viewers read document titles" on public.documents;
create policy "audit viewers read document titles"
  on public.documents for select
  to authenticated
  using (public.current_user_has_permission('admin:view_audit'));

-- 5.2 组织架构与岗位管理
drop policy if exists "org managers manage departments" on public.departments;
create policy "org managers manage departments"
  on public.departments for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_org'))
  with check (public.current_user_has_permission('admin:manage_org'));

drop policy if exists "org managers manage positions" on public.org_positions;
create policy "org managers manage positions"
  on public.org_positions for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_org'))
  with check (public.current_user_has_permission('admin:manage_org'));

-- 5.3 流程模板设计
drop policy if exists "workflow managers read all templates" on public.document_templates;
create policy "workflow managers read all templates"
  on public.document_templates for select
  to authenticated
  using (public.current_user_has_permission('admin:manage_workflows'));

drop policy if exists "workflow managers manage templates" on public.document_templates;
create policy "workflow managers manage templates"
  on public.document_templates for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_workflows'))
  with check (public.current_user_has_permission('admin:manage_workflows'));

-- 5.4 门户信息发布
drop policy if exists "portal publishers manage published articles" on public.published_articles;
create policy "portal publishers manage published articles"
  on public.published_articles for all
  to authenticated
  using (public.current_user_has_permission('portal:publish'))
  with check (public.current_user_has_permission('portal:publish'));

-- 5.5 开放接口管理
drop policy if exists "integration managers manage api clients" on public.external_api_clients;
create policy "integration managers manage api clients"
  on public.external_api_clients for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_integrations'))
  with check (public.current_user_has_permission('admin:manage_integrations'));

drop policy if exists "integration managers read idempotency keys" on public.external_idempotency_keys;
create policy "integration managers read idempotency keys"
  on public.external_idempotency_keys for select
  to authenticated
  using (public.current_user_has_permission('admin:manage_integrations'));

drop policy if exists "integration managers manage webhook deliveries" on public.external_webhook_deliveries;
create policy "integration managers manage webhook deliveries"
  on public.external_webhook_deliveries for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_integrations'))
  with check (public.current_user_has_permission('admin:manage_integrations'));

-- 5.6 角色权限管理
drop policy if exists "role managers manage roles" on public.roles;
create policy "role managers manage roles"
  on public.roles for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_roles'))
  with check (public.current_user_has_permission('admin:manage_roles'));

drop policy if exists "role managers manage role permissions" on public.role_permissions;
create policy "role managers manage role permissions"
  on public.role_permissions for all
  to authenticated
  using (public.current_user_has_permission('admin:manage_roles'))
  with check (public.current_user_has_permission('admin:manage_roles'));

-- 6. 升级关键管理 RPC 支持细粒度权限点校验
create or replace function public.admin_replace_role_permissions(role_id uuid, permission_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_permission_ids uuid[];
begin
  if not public.current_user_has_permission('admin:manage_roles') then
    raise exception '缺少角色权限管理权限';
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

  perform public.append_audit_log(
    public.current_profile_id(),
    null,
    'admin.role_permissions_updated',
    jsonb_build_object(
      'roleId', admin_replace_role_permissions.role_id,
      'permissionCount', coalesce(array_length(normalized_permission_ids, 1), 0)
    )
  );
end
$$;

create or replace function public.admin_toggle_workflow_template(
  target_template_id uuid,
  next_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_key text;
begin
  if not public.current_user_has_permission('admin:manage_workflows') then
    raise exception '缺少流程模板设计权限';
  end if;

  select key into target_key
  from public.document_templates
  where id = target_template_id;

  if target_key is null then
    raise exception '流程模板不存在';
  end if;

  if target_key = 'general_document' and next_is_active is not true then
    raise exception '系统默认「通用 OA 公文」模板不可停用';
  end if;

  update public.document_templates
  set is_active = coalesce(next_is_active, true),
      updated_at = now()
  where id = target_template_id;

  perform public.append_audit_log(
    public.current_profile_id(),
    null,
    'admin.workflow_toggled',
    jsonb_build_object('templateId', target_template_id, 'templateKey', target_key, 'isActive', coalesce(next_is_active, true))
  );
end
$$;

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
    raise exception '只能以当前登录账号身份执行下架';
  end if;

  if not public.current_user_has_permission('portal:publish') then
    raise exception '缺少门户信息发布权限';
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
