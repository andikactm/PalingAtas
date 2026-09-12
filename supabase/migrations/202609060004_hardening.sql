-- Protect all service-side order creation with a per-user DB rate limit, independent of instances.
create function public.guard_payment_creation() returns trigger language plpgsql set search_path=public as $$ begin
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,81));
 if (select count(*) from payments where user_id=new.user_id and created_at>now()-interval '1 minute')>=10 then raise exception 'RATE_LIMITED'; end if;
 if not exists(select 1 from brand_members where user_id=new.user_id and brand_id=new.brand_id) then raise exception 'FORBIDDEN'; end if;
 if not exists(select 1 from brands where id=new.brand_id and status in ('approved','active')) then raise exception 'BRAND_NOT_APPROVED'; end if;
 return new;
end $$;
create trigger guard_payment_creation before insert on payments for each row execute function guard_payment_creation();
-- Non-payer rank movements are also part of public history.
create function public.record_competitor_movements() returns trigger language plpgsql security definer set search_path=public as $$ begin
 if new.scope='overall' then
 insert into rank_history(brand_id,scope,category_id,previous_rank,new_rank,total_spend,trigger_payment_id)
 select a.id,'overall',null,prev.rank,a.rank,a.total_spend,new.trigger_payment_id from all_time_leaderboard a join rank_before prev on a.id=prev.id where a.id<>new.brand_id and a.rank<>prev.rank;
 elsif new.scope='category' then
 insert into rank_history(brand_id,scope,category_id,previous_rank,new_rank,total_spend,trigger_payment_id)
 select a.id,'category',a.category_id,prev.category_rank,a.category_rank,a.total_spend,new.trigger_payment_id from all_time_leaderboard a join rank_before prev on a.id=prev.id where a.id<>new.brand_id and a.category_rank<>prev.category_rank;
 end if;
 return new;
end $$;
-- Trigger depth prevents recursively re-recording generated movements.
create trigger record_competitor_movements after insert on rank_history for each row when(pg_trigger_depth()=0) execute function record_competitor_movements();
revoke execute on function guard_payment_creation(),record_competitor_movements() from public,anon,authenticated;
grant execute on function guard_payment_creation(),record_competitor_movements() to service_role;
