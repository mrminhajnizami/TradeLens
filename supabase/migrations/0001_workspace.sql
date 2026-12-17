create table public.workspace_entries (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  collection text not null check (collection in ('products','research','suppliers','quotes','competitors','price-history','business-models','risks','inventory','movements','orders','listings','expenses','advertising','account-health','documents','clients','tasks','notes','exchange-rates')),
  values jsonb not null check (jsonb_typeof(values) = 'object' and jsonb_typeof(values->'name') = 'string' and length(btrim(values->>'name')) between 1 and 500 and pg_column_size(values) <= 262144),
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  primary key (owner,id),
  check (updated >= created)
);
create index workspace_entries_collection_updated on public.workspace_entries(owner,collection,updated desc);
alter table public.workspace_entries enable row level security;
alter table public.workspace_entries force row level security;
revoke all on public.workspace_entries from anon;
grant select, insert, update, delete on public.workspace_entries to authenticated;
create policy read_own on public.workspace_entries for select to authenticated using ((select auth.uid()) = owner);
create policy insert_own on public.workspace_entries for insert to authenticated with check ((select auth.uid()) = owner);
create policy update_own on public.workspace_entries for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
create policy delete_own on public.workspace_entries for delete to authenticated using ((select auth.uid()) = owner);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('workspace-files','workspace-files',false,5000000,array['application/pdf','image/png','image/jpeg','image/webp','text/plain'])
on conflict (id) do nothing;

create policy workspace_files_read on storage.objects for select to authenticated
using (bucket_id='workspace-files' and (storage.foldername(name))[1]=(select auth.uid()::text));

create policy workspace_files_insert on storage.objects for insert to authenticated
with check (bucket_id='workspace-files' and (storage.foldername(name))[1]=(select auth.uid()::text));

create policy workspace_files_update on storage.objects for update to authenticated
using (bucket_id='workspace-files' and (storage.foldername(name))[1]=(select auth.uid()::text))
with check (bucket_id='workspace-files' and (storage.foldername(name))[1]=(select auth.uid()::text));

create policy workspace_files_delete on storage.objects for delete to authenticated
using (bucket_id='workspace-files' and (storage.foldername(name))[1]=(select auth.uid()::text));
