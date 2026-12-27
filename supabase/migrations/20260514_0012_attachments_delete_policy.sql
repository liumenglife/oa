create policy "document participants delete attachments"
  on public.attachments for delete
  to authenticated
  using (public.current_user_can_access_document(document_id));
