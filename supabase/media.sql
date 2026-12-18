
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('ecclesia-photos','ecclesia-photos',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
grant execute on function ecclesia_private.verified_user() to authenticated;
create policy "Ecclesia contributors upload images" on storage.objects for insert to authenticated
with check (bucket_id='ecclesia-photos' and (select ecclesia_private.verified_user()) and (storage.foldername(name))[1]=(select auth.uid())::text and name~'^[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp)$');
create policy "Ecclesia approved images public" on storage.objects for select to anon, authenticated
using (bucket_id='ecclesia-photos' and exists(select 1 from public.ecclesia_records r where not r.archived and r.details->'media' @> jsonb_build_array(jsonb_build_object('path',name))));
create policy "Ecclesia personal and editor image read" on storage.objects for select to authenticated
using(bucket_id='ecclesia-photos' and ((storage.foldername(name))[1]=(select auth.uid())::text or (select ecclesia_private.is_admin())));
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
create or replace function ecclesia_private.validate_payload(p jsonb) returns void
language plpgsql set search_path='' as $$
declare d jsonb:=p->'details'; s jsonb; c jsonb; y numeric;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>65536 then raise exception 'Invalid record size'; end if;
 if coalesce(p->>'kind','') not in ('event','person','schism') or length(btrim(coalesce(p->>'title',''))) not between 1 and 250
 or length(btrim(coalesce(p->>'date_label',''))) not between 1 and 100
 or length(coalesce(p->>'description',''))>20000
 or coalesce(p->>'evidence','') not in ('verified','disputed','traditional','unverified')
 or jsonb_typeof(p->'sort_year') is distinct from 'number' or (p->>'sort_year')::numeric<>floor((p->>'sort_year')::numeric)
 or (p->>'sort_year')::integer not between -10000 and 10000
 or jsonb_typeof(d) is distinct from 'object' or jsonb_typeof(p->'sources') is distinct from 'array' then raise exception 'Invalid record fields'; end if;
 if jsonb_typeof(d->'year') is distinct from 'number' then raise exception 'Invalid date'; end if;
 y:=(d->>'year')::numeric;
 if floor(y)<>(p->>'sort_year')::integer or coalesce(d->>'branch','')!~'^(root|[0-9a-f-]{36}:[1-8])$'
 or coalesce(d->>'layer','') not in ('church','world') or jsonb_typeof(d->'major') is distinct from 'boolean' then raise exception 'Invalid date, branch or layer'; end if;
 if p->>'kind'<>'event' and d->>'layer'='world' then raise exception 'Profiles and divisions belong to church history'; end if;
 if jsonb_array_length(p->'sources')>20 then raise exception 'Too many sources'; end if;
 for s in select value from jsonb_array_elements(p->'sources') loop
  if jsonb_typeof(s)<>'string' or length(s#>>'{}')>1000 or (s#>>'{}')!~'^https://[^[:space:]]+$' then raise exception 'Use HTTPS source links'; end if;
 end loop;
 if p->>'kind'='schism' then
   if jsonb_typeof(d->'children') is distinct from 'array' then raise exception 'Enter resulting branches'; end if;
   if jsonb_array_length(d->'children') not between 2 and 8 then raise exception 'A division needs 2–8 branches'; end if;
   for c in select value from jsonb_array_elements(d->'children') loop
     if jsonb_typeof(c)<>'string' or length(btrim(c#>>'{}')) not between 1 and 160 then raise exception 'Invalid branch name'; end if;
   end loop;
   if (select count(distinct lower(btrim(value#>>'{}'))) from jsonb_array_elements(d->'children'))<>jsonb_array_length(d->'children') then raise exception 'Branch names must be distinct'; end if;
 end if;
 if jsonb_typeof(coalesce(d->'media','[]'::jsonb))<>'array' or jsonb_array_length(coalesce(d->'media','[]'::jsonb))>10 then raise exception 'Invalid media'; end if;
 for c in select value from jsonb_array_elements(coalesce(d->'media','[]'::jsonb)) loop
  if length(btrim(coalesce(c->>'credit',''))) not between 1 and 500 then raise exception 'Photographs need credit and license'; end if;
  if c ? 'path' then
    if coalesce(c->>'path','')!~'^[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp)$' or not exists(select 1 from storage.objects o where o.bucket_id='ecclesia-photos' and o.name=c->>'path') then raise exception 'Uploaded photograph not found'; end if;
  elsif coalesce(c->>'url','')!~'^https://upload[.]wikimedia[.]org/' or coalesce(c->>'page','')!~'^https://commons[.]wikimedia[.]org/' then raise exception 'Commons file and source URL required'; end if;
 end loop;
 if jsonb_typeof(coalesce(d->'life','[]'::jsonb))<>'array' or jsonb_array_length(coalesce(d->'life','[]'::jsonb))>100 then raise exception 'Invalid life events'; end if;
 for c in select value from jsonb_array_elements(coalesce(d->'life','[]'::jsonb)) loop
  if length(btrim(coalesce(c->>'date',''))) not between 1 and 100 or length(btrim(coalesce(c->>'title',''))) not between 1 and 250 then raise exception 'Life event needs date and title'; end if;
 end loop;
 if jsonb_typeof(coalesce(d->'associations','[]'::jsonb))<>'array' or jsonb_array_length(coalesce(d->'associations','[]'::jsonb))>30 then raise exception 'Invalid associations'; end if;
 if jsonb_array_length(coalesce(d->'associations','[]'::jsonb))>0 and d->>'layer'<>'world' then raise exception 'Only public world events can be associated'; end if;
 if p->>'evidence'='verified' and jsonb_array_length(p->'sources')=0 then raise exception 'Verified entries require a source'; end if;
end; $$;
