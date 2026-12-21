-- Keep the file, request and version together. Only 'fertig' can be approved.
alter table public.content_edits
  drop constraint if exists content_edits_status_check,
  add constraint content_edits_status_check
    check (status in ('wartet', 'laeuft', 'fertig', 'fehler', 'archiviert'));
