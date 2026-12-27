insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change,
  email_change_token_new,
  email_change_token_current,
  phone_change,
  phone_change_token,
  reauthentication_token,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
) values
  (
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'employee@example.com',
    extensions.crypt('oa-mvp-password', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"张伟"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'manager@example.com',
    extensions.crypt('oa-mvp-password', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"李明"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin@example.com',
    extensions.crypt('oa-mvp-password', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"系统管理员"}'::jsonb,
    now(),
    now()
  )
on conflict (id) do nothing;

insert into auth.identities (
  id,
  user_id,
  provider_id,
  identity_data,
  provider,
  last_sign_in_at,
  created_at,
  updated_at
) values
  (
    gen_random_uuid(),
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000001',
    '{"sub":"00000000-0000-0000-0000-000000000001","email":"employee@example.com","email_verified":false,"phone_verified":false}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    gen_random_uuid(),
    '00000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000002',
    '{"sub":"00000000-0000-0000-0000-000000000002","email":"manager@example.com","email_verified":false,"phone_verified":false}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    gen_random_uuid(),
    '00000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000003',
    '{"sub":"00000000-0000-0000-0000-000000000003","email":"admin@example.com","email_verified":false,"phone_verified":false}'::jsonb,
    'email',
    now(),
    now(),
    now()
  )
on conflict (provider_id, provider) do nothing;

insert into public.departments (id, name)
values ('10000000-0000-0000-0000-000000000001', '综合管理部')
on conflict (id) do nothing;

insert into public.profiles (id, user_id, name, email, department_id, status)
values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '张伟', 'employee@example.com', '10000000-0000-0000-0000-000000000001', 'active'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', '李明', 'manager@example.com', '10000000-0000-0000-0000-000000000001', 'active'),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', '系统管理员', 'admin@example.com', '10000000-0000-0000-0000-000000000001', 'active')
on conflict (id) do nothing;

update public.departments
set manager_id = '20000000-0000-0000-0000-000000000002'
where id = '10000000-0000-0000-0000-000000000001';

insert into public.roles (id, key, name, description)
values
  ('30000000-0000-0000-0000-000000000001', 'employee', '普通员工', '可起草和追踪本人公文'),
  ('30000000-0000-0000-0000-000000000002', 'department_manager', '部门主管', '可处理本部门审批任务'),
  ('30000000-0000-0000-0000-000000000003', 'admin', '系统管理员', '负责组织架构、用户账号、角色权限、流程模板、印章治理、审计与开放接口管理')
on conflict (id) do nothing;

insert into public.permissions (id, key, name, description)
values
  ('40000000-0000-0000-0000-000000000001', 'document:create', '创建公文', '起草和提交通用 OA 公文'),
  ('40000000-0000-0000-0000-000000000002', 'document:approve_department', '部门审批', '处理部门主管审批节点'),
  ('40000000-0000-0000-0000-000000000003', 'document:approve_final', '终审审批', '处理流程终审节点'),
  ('40000000-0000-0000-0000-000000000004', 'admin:manage_org', '组织管理', '维护部门、用户、角色和权限')
on conflict (id) do nothing;

insert into public.role_permissions (role_id, permission_id)
values
  ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000003'),
  ('30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000004')
on conflict do nothing;

insert into public.profile_roles (profile_id, role_id)
values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002'),
  ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003')
on conflict do nothing;

insert into public.document_templates (
  id,
  key,
  name,
  description,
  fields,
  approval_steps,
  is_active,
  created_by
) values (
  '50000000-0000-0000-0000-000000000001',
  'general_document',
  '通用 OA 公文',
  '首批验收主路径使用的默认两级串行审批模板',
  '[{"key":"title","label":"标题","type":"text","required":true},{"key":"body","label":"正文","type":"richtext","required":true},{"key":"urgency","label":"紧急程度","type":"select","required":true,"options":["normal","urgent"]}]'::jsonb,
  '[{"key":"department_review","name":"部门主管审批","role":"department_manager"},{"key":"final_review","name":"终审审批","role":"admin"}]'::jsonb,
  true,
  '20000000-0000-0000-0000-000000000003'
)
on conflict (key) do update
set created_by = coalesce(public.document_templates.created_by, excluded.created_by),
    is_active = true,
    updated_at = now();
