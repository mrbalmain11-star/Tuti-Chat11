begin;
alter table public.room_theater_videos
  add column playing boolean not null default false,
  add column position_seconds double precision not null default 0
    check (position_seconds between 0 and 31536000),
  add column changed_at timestamptz not null default clock_timestamp();

create function public.stamp_room_theater_video() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.changed_at := clock_timestamp();
  return new;
end;
$$;

revoke all on function public.stamp_room_theater_video() from public, anon, authenticated;
create trigger stamp_room_theater_video before insert or update on public.room_theater_videos
  for each row execute function public.stamp_room_theater_video();
commit;
