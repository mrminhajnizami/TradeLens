-- Extend the existing owner-scoped record store and protect posted COD allocations.
begin;

alter table public.workspace_entries drop constraint workspace_entries_collection_check;
alter table public.workspace_entries add constraint workspace_entries_collection_check check (collection in ('products','research','suppliers','quotes','competitors','price-history','business-models','risks','inventory','movements','orders','listings','expenses','advertising','account-health','documents','clients','tasks','notes','exchange-rates','returns','financial-periods','courier-records'));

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
    ('financial-periods','product','products'), ('financial-periods','client','clients'),
    ('courier-records','order','orders'), ('courier-records','product','products'),
    ('courier-records','client','clients'), ('courier-records','linkedReturn','returns')
$$;

create unique index workspace_courier_receipt_reference on public.workspace_entries
  (owner,(values->>'order'),(lower(btrim(values->>'batch'))),(lower(btrim(values->>'bankRef'))))
  where collection='courier-records' and values->>'courierKind'='remittance'
    and values->'sheetSnapshot' is distinct from 'true'::jsonb
    and coalesce(values->>'status','')<>'Archived'
    and (values->>'receivedAmount')::numeric>0;

create function public.check_courier_reconciliation()
returns trigger language plpgsql set search_path='' as $$
declare
  order_id uuid;
  account uuid := new.owner;
  saved_order jsonb;
  receipt record;
  expected numeric;
  earlier_expected numeric;
begin
  if new.collection='orders' then
    order_id := new.id;
  elsif new.collection='courier-records' and new.values->>'courierKind'='remittance'
    and new.values->'sheetSnapshot' is distinct from 'true'::jsonb then
    order_id := (new.values->>'order')::uuid;
    if order_id is null then
      raise check_violation using message='Select a saved COD order.';
    end if;
  else
    return null;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account::text || ':receipt:' || order_id::text,0));
  select values into saved_order from public.workspace_entries where owner=account and id=order_id and collection='orders';
  for receipt in
    select values from public.workspace_entries where owner=account and collection='courier-records'
      and values->>'courierKind'='remittance' and values->>'order'=order_id::text
      and values->'sheetSnapshot' is distinct from 'true'::jsonb and coalesce(values->>'status','')<>'Archived'
  loop
    if saved_order->>'paymentMethod' is distinct from 'COD' or saved_order->>'currency' is distinct from receipt.values->>'currency' then
      raise check_violation using message='Use an existing COD order and its currency.';
    end if;
    if coalesce((saved_order->>'settled')::numeric,0)>0 then
      raise check_violation using message='Keep each order in a single settlement ledger.';
    end if;
    if coalesce((receipt.values->>'receivedAmount')::numeric,0)>0 and
      (nullif(btrim(receipt.values->>'bankRef'),'') is null or nullif(btrim(receipt.values->>'batch'),'') is null or
       nullif(receipt.values->>'receivedOn','') is null) then
      raise check_violation using message='A receipt needs a batch, bank reference and receipt date.';
    end if;
    expected := (receipt.values->>'codAmount')::numeric
      - greatest(0,coalesce((receipt.values->>'bookingCharge')::numeric,0) + coalesce((receipt.values->>'codServiceCharge')::numeric,0)
        + coalesce((receipt.values->>'otherDeductions')::numeric,0) - coalesce((receipt.values->>'paidSeparately')::numeric,0))
      - coalesce((receipt.values->>'withholding')::numeric,0);
    if expected is null or expected<0 or (earlier_expected is not null and earlier_expected<>expected) then
      raise check_violation using message='Use the same valid expected COD amount on all installments.';
    end if;
    earlier_expected := expected;
  end loop;
  return null;
end
$$;

create constraint trigger workspace_courier_reconciliation
after insert or update on public.workspace_entries
deferrable initially deferred for each row execute function public.check_courier_reconciliation();

commit;
