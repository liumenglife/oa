drop policy if exists "participants read visible document profiles" on public.profiles;

create policy "participants read visible document profiles"
  on public.profiles for select
  to authenticated
  using (
    exists (
      select 1
      from public.departments d
      where d.id = profiles.department_id
        and d.manager_id = public.current_profile_id()
    )
    or exists (
      select 1
      from public.documents doc
      where doc.creator_id = profiles.id
        and public.current_user_can_access_document(doc.id)
    )
    or exists (
      select 1
      from public.approval_tasks t
      where t.assignee_id = profiles.id
        and public.current_user_can_access_document(t.document_id)
    )
  );
