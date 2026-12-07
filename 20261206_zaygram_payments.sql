-- ============================================================================
-- ZAYGRAM COMPLETE PAYMENT & WALLET SYSTEM - SUPABASE SQL
-- ============================================================================
create extension if not exists pgcrypto;

-- 0. ADMIN ROLES & SYSTEM CONFIG (TEST / LIVE MODE + MERCHANT DETAILS)
create table if not exists public.zaygram_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin', 'super_admin')),
  created_at timestamptz default now()
);

create table if not exists public.payment_config (
  id int primary key default 1 check (id = 1),
  active_mode text not null default 'test' check (active_mode in ('test', 'live')),
  evc_merchant_number text default '252610000000',
  zaad_merchant_number text default '252630000000',
  edahab_merchant_number text default '252650000000',
  bank_name text default 'Premier Bank / Salaama Bank',
  bank_account_name text default 'ZAYGRAM DIGITAL LTD',
  bank_account_number text default '0100-984321-001',
  bank_swift text default 'PRBKSOSM',
  btc_address text default 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
  usdt_trc20_address text default 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
  usdt_erc20_address text default '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  eth_address text default '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  updated_at timestamptz default now()
);

insert into public.payment_config (id) values (1) on conflict (id) do nothing;

-- 1. COIN PACKAGES
create table if not exists public.coin_packages (
  id uuid primary key default gen_random_uuid(),
  package_name text not null,
  coin_amount bigint not null,
  bonus_coins bigint default 0,
  price_cents bigint not null,
  currency text default 'USD',
  is_vip boolean default false,
  is_active boolean default true,
  sort_order int default 0,
  created_at timestamptz default now()
);

insert into public.coin_packages (package_name, coin_amount, bonus_coins, price_cents, is_vip, sort_order)
values
  ('Starter', 100, 0, 99, false, 1),
  ('Popular', 500, 50, 499, false, 2),
  ('Silver', 1000, 150, 999, false, 3),
  ('Gold', 2000, 500, 1999, false, 4),
  ('Diamond', 5000, 1500, 4999, false, 5),
  ('VIP Elite', 10000, 3500, 8999, true, 6),
  ('VIP Royal', 25000, 10000, 19999, true, 7)
on conflict do nothing;

-- 2. USER WALLETS
create table if not exists public.zaygram_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  coin_balance bigint not null default 0 check (coin_balance >= 0),
  total_purchased_coins bigint not null default 0,
  total_bonus_coins bigint not null default 0,
  updated_at timestamptz default now()
);

-- 3. PAYMENT ORDERS
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  package_id uuid references public.coin_packages(id),
  provider text not null check (provider in (
    'evc_plus','zaad','edahab','bank_transfer',
    'bitcoin','usdt_trc20','usdt_erc20','ethereum'
  )),
  amount_cents bigint not null,
  currency text default 'USD',
  base_coins bigint not null default 0,
  bonus_coins bigint not null default 0,
  coins_to_credit bigint not null,
  status text default 'pending' check (status in (
    'pending','processing','paid','failed','expired','refunded'
  )),
  payment_reference text unique not null,
  provider_reference text,
  payer_account text,
  crypto_amount text,
  crypto_network text,
  confirmations int default 0,
  required_confirmations int default 1,
  failure_reason text,
  payment_mode text default 'test' check (payment_mode in ('test', 'live')),
  expires_at timestamptz default (now() + interval '30 minutes'),
  paid_at timestamptz,
  created_at timestamptz default now()
);

-- 4. TRANSACTIONS LEDGER
create table if not exists public.zaygram_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  payment_order_id uuid references public.payment_orders(id),
  transaction_type text not null check (transaction_type in (
    'purchase', 'bonus', 'gift_sent', 'refund_debit', 'admin_adjustment'
  )),
  coins bigint not null,
  description text,
  idempotency_key text unique not null,
  created_at timestamptz default now()
);

-- 5. PAYMENT EVENTS
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null unique,
  payment_order_id uuid references public.payment_orders(id),
  event_status text,
  raw_payload jsonb,
  created_at timestamptz default now()
);

-- 6. REFUNDS TABLE
create table if not exists public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_order_id uuid not null unique references public.payment_orders(id),
  user_id uuid not null references auth.users(id),
  amount_cents bigint not null,
  coins_reversed bigint not null,
  reason text not null,
  status text not null default 'processed' check (status in ('pending', 'processed', 'rejected')),
  processed_by uuid references auth.users(id),
  created_at timestamptz default now()
);

-- 7. HELPER: IS_ADMIN
create or replace function public.is_zaygram_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.zaygram_admins where user_id = auth.uid()
  );
$$;

-- 8. ROW LEVEL SECURITY
alter table public.zaygram_admins enable row level security;
alter table public.payment_config enable row level security;
alter table public.coin_packages enable row level security;
alter table public.zaygram_wallets enable row level security;
alter table public.payment_orders enable row level security;
alter table public.zaygram_transactions enable row level security;
alter table public.payment_events enable row level security;
alter table public.payment_refunds enable row level security;

create policy "Config readable by authenticated"
  on public.payment_config for select to authenticated using (true);

create policy "Config editable by admin"
  on public.payment_config for update to authenticated
  using (public.is_zaygram_admin());

create policy "Active packages visible or admin"
  on public.coin_packages for select to authenticated
  using (is_active = true or public.is_zaygram_admin());

create policy "Admins manage packages"
  on public.coin_packages for all to authenticated
  using (public.is_zaygram_admin());

create policy "Own wallet visible"
  on public.zaygram_wallets for select to authenticated
  using (auth.uid() = user_id or public.is_zaygram_admin());

create policy "Own payments visible or admin"
  on public.payment_orders for select to authenticated
  using (auth.uid() = user_id or public.is_zaygram_admin());

create policy "Own transactions visible or admin"
  on public.zaygram_transactions for select to authenticated
  using (auth.uid() = user_id or public.is_zaygram_admin());

create policy "Events visible to admin"
  on public.payment_events for select to authenticated
  using (public.is_zaygram_admin());

create policy "Refunds visible to owner or admin"
  on public.payment_refunds for select to authenticated
  using (auth.uid() = user_id or public.is_zaygram_admin());

-- 9. CREATE PAYMENT ORDER RPC
create or replace function public.create_zaygram_payment(
  p_package_id uuid,
  p_provider text,
  p_payer_account text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_package record;
  v_cfg record;
  v_order public.payment_orders%rowtype;
  v_ref text;
  v_req_conf int := 1;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_provider not in (
    'evc_plus','zaad','edahab','bank_transfer',
    'bitcoin','usdt_trc20','usdt_erc20','ethereum'
  ) then
    raise exception 'Unsupported payment provider';
  end if;

  select * into v_package
  from public.coin_packages
  where id = p_package_id and is_active = true;

  if not found then
    raise exception 'Selected coin package is unavailable';
  end if;

  select * into v_cfg from public.payment_config where id = 1;

  v_ref := 'ZAY-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(encode(gen_random_bytes(4), 'hex') from 1 for 6));

  if p_provider = 'bitcoin' then v_req_conf := 2;
  elsif p_provider in ('ethereum', 'usdt_erc20') then v_req_conf := 12;
  elsif p_provider = 'usdt_trc20' then v_req_conf := 19;
  end if;

  insert into public.zaygram_wallets(user_id)
  values (v_uid) on conflict (user_id) do nothing;

  insert into public.payment_orders(
    user_id, package_id, provider, amount_cents, currency,
    base_coins, bonus_coins, coins_to_credit,
    payment_reference, payer_account, required_confirmations, payment_mode
  )
  values (
    v_uid, p_package_id, p_provider, v_package.price_cents, v_package.currency,
    v_package.coin_amount, coalesce(v_package.bonus_coins, 0),
    v_package.coin_amount + coalesce(v_package.bonus_coins, 0),
    v_ref, p_payer_account, v_req_conf, coalesce(v_cfg.active_mode, 'test')
  )
  returning * into v_order;

  return to_jsonb(v_order);
end;
$$;

-- 10. USER SUBMITS PROOF / TX HASH / BANK REFERENCE
create or replace function public.submit_payment_proof(
  p_order_id uuid,
  p_provider_reference text,
  p_payer_account text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.payment_orders%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_provider_reference is null or length(trim(p_provider_reference)) < 4 then
    raise exception 'Valid transaction reference or hash is required';
  end if;

  select * into v_order
  from public.payment_orders
  where id = p_order_id and user_id = v_uid
  for update;

  if not found then raise exception 'Order not found'; end if;
  if v_order.status not in ('pending', 'processing') then
    raise exception 'Order cannot be updated in status %', v_order.status;
  end if;
  if v_order.expires_at < now() then
    update public.payment_orders set status = 'expired' where id = p_order_id;
    raise exception 'Payment order has expired';
  end if;

  update public.payment_orders
  set status = 'processing',
      provider_reference = trim(p_provider_reference),
      payer_account = coalesce(nullif(trim(p_payer_account), ''), payer_account)
  where id = p_order_id
  returning * into v_order;

  return to_jsonb(v_order);
end;
$$;

-- 11. ATOMIC SERVER-SIDE COIN DELIVERY
create or replace function public.finalize_verified_payment(
  p_order_id uuid,
  p_provider_event_id text,
  p_provider_reference text,
  p_raw_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_new_balance bigint;
begin
  select * into v_order
  from public.payment_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object('status', 'already_paid', 'order_id', v_order.id);
  end if;

  if v_order.status in ('refunded', 'expired') then
    raise exception 'Cannot finalize order in status %', v_order.status;
  end if;

  insert into public.payment_events(provider, provider_event_id, payment_order_id, event_status, raw_payload)
  values (v_order.provider, p_provider_event_id, v_order.id, 'paid', p_raw_payload);

  update public.payment_orders
  set status = 'paid',
      provider_reference = coalesce(p_provider_reference, provider_reference),
      paid_at = now()
  where id = v_order.id;

  insert into public.zaygram_wallets(user_id, coin_balance, total_purchased_coins, total_bonus_coins, updated_at)
  values (v_order.user_id, v_order.coins_to_credit, v_order.base_coins, v_order.bonus_coins, now())
  on conflict (user_id) do update
  set coin_balance = zaygram_wallets.coin_balance + v_order.coins_to_credit,
      total_purchased_coins = zaygram_wallets.total_purchased_coins + v_order.base_coins,
      total_bonus_coins = zaygram_wallets.total_bonus_coins + v_order.bonus_coins,
      updated_at = now()
  returning coin_balance into v_new_balance;

  if v_order.base_coins > 0 then
    insert into public.zaygram_transactions(
      user_id, payment_order_id, transaction_type, coins, description, idempotency_key
    ) values (
      v_order.user_id, v_order.id, 'purchase', v_order.base_coins,
      'Purchased ' || v_order.base_coins || ' Z-Coins via ' || upper(v_order.provider),
      'order_' || v_order.id || '_base'
    );
  end if;

  if v_order.bonus_coins > 0 then
    insert into public.zaygram_transactions(
      user_id, payment_order_id, transaction_type, coins, description, idempotency_key
    ) values (
      v_order.user_id, v_order.id, 'bonus', v_order.bonus_coins,
      'Bonus +' || v_order.bonus_coins || ' Z-Coins (' || v_order.payment_reference || ')',
      'order_' || v_order.id || '_bonus'
    );
  end if;

  return jsonb_build_object(
    'status', 'credited',
    'order_id', v_order.id,
    'coins_credited', v_order.coins_to_credit,
    'new_balance', v_new_balance
  );
end;
$$;

-- 12. ADMIN MANUAL APPROVAL / REJECTION / REFUND RPCs
create or replace function public.admin_verify_order(
  p_order_id uuid,
  p_action text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
begin
  if not public.is_zaygram_admin() then
    raise exception 'Admin privileges required';
  end if;

  select * into v_order from public.payment_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  if p_action = 'approve' then
    return public.finalize_verified_payment(
      p_order_id,
      'admin_verify_' || p_order_id || '_' || extract(epoch from now())::bigint,
      coalesce(v_order.provider_reference, 'ADMIN-VERIFIED'),
      jsonb_build_object('verified_by', auth.uid(), 'note', p_note)
    );
  elsif p_action = 'reject' then
    if v_order.status = 'paid' then
      raise exception 'Paid orders must be refunded, not rejected';
    end if;
    update public.payment_orders
    set status = 'failed', failure_reason = coalesce(p_note, 'Verification failed by admin')
    where id = p_order_id;
    return jsonb_build_object('status', 'failed', 'order_id', p_order_id);
  else
    raise exception 'Invalid admin action';
  end if;
end;
$$;

create or replace function public.admin_refund_order(
  p_order_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_wallet public.zaygram_wallets%rowtype;
begin
  if not public.is_zaygram_admin() then
    raise exception 'Admin privileges required';
  end if;

  select * into v_order from public.payment_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status <> 'paid' then
    raise exception 'Only paid orders can be refunded';
  end if;

  select * into v_wallet from public.zaygram_wallets where user_id = v_order.user_id for update;
  if v_wallet.coin_balance < v_order.coins_to_credit then
    raise exception 'Insufficient user Z-Coins remaining to reverse this order';
  end if;

  update public.zaygram_wallets
  set coin_balance = coin_balance - v_order.coins_to_credit,
      updated_at = now()
  where user_id = v_order.user_id;

  update public.payment_orders set status = 'refunded' where id = p_order_id;

  insert into public.payment_refunds(payment_order_id, user_id, amount_cents, coins_reversed, reason, processed_by)
  values (p_order_id, v_order.user_id, v_order.amount_cents, v_order.coins_to_credit, p_reason, auth.uid());

  insert into public.zaygram_transactions(
    user_id, payment_order_id, transaction_type, coins, description, idempotency_key
  ) values (
    v_order.user_id, p_order_id, 'refund_debit', -v_order.coins_to_credit,
    'Refund processed: ' || p_reason, 'refund_' || p_order_id
  );

  return jsonb_build_object('status', 'refunded', 'order_id', p_order_id);
end;
$$;

-- 13. ACCESS CONTROL
revoke all on function public.create_zaygram_payment(uuid, text, text) from public, anon;
grant execute on function public.create_zaygram_payment(uuid, text, text) to authenticated;

revoke all on function public.submit_payment_proof(uuid, text, text) from public, anon;
grant execute on function public.submit_payment_proof(uuid, text, text) to authenticated;

revoke all on function public.finalize_verified_payment(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.finalize_verified_payment(uuid, text, text, jsonb) to service_role;

revoke all on function public.admin_verify_order(uuid, text, text) from public, anon;
grant execute on function public.admin_verify_order(uuid, text, text) to authenticated;

revoke all on function public.admin_refund_order(uuid, text) from public, anon;
grant execute on function public.admin_refund_order(uuid, text) to authenticated;

revoke insert, update, delete on
  public.zaygram_wallets,
  public.payment_orders,
  public.zaygram_transactions,
  public.payment_events,
  public.payment_refunds
from anon, authenticated;
