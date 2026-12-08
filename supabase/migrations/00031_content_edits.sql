-- Claude's automatic cuts. Every version of a video's cut is one row:
-- version 1 starts by itself once all raw takes are up, every further
-- version comes from the reviewer's edit notes. A worker on Leon's Mac
-- (worker/auto-edit) picks up rows in 'wartet', cuts and uploads the
-- result to the video's Drive folder. Approving a version makes it the
-- video's final cut (content_items.cut_file_id, status 'freigabe').
create table if not exists public.content_edits (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.content_items(id) on delete cascade,
  version int not null,
  status text not null default 'wartet' check (status in ('wartet', 'laeuft', 'fertig', 'fehler')),
  -- what the reviewer asked to change (null for the first cut)
  notes text,
  requested_by text,
  drive_file_id text,
  name text,
  size bigint,
  -- one or two lines from Claude: what it did / changed
  summary text,
  error text,
  started_at timestamptz,
  finished_at timestamptz,
  approved_at timestamptz,
  approved_by text,
  created_at timestamptz not null default now(),
  unique (item_id, version)
);

create index if not exists content_edits_status_idx on public.content_edits (status, created_at);
create index if not exists content_edits_file_idx on public.content_edits (drive_file_id);

alter table public.content_edits enable row level security;
