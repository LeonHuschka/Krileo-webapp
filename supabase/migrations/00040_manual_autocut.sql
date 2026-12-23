-- Explicit, versioned review requests are independent of automatic intake.
begin;
alter table public.content_edits add column if not exists manual_request boolean not null default false;
create or replace function public.respect_auto_edit_switch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.manual_request and exists (
    select 1 from public.content_items i join public.content_clients c on c.id=i.client_id
    where i.id=new.item_id and not c.auto_edit_enabled
  ) then
    return null;
  end if;
  return new;
end $$;
notify pgrst, 'reload schema';
commit;
