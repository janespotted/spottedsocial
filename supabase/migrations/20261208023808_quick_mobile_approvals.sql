-- A phone-sized approval surface for existing launch administrators.
-- This does not send messages, change admission rules or create operators.
create function spotted_private.quick_approvals(p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare
  normalized text; person_name text; search text; page_limit integer;
  g spotted_private.launch_guests; w spotted_private.launch_waves;
  nomination spotted_private.launch_nominations; previous_wave uuid; result jsonb;
begin
  perform spotted_private.require_launch_admin();
  if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Invalid request' using errcode='22023'; end if;
  if p_action='pending' then
    search:=lower(left(btrim(coalesce(p_data->>'search','')),80));
    page_limit:=greatest(1,least(200,coalesce((p_data->>'limit')::integer,25)));
    with candidates as (
      select spotted_private.request_phone(r.phone) as phone,
        left(btrim(concat_ws(' ',r.first_name,r.last_name)),80) as name,
        r.submitted_at as requested_at,'Requested access'::text as source
      from spotted_private.invite_requests r where r.reviewed_at is null
      union all
      select g.phone,g.name,g.created_at,case when g.source='nomination' then 'Nominated' else 'Added to invite list' end
      from spotted_private.launch_guests g
      where g.activated_at is null and g.revoked_at is null and g.claimed_by is null
    ), unique_people as (
      select distinct on (c.phone) c.* from candidates c
      where c.phone is not null
        and not exists(select 1 from spotted_private.launch_guests g where g.phone=c.phone
          and (g.activated_at is not null or g.revoked_at is not null or g.claimed_by is not null))
        and not exists(select 1 from auth.users a join spotted_private.launch_members m on m.user_id=a.id
          where m.completed_at is not null and a.phone_confirmed_at is not null and spotted_private.launch_phone(a.phone)=c.phone)
      order by c.phone,case when c.name<>'' then 0 else 1 end,c.requested_at
    ), filtered as (
      select * from unique_people where search=''
        or position(search in lower(name||' '||phone))>0
        or (regexp_replace(search,'[^0-9]','','g')<>'' and position(regexp_replace(search,'[^0-9]','','g') in phone)>0)
    ) select jsonb_build_object('total',(select count(*) from filtered),'rows',coalesce(jsonb_agg(t order by requested_at,phone),'[]'::jsonb)) into result
      from (select * from filtered order by requested_at,phone limit page_limit)t;
    return result;
  elsif p_action<>'approve' then raise exception 'Unknown approval action' using errcode='22023'; end if;

  if length(coalesce(p_data->>'phone',''))>64 then raise exception 'Enter a valid phone number' using errcode='22023'; end if;
  normalized:=spotted_private.request_phone(p_data->>'phone');
  if normalized is null then raise exception 'Enter a valid phone number' using errcode='22023'; end if;
  if length(coalesce(p_data->>'name',''))>80 then raise exception 'Name must be 80 characters or fewer' using errcode='22023'; end if;
  person_name:=btrim(coalesce(p_data->>'name',''));
  -- Same lock as the full admin center: retries and simultaneous taps stay idempotent.
  perform 1 from spotted_private.launch_settings where singleton for update;
  if exists(select 1 from auth.users a join spotted_private.launch_members m on m.user_id=a.id
    where m.completed_at is not null and a.phone_confirmed_at is not null and spotted_private.launch_phone(a.phone)=normalized) then
    return jsonb_build_object('phone',normalized,'status','already_member');
  end if;
  select * into g from spotted_private.launch_guests where phone=normalized for update;
  if g.revoked_at is not null then raise exception 'This invitation was revoked. Review it in the full admin controls.' using errcode='22023'; end if;
  if g.activated_at is not null and (g.claimed_by is not null or exists(select 1 from spotted_private.launch_waves where id=g.wave_id and status='open')) then
    return jsonb_build_object('phone',normalized,'status','already_approved');
  end if;
  if g.claimed_by is not null then raise exception 'This invitation is already linked to an account. Review it in the full admin controls.' using errcode='22023'; end if;
  previous_wave:=g.wave_id;
  if person_name='' then select left(btrim(concat_ws(' ',first_name,last_name)),80) into person_name
    from spotted_private.invite_requests where spotted_private.request_phone(phone)=normalized order by submitted_at limit 1; end if;
  select * into w from spotted_private.launch_waves x where x.name='Quick approvals' and x.status='open'
    and x.activated_by=auth.uid() and (select count(*) from spotted_private.launch_guests where wave_id=x.id)<x.capacity
    order by x.created_at desc limit 1 for update;
  if w.id is null then
    insert into spotted_private.launch_waves(id,name,invitation_count,capacity,status,activated_by)
    values(gen_random_uuid(),'Quick approvals',0,500,'open',auth.uid()) returning * into w;
  end if;
  if g.id is null then
    select n.* into nomination from spotted_private.launch_nominations n
      join spotted_private.launch_members m on m.user_id=n.nominated_by and m.completed_at is not null
      where n.phone=normalized limit 1;
    insert into spotted_private.launch_guests(phone,name,source,nomination_id,nominated_by,wave_id,activated_at)
    values(normalized,coalesce(person_name,''),case when nomination.id is null then 'seed' else 'nomination' end,
      nomination.id,nomination.nominated_by,w.id,now()) returning * into g;
  else
    update spotted_private.launch_guests set wave_id=w.id,activated_at=now(),
      name=case when name='' then coalesce(person_name,'') else name end where id=g.id returning * into g;
  end if;
  update spotted_private.launch_waves set invitation_count=(select count(*) from spotted_private.launch_guests where wave_id=w.id) where id=w.id;
  update spotted_private.launch_nominations set wave_id=w.id where id=g.nomination_id;
  update spotted_private.invite_requests set guest_id=g.id,reviewed_at=coalesce(reviewed_at,now()),reviewed_by=coalesce(reviewed_by,auth.uid())
    where spotted_private.request_phone(phone)=normalized;
  insert into spotted_private.launch_audit(actor,action,target,details)
    values(auth.uid(),'quick_approve',g.id,jsonb_build_object('previous_wave',previous_wave,'wave',w.id));
  return jsonb_build_object('phone',normalized,'status','approved');
end $$;

create function public.quick_approvals(p_action text,p_data jsonb default '{}') returns jsonb
language sql set search_path='' as $$ select spotted_private.quick_approvals(p_action,p_data) $$;
revoke all on function spotted_private.quick_approvals(text,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.quick_approvals(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function spotted_private.quick_approvals(text,jsonb) to authenticated;
grant execute on function public.quick_approvals(text,jsonb) to authenticated;
