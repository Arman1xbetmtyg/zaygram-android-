-- ============================================================================
-- ZAYGRAM CHAT MEDIA, VOICE/VIDEO CALLS, PRESENCE & PRIVACY/SECURITY SQL
-- ============================================================================
create extension if not exists pgcrypto;

-- 1. CHAT MESSAGES (Text, Stickers, GIFs, Camera/Gallery Media, Files, Disappearing)
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_handle text not null default '@user',
  receiver_id uuid not null references auth.users(id) on delete cascade,
  receiver_handle text not null default '@peer',
  message_type text not null default 'text' check (message_type in (
    'text', 'sticker', 'gif', 'image', 'video', 'file'
  )),
  content_text text,
  media_url text,
  file_name text,
  file_size_bytes bigint,
  delivery_status text not null default 'sent' check (delivery_status in (
    'sent', 'delivered', 'seen'
  )),
  is_request boolean not null default false,
  disappear_after_seconds int check (disappear_after_seconds in (0, 60, 300, 3600, 86400)),
  expires_at timestamptz,
  delivered_at timestamptz,
  seen_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_pair on public.chat_messages(sender_id, receiver_id, created_at desc);

-- 2. CALL LOGS (Voice Call, Video Call, Missed Calls, Call History)
create table if not exists public.zaygram_calls (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null references auth.users(id) on delete cascade,
  caller_handle text not null default '@caller',
  callee_id uuid not null references auth.users(id) on delete cascade,
  callee_handle text not null default '@callee',
  call_type text not null check (call_type in ('voice', 'video')),
  call_status text not null default 'calling' check (call_status in (
    'calling', 'connected', 'completed', 'missed', 'declined'
  )),
  duration_seconds int not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

-- 3. CHAT PRESENCE & TYPING STATUS (Online/Offline, Last Seen, Typing)
create table if not exists public.chat_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  user_handle text not null default '@user',
  is_online boolean not null default true,
  last_seen timestamptz not null default now(),
  typing_to_user_id uuid,
  typing_updated_at timestamptz
);

-- 4. CHAT PRIVACY & SECURITY (Block, Report, Message Requests, Disappearing Default, Chat Lock, Who Can Message)
create table if not exists public.chat_privacy_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  who_can_message text not null default 'everyone' check (who_can_message in (
    'everyone', 'followers', 'nobody'
  )),
  show_online_status boolean not null default true,
  show_last_seen boolean not null default true,
  default_disappear_seconds int not null default 0,
  blocked_user_ids uuid[] default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_user_locks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  peer_key text not null,
  pin_hash text not null,
  is_locked boolean not null default true,
  created_at timestamptz not null default now(),
  unique(user_id, peer_key)
);

create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_user_key text not null,
  reason text not null,
  details text,
  created_at timestamptz not null default now()
);

-- 5. ROW LEVEL SECURITY
alter table public.chat_messages enable row level security;
alter table public.zaygram_calls enable row level security;
alter table public.chat_presence enable row level security;
alter table public.chat_privacy_settings enable row level security;
alter table public.chat_user_locks enable row level security;
alter table public.user_reports enable row level security;

create policy "Participants read chat messages"
  on public.chat_messages for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

create policy "Authenticated users send chat messages"
  on public.chat_messages for insert to authenticated
  with check (auth.uid() = sender_id);

create policy "Participants update receipt status"
  on public.chat_messages for update to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

create policy "Participants read call logs"
  on public.zaygram_calls for select to authenticated
  using (auth.uid() = caller_id or auth.uid() = callee_id);

create policy "Users log own calls"
  on public.zaygram_calls for insert to authenticated
  with check (auth.uid() = caller_id or auth.uid() = callee_id);

create policy "Users update own call logs"
  on public.zaygram_calls for update to authenticated
  using (auth.uid() = caller_id or auth.uid() = callee_id);

create policy "Presence visible to authenticated"
  on public.chat_presence for select to authenticated using (true);

create policy "Users manage own presence"
  on public.chat_presence for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own chat privacy"
  on public.chat_privacy_settings for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own chat locks"
  on public.chat_user_locks for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users submit reports"
  on public.user_reports for insert to authenticated
  with check (auth.uid() = reporter_id);

-- 6. STORAGE BUCKET FOR CHAT MEDIA & FILES (chat-attachments)
insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-attachments', 'chat-attachments', true, 52428800)
on conflict (id) do update set file_size_limit = 52428800;

create policy "Authenticated users upload chat files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Public read chat files"
  on storage.objects for select to public
  using (bucket_id = 'chat-attachments');
