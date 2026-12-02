-- Unused: Leon decided a stitch is filmed by one member (2026-12-02).
-- The columns stay in the database but nothing reads or writes them.
-- A video can be filmed by two team members together (a "stitch" across
-- two niches): member_id is the first, co_member_ids the others.
alter table public.content_ideas add column if not exists co_member_ids uuid[] not null default '{}';
alter table public.content_items add column if not exists co_member_ids uuid[] not null default '{}';
