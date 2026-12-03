-- Voz360 auth roles, incident reports, and in-app notifications.
-- Run in Supabase SQL Editor. Auth users are reporters by default; only a
-- manager can approve another user's manager request.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role text not null default 'reporter' check (role in ('reporter', 'manager')),
  manager_requested boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.incident_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users(id) on delete restrict,
  category text not null,
  description text not null,
  location text not null,
  status text not null default 'Pendiente'
    check (status in ('Pendiente', 'En revisión', 'Atendido')),
  manager_response text,
  created_at timestamptz not null default now()
);

create index if not exists incident_reports_reporter_id_idx
  on public.incident_reports(reporter_id);
create index if not exists incident_reports_created_at_idx
  on public.incident_reports(created_at desc);

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  report_id bigint references public.incident_reports(id) on delete cascade,
  title text not null,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_recipient_created_idx
  on public.notifications(recipient_id, created_at desc);

create or replace function public.has_app_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = required_role
  );
$$;

revoke all on function public.has_app_role(text) from public;
grant execute on function public.has_app_role(text) to authenticated;

create or replace function public.create_profile_for_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, role, manager_requested)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)),
    'reporter',
    coalesce((new.raw_user_meta_data ->> 'request_manager')::boolean, false)
  )
  on conflict (id) do nothing;

  if coalesce((new.raw_user_meta_data ->> 'request_manager')::boolean, false) then
    insert into public.notifications (recipient_id, title, message)
    select p.id, 'Solicitud de acceso de gestor', 'Una cuenta solicita acceso a la bandeja de gestión.'
    from public.profiles p
    where p.role = 'manager';
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_new_auth_user();

insert into public.profiles (id, email, display_name, role, manager_requested)
select
  u.id,
  u.email,
  coalesce(nullif(u.raw_user_meta_data ->> 'display_name', ''), split_part(u.email, '@', 1)),
  'reporter',
  coalesce((u.raw_user_meta_data ->> 'request_manager')::boolean, false)
from auth.users u
on conflict (id) do nothing;

create or replace function public.request_manager_access()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set manager_requested = true
  where id = (select auth.uid())
    and role = 'reporter';
  if not found then
    raise exception 'No se pudo registrar la solicitud de acceso de gestor.';
  end if;

  insert into public.notifications (recipient_id, title, message)
  select p.id, 'Solicitud de acceso de gestor', 'Una cuenta solicita acceso a la bandeja de gestión.'
  from public.profiles p
  where p.role = 'manager';
end;
$$;

revoke all on function public.request_manager_access() from public;
grant execute on function public.request_manager_access() to authenticated;

create or replace function public.approve_manager_request(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_app_role('manager') then
    raise exception 'Solo un gestor puede aprobar solicitudes.';
  end if;

  update public.profiles
  set role = 'manager', manager_requested = false
  where id = target_user_id
    and manager_requested = true
    and role = 'reporter';

  if not found then
    raise exception 'La solicitud no existe o ya fue resuelta.';
  end if;

  insert into public.notifications (recipient_id, title, message)
  values (
    target_user_id,
    'Acceso de gestor aprobado',
    'Tu cuenta ya puede acceder a la bandeja de gestión.'
  );
end;
$$;

revoke all on function public.approve_manager_request(uuid) from public;
grant execute on function public.approve_manager_request(uuid) to authenticated;

create or replace function public.notify_on_new_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  manager record;
begin
  insert into public.notifications (recipient_id, report_id, title, message)
  values (
    new.reporter_id,
    new.id,
    'Reporte recibido',
    'Recibimos tu reporte #' || new.id || ' y lo enviaremos a revisión.'
  );

  for manager in
    select p.id from public.profiles p where p.role = 'manager'
  loop
    insert into public.notifications (recipient_id, report_id, title, message)
    values (
      manager.id,
      new.id,
      'Nuevo reporte por revisar',
      'Se recibió un reporte de ' || new.category || ' (#' || new.id || ').'
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists incident_report_created_notifications on public.incident_reports;
create trigger incident_report_created_notifications
  after insert on public.incident_reports
  for each row execute function public.notify_on_new_report();

create or replace function public.notify_reporter_on_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  update_message text;
begin
  if new.status is distinct from old.status
     or new.manager_response is distinct from old.manager_response then
    update_message := 'El estado de tu reporte #' || new.id || ' es: ' || new.status || '.';
    if new.manager_response is not null
       and new.manager_response is distinct from old.manager_response then
      update_message := update_message || ' Respuesta: ' || new.manager_response;
    end if;

    insert into public.notifications (recipient_id, report_id, title, message)
    values (new.reporter_id, new.id, 'Actualización de tu reporte', update_message);
  end if;
  return new;
end;
$$;

drop trigger if exists incident_report_updated_notification on public.incident_reports;
create trigger incident_report_updated_notification
  after update of status, manager_response on public.incident_reports
  for each row execute function public.notify_reporter_on_update();

alter table public.profiles enable row level security;
alter table public.incident_reports enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "profiles_read_own_or_manager" on public.profiles;
create policy "profiles_read_own_or_manager"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.has_app_role('manager')));

drop policy if exists "reports_read_own_or_manager" on public.incident_reports;
create policy "reports_read_own_or_manager"
  on public.incident_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.has_app_role('manager')));

drop policy if exists "reporters_create_reports" on public.incident_reports;
create policy "reporters_create_reports"
  on public.incident_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (select public.has_app_role('reporter'))
  );

drop policy if exists "managers_update_reports" on public.incident_reports;
create policy "managers_update_reports"
  on public.incident_reports for update to authenticated
  using ((select public.has_app_role('manager')))
  with check ((select public.has_app_role('manager')));

drop policy if exists "notifications_read_own" on public.notifications;
create policy "notifications_read_own"
  on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));

drop policy if exists "notifications_mark_own_read" on public.notifications;
create policy "notifications_mark_own_read"
  on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

grant select on public.profiles to authenticated;
grant select, insert on public.incident_reports to authenticated;
grant update (status, manager_response) on public.incident_reports to authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant usage, select on sequence public.incident_reports_id_seq to authenticated;
grant usage, select on sequence public.notifications_id_seq to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
