-- 将早期 MVP 遗留的「行政管理员 / 行政/管理员」角色与占位符种子人名规范化为真实企业命名

update public.roles
set name = '系统管理员',
    description = '负责组织架构、用户账号、角色权限、流程模板、印章治理、审计与开放接口管理'
where key = 'admin'
  and name in ('行政/管理员', '行政管理员');

update public.permissions
set name = '终审审批',
    description = '处理流程终审节点'
where key = 'document:approve_final'
  and name = '行政终审';

update public.profiles
set name = '系统管理员',
    updated_at = now()
where id = '20000000-0000-0000-0000-000000000003'
  and name in ('行政管理员', '行政/管理员');

update public.profiles
set name = '李明',
    updated_at = now()
where id = '20000000-0000-0000-0000-000000000002'
  and name = '部门主管';

update public.profiles
set name = '张伟',
    updated_at = now()
where id = '20000000-0000-0000-0000-000000000001'
  and name = '普通员工';

update auth.users
set raw_user_meta_data = jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{name}', '"系统管理员"'::jsonb),
    updated_at = now()
where id = '00000000-0000-0000-0000-000000000003'
  and coalesce(raw_user_meta_data->>'name', '') in ('行政管理员', '行政/管理员');

update auth.users
set raw_user_meta_data = jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{name}', '"李明"'::jsonb),
    updated_at = now()
where id = '00000000-0000-0000-0000-000000000002'
  and coalesce(raw_user_meta_data->>'name', '') = '部门主管';

update auth.users
set raw_user_meta_data = jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{name}', '"张伟"'::jsonb),
    updated_at = now()
where id = '00000000-0000-0000-0000-000000000001'
  and coalesce(raw_user_meta_data->>'name', '') = '普通员工';

update public.document_templates
set approval_steps = replace(approval_steps::text, '行政/管理员终审', '终审审批')::jsonb,
    workflow_graph = case
      when workflow_graph is not null then replace(workflow_graph::text, '行政/管理员终审', '终审审批')::jsonb
      else workflow_graph
    end,
    updated_at = now()
where approval_steps::text like '%行政/管理员终审%'
   or coalesce(workflow_graph::text, '') like '%行政/管理员终审%';
