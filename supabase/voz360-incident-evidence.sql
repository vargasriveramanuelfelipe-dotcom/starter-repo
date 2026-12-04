-- Run after voz360-roles-notifications.sql.
-- Adds private, role-scoped evidence storage for public.incident_reports.

begin;

alter table public.incident_reports
  add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'incident-evidence',
  'incident-evidence',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table storage.objects enable row level security;

drop policy if exists "reporters_create_reports" on public.incident_reports;
create policy "reporters_create_reports"
  on public.incident_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (select public.has_app_role('reporter'))
    and (
      photo_path is null
      or (storage.foldername(photo_path))[1] = (select auth.uid()::text)
    )
  );

drop policy if exists "reporters_insert_own_incident_evidence" on storage.objects;
create policy "reporters_insert_own_incident_evidence"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'incident-evidence'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and (select public.has_app_role('reporter'))
  );

drop policy if exists "reporters_and_managers_read_incident_evidence" on storage.objects;
create policy "reporters_and_managers_read_incident_evidence"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'incident-evidence'
    and (
      (storage.foldername(name))[1] = (select auth.uid()::text)
      or (select public.has_app_role('manager'))
    )
  );

drop policy if exists "reporters_delete_own_incident_evidence" on storage.objects;
create policy "reporters_delete_own_incident_evidence"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'incident-evidence'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and (select public.has_app_role('reporter'))
  );

commit;
