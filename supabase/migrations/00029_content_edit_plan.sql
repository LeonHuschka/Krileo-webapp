-- The editor's plan for a reel, in English (the editors don't speak German):
-- { story, beats: [{ at, clip, text (German on-screen), text_en }], music, ending, length, notes[] }
alter table public.content_ideas add column if not exists edit_plan jsonb;
alter table public.content_items add column if not exists edit_plan jsonb;
