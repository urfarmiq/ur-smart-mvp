
-- Free launch for farmer-facing digital, field-report and research services.
-- Historical orders retain is_free=false and all quote/payment audit fields unchanged.

alter table public.field_service_orders
  add column if not exists is_free boolean not null default false;
alter table public.research_orders
  add column if not exists is_free boolean not null default false;

alter table public.research_orders
  drop constraint if exists research_orders_fee_iqd_check;
alter table public.research_orders
  add constraint research_orders_fee_iqd_check check (fee_iqd >= 0);

alter table public.field_service_orders
  drop constraint if exists field_service_approval_shape;
alter table public.field_service_orders
  add constraint field_service_approval_shape check (
    (
      approved_at is null and approved_by is null and next_due_at is null
      and status in ('waiting_quote','quoted','awaiting_payment','rejected')
    )
    or
    (
      approved_at is not null and approved_by is not null and next_due_at is not null
      and status in ('approved','running','completed','failed')
      and (
        (is_free and accepted_at is null and accepted_quote_version is null and quote_iqd is null)
        or
        (not is_free and accepted_at is not null and accepted_quote_version = quote_version and quote_iqd is not null)
      )
    )
  );

create or replace function private.create_field_service_order(
  p_field_id uuid,p_service_type text,p_request_note text default null,
  p_cadence_days integer default null,p_report_count integer default 1
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare actor uuid:=private.field_service_actor(); new_id uuid; created timestamptz:=clock_timestamp();
begin
 if p_report_count is null or p_service_type is null or p_service_type not in ('field_report','field_monitoring')
    or (p_request_note is not null and char_length(p_request_note)>2000)
    or not ((p_service_type='field_report' and p_cadence_days is null and p_report_count=1)
      or (p_service_type='field_monitoring' and p_cadence_days is not null and p_cadence_days in (7,14,30) and p_report_count between 2 and 12)) then
  raise exception 'Invalid field service plan' using errcode='22023';
 end if;
 if not exists(select 1 from public.fields fld join public.farms farm on farm.id=fld.farm_id where fld.id=p_field_id and farm.owner_id=actor) then
  raise exception 'Field unavailable for this account' using errcode='42501';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(72101,pg_catalog.hashtext(actor::text));
 if (select count(*) from public.field_service_orders where owner_id=actor and status in ('waiting_quote','quoted','awaiting_payment'))>=10 then
  raise exception 'Pending order limit reached' using errcode='55000';
 end if;
 insert into public.field_service_orders(owner_id,field_id,service_type,request_note,cadence_days,report_count,is_free,status,approved_by,approved_at,next_due_at,created_at,updated_at)
 values(actor,p_field_id,p_service_type,nullif(btrim(p_request_note),''),p_cadence_days,p_report_count,true,'approved',actor,created,created,created,created)
 returning id into new_id;
 return jsonb_build_object('id',new_id,'status','approved','service_type',p_service_type,'is_free',true);
end;
$$;
revoke all on function private.create_field_service_order(uuid,text,text,integer,integer) from public,anon,authenticated,service_role;
grant execute on function private.create_field_service_order(uuid,text,text,integer,integer) to authenticated;

create or replace function private.claim_field_service_report(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare actor uuid:=private.field_service_actor(); target public.field_service_orders%rowtype;
 claim_time timestamptz; day_start timestamptz; capability uuid; ordinal integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(72102,1);
 select * into target from public.field_service_orders where id=p_order_id and owner_id=actor for update;
 if not found then raise exception 'Order unavailable' using errcode='42501'; end if;
 claim_time:=clock_timestamp();
 if target.approved_at is null or target.approved_by is null
    or (not target.is_free and (target.accepted_at is null or target.accepted_quote_version<>target.quote_version or target.quote_iqd is null)) then
  raise exception 'Service approval required' using errcode='42501';
 end if;
 if target.status not in ('approved','failed','running') or target.completed_reports>=target.report_count then
  raise exception 'Order is not claimable' using errcode='55000';
 end if;
 if target.status='running' and target.started_at>claim_time-interval '180 seconds' then
  raise exception 'Report already has an active run' using errcode='55000';
 end if;
 if target.period_attempts>=3 then raise exception 'Report attempt limit reached' using errcode='55000'; end if;
 if target.next_due_at is null or target.next_due_at>claim_time then raise exception 'The next report is not due yet' using errcode='55000'; end if;
 if not exists(select 1 from public.fields fld join public.farms farm on farm.id=fld.farm_id where fld.id=target.field_id and farm.owner_id=actor) then
  raise exception 'Field unavailable for this owner' using errcode='42501';
 end if;
 day_start:=date_trunc('day',claim_time at time zone 'UTC') at time zone 'UTC';
 if (select count(*) from private.field_service_runs where owner_id=actor and created_at>=day_start)>=5
    or (select count(*) from private.field_service_runs where created_at>=day_start)>=30 then
  raise exception 'Field report daily quota reached' using errcode='54000';
 end if;
 capability:=gen_random_uuid(); ordinal:=target.completed_reports+1;
 insert into private.field_service_runs(order_id,owner_id,report_number,attempt_number,run_token,created_at)
 values(target.id,actor,ordinal,target.period_attempts+1,capability,claim_time);
 update public.field_service_orders set status='running',period_attempts=target.period_attempts+1,
   run_token=capability,started_at=claim_time,updated_at=claim_time where id=target.id;
 return jsonb_build_object('id',target.id,'order_id',target.id,'run_token',capability,
   'field_id',target.field_id,'service_type',target.service_type,'report_number',ordinal,
   'due_at',target.next_due_at,'report_count',target.report_count,'cadence_days',target.cadence_days,
   'attempt_number',target.period_attempts+1);
end;
$$;
revoke all on function private.claim_field_service_report(uuid) from public,anon,authenticated,service_role;
grant execute on function private.claim_field_service_report(uuid) to authenticated;

create or replace function private.create_research_order(
  p_topic text,p_task_type text,p_payment_reference text default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare actor uuid:=private.research_actor(); new_id uuid; clean_topic text:=btrim(p_topic); created timestamptz:=clock_timestamp();
begin
 if clean_topic is null or char_length(clean_topic) not between 1 and 2000
    or p_task_type is null or p_task_type not in ('combined','data','maps','study')
    or (p_payment_reference is not null and char_length(p_payment_reference)>120) then
  raise exception 'Invalid research order input' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(72026,pg_catalog.hashtext(actor::text));
 if (select count(*) from public.research_orders where owner_id=actor and status='waiting_payment')>=10 then
  raise exception 'Pending research order limit reached' using errcode='55000';
 end if;
 insert into public.research_orders(owner_id,topic,task_type,fee_iqd,status,is_free,approved_by,approved_at,created_at,updated_at)
 values(actor,clean_topic,p_task_type,0,'approved',true,actor,created,created,created)
 returning id into new_id;
 return jsonb_build_object('id',new_id,'status','approved','fee_iqd',0,'is_free',true);
end;
$$;
revoke all on function private.create_research_order(text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.create_research_order(text,text,text) to authenticated;

create or replace function private.claim_research_order(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare actor uuid:=private.research_actor(); target public.research_orders%rowtype;
 next_token uuid; next_attempt smallint; day_start timestamptz; claim_time timestamptz;
begin
 perform pg_catalog.pg_advisory_xact_lock(72025,25000);
 select * into target from public.research_orders where id=p_order_id and owner_id=actor for update;
 if not found then raise exception 'Research order unavailable' using errcode='42501'; end if;
 claim_time:=clock_timestamp();
 if not target.is_free and (target.approved_at is null or target.approved_by is null or target.fee_iqd<>25000) then
  raise exception 'Manual payment approval is required' using errcode='42501';
 end if;
 if target.is_free and (target.approved_at is null or target.approved_by is null or target.fee_iqd<>0) then
  raise exception 'Free service approval is invalid' using errcode='42501';
 end if;
 if target.status not in ('approved','failed','needs_review','running') then
  raise exception 'Research order is not claimable' using errcode='55000';
 end if;
 if target.status='running' and target.started_at>claim_time-interval '180 seconds' then
  raise exception 'Research order already has an active run' using errcode='55000';
 end if;
 if target.attempt_count>=3 then raise exception 'Research order attempt limit reached' using errcode='55000'; end if;
 day_start:=date_trunc('day',claim_time at time zone 'UTC') at time zone 'UTC';
 if (select count(*) from private.research_runs where owner_id=actor and created_at>=day_start)>=5 then
  raise exception 'Owner daily research limit reached' using errcode='54000';
 end if;
 if (select count(*) from private.research_runs where created_at>=day_start)>=30 then
  raise exception 'Global daily research limit reached' using errcode='54000';
 end if;
 next_token:=gen_random_uuid(); next_attempt:=target.attempt_count+1;
 insert into private.research_runs(order_id,owner_id,run_token,attempt_number,created_at)
 values(target.id,actor,next_token,next_attempt,claim_time);
 update public.research_orders set status='running',run_token=next_token,attempt_count=next_attempt,
  started_at=claim_time,updated_at=claim_time,result=null,result_status=null where id=target.id;
 return jsonb_build_object('id',target.id,'run_token',next_token,'topic',target.topic,
  'task_type',target.task_type,'attempt_count',next_attempt);
end;
$$;
revoke all on function private.claim_research_order(uuid) from public,anon,authenticated,service_role;
grant execute on function private.claim_research_order(uuid) to authenticated;

comment on column public.field_service_orders.is_free is 'True only for new free-launch service orders; historical paid orders remain false.';
comment on column public.research_orders.is_free is 'True only for new free-launch research orders; historical paid orders remain false.';
notify pgrst,'reload schema';
