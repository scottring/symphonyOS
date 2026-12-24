-- Ephemeral mailbox. No client permissions, no household records in worker credentials.
create schema if not exists private;
create table private.packing_turns (
  id uuid primary key default gen_random_uuid(), payload jsonb, result jsonb,
  expires timestamptz not null default now()+interval '55 seconds', claimed boolean default false
);
alter table private.packing_turns enable row level security;
create function public.packing_exchange(op text, turn_id uuid default null, body jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
 delete from private.packing_turns where expires < now();
 if op='post' then
   insert into private.packing_turns(payload) values(body) returning to_jsonb(id) into item;
 elsif op='take' then
   update private.packing_turns set claimed=true where id=(select id from private.packing_turns where not claimed order by expires for update skip locked limit 1)
   returning jsonb_build_object('id',id,'payload',payload) into item;
 elsif op='active' then
   select to_jsonb(claimed) into item from private.packing_turns where id=turn_id;
 elsif op='answer' then
   update private.packing_turns set result=body,payload=null where id=turn_id and claimed and result is null;
 elsif op='read' then
   delete from private.packing_turns where id=turn_id and result is not null returning result into item;
 elsif op='cancel' then
   delete from private.packing_turns where id=turn_id;
 end if;
 return item;
end $$;
revoke all on function public.packing_exchange(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.packing_exchange(text,uuid,jsonb) to service_role;
