begin;

alter table public.bills
  add column restaurant_name text,
  add column restaurant_address text,
  add column restaurant_gstin text,
  add column table_label text,
  add column discount_percent int;

update public.bills b set
  restaurant_name = r.name, restaurant_address = r.address, restaurant_gstin = r.gstin,
  table_label = t.label, discount_percent = s.discount_percent
from public.restaurants r, public.table_sessions s, public.dining_tables t
where r.id = b.restaurant_id and s.id = b.session_id and t.id = s.table_id;

alter table public.bills
  alter column restaurant_name set not null,
  alter column restaurant_address set not null,
  alter column restaurant_gstin set not null,
  alter column table_label set not null,
  alter column discount_percent set not null;

create function public.fill_bill_details()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select r.name, r.address, r.gstin, t.label, s.discount_percent
    into new.restaurant_name, new.restaurant_address, new.restaurant_gstin, new.table_label, new.discount_percent
    from public.table_sessions s
    join public.restaurants r on r.id = s.restaurant_id
    join public.dining_tables t on t.id = s.table_id
    where s.id = new.session_id;
  return new;
end $$;
revoke execute on function public.fill_bill_details() from public, anon, authenticated;

create trigger fill_bill_details before insert on public.bills
  for each row execute function public.fill_bill_details();

commit;