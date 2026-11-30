-- Social Media workspace: niches. One per offer of a client (Head Spa,
-- Zahnaufhellung, …), each with one or two viral anchor reels that show the
-- direction, the baseline shot and the frames we build around it.

create table if not exists public.content_niches (
  id uuid primary key default uuid_generate_v4(),
  client_id uuid not null references public.content_clients(id) on delete cascade,
  slug text not null,
  name text not null,
  -- matches content_members.area; null = whole house
  area text,
  who text,
  offer text,
  baseline text,
  -- [{ url, account, views, likes, comments, shares, shows, why }]
  anchors jsonb not null default '[]',
  -- [{ title, text }]
  frames jsonb not null default '[]',
  note text,
  legal text,
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (client_id, slug)
);
create index if not exists content_niches_client_idx on public.content_niches (client_id, position);

alter table public.content_niches enable row level security;
