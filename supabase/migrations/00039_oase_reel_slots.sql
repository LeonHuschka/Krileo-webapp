begin;
alter table public.content_clients add column if not exists second_reel_time text;
update public.content_clients set second_reel_time = story_time
where id = 'd8e1b108-908e-4079-9a5d-e92282859fde' and second_reel_time is null;
commit;
