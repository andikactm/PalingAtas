create extension if not exists pgcrypto;
create table public.profiles (id uuid primary key references auth.users on delete cascade, display_name text not null default '', role text not null default 'user' check(role in ('user','admin')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create function public.on_signup() returns trigger language plpgsql security definer set search_path=public as $$ begin insert into profiles(id) values(new.id); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function public.on_signup();
create table public.categories(id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, icon text not null default 'mountain', description text not null default '', is_active boolean not null default true, display_order int not null default 0, created_at timestamptz not null default now());
create table public.brands(id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null check(length(name) between 2 and 60), website_url text not null check(website_url ~ '^https?://'), normalized_domain text not null unique, tagline text not null, description text not null, logo_path text, category_id uuid not null references categories, status text not null default 'submitted' check(status in ('draft','submitted','approved','rejected','active','suspended')), verification_status text not null default 'unverified' check(verification_status in ('unverified','verified')), total_spend bigint not null default 0 check(total_spend>=0), total_spend_reached_at timestamptz not null default now(), total_clicks bigint not null default 0, highest_overall_rank int, highest_category_rank int, created_by uuid not null references profiles, submitted_at timestamptz not null default now(), approved_at timestamptz, published_at timestamptz, suspended_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
-- Private fields live outside public brand rows.
create table public.brand_private(brand_id uuid primary key references brands on delete cascade, contact_email text, instagram text, linkedin text, rejection_reason text);
create table public.brand_members(brand_id uuid references brands on delete cascade,user_id uuid references profiles on delete cascade,role text not null check(role in ('owner','editor')),created_at timestamptz not null default now(),primary key(brand_id,user_id));
create table public.payments(id uuid primary key default gen_random_uuid(),brand_id uuid not null references brands,user_id uuid not null references profiles,provider text not null check(provider in ('midtrans','mock')),provider_order_id text not null unique,provider_transaction_id text unique,purpose text not null check(purpose in ('initial','topup')),amount bigint not null check(amount between 10000 and 1000000000),status text not null default 'created' check(status in ('created','pending','paid','failed','denied','cancelled','expired','refunded')),target_scope text check(target_scope in ('overall','category')),target_category_id uuid references categories,target_rank int check(target_rank>0),target_total_snapshot bigint,checkout_url text,created_at timestamptz not null default now(),paid_at timestamptz,updated_at timestamptz not null default now());
create table public.payment_events(id bigint generated always as identity primary key,payment_id uuid not null references payments,event_key text not null unique,status text not null,metadata jsonb not null default '{}',created_at timestamptz not null default now());
create table public.spend_adjustments(id uuid primary key default gen_random_uuid(),brand_id uuid not null references brands,payment_id uuid references payments,amount bigint not null check(amount<>0),reason text not null check(length(reason)>=10),created_by uuid references profiles,created_at timestamptz not null default now());
create table public.rank_history(id bigint generated always as identity primary key,brand_id uuid not null references brands,scope text not null,category_id uuid references categories,previous_rank int,new_rank int,total_spend bigint not null,trigger_payment_id uuid references payments,created_at timestamptz not null default now());
create table public.activity_events(id bigint generated always as identity primary key,type text not null,brand_id uuid not null references brands,category_id uuid references categories,payment_id uuid references payments,old_rank int,new_rank int,amount bigint not null default 0,metadata jsonb not null default '{}',created_at timestamptz not null default now());
create table public.click_events(id bigint generated always as identity primary key,brand_id uuid not null references brands,referrer text,created_at timestamptz not null default now());
create table public.admin_audit_logs(id bigint generated always as identity primary key,admin_user_id uuid references profiles,action text not null,entity_type text not null,entity_id uuid,reason text,metadata jsonb not null default '{}',created_at timestamptz not null default now());
create table public.notification_outbox(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles,brand_id uuid not null references brands,kind text not null,scope text not null,previous_rank int,current_rank int,dedupe_key text not null unique,created_at timestamptz not null default now(),sent_at timestamptz,attempts int not null default 0,locked_at timestamptz);
create index brands_overall_rank on brands(total_spend desc,total_spend_reached_at,id) where status='active';
create index brands_category_rank on brands(category_id,total_spend desc,total_spend_reached_at,id) where status='active';
create index payments_brand on payments(brand_id,paid_at);
create index payments_today on payments(status,paid_at,brand_id);
create index members_user on brand_members(user_id);
create index activity_recent on activity_events(created_at desc);
create index history_brand on rank_history(brand_id,created_at desc);
create index outbox_pending on notification_outbox(created_at) where sent_at is null;

create function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from profiles where id=auth.uid() and role='admin') $$;
create function public.is_member(b uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from brand_members where brand_id=b and user_id=auth.uid()) $$;
do $$ declare t text; begin foreach t in array array['profiles','categories','brands','brand_private','brand_members','payments','payment_events','spend_adjustments','rank_history','activity_events','click_events','admin_audit_logs','notification_outbox'] loop execute format('alter table public.%I enable row level security',t); execute format('revoke all on public.%I from anon, authenticated',t); end loop; end $$;
grant select on categories,brands,activity_events,rank_history to anon,authenticated;
grant select on profiles,brand_private,brand_members,payments to authenticated;
grant update(display_name) on profiles to authenticated;
create policy categories_read on categories for select using(is_active or is_admin());
create policy brands_read on brands for select using(status='active' or is_member(id) or is_admin());
create policy profile_read on profiles for select using(id=auth.uid() or is_admin());
create policy profile_update on profiles for update using(id=auth.uid()) with check(id=auth.uid());
create policy members_read on brand_members for select using(user_id=auth.uid() or is_admin());
create policy private_read on brand_private for select using(is_member(brand_id) or is_admin());
create policy payments_read on payments for select using(is_member(brand_id) or is_admin());
create policy activity_read on activity_events for select using(exists(select 1 from brands where id=brand_id and status='active'));
create policy history_read on rank_history for select using(exists(select 1 from brands where id=brand_id and status='active'));

-- Invoker view preserves brand RLS and does not contain private owner information.
create view public.all_time_leaderboard with(security_invoker=true) as
select b.*, c.name category_name,c.slug category_slug,b.total_spend spend,
row_number() over(order by total_spend desc,total_spend_reached_at,b.id)::int rank,
row_number() over(partition by category_id order by total_spend desc,total_spend_reached_at,b.id)::int category_rank
from brands b join categories c on c.id=b.category_id where b.status='active' and b.total_spend>0;
grant select on all_time_leaderboard to anon,authenticated;
-- Function returns ONLY public fields. UTC range uses an explicit Jakarta calendar day.
create function public.today_leaderboard() returns setof public.all_time_leaderboard language sql stable security definer set search_path=public as $$
with totals as (select brand_id,sum(amount)::bigint spend,max(paid_at) reached from payments where status='paid' and paid_at >= (date_trunc('day',now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta') and paid_at < ((date_trunc('day',now() at time zone 'Asia/Jakarta')+interval '1 day') at time zone 'Asia/Jakarta') group by brand_id)
select b.*,c.name,c.slug,t.spend,row_number() over(order by t.spend desc,t.reached,b.id)::int,row_number() over(partition by b.category_id order by t.spend desc,t.reached,b.id)::int from brands b join totals t on t.brand_id=b.id join categories c on c.id=b.category_id where b.status='active' and t.spend>0
$$;
create view public.public_activity with(security_invoker=true) as select a.id,a.type,a.brand_id,a.old_rank,a.new_rank,a.amount,a.created_at,b.name brand_name,b.slug brand_slug from activity_events a join brands b on b.id=a.brand_id where b.status='active';
grant select on public_activity to anon,authenticated;

-- All settlement/adjustment/moderation calls share this lock: deterministic rank snapshots,
-- even for simultaneous settlements on different brands. Suitable for MVP throughput.
create function public.settle_payment(p_order text,p_transaction text,p_amount bigint,p_status text,p_event text) returns jsonb language plpgsql security definer set search_path=public as $$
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
 if b.status not in ('approved','active','suspended') then raise exception 'BRAND_NOT_APPROVED'; end if;
 select rank,category_rank into old_r,old_c from all_time_leaderboard where id=b.id;
 create temporary table if not exists rank_before(id uuid,rank int,category_rank int) on commit drop;
 truncate rank_before;
 insert into rank_before select id,rank,category_rank from all_time_leaderboard;
 -- Timestamp is assigned AFTER acquiring the settlement lock, never provider/client time.
 stamp=clock_timestamp();
 update payments set status='paid',paid_at=stamp,updated_at=stamp,provider_transaction_id=p_transaction where id=p.id;
 update brands set total_spend=total_spend+p.amount,total_spend_reached_at=stamp,status=case when status='approved' then 'active' else status end,published_at=coalesce(published_at,stamp),updated_at=stamp where id=b.id;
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
 return jsonb_build_object('paid',true,'previous_rank',old_r,'new_rank',new_r,'category_rank',new_c,'total',b.total_spend+p.amount);
end $$;

create function public.submit_brand(p_user uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path=public as $$ declare b uuid; begin
 if not exists(select 1 from categories where id=(p_data->>'category_id')::uuid and is_active) then raise exception 'INVALID_CATEGORY'; end if;
 insert into brands(slug,name,website_url,normalized_domain,tagline,description,logo_path,category_id,created_by) values(p_data->>'slug',p_data->>'name',p_data->>'website_url',p_data->>'normalized_domain',p_data->>'tagline',p_data->>'description',p_data->>'logo_path',(p_data->>'category_id')::uuid,p_user) returning id into b;
 insert into brand_members values(b,p_user,'owner',now());
 insert into brand_private(brand_id,contact_email,instagram,linkedin) values(b,p_data->>'contact_email',p_data->>'instagram',p_data->>'linkedin');
 return b;
end $$;
create function public.moderate_brand(p_admin uuid,p_brand uuid,p_action text,p_reason text,p_category uuid default null) returns void language plpgsql security definer set search_path=public as $$ declare b brands; begin
 if not exists(select 1 from profiles where id=p_admin and role='admin') then raise exception 'FORBIDDEN'; end if;
 perform pg_advisory_xact_lock(728194);
 select * into b from brands where id=p_brand for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if length(trim(p_reason))<5 then raise exception 'REASON_REQUIRED'; end if;
 if p_action='approve' and b.status='submitted' then update brands set status='approved',approved_at=now() where id=b.id;
 insert into notification_outbox(user_id,brand_id,kind,scope,dedupe_key) values(b.created_by,b.id,'brand_approved','overall',b.id||':approved:'||now());
 elsif p_action='reject' and b.status='submitted' then update brands set status='rejected' where id=b.id; update brand_private set rejection_reason=p_reason where brand_id=b.id;
 elsif p_action='suspend' and b.status in ('active','approved') then update brands set status='suspended',suspended_at=now() where id=b.id;
 elsif p_action='unsuspend' and b.status='suspended' then update brands set status=case when total_spend>0 then 'active' else 'approved' end,suspended_at=null where id=b.id;
 elsif p_action in ('verify','unverify') then update brands set verification_status=case when p_action='verify' then 'verified' else 'unverified' end where id=b.id;
 elsif p_action='category' and exists(select 1 from categories where id=p_category and is_active) then update brands set category_id=p_category where id=b.id;
 else raise exception 'INVALID_TRANSITION'; end if;
 insert into admin_audit_logs(admin_user_id,action,entity_type,entity_id,reason) values(p_admin,p_action,'brand',b.id,p_reason);
end $$;
create function public.adjust_spend(p_admin uuid,p_brand uuid,p_amount bigint,p_reason text,p_payment uuid default null) returns void language plpgsql security definer set search_path=public as $$ begin
 if not exists(select 1 from profiles where id=p_admin and role='admin') or length(trim(p_reason))<10 or p_amount=0 then raise exception 'INVALID_ADJUSTMENT'; end if;
 perform pg_advisory_xact_lock(728194);
 perform 1 from brands where id=p_brand for update;
 if p_payment is not null then
   if not exists(select 1 from payments where id=p_payment and brand_id=p_brand and status='paid' and amount=-p_amount) then raise exception 'INVALID_REFUND'; end if;
   update payments set status='refunded',updated_at=now() where id=p_payment;
 end if;
 insert into spend_adjustments(brand_id,payment_id,amount,reason,created_by) values(p_brand,p_payment,p_amount,p_reason,p_admin);
 update brands set total_spend=total_spend+p_amount,total_spend_reached_at=clock_timestamp() where id=p_brand;
 insert into admin_audit_logs(admin_user_id,action,entity_type,entity_id,reason,metadata) values(p_admin,'spend_adjustment','brand',p_brand,p_reason,jsonb_build_object('amount',p_amount,'payment',p_payment));
end $$;
create function public.record_click(p_brand uuid,p_referrer text) returns void language plpgsql security definer set search_path=public as $$ begin
 update brands set total_clicks=total_clicks+1 where id=p_brand and status='active';
 if found then insert into click_events(brand_id,referrer) values(p_brand,left(p_referrer,200)); end if;
end $$;
-- No privileged mutation function can be invoked by browser roles.
revoke execute on all functions in schema public from public,anon,authenticated;
grant execute on function public.is_admin(),public.is_member(uuid),public.today_leaderboard() to anon,authenticated;
grant execute on all functions in schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('brand-logos','brand-logos',true,2000000,array['image/webp']) on conflict do nothing;
-- Storage writes use service role ONLY after server validation and image decoding.
