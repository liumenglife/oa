create schema if not exists extensions;

create extension if not exists "pgcrypto" with schema extensions;

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent_id uuid references public.departments(id) on delete restrict,
  manager_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, parent_id)
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  department_id uuid references public.departments(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.departments
  add constraint departments_manager_id_fkey
  foreign key (manager_id) references public.profiles(id) on delete set null;

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table public.profile_roles (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, role_id)
);

create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

create table public.document_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  fields jsonb not null default '[]'::jsonb,
  approval_steps jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.document_templates(id) on delete restrict,
  title text not null,
  body text not null default '',
  urgency text not null default 'normal' check (urgency in ('normal', 'urgent')),
  status text not null default 'draft' check (status in ('draft', 'in_department_review', 'in_final_review', 'approved', 'withdrawn', 'rejected')),
  creator_id uuid not null references public.profiles(id) on delete restrict,
  current_task_id uuid,
  current_step text,
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.approval_tasks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  assignee_id uuid not null references public.profiles(id) on delete restrict,
  step_key text not null,
  task_status text not null default 'pending' check (task_status in ('pending', 'approved', 'rejected', 'withdrawn', 'skipped')),
  decision text check (decision in ('approved', 'rejected', 'withdrawn')),
  comment text,
  acted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.documents
  add constraint documents_current_task_id_fkey
  foreign key (current_task_id) references public.approval_tasks(id) on delete set null;

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  bucket text not null default 'oa-attachments',
  object_path text not null,
  file_name text not null,
  content_type text,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid references public.documents(id) on delete cascade,
  approval_task_id uuid references public.approval_tasks(id) on delete set null,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  document_id uuid references public.documents(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index departments_parent_id_idx on public.departments(parent_id);
create index profiles_user_id_idx on public.profiles(user_id);
create index profiles_department_id_idx on public.profiles(department_id);
create index profile_roles_role_id_idx on public.profile_roles(role_id);
create index role_permissions_permission_id_idx on public.role_permissions(permission_id);
create index documents_creator_id_idx on public.documents(creator_id);
create index documents_status_idx on public.documents(status);
create index approval_tasks_assignee_status_idx on public.approval_tasks(assignee_id, task_status);
create index approval_tasks_document_id_idx on public.approval_tasks(document_id);
create index attachments_document_id_idx on public.attachments(document_id);
create index notifications_recipient_id_idx on public.notifications(recipient_id);
create index audit_logs_document_id_idx on public.audit_logs(document_id);

create or replace function public.current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.profiles where user_id = auth.uid()
$$;

create or replace function public.current_user_has_role(role_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profile_roles pr
    join public.roles r on r.id = pr.role_id
    where pr.profile_id = public.current_profile_id()
      and r.key = role_key
  )
$$;

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_has_role('admin')
$$;

create or replace function public.current_user_can_access_document(document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_is_admin()
    or exists (
      select 1 from public.documents d
      where d.id = document_id
        and d.creator_id = public.current_profile_id()
    )
    or exists (
      select 1 from public.approval_tasks t
      where t.document_id = document_id
        and t.assignee_id = public.current_profile_id()
    )
$$;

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
      or new.updated_at is distinct from old.updated_at
    ) then
    raise exception 'approval task identity fields cannot be changed by assignee';
  end if;

  return new;
end
$$;

create trigger prevent_assignee_task_identity_changes
  before update on public.approval_tasks
  for each row
  execute function public.prevent_assignee_task_identity_changes();

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.profile_roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.document_templates enable row level security;
alter table public.documents enable row level security;
alter table public.approval_tasks enable row level security;
alter table public.attachments enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy "authenticated users can read departments"
  on public.departments for select
  to authenticated
  using (true);

create policy "admins manage departments"
  on public.departments for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create policy "users read own profile or admins read all"
  on public.profiles for select
  to authenticated
  using (user_id = auth.uid() or public.current_user_is_admin());

create policy "admins manage profiles"
  on public.profiles for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create policy "authenticated users read roles"
  on public.roles for select
  to authenticated
  using (true);

create policy "admins manage roles"
  on public.roles for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create policy "authenticated users read permissions"
  on public.permissions for select
  to authenticated
  using (true);

create policy "admins manage permissions"
  on public.permissions for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create policy "users read own role assignments or admins read all"
  on public.profile_roles for select
  to authenticated
  using (profile_id = public.current_profile_id() or public.current_user_is_admin());

create policy "admins manage profile roles"
  on public.profile_roles for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create policy "authenticated users read role permissions"
  on public.role_permissions for select
  to authenticated
  using (true);

create policy "admins manage role permissions"
  on public.role_permissions for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create policy "authenticated users read active templates"
  on public.document_templates for select
  to authenticated
  using (is_active or public.current_user_is_admin());

create policy "admins manage templates"
  on public.document_templates for all
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

create policy "owners assignees and admins read documents"
  on public.documents for select
  to authenticated
  using (public.current_user_can_access_document(id));

create policy "authenticated users create own documents"
  on public.documents for insert
  to authenticated
  with check (creator_id = public.current_profile_id());

create policy "owners update drafts and admins update documents"
  on public.documents for update
  to authenticated
  using (
    public.current_user_is_admin()
    or (creator_id = public.current_profile_id() and status in ('draft', 'rejected'))
  )
  with check (
    public.current_user_is_admin()
    or (
      creator_id = public.current_profile_id()
      and status in ('draft', 'rejected', 'withdrawn')
    )
  );

create policy "assignees and admins read approval tasks"
  on public.approval_tasks for select
  to authenticated
  using (
    public.current_user_is_admin()
    or assignee_id = public.current_profile_id()
    or public.current_user_can_access_document(document_id)
  );

create policy "admins create approval tasks"
  on public.approval_tasks for insert
  to authenticated
  with check (public.current_user_is_admin());

create policy "assignees update pending tasks"
  on public.approval_tasks for update
  to authenticated
  using (
    public.current_user_is_admin()
    or (assignee_id = public.current_profile_id() and task_status = 'pending')
  )
  with check (
    public.current_user_is_admin()
    or (
      assignee_id = public.current_profile_id()
      and task_status in ('approved', 'rejected')
      and decision = task_status
      and acted_at is not null
    )
  );

create policy "document participants read attachments"
  on public.attachments for select
  to authenticated
  using (public.current_user_can_access_document(document_id));

create policy "document participants add attachments"
  on public.attachments for insert
  to authenticated
  with check (
    uploaded_by = public.current_profile_id()
    and public.current_user_can_access_document(document_id)
  );

create policy "recipients and admins read notifications"
  on public.notifications for select
  to authenticated
  using (recipient_id = public.current_profile_id() or public.current_user_is_admin());

create policy "recipients mark notifications read"
  on public.notifications for update
  to authenticated
  using (recipient_id = public.current_profile_id() or public.current_user_is_admin())
  with check (recipient_id = public.current_profile_id() or public.current_user_is_admin());

create policy "admins create notifications"
  on public.notifications for insert
  to authenticated
  with check (public.current_user_is_admin());

create policy "participants read audit logs"
  on public.audit_logs for select
  to authenticated
  using (
    public.current_user_is_admin()
    or actor_id = public.current_profile_id()
    or public.current_user_can_access_document(document_id)
  );

create policy "admins create audit logs"
  on public.audit_logs for insert
  to authenticated
  with check (public.current_user_is_admin());
