-- Only the service role can read group configuration and upload links.
create table if not exists public.final_edit_groups (
  client_id uuid primary key references public.content_clients(id) on delete cascade,
  chat_id bigint unique not null check (chat_id < 0),
  bot_username text not null unique,
  bot_token text,
  check (not active or bot_token is not null),
  active boolean not null default false,
  unique(client_id,chat_id)
);
create table if not exists public.final_edit_messages (
  item_id uuid primary key references public.content_items(id) on delete cascade,
  client_id uuid not null,
  chat_id bigint not null,
  upload_key uuid unique not null default gen_random_uuid(),
  message_id bigint,
  done boolean not null default false,
  claimed_at timestamptz,
  foreign key (client_id,chat_id) references public.final_edit_groups(client_id,chat_id) on delete cascade
);
alter table public.final_edit_groups enable row level security;
alter table public.final_edit_messages enable row level security;
revoke all on public.final_edit_groups, public.final_edit_messages from anon, authenticated;

-- One transaction including a second check after the upload, so a stale link cannot overwrite a cut.
create or replace function public.finish_final_edit(p_key uuid,p_item uuid,p_file text,p_name text,p_mime text,p_size bigint,p_folder text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.content_items i set cut_file_id=p_file,cut_file_name=p_name,cut_mime=p_mime,
    cut_size=p_size,cut_at=now(),status='freigabe',legal_checked=false,note_va=null
  from public.final_edit_messages m join public.final_edit_groups g on g.client_id=m.client_id and g.chat_id=m.chat_id
  where m.upload_key=p_key and m.item_id=p_item and i.id=m.item_id and i.client_id=m.client_id
    and g.active and not m.done and i.status='gedreht' and i.cut_file_id is null and i.drive_folder_id=p_folder
    and p_size>0 and p_mime like 'video/%' and p_name like 'SCHNITT_%'
    and not exists(select 1 from public.content_uploads u where u.drive_file_id=p_file);
  if not found then return false; end if;
  insert into public.content_uploads(item_id,kind,drive_file_id,name,size,mime,uploaded_by)
    values(p_item,'cut',p_file,p_name,p_size,p_mime,'Telegram');
  return true;
end $$;
revoke all on function public.finish_final_edit(uuid,uuid,text,text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.finish_final_edit(uuid,uuid,text,text,text,bigint,text) to service_role;
