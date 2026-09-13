-- Recovery authorizes payment controls only, never membership/profile changes.
alter table public.payments add column provider_environment text check(provider_environment in ('mock','sandbox','live'));
update public.payments set provider_environment='mock' where provider='mock';
-- Historical Midtrans orders stay unknown: never infer their environment for cleanup.
create table public.guest_payment_access(
 payment_id uuid not null references public.payments,
 session_hash text not null check(session_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null default now()+interval '30 days',
 primary key(payment_id,session_hash)
);
alter table public.guest_payment_access enable row level security;
revoke all on public.guest_payment_access from public,anon,authenticated;
grant all on public.guest_payment_access to service_role;

create function public.recover_guest_checkout(p_domain text,p_session text,p_email text,p_amount bigint,p_provider text,p_environment text,p_order text,p_reference uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare b brands; p payments; contact text;
begin
 if p_amount is null or p_amount<10000 or p_amount>1000000000 or p_request is null or p_reference is null
 or p_provider is null or p_environment is null or p_session is null or p_session !~ '^[a-f0-9]{64}$'
 or p_email is null or length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 or p_provider not in ('mock','midtrans') or p_environment not in ('mock','sandbox','live')
 or (p_provider='mock')<>(p_environment='mock') then raise exception 'INVALID_GUEST'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,82));
 select * into b from brands where normalized_domain=p_domain for update;
 if not found then return jsonb_build_object('action','missing'); end if;
 if b.status='active' then return jsonb_build_object('action','active','slug',b.slug,'name',b.name); end if;
 if b.status<>'pending_payment' or b.total_spend<>0 then return jsonb_build_object('action','unavailable'); end if;
 select contact_email into contact from brand_private where brand_id=b.id;
 if not exists(select 1 from payments where brand_id=b.id and guest_session_hash=p_session)
 and not exists(select 1 from guest_payment_access a join payments x on x.id=a.payment_id where x.brand_id=b.id and a.session_hash=p_session and a.expires_at>now())
 and (contact is null or lower(trim(contact))<>lower(trim(p_email))) then
   return jsonb_build_object('action','email_required');
 end if;
 -- A paid/refunded ledger is never repurposed, even if status was changed manually.
 if exists(select 1 from payments where brand_id=b.id and status in ('paid','refunded'))
 or exists(select 1 from spend_adjustments where brand_id=b.id) then return jsonb_build_object('action','unavailable'); end if;
 select * into p from payments where request_key=p_request;
 if found and (p.brand_id is distinct from b.id or p.guest_session_hash is distinct from p_session) then raise exception 'FORBIDDEN'; end if;
 -- Serialize recovery on the brand. Concurrent new request keys resume one order.
 -- A repeated request key always returns its original order, even if terminal.
 if p.id is null then
 select * into p from payments where brand_id=b.id and provider=p_provider and status in ('created','pending')
 and (checkout_url is not null or created_at>now()-interval '15 minutes')
 order by created_at desc,id desc limit 1;
 end if;
 if p.id is not null then
   insert into guest_payment_access(payment_id,session_hash) values(p.id,p_session)
   on conflict(payment_id,session_hash) do update set expires_at=now()+interval '30 days';
   return jsonb_build_object('action','resume','reference',p.public_reference,'order',p.provider_order_id,'brand_id',b.id,'name',b.name,'amount',p.amount,'provider',p.provider,'status',p.status,'reused',true);
 end if;
 -- Keep old terminal/abandoned rows intact. No URL was handed out for an
 -- initialization with no saved checkout URL; its financial history is retained.
 insert into payments(brand_id,user_id,provider,provider_environment,provider_order_id,amount,purpose,public_reference,guest_session_hash,request_key,payer_email)
 values(b.id,null,p_provider,p_environment,p_order,p_amount,'initial',p_reference,p_session,p_request,p_email)
 returning * into p;
 return jsonb_build_object('action','created','reference',p.public_reference,'order',p.provider_order_id,'brand_id',b.id,'name',b.name,'amount',p.amount,'reused',false);
end $$;
revoke execute on function public.recover_guest_checkout(text,text,text,bigint,text,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.recover_guest_checkout(text,text,text,bigint,text,text,text,uuid,uuid) to service_role;

-- Restricted operator archive: never delete brands, logos or financial history.
create function public.archive_unpaid_sandbox(p_brand uuid,p_reason text) returns void
language plpgsql security definer set search_path=public as $$
declare b brands;
begin
 if p_reason is null or length(trim(p_reason))<5 then raise exception 'REASON_REQUIRED'; end if;
 select * into b from brands where id=p_brand for update;
 if not found or b.status<>'pending_payment' or b.total_spend<>0 or b.created_at>now()-interval '1 day'
 or b.created_by is not null or exists(select 1 from brand_members where brand_id=b.id)
 or exists(select 1 from spend_adjustments where brand_id=b.id)
 or exists(select 1 from payments where brand_id=b.id and
   (provider_environment is null or provider_environment not in ('mock','sandbox') or status in ('paid','refunded')
    or (status in ('created','pending') and (checkout_url is not null or created_at>now()-interval '15 minutes'))))
 then raise exception 'UNSAFE_TO_ARCHIVE'; end if;
 update brands set status='rejected' where id=b.id;
 insert into admin_audit_logs(action,entity_type,entity_id,reason)
 values('archive_unpaid_sandbox','brand',b.id,p_reason);
end $$;
revoke execute on function public.archive_unpaid_sandbox(uuid,text) from public,anon,authenticated;
grant execute on function public.archive_unpaid_sandbox(uuid,text) to service_role;

-- Record the provider environment only at order creation.
create or replace function public.create_guest_checkout(p_data jsonb,p_brand uuid,p_amount bigint,p_order text,p_reference uuid,p_session text,p_request uuid,p_email text) returns jsonb language plpgsql security definer set search_path=public as $$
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
 insert into payments(brand_id,user_id,provider,provider_environment,provider_order_id,amount,purpose,public_reference,guest_session_hash,request_key,payer_email)
 values(b.id,null,p_data->>'provider',case when p_data->>'provider'='mock' then 'mock' else p_data->>'provider_environment' end,p_order,p_amount,case when b.total_spend=0 then 'initial' else 'topup' end,p_reference,p_session,p_request,p_email) returning * into p;
 return jsonb_build_object('reference',p.public_reference,'order',p.provider_order_id,'brand_id',b.id,'reused',false);
end $$;
