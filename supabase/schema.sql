-- Gridlock Garden online leaderboard (Supabase / Postgres).
-- Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- It is safe to run on a fresh project. Players submit with a nickname; there is no login.

-- digest() for hashing IP addresses (Supabase installs pgcrypto in the "extensions" schema).
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- table

create table if not exists public.scores (
  id          bigint generated always as identity primary key,
  nickname    text        not null,
  score       integer     not null,
  lines       integer     not null default 0,
  pieces      integer     not null,
  -- The game's own id, so the same game can't be submitted twice.
  game_id     text        not null unique,
  -- Hashed (never raw) IP address, only used for rate limiting. Hidden from players.
  ip_hash     text,
  created_at  timestamptz not null default now(),

  -- 2 to 16 characters: letters, numbers, spaces, _ . - (no leading/trailing spaces).
  constraint nickname_format check (
    char_length(nickname) between 2 and 16
    and nickname ~ '^[A-Za-z0-9 _.-]+$'
    and nickname = btrim(nickname)
  ),
  constraint score_range  check (score between 1 and 200000),
  constraint lines_range  check (lines between 0 and 10000),
  constraint pieces_range check (pieces between 1 and 20000),
  constraint game_id_len  check (char_length(game_id) between 4 and 64),
  -- Basic sanity check: even huge combos can't average more than 500 points per piece.
  constraint score_plausible check (score <= pieces * 500)
);

create index if not exists scores_score_idx   on public.scores (score desc, created_at asc);
create index if not exists scores_created_idx on public.scores (created_at desc);
create index if not exists scores_ip_idx      on public.scores (ip_hash, created_at desc);

-- ---------------------------------------------------------------- security

alter table public.scores enable row level security;

drop policy if exists "Anyone can read scores" on public.scores;
create policy "Anyone can read scores"
  on public.scores for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can submit a score" on public.scores;
create policy "Anyone can submit a score"
  on public.scores for insert
  to anon, authenticated
  with check (true);

-- No update or delete policies: once submitted, scores can't be changed from the website.

-- Column-level access: players can read the public columns (not ip_hash)
-- and can only write the game fields (not id, ip_hash or created_at).
revoke all on public.scores from anon, authenticated;
grant select (id, nickname, score, lines, pieces, created_at) on public.scores to anon, authenticated;
grant insert (nickname, score, lines, pieces, game_id)       on public.scores to anon, authenticated;

-- ---------------------------------------------------------------- rate limiting

-- Runs before every insert: tidies the nickname, stamps the time, hashes the IP,
-- and rejects floods (more than 3 scores a minute or 50 a day from one IP).
create or replace function public.scores_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  headers json := nullif(current_setting('request.headers', true), '')::json;
  ip      text := coalesce(btrim(split_part(headers ->> 'x-forwarded-for', ',', 1)), 'unknown');
  recent  integer;
begin
  new.nickname   := btrim(new.nickname);
  new.created_at := now();
  new.ip_hash    := encode(digest(ip || ':gridlock-garden', 'sha256'), 'hex');

  select count(*) into recent
    from public.scores
   where ip_hash = new.ip_hash and created_at > now() - interval '1 minute';
  if recent >= 3 then
    raise exception 'Too many scores submitted. Please wait a minute.' using errcode = 'P0001';
  end if;

  select count(*) into recent
    from public.scores
   where ip_hash = new.ip_hash and created_at > now() - interval '1 day';
  if recent >= 50 then
    raise exception 'Daily score limit reached. Try again tomorrow.' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists scores_before_insert on public.scores;
create trigger scores_before_insert
  before insert on public.scores
  for each row execute function public.scores_before_insert();

-- ---------------------------------------------------------------- leaderboards

-- Top 50 of all time, one row per player (names match ignoring capitals).
-- security_invoker makes the view respect the table's access rules.
create or replace view public.leaderboard_all_time
with (security_invoker = true) as
  select nickname, score, lines, created_at
    from (
      select distinct on (lower(nickname)) nickname, score, lines, created_at
        from public.scores
       order by lower(nickname), score desc, created_at asc
    ) as best_per_player
   order by score desc, created_at asc
   limit 50;

-- Top 50 this week (weeks start on Monday, UTC), one row per player.
create or replace view public.leaderboard_weekly
with (security_invoker = true) as
  select nickname, score, lines, created_at
    from (
      select distinct on (lower(nickname)) nickname, score, lines, created_at
        from public.scores
       where created_at >= date_trunc('week', now())
       order by lower(nickname), score desc, created_at asc
    ) as best_per_player
   order by score desc, created_at asc
   limit 50;

grant select on public.leaderboard_all_time, public.leaderboard_weekly to anon, authenticated;

-- Where a score would place: 1 = top. Counts other players (not rows) with a higher score.
-- Pass p_nickname so the player's own older scores don't count against them.
drop function if exists public.score_rank(integer, boolean);
create or replace function public.score_rank(
  p_score integer,
  p_weekly boolean default false,
  p_nickname text default null
)
returns integer
language sql
stable
security invoker
set search_path = public
as $$
  select count(distinct lower(nickname))::integer + 1
    from public.scores
   where score > p_score
     and (not p_weekly or created_at >= date_trunc('week', now()))
     and (p_nickname is null or lower(nickname) <> lower(btrim(p_nickname)));
$$;

grant execute on function public.score_rank(integer, boolean, text) to anon, authenticated;
