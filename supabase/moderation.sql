-- ================================================================
-- 잔별 — 신고 · 보관 · 복구 + 보안 보강 (2026-12)
-- ----------------------------------------------------------------
-- Supabase → SQL Editor 에 이 파일 전체를 붙여넣고 실행하세요. 여러 번 실행해도 안전합니다.
-- schema.sql · security-hardening.sql · metrics.sql 을 먼저 실행한 상태를 전제로 합니다.
--
-- 바꾸는 것
--   1. 신고로 가려지는 기준
--        · 서로 다른 '믿을 만한 계정' 5명 (3명 → 5명)
--        · 믿을 만한 계정 = 카카오·구글로 지킨 계정, 또는 만든 지 하루가 지난 계정
--          시크릿 창·새 브라우저에서 방금 생긴 계정의 신고는 **접수는 하되 세지 않습니다.**
--        · 가려진 별·별빛은 30일 동안 보관했다가 지웁니다.
--        · 관리자는 /admin 에서 가려진 목록을 보고 복구하거나 바로 지울 수 있습니다.
--   2. 서버 전용 함수를 방문자가 부르지 못하게
--   3. 별 id 모양 검사 (영문·숫자·-·_ 만)
--   4. 프로필 — 누구나 전체 사용자 목록을 훑지 못하게
-- ================================================================


-- ════════════════════════════════════════════════════════════════
-- 1. 신고 · 보관 · 복구
-- ════════════════════════════════════════════════════════════════

-- 기준값 — 한 곳에서 바꿉니다
create or replace function public.moderation_rules() returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'reporters_to_hide', 5,      -- 서로 다른 믿을 만한 계정 몇 명이 신고하면 가릴까
    'trusted_after_hours', 24,   -- 익명 계정은 만든 지 몇 시간이 지나야 신고가 셈에 들어갈까
    'keep_days', 30              -- 가려진 뒤 며칠 동안 보관할까
  )
$$;

-- 가려진 시각 — 30일 보관의 기준
alter table public.stars   add column if not exists hidden_at timestamptz;
alter table public.replies add column if not exists hidden_at timestamptz;
-- 신고가 셈에 들어갔는가 — 관리자 목록에서 '세지 않은 신고'를 구분해 보여줍니다
alter table public.reports add column if not exists counted boolean not null default false;

-- 이미 신고로 가려져 있던 것은 오늘부터 30일을 셉니다
update public.stars set hidden_at = now()
where is_hidden and hidden_at is null and hidden_reason like '신고 누적%';
update public.replies set hidden_at = now()
where is_hidden and hidden_at is null;


-- ── 1-1. 이 신고를 셀까 ──────────────────────────────────────────
-- 시크릿 창인지는 서버가 알 수 없습니다(브라우저가 일부러 숨깁니다).
-- 대신 시크릿 창·새 브라우저는 **언제나 방금 만들어진 익명 계정**이라는 점을 씁니다.
create or replace function public.is_trusted_reporter(p_user uuid) returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from auth.users u
    where u.id = p_user
      and (
        coalesce(u.is_anonymous, false) = false     -- 카카오·구글로 지킨 계정
        or u.created_at < now() - make_interval(hours => (public.moderation_rules() ->> 'trusted_after_hours')::int)
      )
  )
$$;
revoke all on function public.is_trusted_reporter(uuid) from public, anon, authenticated;

create or replace function public.reports_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.counted := public.is_trusted_reporter(new.reporter_id);
  return new;
end $$;
drop trigger if exists reports_mark_counted on reports;
create trigger reports_mark_counted before insert on reports
for each row execute function public.reports_before_insert();


-- ── 1-2. 자동으로 가리기 — 믿을 만한 계정 5명 ─────────────────────
create or replace function public.auto_hide_on_reports() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n    int;
  need int := (public.moderation_rules() ->> 'reporters_to_hide')::int;
begin
  perform set_config('janbyeol.internal', 'on', true);
  if new.star_id is not null then
    select count(distinct reporter_id) into n
    from reports where star_id = new.star_id and resolved_at is null and counted;
    if n >= need then
      update stars
      set is_hidden = true, hidden_reason = '신고 누적 — 검토 대기', hidden_at = coalesce(hidden_at, now())
      where id = new.star_id and not is_hidden;
    end if;
  end if;
  if new.reply_id is not null then
    select count(distinct reporter_id) into n
    from reports where reply_id = new.reply_id and resolved_at is null and counted;
    if n >= need then
      update replies set is_hidden = true, hidden_at = coalesce(hidden_at, now())
      where id = new.reply_id and not is_hidden;
    end if;
  end if;
  return null;
end $$;
-- (트리거 reports_auto_hide 는 schema.sql 에서 이미 이 함수를 부르고 있습니다)


-- ── 1-3. 30일이 지난 것 지우기 ───────────────────────────────────
create or replace function public.purge_reported() returns int
language plpgsql security definer set search_path = public as $$
declare
  keep  interval := make_interval(days => (public.moderation_rules() ->> 'keep_days')::int);
  n1 int; n2 int;
begin
  perform set_config('janbyeol.internal', 'on', true);
  delete from stars
  where is_hidden and hidden_reason like '신고 누적%' and hidden_at < now() - keep;
  get diagnostics n1 = row_count;
  delete from replies
  where is_hidden and hidden_at < now() - keep;
  get diagnostics n2 = row_count;
  return n1 + n2;
end $$;
revoke all on function public.purge_reported() from public, anon, authenticated;

-- 매일 한국 시간 새벽 3시 17분(= UTC 18:17)에 지웁니다. (pg_cron — Supabase 에 기본으로 들어 있는 예약 기능)
-- pg_cron 을 켤 수 없는 프로젝트라면 건너뛰고, 관리자가 /admin 을 열 때마다 대신 지웁니다(아래 1-4).
do $$
begin
  begin
    create extension if not exists pg_cron with schema pg_catalog;
  exception when others then
    raise notice 'pg_cron 을 켤 수 없어 예약은 건너뜁니다 (관리자 페이지를 열 때 정리됩니다): %', sqlerrm;
    return;
  end;
  begin
    perform cron.unschedule('janbyeol-purge-reported');
  exception when others then null;
  end;
  perform cron.schedule('janbyeol-purge-reported', '17 18 * * *', 'select public.purge_reported()');
end $$;


-- ── 1-4. 관리자 — 가려진 목록 · 복구 · 바로 지우기 ─────────────────
create or replace function public.admin_hidden_items() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  keep int := (public.moderation_rules() ->> 'keep_days')::int;
begin
  if not exists (select 1 from admins where user_id = auth.uid()) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  perform public.purge_reported(); -- 예약이 없어도 기한이 지난 건 여기서 정리됩니다

  return jsonb_build_object(
    'rules', public.moderation_rules(),
    'items', coalesce((
      select jsonb_agg(x order by x ->> 'hidden_at' desc)
      from (
        select jsonb_build_object(
          'type', 'star',
          'id', s.id,
          'text', s.text,
          'author_name', s.author_name,
          'photo_url', s.photo_url,
          'created_at', s.created_at,
          'hidden_at', s.hidden_at,
          'delete_at', s.hidden_at + make_interval(days => keep),
          'reports', coalesce((
            select jsonb_agg(jsonb_build_object('reason', r.reason, 'at', r.created_at, 'counted', r.counted)
                             order by r.created_at)
            from reports r where r.star_id = s.id and r.resolved_at is null), '[]'::jsonb)
        ) as x
        from stars s
        where s.is_hidden and s.hidden_reason like '신고 누적%'
        union all
        select jsonb_build_object(
          'type', 'reply',
          'id', p.id,
          'text', p.text,
          'author_name', coalesce((select name from profiles where id = p.author_id), '어떤 사람'),
          'star_id', p.star_id,
          'created_at', p.created_at,
          'hidden_at', p.hidden_at,
          'delete_at', p.hidden_at + make_interval(days => keep),
          'reports', coalesce((
            select jsonb_agg(jsonb_build_object('reason', r.reason, 'at', r.created_at, 'counted', r.counted)
                             order by r.created_at)
            from reports r where r.reply_id = p.id and r.resolved_at is null), '[]'::jsonb)
        )
        from replies p
        where p.is_hidden
      ) t
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_hidden_items() from public, anon;
grant execute on function public.admin_hidden_items() to authenticated;

-- 복구 — 다시 하늘에 띄우고, 그때까지의 신고는 '처리됨'으로 닫습니다.
-- (같은 신고가 다시 셈에 들어가 곧바로 또 가려지지 않게)
create or replace function public.admin_restore_item(p_type text, p_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from admins where user_id = auth.uid()) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  perform set_config('janbyeol.internal', 'on', true);
  if p_type = 'star' then
    update stars set is_hidden = false, hidden_reason = null, hidden_at = null where id = p_id;
    update reports set resolved_at = now() where star_id = p_id and resolved_at is null;
  elsif p_type = 'reply' then
    update replies set is_hidden = false, hidden_at = null where id = p_id::uuid;
    update reports set resolved_at = now() where reply_id = p_id::uuid and resolved_at is null;
  else
    return false;
  end if;
  return found;
end $$;
revoke all on function public.admin_restore_item(text, text) from public, anon;
grant execute on function public.admin_restore_item(text, text) to authenticated;

-- 바로 지우기 — 30일을 기다리지 않고
create or replace function public.admin_delete_item(p_type text, p_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from admins where user_id = auth.uid()) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  perform set_config('janbyeol.internal', 'on', true);
  if p_type = 'star' then
    delete from stars where id = p_id and is_hidden;
  elsif p_type = 'reply' then
    delete from replies where id = p_id::uuid and is_hidden;
  else
    return false;
  end if;
  return found;
end $$;
revoke all on function public.admin_delete_item(text, text) from public, anon;
grant execute on function public.admin_delete_item(text, text) to authenticated;


-- ════════════════════════════════════════════════════════════════
-- 2. 서버 전용 함수 — 방문자 실행 권한 거두기
-- ----------------------------------------------------------------
-- Supabase 는 새로 만든 함수에 anon · authenticated 실행 권한을 **따로** 붙여 줍니다.
-- 그래서 'revoke ... from public' 만으로는 막히지 않았습니다. 이름을 짚어서 거둡니다.
-- (embed-star 는 관리자 키로 부르므로 영향이 없습니다. 함수가 없으면 건너뜁니다)
-- ════════════════════════════════════════════════════════════════
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.meaning_for(text, text, float8, float8, float8, float8)',
    'public.emotion_for(text, float8, float8)',
    'public.emotion_for(text)',
    'public.lang_shadow(text)',
    'public.rebuild_lang_centroids()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke all on function %s from public, anon, authenticated', f);
    end if;
  end loop;
end $$;


-- ════════════════════════════════════════════════════════════════
-- 3. 별 id 모양 — 영문 · 숫자 · '-' · '_' 만, 64자까지
-- ----------------------------------------------------------------
-- 별 id 는 화면이 정해서 보냅니다. 공유 썸네일 함수가 이 id 로 저장소 경로를 만들기 때문에
-- '../' 같은 글자가 섞이면 안 됩니다. 지금 있는 별은 검사하지 않고(not valid) 새 별부터.
-- ════════════════════════════════════════════════════════════════
alter table public.stars drop constraint if exists stars_id_shape;
alter table public.stars add constraint stars_id_shape
  check (id ~ '^[A-Za-z0-9_-]{1,64}$') not valid;


-- ════════════════════════════════════════════════════════════════
-- 4. 프로필 — 전체 사용자 목록을 훑지 못하게
-- ----------------------------------------------------------------
-- 전에는 누구나 모든 사용자의 id · 이름 · 가입 시각 · 탈퇴 시각을 읽을 수 있었습니다.
-- 이제 화면에 필요한 것만:
--   · 칸: id, name 두 개만 (가입·탈퇴 시각은 관리자 리포트와 Supabase 대시보드에서만)
--   · 행: 나 자신, 그리고 하늘에 글(별·별빛)이 떠 있는 사람만 — 그 이름은 어차피 하늘에 보이니까요
-- 관리자 리포트의 사용자 수는 관리자 함수가 따로 세므로 그대로입니다.
-- ════════════════════════════════════════════════════════════════
revoke select on public.profiles from anon, authenticated;
grant select (id, name) on public.profiles to anon, authenticated;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (
  id = auth.uid()
  or exists (select 1 from public.stars s where s.author_id = profiles.id and not s.is_hidden)
  or exists (select 1 from public.replies r where r.author_id = profiles.id and not r.is_hidden)
);


-- ── 확인용 ──────────────────────────────────────────────────────
select '신고 기준' as 확인, public.moderation_rules()::text as 결과
union all
select 'profiles 에서 방문자가 읽을 수 있는 칸',
       string_agg(column_name, ', ' order by column_name)
from information_schema.column_privileges
where table_schema = 'public' and table_name = 'profiles' and grantee = 'anon' and privilege_type = 'SELECT';
