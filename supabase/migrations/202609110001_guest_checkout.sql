-- Guest payments do not confer ownership. Existing ledger and ranking rules remain.
alter table public.brands alter column created_by drop not null;
alter table public.brands drop constraint brands_status_check;
alter table public.brands add constraint brands_status_check check(status in ('draft','submitted','approved','pending_payment','active','suspended','rejected'));
alter table public.brands alter column status set default 'pending_payment';
alter table public.payments alter column user_id drop not null;
alter table public.payments add column public_reference uuid not null default gen_random_uuid() unique;
alter table public.payments add column guest_session_hash text;
alter table public.payments add column request_key uuid unique;
alter table public.payments add column payer_email text;
alter table public.payments add constraint guest_payment_identity check(user_id is not null or (guest_session_hash ~ '^[a-f0-9]{64}$' and payer_email is not null));
alter table public.notification_outbox alter column user_id drop not null;
alter table public.notification_outbox add column recipient_email text;
alter table public.notification_outbox add column payment_id uuid references public.payments;

create table public.guest_rate_limits(key text primary key, window_start timestamptz not null, attempts int not null);
alter table public.guest_rate_limits enable row level security;
revoke all on public.guest_rate_limits from public,anon,authenticated;
grant all on public.guest_rate_limits to service_role;
create function public.guest_rate_limit(p_key text,p_limit int,p_seconds int) returns boolean language plpgsql security definer set search_path=public as $$
declare hits int;
begin
 insert into guest_rate_limits values(p_key,now(),1) on conflict(key) do update set
 attempts=case when guest_rate_limits.window_start < now()-make_interval(secs=>p_seconds) then 1 else guest_rate_limits.attempts+1 end,
 window_start=case when guest_rate_limits.window_start < now()-make_interval(secs=>p_seconds) then now() else guest_rate_limits.window_start end
 returning attempts into hits;
 return hits<=p_limit;
end $$;

create or replace function public.guard_payment_creation() returns trigger language plpgsql set search_path=public as $$ begin
 if new.user_id is not null then
   perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,81));
   if (select count(*) from payments where user_id=new.user_id and created_at>now()-interval '1 minute')>=10 then raise exception 'RATE_LIMITED'; end if;
   if not exists(select 1 from brand_members where user_id=new.user_id and brand_id=new.brand_id) then raise exception 'FORBIDDEN'; end if;
   if not exists(select 1 from brands where id=new.brand_id and status in ('approved','active')) then raise exception 'BRAND_NOT_APPROVED'; end if;
 else
   if new.guest_session_hash is null or new.guest_session_hash !~ '^[a-f0-9]{64}$' or new.payer_email is null then raise exception 'GUEST_IDENTITY_REQUIRED'; end if;
   perform pg_advisory_xact_lock(hashtextextended(new.guest_session_hash,81));
   if (select count(*) from payments where guest_session_hash=new.guest_session_hash and created_at>now()-interval '1 minute')>=10 then raise exception 'RATE_LIMITED'; end if;
   if not exists(select 1 from brands where id=new.brand_id and status in ('pending_payment','active')) then raise exception 'BRAND_UNAVAILABLE'; end if;
 end if;
 return new;
end $$;

-- All caller-controlled fields have already been validated by the trusted server.
-- A single transaction creates the pending brand and order; retries reuse a key.
create function public.create_guest_checkout(p_data jsonb,p_brand uuid,p_amount bigint,p_order text,p_reference uuid,p_session text,p_request uuid,p_email text) returns jsonb language plpgsql security definer set search_path=public as $$
declare b brands; p payments;
begin
 if p_amount<10000 or p_amount>1000000000 then raise exception 'INVALID_AMOUNT'; end if;
 if p_session is null or p_session !~ '^[a-f0-9]{64}$' or p_email is null or length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_GUEST'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,82));
 select * into p from payments where request_key=p_request;
 if found then
   if p.guest_session_hash<>p_session then raise exception 'FORBIDDEN'; end if;
   return jsonb_build_object('reference',p.public_reference,'order',p.provider_order_id,'brand_id',p.brand_id,'reused',true);
 end if;
 if p_brand is null then
   if not exists(select 1 from categories where id=(p_data->>'category_id')::uuid and is_active) then raise exception 'INVALID_CATEGORY'; end if;
   insert into brands(id,slug,name,website_url,normalized_domain,tagline,description,logo_path,category_id,status,verification_status,created_by)
   values((p_data->>'id')::uuid,p_data->>'slug',p_data->>'name',p_data->>'website_url',p_data->>'normalized_domain',p_data->>'tagline',p_data->>'description',p_data->>'logo_path',(p_data->>'category_id')::uuid,'pending_payment','unverified',null) returning * into b;
   insert into brand_private(brand_id,contact_email,instagram,linkedin) values(b.id,p_email,p_data->>'instagram',p_data->>'linkedin');
 else
   select * into b from brands where id=p_brand for update;
   if not found or b.status not in ('active','pending_payment') then raise exception 'BRAND_UNAVAILABLE'; end if;
   -- Only the original guest session may retry payment for a still-private listing.
   if b.status='pending_payment' and not exists(select 1 from payments where brand_id=b.id and guest_session_hash=p_session) then raise exception 'FORBIDDEN'; end if;
 end if;
 insert into payments(brand_id,user_id,provider,provider_order_id,amount,purpose,public_reference,guest_session_hash,request_key,payer_email)
 values(b.id,null,p_data->>'provider',p_order,p_amount,case when b.total_spend=0 then 'initial' else 'topup' end,p_reference,p_session,p_request,p_email) returning * into p;
 return jsonb_build_object('reference',p.public_reference,'order',p.provider_order_id,'brand_id',b.id,'reused',false);
end $$;

-- SQL counts the entire live leaderboard, including ties (earlier settlement wins).
create function public.estimate_placement(p_category uuid,p_amount bigint,p_brand uuid default null) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare current_total bigint:=0; total bigint;
begin
 if p_amount<10000 or p_amount>1000000000 or not exists(select 1 from categories where id=p_category and is_active) then raise exception 'INVALID_ESTIMATE'; end if;
 if p_brand is not null then select total_spend into current_total from brands where id=p_brand and status='active' and category_id=p_category; if not found then raise exception 'BRAND_UNAVAILABLE'; end if; end if;
 total=current_total+p_amount;
 return jsonb_build_object('overall',1+(select count(*) from brands where status='active' and total_spend>=total and id is distinct from p_brand),'category',1+(select count(*) from brands where status='active' and category_id=p_category and total_spend>=total and id is distinct from p_brand),'total',total);
end $$;

create table public.brand_claim_tokens(id uuid primary key default gen_random_uuid(),brand_id uuid not null references brands,email text not null,token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),expires_at timestamptz not null,used_at timestamptz,created_at timestamptz not null default now());
create table public.brand_claim_requests(id uuid primary key default gen_random_uuid(),brand_id uuid not null references brands,user_id uuid not null references profiles,email text not null,status text not null default 'pending' check(status in ('pending','approved','rejected')),created_at timestamptz not null default now(),unique(brand_id,user_id));
alter table brand_claim_tokens enable row level security;
alter table brand_claim_requests enable row level security;
revoke all on brand_claim_tokens,brand_claim_requests from public,anon,authenticated;
grant all on brand_claim_tokens,brand_claim_requests to service_role;
create function public.redeem_brand_claim(p_hash text,p_user uuid,p_email text) returns void language plpgsql security definer set search_path=public as $$
declare t brand_claim_tokens;
begin
 select * into t from brand_claim_tokens where token_hash=p_hash and used_at is null and expires_at>now() for update;
 if not found or lower(t.email)<>lower(p_email) then raise exception 'INVALID_CLAIM'; end if;
 update brand_claim_tokens set used_at=now() where id=t.id;
 insert into brand_claim_requests(brand_id,user_id,email) values(t.brand_id,p_user,p_email) on conflict(brand_id,user_id) do nothing;
end $$;
create function public.review_brand_claim(p_admin uuid,p_claim uuid,p_approve boolean,p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare r brand_claim_requests;
begin
 if not exists(select 1 from profiles where id=p_admin and role='admin') or length(trim(p_reason))<5 then raise exception 'FORBIDDEN'; end if;
 select * into r from brand_claim_requests where id=p_claim and status='pending' for update;
 if not found then raise exception 'INVALID_CLAIM'; end if;
 if p_approve then
   insert into brand_members(brand_id,user_id,role) values(r.brand_id,r.user_id,'owner') on conflict(brand_id,user_id) do update set role='owner';
   update brands set verification_status='verified' where id=r.brand_id;
 end if;
 update brand_claim_requests set status=case when p_approve then 'approved' else 'rejected' end where id=r.id;
 insert into admin_audit_logs(admin_user_id,action,entity_type,entity_id,reason,metadata) values(p_admin,'claim_reviewed','brand',r.brand_id,p_reason,jsonb_build_object('claim',r.id,'approved',p_approve));
end $$;
revoke execute on function guest_rate_limit(text,int,int),create_guest_checkout(jsonb,uuid,bigint,text,uuid,text,uuid,text),estimate_placement(uuid,bigint,uuid),redeem_brand_claim(text,uuid,text),review_brand_claim(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function guest_rate_limit(text,int,int),create_guest_checkout(jsonb,uuid,bigint,text,uuid,text,uuid,text),estimate_placement(uuid,bigint,uuid),redeem_brand_claim(text,uuid,text),review_brand_claim(uuid,uuid,boolean,text) to service_role;

create or replace function public.settle_payment(p_order text,p_transaction text,p_amount bigint,p_status text,p_event text) returns jsonb language plpgsql security definer set search_path=public as $$
declare p payments; b brands; old_r int; new_r int; old_c int; new_c int; stamp timestamptz; movement record;
begin
 perform pg_advisory_xact_lock(728194);
 select * into p from payments where provider_order_id=p_order for update;
 if not found or p.amount<>p_amount then raise exception 'PAYMENT_MISMATCH'; end if;
 if p_status not in ('pending','paid','failed','denied','cancelled','expired','refunded') then raise exception 'INVALID_STATUS'; end if;
 if p.provider_transaction_id is not null and p.provider_transaction_id<>p_transaction then raise exception 'TRANSACTION_MISMATCH'; end if;
 insert into payment_events(payment_id,event_key,status) values(p.id,p_event,p_status) on conflict do nothing;
 if not found then return jsonb_build_object('idempotent',true); end if;
 if p.status='refunded' or (p.status='paid' and p_status<>'refunded') then return jsonb_build_object('idempotent',true); end if;
 if p_status='refunded' then
   -- Refunds require the audited adjustment path; preserve spend until reconciled by admin.
   insert into admin_audit_logs(action,entity_type,entity_id,reason) values('refund_review_required','payment',p.id,'Provider reported refund; reconcile with audited adjustment');
   return jsonb_build_object('refund_review_required',true);
 end if;
 if p_status<>'paid' then
   update payments set status=p_status,updated_at=clock_timestamp() where id=p.id;
   return jsonb_build_object('paid',false);
 end if;
 select * into b from brands where id=p.brand_id for update;
 if b.status not in ('pending_payment','submitted','approved','active','suspended','rejected') then raise exception 'BRAND_NOT_APPROVED'; end if;
 select rank,category_rank into old_r,old_c from all_time_leaderboard where id=b.id;
 create temporary table if not exists rank_before(id uuid,rank int,category_rank int) on commit drop;
 truncate rank_before;
 insert into rank_before select id,rank,category_rank from all_time_leaderboard;
 -- Timestamp is assigned AFTER acquiring the settlement lock, never provider/client time.
 stamp=clock_timestamp();
 update payments set status='paid',paid_at=stamp,updated_at=stamp,provider_transaction_id=p_transaction where id=p.id;
 update brands set total_spend=total_spend+p.amount,total_spend_reached_at=stamp,status=case when status in ('pending_payment','submitted','approved') then 'active' else status end,published_at=coalesce(published_at,stamp),updated_at=stamp where id=b.id;
 select rank,category_rank into new_r,new_c from all_time_leaderboard where id=b.id;
 insert into rank_history(brand_id,scope,category_id,previous_rank,new_rank,total_spend,trigger_payment_id) values(b.id,'overall',null,old_r,new_r,b.total_spend+p.amount,p.id),(b.id,'category',b.category_id,old_c,new_c,b.total_spend+p.amount,p.id);
 update brands set highest_overall_rank=least(highest_overall_rank,new_r),highest_category_rank=least(highest_category_rank,new_c) where id=b.id;
 insert into activity_events(type,brand_id,category_id,payment_id,old_rank,new_rank,amount) values(case when old_r is null then 'brand_joined' when new_r=1 and old_r<>1 then 'overall_leader_changed' when new_c=1 and old_c<>1 then 'category_leader_changed' else 'rank_climbed' end,b.id,b.category_id,p.id,old_r,new_r,p.amount);
 for movement in select a.id,a.rank,a.category_rank,r.rank old_rank,r.category_rank old_category from all_time_leaderboard a join rank_before r on r.id=a.id where a.id<>b.id loop
   if (movement.old_rank=1 and movement.rank>1) or (movement.old_rank<=10 and movement.rank>10) then
     insert into notification_outbox(user_id,brand_id,kind,scope,previous_rank,current_rank,dedupe_key) select user_id,movement.id,'position_lost','overall',movement.old_rank,movement.rank,movement.id||':overall:'||floor(extract(epoch from stamp)/1800) from brand_members where brand_id=movement.id and role='owner' on conflict do nothing;
   end if;
   if (movement.old_category=1 and movement.category_rank>1) or (movement.old_category<=3 and movement.category_rank>3) then
     insert into notification_outbox(user_id,brand_id,kind,scope,previous_rank,current_rank,dedupe_key) select user_id,movement.id,'position_lost','category',movement.old_category,movement.category_rank,movement.id||':category:'||floor(extract(epoch from stamp)/1800) from brand_members where brand_id=movement.id and role='owner' on conflict do nothing;
   end if;
 end loop;
 if p.payer_email is not null then
 insert into notification_outbox(brand_id,kind,scope,dedupe_key,recipient_email,payment_id) values(b.id,'payment_receipt','overall',p.id||':receipt',p.payer_email,p.id) on conflict(dedupe_key) do nothing;
 end if;
 return jsonb_build_object('paid',true,'previous_rank',old_r,'new_rank',new_r,'category_rank',new_c,'total',b.total_spend+p.amount);
end $$;


create or replace function public.moderate_brand(p_admin uuid,p_brand uuid,p_action text,p_reason text,p_category uuid default null) returns void language plpgsql security definer set search_path=public as $$ declare b brands; begin
 if not exists(select 1 from profiles where id=p_admin and role='admin') then raise exception 'FORBIDDEN'; end if;
 perform pg_advisory_xact_lock(728194);
 select * into b from brands where id=p_brand for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if length(trim(p_reason))<5 then raise exception 'REASON_REQUIRED'; end if;
 if p_action='approve' and b.status='submitted' then update brands set status='approved',approved_at=now() where id=b.id;
 insert into notification_outbox(user_id,brand_id,kind,scope,dedupe_key) values(b.created_by,b.id,'brand_approved','overall',b.id||':approved:'||now());
 elsif p_action='reject' and b.status in ('pending_payment','submitted','approved','active','suspended') then update brands set status='rejected' where id=b.id; update brand_private set rejection_reason=p_reason where brand_id=b.id;
 elsif p_action='suspend' and b.status in ('pending_payment','active','approved') then update brands set status='suspended',suspended_at=now() where id=b.id;
 elsif p_action='unsuspend' and b.status='suspended' then update brands set status=case when total_spend>0 then 'active' else 'pending_payment' end,suspended_at=null where id=b.id;
 elsif p_action in ('verify','unverify') then update brands set verification_status=case when p_action='verify' then 'verified' else 'unverified' end where id=b.id;
 elsif p_action='category' and exists(select 1 from categories where id=p_category and is_active) then update brands set category_id=p_category where id=b.id;
 else raise exception 'INVALID_TRANSITION'; end if;
 insert into admin_audit_logs(admin_user_id,action,entity_type,entity_id,reason) values(p_admin,p_action,'brand',b.id,p_reason);
end $$;

-- Keep legacy privileged submission semantics for existing owner tooling.
create or replace function public.submit_brand(p_user uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path=public as $$ declare b uuid; begin
 if not exists(select 1 from categories where id=(p_data->>'category_id')::uuid and is_active) then raise exception 'INVALID_CATEGORY'; end if;
 insert into brands(slug,name,website_url,normalized_domain,tagline,description,logo_path,category_id,created_by,status) values(p_data->>'slug',p_data->>'name',p_data->>'website_url',p_data->>'normalized_domain',p_data->>'tagline',p_data->>'description',p_data->>'logo_path',(p_data->>'category_id')::uuid,p_user,'submitted') returning id into b;
 insert into brand_members values(b,p_user,'owner',now());
 insert into brand_private(brand_id,contact_email,instagram,linkedin) values(b,p_data->>'contact_email',p_data->>'instagram',p_data->>'linkedin');
 return b;
end $$;

create or replace function public.business_metrics() returns jsonb language sql stable security definer set search_path=public as $$
with paid as(select * from payments where status='paid'),per_brand as(select brand_id,count(*) n,sum(amount) total from paid group by brand_id),today as(select * from paid where paid_at >= (date_trunc('day',now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta'))
select jsonb_build_object('gross',coalesce((select sum(amount) from paid),0),'today_gross',coalesce((select sum(amount) from today),0),'today_payments',(select count(*) from today),'paying_brands',(select count(*) from per_brand),'repeat_brands',(select count(*) from per_brand where n>1),'average_payment',coalesce((select round(avg(amount)) from paid),0),'average_brand_spend',coalesce((select round(avg(total)) from per_brand),0),'topups',(select count(*) from paid where purpose='topup'),'initials',(select count(*) from paid where purpose='initial'),'active_brands',(select count(*) from brands where status='active'),'pending_brands',(select count(*) from brands where status in ('submitted','pending_payment')),'new_brands',(select count(*) from brands where created_at >= (date_trunc('day',now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta')),'active_categories',(select count(*) from categories where is_active),'top_category',(select c.name from paid p join brands b on b.id=p.brand_id join categories c on c.id=b.category_id group by c.name order by sum(p.amount) desc limit 1));
$$;
