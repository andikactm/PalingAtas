create table public.brand_revisions(id uuid primary key default gen_random_uuid(),brand_id uuid not null references brands,requested_by uuid not null references profiles,tagline text not null check(length(tagline) between 5 and 120),description text not null check(length(description) between 10 and 1200),status text not null default 'pending' check(status in ('pending','approved','rejected')),reason text,created_at timestamptz not null default now(),reviewed_at timestamptz);
create unique index one_pending_revision on brand_revisions(brand_id) where status='pending';
alter table brand_revisions enable row level security;
revoke all on brand_revisions from anon,authenticated;
grant select on brand_revisions to authenticated;
grant all on brand_revisions to service_role;
create policy revision_read on brand_revisions for select using(is_member(brand_id) or is_admin());
create function public.request_brand_edit(p_user uuid,p_brand uuid,p_tagline text,p_description text) returns void language plpgsql security definer set search_path=public as $$ begin
if not exists(select 1 from brand_members where user_id=p_user and brand_id=p_brand) then raise exception 'FORBIDDEN'; end if;
if exists(select 1 from brands where id=p_brand and status='suspended') then raise exception 'SUSPENDED'; end if;
insert into brand_revisions(brand_id,requested_by,tagline,description) values(p_brand,p_user,p_tagline,p_description) on conflict(brand_id) where status='pending' do update set tagline=excluded.tagline,description=excluded.description,requested_by=excluded.requested_by,created_at=now();
end $$;
create function public.review_brand_edit(p_admin uuid,p_revision uuid,p_approve boolean,p_reason text) returns void language plpgsql security definer set search_path=public as $$ declare r brand_revisions; begin
if not exists(select 1 from profiles where id=p_admin and role='admin') or length(trim(p_reason))<5 then raise exception 'FORBIDDEN_OR_REASON_REQUIRED'; end if;
select * into r from brand_revisions where id=p_revision and status='pending' for update;
if not found then raise exception 'REVISION_NOT_PENDING'; end if;
if p_approve then update brands set tagline=r.tagline,description=r.description,updated_at=now() where id=r.brand_id; end if;
update brand_revisions set status=case when p_approve then 'approved' else 'rejected' end,reason=p_reason,reviewed_at=now() where id=r.id;
insert into admin_audit_logs(admin_user_id,action,entity_type,entity_id,reason,metadata) values(p_admin,'brand_revision_reviewed','brand',r.brand_id,p_reason,jsonb_build_object('approved',p_approve,'revision',r.id));
end $$;
create function public.classify_paid_purpose() returns trigger language plpgsql set search_path=public as $$ begin
 if new.status='paid' and old.status<>'paid' then
 new.purpose=case when exists(select 1 from payments where brand_id=new.brand_id and id<>new.id and status in ('paid','refunded')) then 'topup' else 'initial' end;
 end if; return new;
end $$;
create trigger classify_paid_purpose before update on payments for each row execute function classify_paid_purpose();
create function public.verification_activity() returns trigger language plpgsql security definer set search_path=public as $$ begin
if new.verification_status='verified' and old.verification_status<>'verified' then insert into activity_events(type,brand_id,category_id) values('brand_verified',new.id,new.category_id); end if;return new;
end $$;
create trigger verification_activity after update of verification_status on brands for each row execute function verification_activity();
revoke execute on function request_brand_edit(uuid,uuid,text,text),review_brand_edit(uuid,uuid,boolean,text),classify_paid_purpose(),verification_activity() from public,anon,authenticated;
grant execute on function request_brand_edit(uuid,uuid,text,text),review_brand_edit(uuid,uuid,boolean,text),classify_paid_purpose(),verification_activity() to service_role;
