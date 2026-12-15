-- Pangat database, version 1
-- Run once in a NEW Supabase project: Dashboard > SQL Editor > paste > Run.
-- All money is stored in paise (Rs 1 = 100) so totals never have decimal errors.

begin;

-- 1. TABLES -----------------------------------------------------------------

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  address text not null default '',
  gstin text not null default '',
  gst_rate numeric(4,2) not null default 5 check (gst_rate between 0 and 28),
  invoice_prefix text not null default 'INV-',
  last_order_no int not null default 0,
  last_kot_no int not null default 0,
  last_invoice_no int not null default 0,
  created_at timestamptz not null default now()
);

-- Who works where. One login can work in more than one restaurant.
create table public.staff (
  restaurant_id uuid not null references public.restaurants on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner','counter','kitchen')),
  primary key (restaurant_id, user_id)
);
create index on public.staff (user_id);

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  label text not null,
  qr_token uuid not null unique default gen_random_uuid(), -- printed inside the QR link
  unique (restaurant_id, label),
  unique (restaurant_id, id)
);

create table public.stations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  name text not null,
  unique (restaurant_id, name),
  unique (restaurant_id, id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  name text not null,
  sort int not null default 0,
  unique (restaurant_id, name),
  unique (restaurant_id, id)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  category_id uuid not null,
  station_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  description text not null default '',
  price_paise int not null check (price_paise > 0),
  is_veg boolean not null default true,
  available boolean not null default true,
  archived boolean not null default false, -- hide instead of delete, so old bills stay correct
  photo_path text,
  sort int not null default 0,
  unique (restaurant_id, id),
  foreign key (restaurant_id, category_id) references public.categories (restaurant_id, id),
  foreign key (restaurant_id, station_id) references public.stations (restaurant_id, id)
);
create index on public.menu_items (restaurant_id, category_id);

-- size   = pick exactly one, its price REPLACES the dish price
-- choice = pick one, no price (spice level)
-- extra  = pick any, its price is ADDED
create table public.item_options (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  menu_item_id uuid not null,
  kind text not null check (kind in ('size','choice','extra')),
  name text not null,
  price_paise int not null default 0 check (price_paise >= 0),
  sort int not null default 0,
  check (kind <> 'size' or price_paise > 0),
  check (kind <> 'choice' or price_paise = 0),
  foreign key (restaurant_id, menu_item_id) references public.menu_items (restaurant_id, id) on delete cascade
);
create index on public.item_options (menu_item_id);

-- One visit of one group of guests at one table.
create table public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  table_id uuid not null,
  status text not null default 'open' check (status in ('open','closed')),
  discount_percent int not null default 0 check (discount_percent between 0 and 100),
  waiter_called boolean not null default false,
  pay_requested boolean not null default false,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  foreign key (restaurant_id, table_id) references public.dining_tables (restaurant_id, id)
);
create unique index one_open_session_per_table on public.table_sessions (table_id) where status = 'open';
create index on public.table_sessions (restaurant_id, status);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  session_id uuid not null references public.table_sessions on delete cascade,
  order_no int not null,
  code text not null,
  status text not null default 'waiting' check (status in ('waiting','approved','rejected')),
  note text not null default '',
  request_id uuid not null unique, -- made by the phone, stops double orders on a double tap
  created_at timestamptz not null default now(),
  unique (restaurant_id, order_no)
);
create index on public.orders (session_id);
create index on public.orders (restaurant_id, status);

-- Name and price are copied here, so a later menu change never changes an old bill.
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  order_id uuid not null references public.orders on delete cascade,
  menu_item_id uuid references public.menu_items on delete set null,
  station_id uuid not null references public.stations,
  name text not null,
  options_text text not null default '',
  qty int not null check (qty between 1 and 50),
  unit_paise int not null check (unit_paise > 0)
);
create index on public.order_items (order_id);

create table public.kots (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  order_id uuid not null references public.orders on delete cascade,
  station_id uuid not null references public.stations,
  kot_no int not null,
  status text not null default 'new' check (status in ('new','cooking','ready','served')),
  created_at timestamptz not null default now(),
  unique (restaurant_id, kot_no),
  unique (order_id, station_id)
);
create index on public.kots (restaurant_id, status);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants,
  session_id uuid not null unique references public.table_sessions,
  invoice_no text not null,
  subtotal_paise int not null,
  discount_paise int not null,
  gst_rate numeric(4,2) not null,
  cgst_paise int not null,
  sgst_paise int not null,
  round_off_paise int not null,
  total_paise int not null,
  method text not null check (method in ('cash','upi','card','online')),
  created_at timestamptz not null default now(),
  unique (restaurant_id, invoice_no)
);
create index on public.bills (restaurant_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants,
  session_id uuid not null references public.table_sessions,
  amount_paise int not null check (amount_paise > 0),
  status text not null default 'created' check (status in ('created','paid','failed','review')),
  gateway_order_id text not null unique,
  gateway_payment_id text unique,
  created_at timestamptz not null default now()
);
create index on public.payments (session_id);

-- 2. WHO AM I CHECK ---------------------------------------------------------

create function public.has_role(p_restaurant uuid, variadic p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s
    where s.restaurant_id = p_restaurant and s.user_id = auth.uid() and s.role = any (p_roles));
$$;

-- 3. ACTIONS ----------------------------------------------------------------

-- A signed-in person creates a restaurant and becomes its owner.
create function public.create_restaurant(p_name text, p_slug text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  insert into public.restaurants (name, slug) values (trim(p_name), p_slug) returning id into v_id;
  insert into public.staff values (v_id, auth.uid(), 'owner');
  insert into public.stations (restaurant_id, name) values (v_id, 'Hot kitchen'), (v_id, 'Tandoor'), (v_id, 'Drinks and sweets');
  return v_id;
end $$;

-- Customer places an order. Only the Next.js server may call this.
-- p_lines: [{"item": "<uuid>", "qty": 2, "options": ["<uuid>", ...]}]
-- The phone never sends a price. Prices always come from the menu table.
create function public.place_order(p_qr uuid, p_lines jsonb, p_note text, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_table public.dining_tables; v_session uuid; v_order public.orders; v_item public.menu_items;
  v_line jsonb; v_opts uuid[]; v_n int; v_sizes int; v_picked int; v_choices int; v_unit int; v_extra int; v_text text; v_no int; v_code text;
begin
  select * into v_table from public.dining_tables where qr_token = p_qr for update; -- one order at a time per table
  if not found then raise exception 'This QR code is not valid'; end if;

  select * into v_order from public.orders where request_id = p_request;
  if found then return jsonb_build_object('order_id', v_order.id, 'session_id', v_order.session_id, 'code', v_order.code); end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 40 then
    raise exception 'The cart is empty or too big'; end if;

  select id into v_session from public.table_sessions where table_id = v_table.id and status = 'open';
  if v_session is null then
    insert into public.table_sessions (restaurant_id, table_id) values (v_table.restaurant_id, v_table.id) returning id into v_session;
  elsif exists (select 1 from public.bills where session_id = v_session) then
    raise exception 'This table is already paid. Please ask staff to clear it';
  elsif (select count(*) from public.orders where session_id = v_session and status = 'waiting') >= 3 then
    raise exception 'Please wait for staff to check your earlier orders';
  end if;

  update public.restaurants set last_order_no = last_order_no + 1 where id = v_table.restaurant_id returning last_order_no into v_no;
  loop -- no two waiting orders in one restaurant share a code
    v_code := lpad(floor(random() * 10000)::text, 4, '0');
    exit when not exists (select 1 from public.orders where restaurant_id = v_table.restaurant_id and status = 'waiting' and code = v_code);
  end loop;
  insert into public.orders (restaurant_id, session_id, order_no, code, note, request_id)
    values (v_table.restaurant_id, v_session, v_no, v_code, left(coalesce(trim(p_note), ''), 120), p_request) returning * into v_order;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_item from public.menu_items
      where id = (v_line->>'item')::uuid and restaurant_id = v_table.restaurant_id and not archived;
    if not found then raise exception 'A dish in your cart is no longer on the menu'; end if;
    if not v_item.available then raise exception '% is sold out', v_item.name; end if;

    select coalesce(array_agg(distinct x::uuid), '{}') into v_opts from jsonb_array_elements_text(coalesce(v_line->'options', '[]')) x;
    select count(*), count(*) filter (where kind = 'size'), count(*) filter (where kind = 'choice'),
           max(price_paise) filter (where kind = 'size'), coalesce(sum(price_paise) filter (where kind = 'extra'), 0),
           coalesce(string_agg(name, ', ' order by case kind when 'size' then 1 when 'choice' then 2 else 3 end, sort, name), '')
      into v_n, v_picked, v_choices, v_unit, v_extra, v_text
      from public.item_options where menu_item_id = v_item.id and id = any (v_opts);
    select count(*) into v_sizes from public.item_options where menu_item_id = v_item.id and kind = 'size';
    if v_n <> cardinality(v_opts) or v_choices > 1 or v_picked <> least(v_sizes, 1) then
      raise exception 'Please choose the options for % again', v_item.name; end if;

    insert into public.order_items (restaurant_id, order_id, menu_item_id, station_id, name, options_text, qty, unit_paise)
      values (v_table.restaurant_id, v_order.id, v_item.id, v_item.station_id, v_item.name, v_text,
              (v_line->>'qty')::int, coalesce(v_unit, v_item.price_paise) + v_extra);
  end loop;
  update public.table_sessions set pay_requested = false where id = v_session;
  return jsonb_build_object('order_id', v_order.id, 'session_id', v_session, 'code', v_order.code);
end $$;

-- Staff matched the code: make one kitchen ticket per station.
create function public.approve_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_o public.orders; v_s uuid; v_no int;
begin
  select * into v_o from public.orders where id = p_order for update;
  if not found or not public.has_role(v_o.restaurant_id, 'owner', 'counter') then raise exception 'Not allowed'; end if;
  if v_o.status <> 'waiting' then raise exception 'This order was already checked'; end if;
  update public.orders set status = 'approved' where id = p_order;
  for v_s in select distinct station_id from public.order_items where order_id = p_order loop
    update public.restaurants set last_kot_no = last_kot_no + 1 where id = v_o.restaurant_id returning last_kot_no into v_no;
    insert into public.kots (restaurant_id, order_id, station_id, kot_no) values (v_o.restaurant_id, p_order, v_s, v_no);
  end loop;
end $$;

create function public.reject_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_o public.orders;
begin
  select * into v_o from public.orders where id = p_order for update;
  if not found or not public.has_role(v_o.restaurant_id, 'owner', 'counter') then raise exception 'Not allowed'; end if;
  if v_o.status <> 'waiting' then raise exception 'This order was already checked'; end if;
  update public.orders set status = 'rejected' where id = p_order;
  -- Nothing real was ever ordered here, so free the table.
  update public.table_sessions s set status = 'closed', closed_at = now() where s.id = v_o.session_id
    and not exists (select 1 from public.orders o where o.session_id = s.id and o.status <> 'rejected');
end $$;

-- new > cooking > ready > served. p_from stops two taps from skipping a step.
create function public.move_kot(p_kot uuid, p_from text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_r uuid; v_to text;
begin
  select restaurant_id into v_r from public.kots where id = p_kot;
  if v_r is null or not public.has_role(v_r, 'owner', 'counter', 'kitchen') then raise exception 'Not allowed'; end if;
  update public.kots set status = case status when 'new' then 'cooking' when 'cooking' then 'ready' else 'served' end
    where id = p_kot and status = p_from and status <> 'served' returning status into v_to;
  if v_to is null then raise exception 'This ticket was already moved'; end if;
  return v_to;
end $$;

-- Counter staff can mark a dish sold out, but only the owner can change its price.
create function public.set_available(p_item uuid, p_available boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r uuid;
begin
  select restaurant_id into v_r from public.menu_items where id = p_item;
  if v_r is null or not public.has_role(v_r, 'owner', 'counter', 'kitchen') then raise exception 'Not allowed'; end if;
  update public.menu_items set available = p_available where id = p_item;
end $$;

-- The only place where a bill is calculated.
create function public.calc_bill(p_session uuid)
returns table (subtotal int, discount int, gst_rate numeric, cgst int, sgst int, round_off int, total int)
language sql stable security definer set search_path = '' as $$
  with a as (
    select r.gst_rate, s.discount_percent, coalesce((select sum(i.qty * i.unit_paise) from public.orders o
      join public.order_items i on i.order_id = o.id where o.session_id = s.id and o.status = 'approved'), 0)::int sub
    from public.table_sessions s join public.restaurants r on r.id = s.restaurant_id where s.id = p_session),
  b as (select *, round(sub * discount_percent / 100.0)::int disc from a),
  c as (select *, round((sub - disc) * gst_rate / 200)::int half from b),
  d as (select *, sub - disc + 2 * half raw from c)
  select sub, disc, gst_rate, half, half, (round(raw / 100.0) * 100)::int - raw, (round(raw / 100.0) * 100)::int from d;
$$;

-- Same numbers for staff screens, after checking the person works here.
create function public.staff_bill(p_session uuid)
returns table (subtotal int, discount int, gst_rate numeric, cgst int, sgst int, round_off int, total int)
language plpgsql stable security definer set search_path = '' as $$
declare v_r uuid;
begin
  select restaurant_id into v_r from public.table_sessions where id = p_session;
  if v_r is null or not public.has_role(v_r, 'owner', 'counter') then raise exception 'Not allowed'; end if;
  return query select * from public.calc_bill(p_session);
end $$;

-- Guest taps "Call waiter" or "Pay at counter". Only the Next.js server may call this.
create function public.guest_request(p_session uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_kind is null or p_kind not in ('waiter','pay') then raise exception 'Unknown request'; end if;
  update public.table_sessions set waiter_called = waiter_called or p_kind = 'waiter', pay_requested = pay_requested or p_kind = 'pay'
    where id = p_session and status = 'open';
  if not found then raise exception 'Please scan the QR code again'; end if;
end $$;

-- Internal: writes the bill and gives the next invoice number with no gaps.
create function public.make_bill(p_session uuid, p_method text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_s public.table_sessions; v_b record; v_no int; v_prefix text; v_id uuid;
begin
  select * into v_s from public.table_sessions where id = p_session for update;
  if v_s.status is distinct from 'open' then raise exception 'This table is closed'; end if;
  if exists (select 1 from public.bills where session_id = p_session) then raise exception 'This bill is already paid'; end if;
  if exists (select 1 from public.orders where session_id = p_session and status = 'waiting') then
    raise exception 'Check the waiting order first'; end if;
  select * into v_b from public.calc_bill(p_session);
  if v_b.subtotal = 0 then raise exception 'There is nothing to pay'; end if;
  update public.restaurants set last_invoice_no = last_invoice_no + 1 where id = v_s.restaurant_id
    returning last_invoice_no, invoice_prefix into v_no, v_prefix;
  insert into public.bills (restaurant_id, session_id, invoice_no, subtotal_paise, discount_paise, gst_rate, cgst_paise, sgst_paise, round_off_paise, total_paise, method)
    values (v_s.restaurant_id, p_session, v_prefix || lpad(v_no::text, greatest(5, length(v_no::text)), '0'), v_b.subtotal, v_b.discount, v_b.gst_rate, v_b.cgst, v_b.sgst, v_b.round_off, v_b.total, p_method)
    returning id into v_id;
  return v_id;
end $$;

create function public.set_discount(p_session uuid, p_percent int)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r uuid;
begin
  select restaurant_id into v_r from public.table_sessions where id = p_session for update;
  if v_r is null or not public.has_role(v_r, 'owner', 'counter') then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.bills where session_id = p_session) then raise exception 'This bill is already paid'; end if;
  update public.table_sessions set discount_percent = p_percent where id = p_session;
end $$;

-- Staff took cash, UPI or card at the counter.
create function public.take_payment(p_session uuid, p_method text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_r uuid;
begin
  select restaurant_id into v_r from public.table_sessions where id = p_session;
  if v_r is null or not public.has_role(v_r, 'owner', 'counter') then raise exception 'Not allowed'; end if;
  if p_method is null or p_method not in ('cash','upi','card') then raise exception 'Unknown payment method'; end if;
  return public.make_bill(p_session, p_method);
end $$;

-- Razorpay told OUR SERVER that money arrived. Safe to call twice for the same payment.
-- If the bill changed after the customer started paying, it is marked 'review' for staff.
create function public.confirm_online_payment(p_gateway_order text, p_gateway_payment text, p_amount int)
returns text language plpgsql security definer set search_path = '' as $$
declare v_p public.payments; v_total int;
begin
  select * into v_p from public.payments where gateway_order_id = p_gateway_order for update;
  if not found then raise exception 'Unknown payment'; end if;
  if v_p.status in ('paid','review') then return v_p.status; end if;
  perform 1 from public.table_sessions where id = v_p.session_id for update;
  select total into v_total from public.calc_bill(v_p.session_id);
  if p_amount = v_p.amount_paise and p_amount = v_total
     and exists (select 1 from public.table_sessions where id = v_p.session_id and status = 'open')
     and not exists (select 1 from public.bills where session_id = v_p.session_id)
     and not exists (select 1 from public.orders where session_id = v_p.session_id and status = 'waiting') then
    perform public.make_bill(v_p.session_id, 'online');
    v_p.status := 'paid';
  else
    v_p.status := 'review';
  end if;
  update public.payments set status = v_p.status, gateway_payment_id = p_gateway_payment where id = v_p.id;
  return v_p.status;
end $$;

-- Guests left. The next scan starts a fresh bill.
create function public.clear_table(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r uuid;
begin
  select restaurant_id into v_r from public.table_sessions where id = p_session for update;
  if v_r is null or not public.has_role(v_r, 'owner', 'counter') then raise exception 'Not allowed'; end if;
  if not exists (select 1 from public.bills where session_id = p_session) then raise exception 'Take the payment first'; end if;
  update public.table_sessions set status = 'closed', closed_at = now() where id = p_session and status = 'open';
end $$;

create function public.waiter_sent(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r uuid;
begin
  select restaurant_id into v_r from public.table_sessions where id = p_session;
  if v_r is null or not public.has_role(v_r, 'owner', 'counter') then raise exception 'Not allowed'; end if;
  update public.table_sessions set waiter_called = false where id = p_session;
end $$;

-- 4. SECURITY ---------------------------------------------------------------
-- Start from zero, then open only what is needed.
-- Customers (role anon) get NOTHING here. They go through the Next.js server.

do $$ declare t text; begin
  foreach t in array array['restaurants','staff','dining_tables','stations','categories','menu_items','item_options',
    'table_sessions','orders','order_items','kots','bills','payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy "staff can read" on public.%I for select to authenticated using (public.has_role(%s, ''owner'', ''counter'', ''kitchen''))',
      t, case when t = 'restaurants' then 'id' else 'restaurant_id' end);
  end loop;
  foreach t in array array['dining_tables','stations','categories','menu_items','item_options'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "owner can add" on public.%I for insert to authenticated with check (public.has_role(restaurant_id, ''owner''))', t);
    execute format('create policy "owner can change" on public.%I for update to authenticated using (public.has_role(restaurant_id, ''owner'')) with check (public.has_role(restaurant_id, ''owner''))', t);
    execute format('create policy "owner can delete" on public.%I for delete to authenticated using (public.has_role(restaurant_id, ''owner''))', t);
  end loop;
end $$;

-- The owner can edit these details, but not the running order and invoice numbers.
grant update (name, address, gstin, gst_rate) on public.restaurants to authenticated;
create policy "owner can change" on public.restaurants for update to authenticated
  using (public.has_role(id, 'owner')) with check (public.has_role(id, 'owner'));

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.has_role(uuid, text[]), public.create_restaurant(text, text), public.approve_order(uuid),
  public.reject_order(uuid), public.move_kot(uuid, text), public.set_available(uuid, boolean), public.set_discount(uuid, int),
  public.take_payment(uuid, text), public.clear_table(uuid), public.waiter_sent(uuid), public.staff_bill(uuid) to authenticated;

-- 5. LIVE UPDATES for the counter and kitchen screens ------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.kots, public.table_sessions, public.bills, public.menu_items;
  end if;
end $$;

commit;
