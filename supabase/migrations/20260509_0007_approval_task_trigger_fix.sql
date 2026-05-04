create or replace function public.prevent_assignee_task_identity_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_is_admin() then
    return new;
  end if;

  if old.assignee_id = public.current_profile_id()
    and old.task_status = 'pending'
    and (
      new.id is distinct from old.id
      or new.document_id is distinct from old.document_id
      or new.assignee_id is distinct from old.assignee_id
      or new.step_key is distinct from old.step_key
      or new.created_at is distinct from old.created_at
    ) then
    raise exception 'approval task identity fields cannot be changed by assignee';
  end if;

  return new;
end
$$;
