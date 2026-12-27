do $$
declare
  old_template_id uuid;
  target_template_id uuid;
begin
  select id into old_template_id
  from public.document_templates
  where key = 'general_oa_document'
  limit 1;

  select id into target_template_id
  from public.document_templates
  where key = 'general_document'
  limit 1;

  if old_template_id is not null and target_template_id is null then
    update public.document_templates
    set key = 'general_document',
        updated_at = now()
    where key = 'general_oa_document'
      and not exists (
        select 1
        from public.document_templates
        where key = 'general_document'
      );
  elsif old_template_id is not null and target_template_id is not null and old_template_id <> target_template_id then
    update public.documents
    set template_id = target_template_id,
        updated_at = now()
    where template_id = old_template_id;

    delete from public.document_templates
    where id = old_template_id;
  end if;
end
$$;

insert into public.document_templates (
  key,
  name,
  description,
  fields,
  approval_steps,
  is_active
) values (
  'general_document',
  '通用 OA 公文',
  '首批验收主路径使用的默认两级串行审批模板',
  '[{"key":"title","label":"标题","type":"text","required":true},{"key":"body","label":"正文","type":"richtext","required":true},{"key":"urgency","label":"紧急程度","type":"select","required":true,"options":["normal","urgent","critical"]}]'::jsonb,
  '[{"key":"department_review","name":"部门主管审批","role":"department_manager"},{"key":"final_review","name":"行政/管理员终审","role":"admin"}]'::jsonb,
  true
)
on conflict (key) do update
set is_active = true,
    updated_at = now();
