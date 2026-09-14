-- Payment contribution is independent of ownership. Email is optional metadata.
alter table public.payments drop constraint guest_payment_identity;
alter table public.payments add constraint guest_payment_identity check(
 user_id is not null or (guest_session_hash is not null and guest_session_hash ~ '^[a-f0-9]{64}$')
);
alter table public.payments add constraint payment_receipt_email check(payer_email is null or
 (length(payer_email)<=254 and payer_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'));
create or replace function public.guard_payment_creation() returns trigger language plpgsql set search_path=public as $$ begin
 if new.user_id is not null then
   perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,81));
   if (select count(*) from payments where user_id=new.user_id and created_at>now()-interval '1 minute')>=10 then raise exception 'RATE_LIMITED'; end if;
   if not exists(select 1 from brand_members where user_id=new.user_id and brand_id=new.brand_id) then raise exception 'FORBIDDEN'; end if;
   if not exists(select 1 from brands where id=new.brand_id and status in ('approved','active')) then raise exception 'BRAND_NOT_APPROVED'; end if;
 else
   if new.guest_session_hash is null or new.guest_session_hash !~ '^[a-f0-9]{64}$' then raise exception 'GUEST_IDENTITY_REQUIRED'; end if;
   perform pg_advisory_xact_lock(hashtextextended(new.guest_session_hash,81));
   if (select count(*) from payments where guest_session_hash=new.guest_session_hash and created_at>now()-interval '1 minute')>=10 then raise exception 'RATE_LIMITED'; end if;
   if not exists(select 1 from brands where id=new.brand_id and status in ('pending_payment','active')) then raise exception 'BRAND_UNAVAILABLE'; end if;
 end if;
 return new;
end $$;

-- Compatibility only: no bulk data rewrite and no relaxation of moderation/RLS.
create or replace function public.recover_guest_checkout(p_domain text,p_session text,p_email text,p_amount bigint,p_provider text,p_environment text,p_order text,p_reference uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare b brands; p payments;
begin
 if p_amount is null or p_amount<10000 or p_amount>1000000000 or p_request is null or p_reference is null
 or p_provider is null or p_environment is null or p_session is null or p_session !~ '^[a-f0-9]{64}$'
 or (p_email is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
 or p_provider not in ('mock','midtrans') or p_environment not in ('mock','sandbox','live')
 or (p_provider='mock')<>(p_environment='mock') then raise exception 'INVALID_GUEST'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,82));
 select * into b from brands where normalized_domain=p_domain for update;
 if not found then return jsonb_build_object('action','missing'); end if;
 if b.status<>'active' then
 -- Old Auth-first submissions retain submitted/approved after migration 6.
 -- Payment recovery may transition them only without any owner/contact/session matching.
 -- Owned drafts were never submitted: leave those to privileged management.
 if b.status in ('suspended','rejected') or b.total_spend<>0 then return jsonb_build_object('action','unavailable'); end if;
 if b.status not in ('pending_payment','submitted','approved') and not
   (b.status='draft' and b.created_by is null and not exists(select 1 from brand_members where brand_id=b.id))
 then return jsonb_build_object('action','unavailable'); end if;
 if b.status<>'pending_payment' and b.published_at is not null then return jsonb_build_object('action','unavailable'); end if;
 -- A paid/refunded ledger is never repurposed, even if status was changed manually.
 if exists(select 1 from payments where brand_id=b.id and (status in ('paid','refunded') or paid_at is not null))
 or exists(select 1 from payment_events e join payments x on x.id=e.payment_id where x.brand_id=b.id and e.status in ('paid','refunded'))
 or exists(select 1 from spend_adjustments where brand_id=b.id) then return jsonb_build_object('action','unavailable'); end if;
 end if; -- Active brands accept independent contributions without lifecycle changes.
 -- This transition and subsequent order creation commit together; failures roll
 -- it back. Keep creator, members, contact, profile, verification and ledger intact.
 if b.status not in ('pending_payment','active') then
   update brands set status='pending_payment',updated_at=now() where id=b.id;
   insert into admin_audit_logs(action,entity_type,entity_id,reason,metadata)
   values('legacy_checkout_recovered','brand',b.id,'Guest contribution recovered an unpaid legacy submission',
     jsonb_build_object('previous_status',b.status,'new_status','pending_payment'));
 end if;
 select * into p from payments where request_key=p_request;
 if found and (p.brand_id is distinct from b.id or p.guest_session_hash is distinct from p_session) then raise exception 'FORBIDDEN'; end if;
 -- Reuse only this payer session's matching contribution. Other visitors create
 -- independent orders, never receive another payer's checkout or receipt access.
 -- A repeated request key always returns its original order, even if terminal.
 if p.id is null then
 select * into p from payments where brand_id=b.id and provider=p_provider
 and guest_session_hash=p_session and amount=p_amount and payer_email is not distinct from p_email
 and (provider_environment is null or provider_environment=p_environment) and status in ('created','pending')
 and (checkout_url is not null or created_at>now()-interval '15 minutes')
 order by created_at desc,id desc limit 1;
 end if;
 if p.id is not null then
   return jsonb_build_object('action','resume','reference',p.public_reference,'order',p.provider_order_id,'brand_id',b.id,'name',b.name,'amount',p.amount,'provider',p.provider,'status',p.status,'reused',true);
 end if;
 -- Keep old terminal/abandoned rows intact. No URL was handed out for an
 -- initialization with no saved checkout URL; its financial history is retained.
 insert into payments(brand_id,user_id,provider,provider_environment,provider_order_id,amount,purpose,public_reference,guest_session_hash,request_key,payer_email)
 values(b.id,null,p_provider,p_environment,p_order,p_amount,case when b.status='active' then 'topup' else 'initial' end,p_reference,p_session,p_request,p_email)
 returning * into p;
 return jsonb_build_object('action','created','reference',p.public_reference,'order',p.provider_order_id,'brand_id',b.id,'name',b.name,'amount',p.amount,'reused',false);
end $$;
revoke execute on function public.recover_guest_checkout(text,text,text,bigint,text,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.recover_guest_checkout(text,text,text,bigint,text,text,text,uuid,uuid) to service_role;

create or replace function public.create_guest_checkout(p_data jsonb,p_brand uuid,p_amount bigint,p_order text,p_reference uuid,p_session text,p_request uuid,p_email text) returns jsonb language plpgsql security definer set search_path=public as $$
declare b brands; p payments; result jsonb;
begin
 if p_amount is null or p_amount<10000 or p_amount>1000000000 then raise exception 'INVALID_AMOUNT'; end if;
 if p_session is null or p_session !~ '^[a-f0-9]{64}$' or (p_email is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) then raise exception 'INVALID_GUEST'; end if;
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
   select * into b from brands where id=p_brand;
   if not found then raise exception 'BRAND_UNAVAILABLE'; end if;
   result:=recover_guest_checkout(b.normalized_domain,p_session,p_email,p_amount,p_data->>'provider',
     case when p_data->>'provider'='mock' then 'mock' else p_data->>'provider_environment' end,p_order,p_reference,p_request);
   if result->>'action' in ('unavailable','missing') then raise exception 'BRAND_UNAVAILABLE'; end if;
   return result;
 end if;
 insert into payments(brand_id,user_id,provider,provider_environment,provider_order_id,amount,purpose,public_reference,guest_session_hash,request_key,payer_email)
 values(b.id,null,p_data->>'provider',case when p_data->>'provider'='mock' then 'mock' else p_data->>'provider_environment' end,p_order,p_amount,case when b.total_spend=0 then 'initial' else 'topup' end,p_reference,p_session,p_request,p_email) returning * into p;
 return jsonb_build_object('reference',p.public_reference,'order',p.provider_order_id,'brand_id',b.id,'reused',false);
end $$;
