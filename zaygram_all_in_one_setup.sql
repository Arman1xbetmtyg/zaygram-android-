-- ============================================================================
-- ZAYGRAM FULL SUPABASE MASTER SCHEMA, STORAGE BUCKETS, RLS & REALTIME
-- Run this entire script inside Supabase SQL Editor for a complete real backend
-- ============================================================================
create extension if not exists pgcrypto;

-- 1. PROFILES & WALLET BALANCES
create table if not exists public.zaygram_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  handle text unique not null,
  display_name text,
  bio text default '',
  avatar_url text,
  coin_balance bigint not null default 2450,
  creator_diamonds bigint not null default 14200,
  cash_balance numeric(12,2) not null default 184.50,
  followers_count bigint not null default 1200,
  following_count bigint not null default 180,
  is_private boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 2. FEED VIDEOS & POSTS
create table if not exists public.zaygram_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  author_handle text not null default '@neon.creator',
  caption text default '',
  sound_title text default 'Original Sound',
  media_url text,
  media_type text not null default 'video',
  bg_gradient text default 'linear-gradient(160deg, #2a0944 0%, #6a0572 52%, #07050a 95%)',
  filter_css text default 'none',
  sticker_badge text default '',
  likes_count bigint not null default 0,
  shares_count bigint not null default 0,
  is_locked boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. WALLET TRANSFERS, WITHDRAWALS & LEDGER
create table if not exists public.zaygram_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references auth.users(id) on delete set null,
  sender_handle text not null default '@neon.creator',
  recipient_handle text not null,
  entry_type text not null check (entry_type in ('send_coins', 'diamond_convert', 'creator_fund', 'withdrawal', 'gift')),
  coins_delta bigint not null default 0,
  cash_delta numeric(12,2) not null default 0.00,
  payout_method text,
  note text,
  status text not null default 'completed',
  created_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.zaygram_profiles enable row level security;
alter table public.zaygram_videos enable row level security;
alter table public.zaygram_wallet_ledger enable row level security;

-- Open read/write policies for authenticated/anon app testing (tighten per production rules)
drop policy if exists "zaygram_profiles_all" on public.zaygram_profiles;
create policy "zaygram_profiles_all" on public.zaygram_profiles for all using (true) with check (true);

drop policy if exists "zaygram_videos_all" on public.zaygram_videos;
create policy "zaygram_videos_all" on public.zaygram_videos for all using (true) with check (true);

drop policy if exists "zaygram_wallet_ledger_all" on public.zaygram_wallet_ledger;
create policy "zaygram_wallet_ledger_all" on public.zaygram_wallet_ledger for all using (true) with check (true);

-- Storage Buckets for Videos, Statuses, Avatars & Chat Media
insert into storage.buckets (id, name, public)
values
  ('videos', 'videos', true),
  ('statuses', 'statuses', true),
  ('chat-media', 'chat-media', true),
  ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "zaygram_storage_public_read" on storage.objects;
create policy "zaygram_storage_public_read" on storage.objects
  for select using (bucket_id in ('videos', 'statuses', 'chat-media', 'avatars'));

drop policy if exists "zaygram_storage_public_insert" on storage.objects;
create policy "zaygram_storage_public_insert" on storage.objects
  for insert with check (bucket_id in ('videos', 'statuses', 'chat-media', 'avatars'));
