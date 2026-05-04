insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'oa-attachments',
  'oa-attachments',
  false,
  10485760,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg',
    'text/plain'
  ]::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = 10485760,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_profile_access_document(actor_profile_id uuid, target_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select actor_profile_id = public.current_profile_id()
    and public.current_user_can_access_document(target_document_id)
$$;

create or replace function public.attachment_document_id_from_path(name text)
returns uuid
language sql
stable
as $$
  select case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (storage.foldername(name))[1]::uuid
    else null
  end
$$;

create policy "document participants upload attachment objects"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'oa-attachments'
    and public.current_user_can_access_document(public.attachment_document_id_from_path(name))
  );

create policy "document participants read attachment objects"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'oa-attachments'
    and public.current_user_can_access_document(public.attachment_document_id_from_path(name))
  );

create policy "document participants delete attachment objects"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'oa-attachments'
    and public.current_user_can_access_document(public.attachment_document_id_from_path(name))
  );
