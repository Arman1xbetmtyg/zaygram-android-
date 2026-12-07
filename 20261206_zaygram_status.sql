-- ============================================================================
-- ZAYGRAM COMPLETE STATUS SYSTEM - SUPABASE SQL & STORAGE
-- ============================================================================
create extension if not exists pgcrypto;

-- 1. STATUSES TABLE
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_handle text not null default '@creator',
  author_avatar text,
  media_type text not null check (media_type in ('photo', 'video', 'text', 'music')),
  media_url text,
  caption text,
  text_content text,
  bg_gradient text default 'linear-gradient(135deg, #ff2a9d, #6c1ce0, #060409)',
  music_title text,
  music_artist text,
  music_preview_url text,
  location_name text,
  link_url text,
  link_label text,
  stickers jsonb default '[]'::jsonb,
  privacy_mode text not null default 'everyone' check (privacy_mode in (
    'everyone', 'followers', 'selected', 'except'
  )),
  allowed_user_ids uuid[] default '{}',
  excluded_user_ids uuid[] default '{}',
  views_count bigint not null default 0,
  likes_count bigint not null default 0,
  is_archived boolean not null default false,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists idx_statuses_user_expires on public.statuses(user_id, expires_at desc);
create index if not exists idx_statuses_expires on public.statuses(expires_at);

-- 2. STATUS VIEWS (Unique per user per status)
create table if not exists public.status_views (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  viewer_handle text not null default '@viewer',
  viewed_at timestamptz not null default now(),
  unique(status_id, viewer_id)
);

-- 3. STATUS REACTIONS (Love, Funny, Fire, Heart Eyes, Like)
create table if not exists public.status_reactions (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_handle text not null default '@user',
  reaction_type text not null check (reaction_type in ('love', 'funny', 'fire', 'heart_eyes', 'like')),
  created_at timestamptz not null default now(),
  unique(status_id, user_id, reaction_type)
);

-- 4. STATUS REPLIES (Connects to Private Messages & Notifications)
create table if not exists public.status_replies (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_handle text not null default '@sender',
  receiver_id uuid not null references auth.users(id) on delete cascade,
  message_text text not null,
  created_at timestamptz not null default now()
);

-- 5. STATUS PRIVACY SETTINGS & BLOCKED LIST
create table if not exists public.status_privacy (
  user_id uuid primary key references auth.users(id) on delete cascade,
  default_privacy text not null default 'everyone' check (default_privacy in (
    'everyone', 'followers', 'selected', 'except'
  )),
  selected_user_ids uuid[] default '{}',
  hidden_from_user_ids uuid[] default '{}',
  blocked_user_ids uuid[] default '{}',
  allow_replies boolean not null default true,
  allow_sharing boolean not null default true,
  auto_archive boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 6. STATUS MUTES
create table if not exists public.status_mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  muted_user_id uuid not null references auth.users(id) on delete cascade,
  mute_notifications boolean not null default true,
  created_at timestamptz not null default now(),
  unique(user_id, muted_user_id)
);

-- 7. SOCIAL GRAPH HELPER (Followers / Blocked check)
create table if not exists public.user_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id)
);

-- 8. PRIVACY & AUTHORIZATION CHECK FUNCTION
create or replace function public.can_view_zaygram_status(
  p_status public.statuses,
  p_viewer uuid
)
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_priv public.status_privacy%rowtype;
begin
  if p_viewer is null then
    return false;
  end if;

  -- Owner can always view own active or archived statuses
  if p_status.user_id = p_viewer then
    return true;
  end if;

  -- Non-owners cannot view expired or archived statuses
  if p_status.expires_at <= now() or p_status.is_archived = true then
    return false;
  end if;

  -- Check owner's global status_privacy & blocked list
  select * into v_priv from public.status_privacy where user_id = p_status.user_id;
  if found then
    if p_viewer = any(coalesce(v_priv.blocked_user_ids, '{}')) then
      return false;
    end if;
    if p_viewer = any(coalesce(v_priv.hidden_from_user_ids, '{}')) then
      return false;
    end if;
  end if;

  -- Check per-status exclusions
  if p_viewer = any(coalesce(p_status.excluded_user_ids, '{}')) then
    return false;
  end if;

  if p_status.privacy_mode = 'everyone' then
    return true;
  elsif p_status.privacy_mode = 'followers' then
    return exists (
      select 1 from public.user_follows
      where follower_id = p_viewer and following_id = p_status.user_id
    );
  elsif p_status.privacy_mode = 'selected' then
    return p_viewer = any(coalesce(p_status.allowed_user_ids, '{}'));
  elsif p_status.privacy_mode = 'except' then
    return not (p_viewer = any(coalesce(p_status.excluded_user_ids, '{}')));
  end if;

  return false;
end;
$$;

-- 9. ROW LEVEL SECURITY
alter table public.statuses enable row level security;
alter table public.status_views enable row level security;
alter table public.status_reactions enable row level security;
alter table public.status_replies enable row level security;
alter table public.status_privacy enable row level security;
alter table public.status_mutes enable row level security;
alter table public.user_follows enable row level security;

create policy "Authorized users can view statuses"
  on public.statuses for select to authenticated
  using (public.can_view_zaygram_status(statuses, auth.uid()));

create policy "Users create own statuses"
  on public.statuses for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own statuses"
  on public.statuses for update to authenticated
  using (auth.uid() = user_id);

create policy "Users delete own statuses"
  on public.statuses for delete to authenticated
  using (auth.uid() = user_id);

create policy "Status owner or viewer sees views"
  on public.status_views for select to authenticated
  using (
    viewer_id = auth.uid() or
    exists (select 1 from public.statuses s where s.id = status_id and s.user_id = auth.uid())
  );

create policy "Authorized viewers see reactions"
  on public.status_reactions for select to authenticated
  using (
    exists (select 1 from public.statuses s where s.id = status_id and public.can_view_zaygram_status(s, auth.uid()))
  );

create policy "Sender or status owner sees replies"
  on public.status_replies for select to authenticated
  using (sender_id = auth.uid() or receiver_id = auth.uid());

create policy "Users manage own status privacy"
  on public.status_privacy for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users manage own status mutes"
  on public.status_mutes for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users manage own follows"
  on public.user_follows for all to authenticated
  using (follower_id = auth.uid())
  with check (follower_id = auth.uid());

-- 10. ATOMIC RPCs (Prevent Duplicate Views, Record Reactions & Replies, Cleanup)
create or replace function public.record_status_view(
  p_status_id uuid,
  p_viewer_handle text default '@viewer'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_status public.statuses%rowtype;
  v_inserted boolean := false;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;

  select * into v_status from public.statuses where id = p_status_id;
  if not found then raise exception 'Status not found'; end if;
  if not public.can_view_zaygram_status(v_status, v_uid) then
    raise exception 'Not authorized to view this status';
  end if;

  -- Do not increment view count for author's own views
  if v_status.user_id = v_uid then
    return jsonb_build_object('status', 'owner_view', 'views_count', v_status.views_count);
  end if;

  insert into public.status_views(status_id, viewer_id, viewer_handle)
  values (p_status_id, v_uid, coalesce(p_viewer_handle, '@viewer'))
  on conflict (status_id, viewer_id) do nothing;

  if found then
    v_inserted := true;
    update public.statuses
    set views_count = views_count + 1
    where id = p_status_id
    returning views_count into v_status.views_count;
  end if;

  return jsonb_build_object('status', case when v_inserted then 'recorded' else 'duplicate_ignored' end, 'views_count', v_status.views_count);
end;
$$;

create or replace function public.react_to_status(
  p_status_id uuid,
  p_reaction_type text,
  p_user_handle text default '@user'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_status public.statuses%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;

  select * into v_status from public.statuses where id = p_status_id;
  if not found or not public.can_view_zaygram_status(v_status, v_uid) then
    raise exception 'Cannot react to this status';
  end if;

  insert into public.status_reactions(status_id, user_id, user_handle, reaction_type)
  values (p_status_id, v_uid, coalesce(p_user_handle, '@user'), p_reaction_type)
  on conflict (status_id, user_id, reaction_type) do update
  set created_at = now();

  if p_reaction_type = 'like' then
    update public.statuses set likes_count = likes_count + 1 where id = p_status_id;
  end if;

  return jsonb_build_object('status', 'reacted', 'reaction_type', p_reaction_type, 'owner_id', v_status.user_id);
end;
$$;

create or replace function public.reply_to_status(
  p_status_id uuid,
  p_message_text text,
  p_sender_handle text default '@sender'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_status public.statuses%rowtype;
  v_priv public.status_privacy%rowtype;
  v_reply public.status_replies%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_message_text is null or length(trim(p_message_text)) = 0 then
    raise exception 'Reply message cannot be empty';
  end if;

  select * into v_status from public.statuses where id = p_status_id;
  if not found or not public.can_view_zaygram_status(v_status, v_uid) then
    raise exception 'Cannot reply to this status';
  end if;

  select * into v_priv from public.status_privacy where user_id = v_status.user_id;
  if found and v_priv.allow_replies = false then
    raise exception 'Replies are disabled for this status';
  end if;

  insert into public.status_replies(status_id, sender_id, sender_handle, receiver_id, message_text)
  values (p_status_id, v_uid, coalesce(p_sender_handle, '@sender'), v_status.user_id, trim(p_message_text))
  returning * into v_reply;

  return to_jsonb(v_reply);
end;
$$;

create or replace function public.cleanup_expired_statuses()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_archived int := 0;
  v_deleted int := 0;
begin
  -- Archive expired statuses where user enabled auto_archive
  with archived_rows as (
    update public.statuses s
    set is_archived = true
    where s.expires_at <= now()
      and s.is_archived = false
      and coalesce((select auto_archive from public.status_privacy p where p.user_id = s.user_id), true) = true
    returning s.id
  )
  select count(*) into v_archived from archived_rows;

  -- Permanently delete expired statuses where auto_archive is disabled
  with deleted_rows as (
    delete from public.statuses s
    where s.expires_at <= now()
      and s.is_archived = false
      and coalesce((select auto_archive from public.status_privacy p where p.user_id = s.user_id), true) = false
    returning s.id
  )
  select count(*) into v_deleted from deleted_rows;

  return jsonb_build_object('archived_count', v_archived, 'deleted_count', v_deleted);
end;
$$;

grant execute on function public.record_status_view(uuid, text) to authenticated;
grant execute on function public.react_to_status(uuid, text, text) to authenticated;
grant execute on function public.reply_to_status(uuid, text, text) to authenticated;
grant execute on function public.cleanup_expired_statuses() to authenticated, service_role;

-- 11. SUPABASE STORAGE BUCKET (status-media) WITH FILE SIZE & MIME VALIDATION
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'status-media',
  'status-media',
  true,
  26214400, -- 25 MB max per status media
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime', 'audio/mpeg', 'audio/mp4', 'audio/ogg']
)
on conflict (id) do update set
  file_size_limit = 26214400,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime', 'audio/mpeg', 'audio/mp4', 'audio/ogg'];

create policy "Authenticated users upload own status media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'status-media' and
    (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Public read access to status media"
  on storage.objects for select to public
  using (bucket_id = 'status-media');

create policy "Users delete own status media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'status-media' and
    (storage.foldername(name))[1] = auth.uid()::text
  );
