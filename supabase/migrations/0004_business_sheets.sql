-- Preserve workspace IDs, existing rows and owner policies.
begin;

alter table public.workspace_entries drop constraint workspace_entries_collection_check;
alter table public.workspace_entries add constraint workspace_entries_collection_check check (collection in ('products','research','suppliers','quotes','competitors','price-history','business-models','risks','inventory','movements','orders','listings','expenses','advertising','account-health','documents','clients','tasks','notes','exchange-rates','returns','financial-periods'));

-- Keep these mappings in sync with src/app/schema.ts.
create or replace function public.workspace_relationship_fields()
returns table(source_collection text, field text, target_collection text)
language sql immutable set search_path = ''
as $$
  values
    ('products','client','clients'), ('products','supplier','suppliers'),
    ('research','product','products'), ('research','client','clients'), ('research','supplier','suppliers'),
    ('suppliers','client','clients'),
    ('quotes','product','products'), ('quotes','supplier','suppliers'),
    ('competitors','product','products'),
    ('price-history','product','products'), ('price-history','supplier','suppliers'),
    ('business-models','product','products'), ('risks','product','products'),
    ('inventory','product','products'), ('inventory','supplier','suppliers'),
    ('movements','item','inventory'), ('movements','order','orders'),
    ('orders','client','clients'), ('orders','product','products'), ('orders','supplier','suppliers'), ('orders','item','inventory'),
    ('listings','product','products'), ('listings','client','clients'),
    ('expenses','client','clients'), ('expenses','product','products'), ('expenses','order','orders'),
    ('advertising','client','clients'), ('account-health','client','clients'),
    ('documents','supplier','suppliers'), ('documents','product','products'),
    ('tasks','product','products'), ('tasks','supplier','suppliers'), ('tasks','client','clients'),
    ('notes','product','products'), ('notes','supplier','suppliers'), ('notes','client','clients'),
    ('products','originProduct','products'), ('competitors','client','clients'),
    ('advertising','product','products'), ('movements','returnRecord','returns'),
    ('returns','order','orders'), ('returns','product','products'),
    ('financial-periods','product','products'), ('financial-periods','client','clients')
$$;

-- Replacing a sheet uses versioned deletes in the same transaction as its inserts.
drop function public.update_hunting_sheet(integer,jsonb,jsonb);
create function public.update_hunting_sheet(
  expected_version integer, new_settings jsonb, record_changes jsonb, removed_records jsonb default '[]'::jsonb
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
  for item in select * from jsonb_array_elements(removed_records) loop
    delete from public.workspace_entries where owner=auth.uid() and id=(item->>'id')::uuid
      and updated=(item->>'updated')::timestamptz and collection not in ('orders','movements','returns');
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise serialization_failure using message = 'A record changed or cannot be replaced. Refresh and try again.';
    end if;
  end loop;
  return next_version;
end;
$$;

revoke all on function public.update_hunting_sheet(integer,jsonb,jsonb,jsonb) from public;
grant execute on function public.update_hunting_sheet(integer,jsonb,jsonb,jsonb) to authenticated;

-- One financial return and at most one movement of each posted kind per order.
create unique index workspace_one_return_per_order on public.workspace_entries(owner,(values->>'order'))
  where collection='returns' and values->>'order' is not null and values->'sheetSnapshot' is distinct from 'true'::jsonb;
create unique index workspace_one_stock_event_per_order on public.workspace_entries(owner,(values->>'order'),(values->>'type'))
  where collection='movements' and values->>'order' is not null and values->'sheetSnapshot' is distinct from 'true'::jsonb;

create function public.check_workspace_stock()
returns trigger language plpgsql set search_path='' as $$
declare
  record_owner uuid;
  stock uuid;
begin
  if tg_op <> 'DELETE' then
    if new.collection <> 'movements' or new.values->'sheetSnapshot' = 'true'::jsonb then return null; end if;
    record_owner := new.owner;
    stock := (new.values->>'item')::uuid;
    if tg_op = 'UPDATE' and (new.owner,new.values->>'item') is distinct from (old.owner,old.values->>'item') then
      raise check_violation using message = 'Create a new movement to change the stock item.';
    end if;
  else
    if old.collection <> 'movements' or old.values->'sheetSnapshot' = 'true'::jsonb then return null; end if;
    record_owner := old.owner;
    stock := (old.values->>'item')::uuid;
  end if;
  if stock is null then raise check_violation using message = 'Select a stock item.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(record_owner::text || stock::text, 0));
  if exists(
    select 1 from (
      select q, kind,
        sum(case when kind in ('Stock in','Return','Adjustment in','Release') then q
                 when kind in ('Stock out','Adjustment out','Reserve') then -q else 0 end) over stamp available,
        sum(case when kind='Reserve' then q when kind in ('Release','Dispatch reserved') then -q else 0 end) over stamp reserved
      from (
        select created, id, (values->>'quantity')::numeric q, values->>'type' kind
        from public.workspace_entries where collection='movements' and owner=record_owner and values->>'item'=stock::text
          and values->'sheetSnapshot' is distinct from 'true'::jsonb
      ) ledger window stamp as (order by created,id rows unbounded preceding)
    ) totals
    where q is null or q<=0 or trunc(q)<>q or kind is null
      or kind not in ('Stock in','Return','Adjustment in','Stock out','Adjustment out','Reserve','Release','Dispatch reserved')
      or available<0 or reserved<0
  ) then raise check_violation using message = 'The operation would invalidate the stock ledger.'; end if;
  return null;
end
$$;

create constraint trigger workspace_stock_ledger
after insert or update or delete on public.workspace_entries
deferrable initially deferred for each row execute function public.check_workspace_stock();

commit;
