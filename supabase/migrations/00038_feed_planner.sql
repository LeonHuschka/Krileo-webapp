begin;
alter table public.content_clients add column if not exists use_queued_ideas boolean not null default false;
update public.content_clients set use_queued_ideas=true where id='d8e1b108-908e-4079-9a5d-e92282859fde';
alter table public.content_items add column if not exists share_to_feed boolean not null default true,
 add column if not exists trial_reel boolean not null default false,
 add column if not exists slot_selected boolean not null default false;
create table if not exists public.content_feed_posts (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.content_clients(id) on delete cascade,
 paths text[] not null check(cardinality(paths) between 1 and 10),
 caption text not null default '',
 publish_at timestamptz not null,
 status text not null check(status in ('freigabe','eingeplant','veroeffentlicht','fehler','archiv')),
 state text check(state in ('creating','processing','publishing')),
 claimed_at timestamptz, container_id text, media_id text, permalink text,
 error text, published_at timestamptz, approved_at timestamptz,
 revision uuid not null default gen_random_uuid()
);
alter table public.content_feed_posts enable row level security;
revoke all on public.content_feed_posts from anon, authenticated;
grant all on public.content_feed_posts to service_role;
create index if not exists feed_due on public.content_feed_posts(publish_at) where status='eingeplant';
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('social-feed','social-feed',false,52428800,array['image/jpeg','video/mp4','video/quicktime']) on conflict do nothing;
commit;
