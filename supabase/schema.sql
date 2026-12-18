-- ECCLESIA production migration; requires initial ecclesia_records and ecclesia_submissions tables.
create schema if not exists ecclesia_private;
revoke all on schema ecclesia_private from public, anon, authenticated;
grant usage on schema ecclesia_private to authenticated;
create table ecclesia_private.administrator_emails(email text primary key check (email=lower(email)));
alter table ecclesia_private.administrator_emails enable row level security;
revoke all on ecclesia_private.administrator_emails from public, anon, authenticated;
create table ecclesia_private.audit (
  id bigint generated always as identity primary key,
  actor uuid not null, action text not null, record_id uuid,
  previous jsonb, current_value jsonb, created_at timestamptz not null default now()
);
alter table ecclesia_private.audit enable row level security;
revoke all on ecclesia_private.audit from public, anon, authenticated;
alter table public.ecclesia_submissions add column reviewed_at timestamptz,
  add column reviewer_id uuid, add column review_note text,
  add column published_id uuid references public.ecclesia_records(id);
create index ecclesia_submission_author_idx on public.ecclesia_submissions(author_id, created_at desc);
create index ecclesia_submission_pending_idx on public.ecclesia_submissions(status, created_at);
create index ecclesia_submission_target_idx on public.ecclesia_submissions(target_id);
create index ecclesia_submission_published_idx on public.ecclesia_submissions(published_id);
create index ecclesia_records_date_idx on public.ecclesia_records(sort_year) where not archived;
revoke insert, update, delete on public.ecclesia_submissions from anon, authenticated;
revoke insert(target_id,payload) on public.ecclesia_submissions from authenticated;
-- Verify the current identity server-side, not editable user metadata. Also reject revoked sessions.
create function ecclesia_private.verified_user() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
 and coalesce(auth.jwt()->>'is_anonymous','false')='false'
 and exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null)
 and exists(select 1 from auth.sessions s where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id');
$$;
create function ecclesia_private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select ecclesia_private.verified_user() and exists
 (select 1 from auth.users u join ecclesia_private.administrator_emails a on a.email=lower(u.email) where u.id=auth.uid());
$$;
revoke all on function ecclesia_private.verified_user() from public, anon, authenticated;
revoke all on function ecclesia_private.is_admin() from public, anon, authenticated;
grant execute on function ecclesia_private.is_admin() to authenticated;
create policy admin_records_read on public.ecclesia_records for select to authenticated using ((select ecclesia_private.is_admin()));
create policy admin_submissions_read on public.ecclesia_submissions for select to authenticated using ((select ecclesia_private.is_admin()));
create function public.ecclesia_is_admin() returns boolean
language sql stable security invoker set search_path='' as $$select ecclesia_private.is_admin();$$;
revoke all on function public.ecclesia_is_admin() from public, anon, authenticated;
grant execute on function public.ecclesia_is_admin() to authenticated;

-- Validate all fields on the server. User-authored strings are rendered as text.
create function ecclesia_private.validate_payload(p jsonb) returns void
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
  if coalesce(c->>'url','')!~'^https://upload[.]wikimedia[.]org/' or coalesce(c->>'page','')!~'^https://commons[.]wikimedia[.]org/' or length(btrim(coalesce(c->>'credit',''))) not between 1 and 500 then raise exception 'Photographs need a Commons file, credit and license'; end if;
 end loop;
 if jsonb_typeof(coalesce(d->'life','[]'::jsonb))<>'array' or jsonb_array_length(coalesce(d->'life','[]'::jsonb))>100 then raise exception 'Invalid life events'; end if;
 for c in select value from jsonb_array_elements(coalesce(d->'life','[]'::jsonb)) loop
  if length(btrim(coalesce(c->>'date',''))) not between 1 and 100 or length(btrim(coalesce(c->>'title',''))) not between 1 and 250 then raise exception 'Life event needs date and title'; end if;
 end loop;
 if jsonb_typeof(coalesce(d->'associations','[]'::jsonb))<>'array' or jsonb_array_length(coalesce(d->'associations','[]'::jsonb))>30 then raise exception 'Invalid associations'; end if;
 if jsonb_array_length(coalesce(d->'associations','[]'::jsonb))>0 and d->>'layer'<>'world' then raise exception 'Only public world events can be associated'; end if;
 if p->>'evidence'='verified' and jsonb_array_length(p->'sources')=0 then raise exception 'Verified entries require a source'; end if;
end; $$;
-- Recompute valid branch intervals from published schisms; no extra continuation.
create function ecclesia_private.validate_topology() returns void
language plpgsql set search_path='' as $$
declare r record; a text; b record; parentid uuid; ix int; parentyear numeric; endyear numeric;
begin
 if exists(select 1 from public.ecclesia_records where not archived and kind='schism' group by details->>'branch' having count(*)>1) then raise exception 'A branch can divide only once'; end if;
 for r in select id,kind,details from public.ecclesia_records where not archived loop
  for a in select r.details->>'branch' where r.details->>'layer'='church' union select jsonb_array_elements_text(coalesce(r.details->'associations','[]'::jsonb)) loop
   if a<>'root' then
    if a!~'^[0-9a-f-]{36}:[1-8]$' then raise exception 'Invalid branch reference'; end if;
    parentid:=split_part(a,':',1)::uuid; ix:=split_part(a,':',2)::int;
    select (details->>'year')::numeric into parentyear from public.ecclesia_records where id=parentid and kind='schism' and not archived and jsonb_array_length(details->'children')>=ix;
    if not found or parentyear>(r.details->>'year')::numeric or (r.kind='schism' and parentyear>=(r.details->>'year')::numeric) then raise exception 'Branch does not exist on that date'; end if;
   end if;
   select (details->>'year')::numeric into endyear from public.ecclesia_records where kind='schism' and not archived and details->>'branch'=a and id<>r.id;
   if found and endyear<(r.details->>'year')::numeric then raise exception 'Record occurs after its branch divided. Choose an active descendant.'; end if;
  end loop;
 end loop;
end; $$;

create function ecclesia_private.submit(p jsonb, target uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare new_id uuid; current_rev integer;
begin
 if not ecclesia_private.verified_user() then raise exception 'Sign in with a confirmed email'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,0));
 if not ecclesia_private.is_admin() and (select count(*) from public.ecclesia_submissions where author_id=auth.uid() and created_at>now()-interval '1 hour')>=20 then raise exception 'Submission limit reached; try again later'; end if;
 perform ecclesia_private.validate_payload(p);
 if p->>'evidence'='verified' and not ecclesia_private.is_admin() then raise exception 'Only editors can mark records verified'; end if;
 if target is not null then
   select revision into current_rev from public.ecclesia_records where id=target and not archived;
   if not found or current_rev is distinct from (p->>'expected_revision')::integer then raise exception 'Record changed. Reload and retry.'; end if;
 end if;
 insert into public.ecclesia_submissions(author_id,target_id,payload) values(auth.uid(),target,p) returning id into new_id;
 return new_id;
end; $$;
create function ecclesia_private.publish(p jsonb, target uuid, new_id uuid default null) returns uuid
language plpgsql set search_path='' as $$
declare r public.ecclesia_records%rowtype; result uuid; new_row jsonb;
begin
 perform ecclesia_private.validate_payload(p);
 if target is not null then
   select * into r from public.ecclesia_records where id=target and not archived for update;
   if not found or r.revision is distinct from (p->>'expected_revision')::integer then raise exception 'Record changed; reload before approval'; end if;
   if r.kind<>p->>'kind' then raise exception 'Record type is immutable'; end if;
   if r.kind='schism' and (r.details->'branch' is distinct from p->'details'->'branch' or r.details->'year' is distinct from p->'details'->'year' or jsonb_array_length(r.details->'children')<>jsonb_array_length(p->'details'->'children')) then raise exception 'Published division geometry is immutable; archive an unused split before replacing it'; end if;
   update public.ecclesia_records set title=p->>'title',date_label=p->>'date_label',sort_year=(p->>'sort_year')::int,description=coalesce(p->>'description',''),evidence=p->>'evidence',sources=p->'sources',details=p->'details',revision=revision+1 where id=target returning id,to_jsonb(ecclesia_records.*) into result,new_row;
 else
   if exists(select 1 from public.ecclesia_records where not archived and lower(title)=lower(p->>'title') and sort_year=(p->>'sort_year')::int and kind=p->>'kind' and details->>'branch'=p->'details'->>'branch') then raise exception 'Possible duplicate entry; edit the existing record'; end if;
   insert into public.ecclesia_records(id,kind,title,date_label,sort_year,description,evidence,sources,details) values(coalesce(new_id,gen_random_uuid()),p->>'kind',p->>'title',p->>'date_label',(p->>'sort_year')::int,coalesce(p->>'description',''),p->>'evidence',p->'sources',p->'details') returning id,to_jsonb(ecclesia_records.*) into result,new_row;
 end if;
 insert into ecclesia_private.audit(actor,action,record_id,previous,current_value) values(auth.uid(),case when target is null then 'publish' else 'edit' end,result,case when target is null then null else to_jsonb(r) end,new_row);
 return result;
end; $$;
create function ecclesia_private.review(submission uuid, decision text, note text default '', replacement jsonb default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare s public.ecclesia_submissions%rowtype; result uuid;
begin
 if not ecclesia_private.is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 if decision not in ('approved','rejected','returned') or length(coalesce(note,''))>2000 then raise exception 'Invalid review'; end if;
 perform pg_catalog.pg_advisory_xact_lock(842019);
 select * into s from public.ecclesia_submissions where id=submission for update;
 if not found or s.status<>'pending' then raise exception 'Submission is no longer pending'; end if;
 if decision='approved' then
   result:=ecclesia_private.publish(coalesce(replacement,s.payload),s.target_id);
   perform ecclesia_private.validate_topology();
 end if;
 update public.ecclesia_submissions set status=decision,reviewed_at=now(),reviewer_id=auth.uid(),review_note=note,published_id=result where id=submission;
 return result;
end; $$;
create function ecclesia_private.archive_record(record_id uuid, archive boolean, reason text) returns void
language plpgsql security definer set search_path='' as $$
declare old_row jsonb; new_row jsonb;
begin
 if not ecclesia_private.is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 if length(btrim(coalesce(reason,''))) not between 1 and 2000 then raise exception 'A reason is required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(842019);
 select to_jsonb(r) into old_row from public.ecclesia_records r where id=record_id for update;
 if not found then raise exception 'Record not found'; end if;
 update public.ecclesia_records set archived=archive,revision=revision+1 where id=record_id returning to_jsonb(ecclesia_records.*) into new_row;
 perform ecclesia_private.validate_topology();
 insert into ecclesia_private.audit(actor,action,record_id,previous,current_value) values(auth.uid(),case when archive then 'archive' else 'restore' end,record_id,old_row,new_row||jsonb_build_object('reason',reason));
end; $$;
create function ecclesia_private.admin_import(records jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare p jsonb; n integer:=0; iid uuid;
begin
 if not ecclesia_private.is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records)>500 or octet_length(records::text)>5000000 then raise exception 'Import up to 500 records per batch'; end if;
 perform pg_catalog.pg_advisory_xact_lock(842019);
 for p in select value from jsonb_array_elements(records) loop
   iid:=nullif(p->>'id','')::uuid;
   if iid is not null and exists(select 1 from public.ecclesia_records where id=iid) then raise exception 'Existing record ID; import is append-only'; end if;
   perform ecclesia_private.publish(p,null,iid); n:=n+1;
 end loop;
 perform ecclesia_private.validate_topology();
 return n;
end; $$;
create function ecclesia_private.admin_history() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not ecclesia_private.is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(a)) from (select * from ecclesia_private.audit order by id desc limit 100) a),'[]'::jsonb);
end; $$;
-- Only the explicitly checked private functions are accessible to authenticated callers.
revoke execute on all functions in schema ecclesia_private from public, anon, authenticated;
grant execute on function ecclesia_private.is_admin(), ecclesia_private.submit(jsonb,uuid), ecclesia_private.review(uuid,text,text,jsonb), ecclesia_private.archive_record(uuid,boolean,text), ecclesia_private.admin_import(jsonb), ecclesia_private.admin_history() to authenticated;
create function public.ecclesia_submit(p jsonb,target uuid default null) returns uuid language sql security invoker set search_path='' as $$select ecclesia_private.submit(p,target);$$;
create function public.ecclesia_review(submission uuid,decision text,note text default '',replacement jsonb default null) returns uuid language sql security invoker set search_path='' as $$select ecclesia_private.review(submission,decision,note,replacement);$$;
create function public.ecclesia_archive(record_id uuid,archive boolean,reason text) returns void language sql security invoker set search_path='' as $$select ecclesia_private.archive_record(record_id,archive,reason);$$;
create function public.ecclesia_import(records jsonb) returns integer language sql security invoker set search_path='' as $$select ecclesia_private.admin_import(records);$$;
create function public.ecclesia_history() returns jsonb language sql security invoker set search_path='' as $$select ecclesia_private.admin_history();$$;
revoke all on function public.ecclesia_submit(jsonb,uuid),public.ecclesia_review(uuid,text,text,jsonb),public.ecclesia_archive(uuid,boolean,text),public.ecclesia_import(jsonb),public.ecclesia_history() from public,anon,authenticated;
grant execute on function public.ecclesia_submit(jsonb,uuid),public.ecclesia_review(uuid,text,text,jsonb),public.ecclesia_archive(uuid,boolean,text),public.ecclesia_import(jsonb),public.ecclesia_history() to authenticated;
