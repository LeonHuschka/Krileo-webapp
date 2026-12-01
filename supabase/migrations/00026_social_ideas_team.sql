-- Social Media: own logins for the team, AI idea cards, shot plans,
-- uploads per shot and the brand kit ("Oase-Klammer").

-- A team member can log in; her auth user is linked here.
alter table public.content_members
  add column if not exists user_id uuid unique references auth.users(id) on delete set null,
  add column if not exists email text;

-- Recognition rules every reel follows, whatever the niche.
alter table public.content_clients
  add column if not exists brand jsonb not null default '{}';

-- One video idea, written by Claude (or by hand), reviewed and approved
-- by the agency, then turned into a shoot job (content_items).
create table if not exists public.content_ideas (
  id uuid primary key default uuid_generate_v4(),
  client_id uuid not null references public.content_clients(id) on delete cascade,
  niche_id uuid references public.content_niches(id) on delete set null,
  member_id uuid references public.content_members(id) on delete set null,
  status text not null default 'neu' check (status in ('neu', 'freigegeben', 'verworfen')),
  source text not null default 'ai' check (source in ('ai', 'manual')),
  title text not null,
  format text,
  why_now text,
  hooks text[] not null default '{}',
  hook text,
  tension text,
  reward text,
  bridge text,
  -- [{ who: member|cutter|archiv, what, say, text, seconds }]
  shots jsonb not null default '[]',
  props text[] not null default '{}',
  cutter_notes text[] not null default '{}',
  caption text,
  legal text,
  inspo_url text,
  inspo_platform text,
  inspo_account text,
  inspo_views int,
  inspo_why text,
  item_id uuid references public.content_items(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_ideas_client_status_idx on public.content_ideas (client_id, status, created_at desc);
alter table public.content_ideas enable row level security;

drop trigger if exists content_ideas_updated_at on public.content_ideas;
create trigger content_ideas_updated_at
  before update on public.content_ideas
  for each row execute procedure public.set_updated_at();

-- The shoot job keeps the structured shots of its idea.
alter table public.content_items
  add column if not exists shot_plan jsonb,
  add column if not exists idea_id uuid references public.content_ideas(id) on delete set null;

-- Raw takes are filed under the shot they belong to.
alter table public.content_uploads
  add column if not exists shot_index int;
