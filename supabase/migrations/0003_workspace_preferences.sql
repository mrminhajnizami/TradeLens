create table public.workspace_preferences (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  settings jsonb not null check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 1048576),
  version integer not null default 1 check (version > 0)
);

alter table public.workspace_preferences enable row level security;
alter table public.workspace_preferences force row level security;
revoke all on public.workspace_preferences from anon;
grant select, insert, update on public.workspace_preferences to authenticated;

create policy read_own on public.workspace_preferences for select to authenticated
  using (owner = (select auth.uid()));
create policy insert_own on public.workspace_preferences for insert to authenticated
  with check (owner = (select auth.uid()));
create policy update_own on public.workspace_preferences for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

create index workspace_entries_hunting_sheet on public.workspace_entries
  (owner, collection, (values ->> 'huntingSheetId'));

-- Update sheet settings and their record changes in the same database transaction.
create function public.update_hunting_sheet(
  expected_version integer, new_settings jsonb, record_changes jsonb
) returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  next_version integer := expected_version;
  item jsonb;
  changed integer;
begin
  if auth.uid() is null then
    raise insufficient_privilege using message = 'Sign in to edit a cloud workspace.';
  end if;

  if new_settings is not null then
    if expected_version = 0 then
      insert into public.workspace_preferences(settings) values (new_settings)
      on conflict (owner) do nothing returning version into next_version;
    else
      update public.workspace_preferences
      set settings = new_settings, version = version + 1
      where owner = auth.uid() and version = expected_version
      returning version into next_version;
    end if;
    if next_version is null then
      raise serialization_failure using message = 'Workspace settings changed on another device. Refresh and try again.';
    end if;
  end if;

  for item in select * from jsonb_array_elements(record_changes) loop
    if item ->> 'expectedUpdated' is null then
      insert into public.workspace_entries(id,collection,created,updated,values)
      values ((item->>'id')::uuid,item->>'collection',(item->>'created')::timestamptz,(item->>'updated')::timestamptz,item->'values');
    else
      update public.workspace_entries set updated=(item->>'updated')::timestamptz,values=item->'values'
      where owner=auth.uid() and id=(item->>'id')::uuid and collection=item->>'collection'
        and updated=(item->>'expectedUpdated')::timestamptz;
      get diagnostics changed = row_count;
      if changed <> 1 then
        raise serialization_failure using message = 'A record changed on another device. Refresh and try again.';
      end if;
    end if;
  end loop;
  return next_version;
end;
$$;

revoke all on function public.update_hunting_sheet(integer,jsonb,jsonb) from public;
grant execute on function public.update_hunting_sheet(integer,jsonb,jsonb) to authenticated;
