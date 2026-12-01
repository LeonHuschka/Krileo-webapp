-- "So machst du's anders als im Vorbild": the few points a team member changes
-- compared to the inspo video, instead of a full script to learn.
alter table public.content_ideas add column if not exists twists text[] not null default '{}';
alter table public.content_items add column if not exists twists text[] not null default '{}';
