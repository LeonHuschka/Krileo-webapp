-- The shoot job for the team member is one short request (1–2 sentences,
-- du-form): what she films, with what, and what she does at the very start.
-- Making it interesting is the editor's job (cutter_notes).
alter table public.content_ideas add column if not exists request text;
