-- Private account backups only. Not applied until the separate preview QA.
-- User accounts never confer access to panel_users.
create table if not exists public.hilo_game_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge_id text not null check (char_length(challenge_id) between 1 and 160),
  day_key date not null,
  mode text not null check (mode in ('daily','expert')),
  progress jsonb not null check (jsonb_typeof(progress) = 'object' and pg_column_size(progress) <= 16384),
  created_at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);
alter table public.hilo_game_progress enable row level security;
revoke all on public.hilo_game_progress from public, anon, authenticated;
grant select, insert, delete on public.hilo_game_progress to authenticated;
create policy hilo_game_progress_select on public.hilo_game_progress for select to authenticated using ((select auth.uid()) = user_id);
create policy hilo_game_progress_insert on public.hilo_game_progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy hilo_game_progress_delete on public.hilo_game_progress for delete to authenticated using ((select auth.uid()) = user_id);

create table if not exists public.hilo_player_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alias text check (alias is null or char_length(alias) between 1 and 40),
  streak jsonb check (streak is null or (jsonb_typeof(streak) = 'object' and pg_column_size(streak) <= 1024)),
  created_at timestamptz not null default now()
);
alter table public.hilo_player_profiles enable row level security;
revoke all on public.hilo_player_profiles from public, anon, authenticated;
grant select, insert, update, delete on public.hilo_player_profiles to authenticated;
create policy hilo_player_profiles_select on public.hilo_player_profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy hilo_player_profiles_insert on public.hilo_player_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy hilo_player_profiles_update on public.hilo_player_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy hilo_player_profiles_delete on public.hilo_player_profiles for delete to authenticated using ((select auth.uid()) = user_id);
-- No public leaderboards: these records are client-originated personal backups.
