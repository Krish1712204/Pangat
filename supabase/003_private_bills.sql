begin;

drop policy "staff can read" on public.bills;
create policy "owner and counter can read" on public.bills for select to authenticated
  using (public.has_role(restaurant_id, 'owner', 'counter'));

drop policy "staff can read" on public.payments;
create policy "owner and counter can read" on public.payments for select to authenticated
  using (public.has_role(restaurant_id, 'owner', 'counter'));

commit;