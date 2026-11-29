-- Gridlock Garden: show each nickname once on the leaderboards (its best score).
-- Every score is still saved; only the Top 50 lists and the rank lookup change.
-- Run once in Supabase: SQL Editor -> New query -> paste this file -> Run.
-- (Already included in schema.sql for fresh projects.)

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
