-- Closing review of SCRUM-44.
-- 1) request_rental no longer trusts the caller for who is asking: name and e-mail come from the signed-in account's
--    profile (p_client_name / p_email stay in the signature for compatibility but are ignored). Without this, any
--    account could call the RPC directly with someone else's e-mail and dodge the 5-per-day limit by rotating e-mails.
-- 2) Only artist accounts may create an artists row (a client could insert its own and land in the review inbox).

create or replace function public.request_rental(
  p_collection_id uuid,
  p_plan          public.rental_plan,
  p_frequency     public.payment_frequency,
  p_start         date,
  p_client_name   text,
  p_email         text,
  p_company       text default null,
  p_phone         text default null,
  p_space_type    text default null,
  p_city          text default null,
  p_message       text default null,
  p_terms_version text default null,
  p_accepted      boolean default false
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_folio text;
  v_uid   uuid := (select auth.uid());
  v_email text;
  v_name  text;
begin
  if v_uid is null then
    raise exception 'sign in to request a rental' using errcode = '42501';
  end if;
  select lower(btrim(p.email)), nullif(btrim(p.full_name), '') into v_email, v_name
    from public.profiles p where p.id = v_uid;
  if v_email is null or v_email = '' then
    raise exception 'account has no e-mail' using errcode = '22023';
  end if;
  v_name := coalesce(v_name, split_part(v_email, '@', 1));

  if not coalesce(p_accepted, false) or p_terms_version is null then
    raise exception 'terms must be accepted' using errcode = '22023';
  end if;
  if not exists (select 1 from public.collections c where c.id = p_collection_id and c.status = 'published') then
    raise exception 'collection not available' using errcode = 'P0002';
  end if;
  if not private.plan_allows_frequency(p_plan, p_frequency) then
    raise exception 'payment frequency not allowed for this plan' using errcode = '22023';
  end if;
  if p_start is null or p_start < current_date or p_start > current_date + interval '18 months' then
    raise exception 'invalid start date' using errcode = '22008';
  end if;
  -- crude anti-abuse: at most 5 requests per account (its e-mail) per day
  if (select count(*) from public.rental_requests r where lower(r.email) = v_email and r.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'too many requests' using errcode = '53400';
  end if;

  insert into public.rental_requests (
    collection_id, plan, payment_frequency, start_date, end_date, client_name, company, email, phone,
    space_type, city, message, terms_version, accepted_terms_at)
  values (
    p_collection_id, p_plan, p_frequency, p_start,
    (p_start + make_interval(months => private.plan_block_months(p_plan)))::date,
    v_name, nullif(btrim(coalesce(p_company, '')), ''), v_email, nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(btrim(coalesce(p_space_type, '')), ''), nullif(btrim(coalesce(p_city, '')), ''),
    nullif(btrim(coalesce(p_message, '')), ''), p_terms_version, now())
  returning folio into v_folio;

  return v_folio;
end;
$$;

drop policy artists_insert_own on public.artists;
create policy artists_insert_own on public.artists for insert to authenticated
  with check (
    profile_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'artist')
  );
