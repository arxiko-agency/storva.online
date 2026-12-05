-- 0016: a problem while creating the in-app notification or queueing the email must never roll back the customer's order.
-- raise_new_order() runs inside the same transaction as the INSERT on orders; before this change any error in it (for example a
-- bad notification preference row) would abort the whole checkout. Now such an error is logged as a WARNING and the order stays.
-- In-app notification and email queue are independent of each other and of WhatsApp. Safe to re-run; changes no data.
create or replace function public.raise_new_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_np notification_preferences;
  v_profile profiles;
begin
  begin
    select * into v_np from notification_preferences where owner_id = new.owner_id;
    select * into v_profile from profiles where id = new.owner_id;

    if coalesce(v_np.new_order_in_app, true) then
      insert into notifications (owner_id, kind, title, body, link)
      values (new.owner_id, 'new_order',
              'New order #' || new.order_number,
              new.customer_name || ' ordered ' || coalesce(new.quantity, 1)
                || ' item(s) for ' || coalesce(new.total, 0) || '.',
              '/orders');
    end if;
  exception when others then
    raise warning 'new order in-app notification failed: %', sqlerrm;
  end;

  begin
    insert into notification_outbox (owner_id, channel, kind, subject, body, payload, dedupe_key)
    values (new.owner_id, 'email', 'new_order',
            'New order #' || new.order_number,
            'A new order has arrived at ' || coalesce(v_profile.store_name, 'your store') || '.',
            jsonb_build_object('order_id', new.id, 'order_number', new.order_number,
                               'store', coalesce(v_profile.store_name, '')),
            new.id || ':new_order')
    on conflict (owner_id, dedupe_key) do nothing;
  exception when others then
    raise warning 'new order email queue failed: %', sqlerrm;
  end;

  return null;
end
$fn$;
