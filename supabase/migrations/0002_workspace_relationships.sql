-- Keep these mappings in sync with src/app/schema.ts.
create function public.workspace_relationship_fields()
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
    ('notes','product','products'), ('notes','supplier','suppliers'), ('notes','client','clients')
$$;

create function public.check_workspace_relationships()
returns trigger language plpgsql set search_path = ''
as $$
declare
  relationship record;
  reference text;
begin
  if tg_op <> 'DELETE' then
    for relationship in
      select * from public.workspace_relationship_fields() where source_collection = new.collection
    loop
      reference := nullif(new.values ->> relationship.field,'');
      if reference is null then continue; end if;
      perform id from public.workspace_entries
      where owner = new.owner and id = reference::uuid and collection = relationship.target_collection
      for share;
      if not found then
        raise foreign_key_violation using message = 'Invalid workspace relationship: ' || relationship.field;
      end if;
    end loop;
  end if;

  if tg_op = 'DELETE' or
    (tg_op = 'UPDATE' and (old.collection,old.owner,old.id) is distinct from (new.collection,new.owner,new.id)) then
    if exists (
      select 1 from public.workspace_entries dependent
      join public.workspace_relationship_fields() mapping on mapping.source_collection = dependent.collection
      where dependent.owner = old.owner and mapping.target_collection = old.collection
        and lower(dependent.values ->> mapping.field) = old.id::text
    ) then
      raise foreign_key_violation using message = 'This workspace record is still referenced.';
    end if;
  end if;
  return null;
end
$$;

-- Deferred validation lets one restore insert related records together in any order.
create constraint trigger workspace_relationships
after insert or update or delete on public.workspace_entries
deferrable initially deferred for each row
execute function public.check_workspace_relationships();
