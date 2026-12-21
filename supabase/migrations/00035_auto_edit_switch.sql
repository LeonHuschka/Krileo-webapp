alter table public.content_clients add column if not exists auto_edit_enabled boolean not null default true;

-- Protect uploads from older app versions and background jobs during a pause.
create or replace function public.respect_auto_edit_switch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.content_items i join public.content_clients c on c.id=i.client_id
    where i.id=new.item_id and not c.auto_edit_enabled
  ) then
    return null;
  end if;
  return new;
end $$;

create or replace trigger respect_auto_edit_switch before insert on public.content_edits
for each row when (new.status = 'wartet') execute function public.respect_auto_edit_switch();
